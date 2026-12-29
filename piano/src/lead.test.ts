import { afterEach, expect, it, vi } from "vitest";
import {
  accidentalLedger,
  assess,
  charts,
  numberOf,
  pitchName,
  playChord,
  settleMs,
} from "./lead";
import { Signal } from "./instrument";
import { ChordInput } from "./chordInput";
import { timeline } from "./music";
import { session } from "./practice";
import { beginTake, finishTake, validate } from "./takes";
import { backup, decode } from "./archive";
afterEach(() => {
  vi.useRealTimers();
});
it("remembers accidentals within one staff, octave and measure", () => {
  const sharp = { letter: "F", accidental: "#", octave: 4 } as const;
  const natural = { ...sharp, accidental: "" } as const;
  expect(numberOf(sharp)).toBe(66);
  expect(numberOf(natural)).toBe(65);
  expect(numberOf({ ...sharp, letter: "C" })).toBe(61);
  expect(numberOf({ letter: "B", octave: 3, accidental: "b" })).toBe(58);
  expect(numberOf({ letter: "E", octave: 4, accidental: "b" })).toBe(63);
  const bar = accidentalLedger("G");
  expect(bar(sharp)).toBeUndefined();
  expect(bar(natural)).toBe("n");
  expect(bar(natural)).toBeUndefined();
  expect(bar({ ...natural, octave: 5 })).toBe("n");
  expect(accidentalLedger("G")(sharp)).toBeUndefined();
  expect(bar(sharp)).toBe("#");
  expect(pitchName(58, "Bb")).toBe("B♭3");
});
for (const chart of charts) {
  it(chart.key + " playback agrees with the lead sheet and guide", () => {
    const demo = timeline(chart.piece, "Both");
    for (const [i, c] of chart.chords.entries()) {
      const steps = demo.filter((step) => step.bar === i);
      expect(steps[0].pitches.slice(1)).toEqual(c.shape);
      expect(steps.map((s) => s.pitches[0])).toEqual(
        chart.melody[i].map((n) => numberOf(n.pitch)),
      );
      expect(assess(c, c.shape)).toBe("");
      const inversion = [c.shape[0] + 12, ...c.shape.slice(1)];
      expect(assess(c, inversion)).toBe("");
      expect(assess(c, [...c.shape, ...inversion])).toBe("");
      expect(assess(c, c.shape.slice(1))).toMatch(/Add/);
      expect(assess(c, [c.shape[0] - 1, ...c.shape.slice(1)])).toMatch(
        /quality/,
      );
    }
  });
  it(
    chart.key +
      " replays settled voicings on round trip and rejects mismatched results",
    () => {
      const draft = beginTake(
        {
          piece: chart.piece.title,
          part: "Both",
          first: 0,
          mode: "Follow",
          bpm: 76,
        },
        { fingers: true, keyboard: true, preview: false },
      );
      const state = session();
      for (const c of chart.chords) {
        for (const note of c.shape)
          draft.events.push({
            note,
            at: draft.events.length * 40,
            via: "midi",
          });
        draft.groups!.push({
          end: draft.events.length,
          notes: c.shape,
          pedal: false,
        });
        playChord(state, chart, c.shape, false);
      }
      const take = finishTake(draft, state, "complete");
      expect(decode(backup([take]))).toEqual([take]);
      expect(() => validate({ ...take, task: "written" })).toThrow();
      expect(() => validate({ ...take, mode: "In tempo" })).toThrow();
      expect(() =>
        validate({ ...take, groups: take.groups!.slice(1) }),
      ).toThrow();
      expect(() =>
        validate({ ...take, result: { ...take.result, hits: 7 } }),
      ).toThrow();
    },
  );
}
it("distinguishes bass, omitted guide tones, quality, extra, register and pedal", () => {
  const c = charts[0].chords[0],
    shell = charts[0].chords[4];
  expect(assess({ ...c, bass: 0 }, [52, 55, 60])).toContain("bass");
  expect(assess(c, [48, 51, 55])).toContain("quality");
  expect(assess(c, [48, 52, 55, 62])).toBe("Leave out D");
  expect(assess(c, [24, 52, 55])).toMatch(/C2/);
  expect(assess(shell, [50, 53, 57, 60])).toBe("");
  expect(assess(shell, [50, 53])).toBe("Add C");
  expect(assess(shell, [53], true)).toMatch(/Hold/);
});
function setup() {
  vi.useFakeTimers();
  const input = new ChordInput(),
    signal = new Signal(),
    state = session(4),
    chart = charts[0];
  const send = (key: number, value = 80, status = 144) => {
    if (
      signal.receive(
        { status, key, value, receivedMs: Date.now(), deviceMs: null },
        0,
      )
    ) {
      input.attack(key, signal, chart.chords[state.index], (notes, pedal) =>
        playChord(state, chart, notes, pedal),
      );
    }
  };
  const settle = () => vi.advanceTimersByTime(settleMs);
  return { state, send, settle, input };
}
it("credits short attacks and held tones once across layers and retriggers", () => {
  const { state, send, settle } = setup();
  send(53);
  send(53, 80, 145);
  send(60);
  send(60, 0);
  settle();
  expect(state.index).toBe(5);
  send(59);
  settle();
  expect(state.index).toBe(6);
  send(53, 0);
  send(53, 64, 129);
  send(52);
  settle();
  expect(state.index).toBe(7);
  send(52, 0);
  send(59, 0);
  settle();
  settle();
  expect(state.status).toBe("ready");
  send(52);
  send(59);
  settle();
  expect(state).toMatchObject({ status: "done", hits: 4, wrong: 0 });
});
it("does not count stale timers, pedal resonance or a released common tone", () => {
  const { state, send, settle, input } = setup();
  send(53);
  send(60);
  input.clear();
  settle();
  expect(state.index).toBe(4);
  send(53);
  send(60);
  settle();
  send(64, 127, 176);
  send(53, 0);
  send(60, 0);
  send(59);
  settle();
  expect(state).toMatchObject({
    index: 5,
    wrong: 0,
    message: "Hold the keys through the change",
  });
  send(64, 0, 176);
  settle();
  expect(state.index).toBe(5);
  send(53);
  settle();
  expect(state.index).toBe(6);
});
