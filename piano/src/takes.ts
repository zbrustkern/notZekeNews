import {
  interruptionText,
  type Interruption,
  type MidiEvent,
} from "./instrument";
import { charts, playChord } from "./lead";
import { session, accuracy, type Session } from "./v1/practice";
import { pieces, timeline } from "./v1/music";
import { report, replay, type Take, type Strike } from "./v1/replay";

export { report, replay, type Take };
export const legacyKey = "aria.takes.v1";
const ids = ["stillwater", "paper-lanterns", "ode-to-joy", "prelude-in-c"];
const editions = pieces.map((piece, i) => ({
  piece,
  id: ids[i],
  steps: {
    Left: timeline(piece, "Left"),
    Right: timeline(piece, "Right"),
    Both: timeline(piece, "Both"),
  },
}));

const guided = charts.map((chart) => ({
  piece: chart.piece,
  id: chart.id,
  chart,
  steps: { Both: chart.steps, Left: [], Right: [] },
}));
type Group = { end: number; notes: number[]; pedal: boolean };
export type Context = { fingers: boolean; keyboard: boolean; preview: boolean };
type Start = Omit<Take, "version" | "events" | "recorded">;
type Result = ReturnType<typeof report> & { accuracy: number | null };
type Outcome = "complete" | "hidden" | "stopped" | "interrupted";
export type InputLog = {
  channel: number;
  messages: MidiEvent[];
  truncated: boolean;
  interruption: { reason: Interruption; at: number; measure: number } | null;
};
export const maxMessages = 10000;
export function recordMidi(log: InputLog | null, event: MidiEvent) {
  if (!log) return;
  if (log.messages.length < maxMessages) log.messages.push(event);
  else log.truncated = true;
}

export function beginTake(settings: Start, assistance: Context) {
  const { piece, id, steps, chart } = edition(settings);
  return {
    ...settings,
    version: 2 as const,
    id: crypto.randomUUID(),
    recorded: Date.now(),
    pieceId: id,
    scoreRev: 1,
    graderRev: 1,
    rubricRev: 1,
    task: chart ? "lead-chords" : "written",
    ...(chart ? { groups: [] as Group[] } : {}),
    firstBar: steps[settings.part][settings.first].bar + 1,
    lastBar: piece.bars.length,
    clock: "clamped-elapsed-ms-v1",
    rawMidi: null as InputLog | null,
    calibration: null,
    assistance: { ...assistance },
    events: [] as Strike[],
  };
}
export type Draft = ReturnType<typeof beginTake>;
export function finishTake(draft: Draft, state: Session, outcome: Outcome) {
  // 'at' is elapsed from Start (timed) or first key (Follow). Array order
  // is authoritative for simultaneous strikes. Raw timestamps are separate from the elapsed grading clock.
  return {
    ...draft,
    outcome,
    result: { ...report(state), accuracy: accuracy(state) },
  };
}
export type Snapshot = ReturnType<typeof finishTake>;
export type RecordTake = Snapshot | Take;

function edition(t: Start) {
  const lead = guided.find((e) => e.piece.title === t.piece);
  if (lead && (t.part !== "Both" || t.mode !== "Follow"))
    throw Error("Invalid chart task");
  const found = lead ?? editions.find((e) => e.piece.title === t.piece);
  if (!found || !found.steps[t.part]?.[t.first])
    throw Error("Unknown score or starting measure.");
  return { ...found, chart: lead?.chart };
}

export function summary(t: RecordTake): Result & { firstBar: number } {
  if (t.version === 2) return { ...t.result, firstBar: t.firstBar };
  const { piece, steps } = edition(t);
  const state = replay(t, piece);
  return {
    ...report(state),
    accuracy: accuracy(state),
    firstBar: steps[t.part][t.first].bar + 1,
  };
}

function check(ok: unknown): asserts ok {
  if (!ok) throw Error("Invalid or unsupported practice record.");
}
export function fields(
  value: unknown,
  keys: string,
): asserts value is Record<string, unknown> {
  check(value && typeof value === "object" && !Array.isArray(value));
  const expected = keys.split(" ");
  check(
    Object.keys(value).length === expected.length &&
      expected.every((k) => Object.hasOwn(value, k)),
  );
}
function integer(x: unknown, max: number, min = 0) {
  return (
    typeof x === "number" && Number.isSafeInteger(x) && x >= min && x <= max
  );
}

// Closed schemas on both read and export. No arbitrary strings, objects or
// storage keys from an imported file reach the saved history.
export function validate(value: unknown): RecordTake {
  const common = "version piece part mode bpm first recorded events";
  const v2 = (value as { version?: unknown } | null)?.version === 2;
  const chord = v2 && (value as Snapshot).task === "lead-chords";
  fields(
    value,
    v2
      ? common +
          " id pieceId scoreRev graderRev rubricRev task firstBar lastBar clock rawMidi calibration assistance outcome result" +
          (chord ? " groups" : "")
      : common,
  );
  check(value.version === 1 || v2);
  check(
    value.part === "Left" || value.part === "Right" || value.part === "Both",
  );
  check(value.mode === "In tempo" || value.mode === "Follow");
  check(
    integer(value.recorded, 8640000000000000) &&
      integer(value.bpm, 144, 40) &&
      integer(value.first, 1000),
  );
  const t = value as RecordTake;
  const { piece, id, steps, chart } = edition(t);
  check(!!chart === chord);
  check(Array.isArray(t.events) && t.events.length <= 100000);
  let last = 0;
  for (const event of t.events) {
    fields(event, "note at via");
    check(
      integer(event.note, 127) &&
        Number.isFinite(event.at) &&
        event.at >= last &&
        event.at <= 86400000,
    );
    check(event.via === "midi" || event.via === "touch");
    last = event.at;
  }
  if (t.version === 2) {
    check(
      typeof t.id === "string" &&
        /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(
          t.id,
        ),
    );
    check(
      t.pieceId === id &&
        t.scoreRev === 1 &&
        t.graderRev === 1 &&
        t.rubricRev === 1 &&
        t.task === (chart ? "lead-chords" : "written"),
    );
    check(t.clock === "clamped-elapsed-ms-v1" && t.calibration === null);
    if (t.rawMidi !== null) {
      const log = t.rawMidi;
      fields(log, "channel messages truncated interruption");
      check(integer(log.channel, 16) && typeof log.truncated === "boolean");
      check(Array.isArray(log.messages) && log.messages.length <= maxMessages);
      let previous = 0;
      for (const m of log.messages) {
        fields(m, "status key value deviceMs receivedMs");
        check(
          integer(m.status, 191, 128) &&
            integer(m.key, 127) &&
            integer(m.value, 127),
        );
        check(m.status < 160 || (m.status >= 176 && m.key === 64));
        check(
          m.deviceMs === null ||
            (Number.isFinite(m.deviceMs) && m.deviceMs > 0),
        );
        check(Number.isFinite(m.receivedMs) && m.receivedMs >= previous);
        previous = m.receivedMs;
      }
      if (log.interruption !== null) {
        const i = log.interruption;
        fields(i, "reason at measure");
        check(
          typeof i.reason === "string" &&
            Object.hasOwn(interruptionText, i.reason),
        );
        check(
          Number.isFinite(i.at) &&
            i.at >= 0 &&
            integer(i.measure, piece.bars.length, 1),
        );
        check(t.outcome === "interrupted");
      }
    }
    check(
      t.firstBar === steps[t.part][t.first].bar + 1 &&
        t.lastBar === piece.bars.length,
    );
    check(
      t.outcome === "complete" ||
        t.outcome === "hidden" ||
        (t.outcome === "interrupted" && !!t.rawMidi?.interruption) ||
        t.outcome === "stopped",
    );
    fields(t.assistance, "fingers keyboard preview");
    check(Object.values(t.assistance).every((x) => typeof x === "boolean"));
    fields(t.result, "hits misses extras meanOffset accuracy");
    const { hits, misses, extras, meanOffset, accuracy: percent } = t.result;
    check(
      integer(hits, t.events.length) &&
        integer(extras, t.events.length - hits) &&
        integer(misses, 1000),
    );
    const total = hits + misses + extras;
    check(percent === (total ? Math.round((hits * 100) / total) : null));
    check(
      t.mode === "Follow" || !hits
        ? meanOffset === null
        : integer(meanOffset, 190),
    );
    if (chart) {
      check(Array.isArray(t.groups) && t.groups.length <= t.events.length);
      const state = session(t.first);
      let cursor = 0;
      for (const group of t.groups) {
        fields(group, "end notes pedal");
        check(
          integer(group.end, t.events.length, cursor + 1) &&
            typeof group.pedal === "boolean",
        );
        check(
          Array.isArray(group.notes) &&
            group.notes.length > 0 &&
            group.notes.length <= 128 &&
            group.notes.every((n) => integer(n, 127)) &&
            new Set(group.notes).size === group.notes.length,
        );
        check(
          state.status === "ready" &&
            group.notes.includes(t.events[group.end - 1].note),
        );
        playChord(state, chart, group.notes, group.pedal);
        cursor = group.end;
      }
      check(state.hits === hits && state.wrong === extras && misses === 0);
      check((state.status === "done") === (t.outcome === "complete"));
      if (state.status === "done") check(cursor === t.events.length);
      return t;
    }
    const required = steps[t.part]
      .slice(t.first)
      .reduce((sum, s) => sum + s.pitches.length, 0);
    check(
      t.outcome === "complete"
        ? hits + misses === required
        : hits + misses <= required,
    );
  }
  return t;
}
