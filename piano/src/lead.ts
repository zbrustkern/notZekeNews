import { nameOf, type Note, type Piece, type Step } from "./music";
import type { Session } from "./practice";

const signatures = { C: "", F: "B", G: "F", Bb: "BE" };
export type Key = keyof typeof signatures;
const letters = "CDEFGAB";
type Alteration = "" | "b" | "#";
export type Pitch = { letter: string; octave: number; accidental: Alteration };
export function numberOf(p: Pitch) {
  const i = letters.indexOf(p.letter);
  if (i < 0 || p.letter.length !== 1 || !["", "b", "#"].includes(p.accidental))
    throw Error("Unsupported spelling");
  const n =
    12 * (1 + p.octave) +
    [0, 2, 4, 5, 7, 9, 11][i] +
    (p.accidental === "#" ? 1 : p.accidental === "b" ? -1 : 0);
  if (!Number.isInteger(n) || n < 0 || n > 127)
    throw Error("Unsupported pitch");
  return n;
}
function defaultSign(key: Key, letter: string): Alteration {
  return signatures[key].includes(letter) ? (key === "G" ? "#" : "b") : "";
}
// One independent accidental ledger per staff, per bar.
export function accidentalLedger(key: Key) {
  const seen = new Map<string, Alteration>();
  return (p: Pitch) => {
    const id = p.letter + p.octave;
    const previous = seen.get(id) ?? defaultSign(key, p.letter);
    seen.set(id, p.accidental);
    return previous === p.accidental ? undefined : p.accidental || "n";
  };
}
const label = (p: Pitch) =>
  p.letter + (p.accidental === "b" ? "♭" : p.accidental === "#" ? "♯" : "");
export function pitchName(n: number, key: Key) {
  const name = nameOf(n);
  if (key === "G" || key === "C") return name.replace("#", "♯");
  return name.replace(
    /([A-G])#/,
    (_, letter: string) => letters[(letters.indexOf(letter) + 1) % 7] + "♭",
  );
}

// Blue Hour, edition 1. Scale degrees and durations in quarter beats.
// Start B-flat below middle C. Keep the melody within the monitor keyboard.
const phrase: [number, number][][] = [
  [
    [3, 1],
    [5, 1],
    [6, 2],
  ],
  [
    [5, 2],
    [2, 1],
    [3, 1],
  ],
  [
    [1, 1],
    [3, 1],
    [5, 1],
    [3, 1],
  ],
  [
    [4, 2],
    [3, 1],
    [1, 1],
  ],
  [
    [2, 1],
    [4, 1],
    [6, 2],
  ],
  [
    [5, 1],
    [4, 1],
    [2, 2],
  ],
  [
    [3, 2],
    [5, 1],
    [7, 1],
  ],
  [[8, 4]],
];
const roots = [1, 5, 6, 4, 2, 5, 1, 1];
const qualities = ["", "", "m", "", "m7", "7", "maj7", "maj7"];
// Ordered chord members (1,3,5,7). The last four shapes move one voice at a time.
const voicings = [
  [1, 3, 5],
  [3, 5, 1],
  [1, 3, 5],
  [5, 1, 3],
  [3, 7],
  [7, 3],
  [3, 7],
  [3, 7],
];
export type Harmony = {
  symbol: string;
  root: number;
  quality: string;
  required: number[];
  allowed: number[];
  shape: number[];
  bass?: number;
  low: number;
  high: number;
  key: Key;
};
function realize(key: Key, low: number) {
  function spell(degree: number): Pitch {
    const offset = letters.indexOf(key[0]) + degree - 1;
    const letter = letters[offset % 7];
    return {
      letter,
      octave: (key === "Bb" ? 3 : 4) + Math.floor(offset / 7),
      accidental: defaultSign(key, letter),
    };
  }
  const melody = phrase.map((bar) =>
    bar.map(([degree, length]) => ({ degree, length, pitch: spell(degree) })),
  );
  const chords = roots.map((degree, i): Harmony => {
    const quality = qualities[i],
      root = spell(degree);
    const pc = (member: number) => numberOf(spell(degree + member - 1)) % 12;
    const allowed = (quality.endsWith("7") ? [1, 3, 5, 7] : [1, 3, 5]).map(pc);
    const required = voicings[i].map(pc);
    // Anchor each inversion in a narrow band around the tonic.
    let floor = low + [0, -1, -3, 0, 5, 5, 4, 4][i];
    const shape = required.map((c) => {
      const note = floor + ((c - (floor % 12) + 12) % 12);
      floor = note + 1;
      return note;
    });
    if (shape[0] < 36 || shape.at(-1)! > 67 || shape.at(-1)! - shape[0] > 9)
      throw Error("Unplayable guide");
    return {
      key,
      root: pc(1),
      symbol: label(root) + quality,
      quality,
      required,
      allowed,
      shape,
      low: 36,
      high: 72,
    };
  });
  const bars = melody.map((bar, i) => {
    let beat = 0;
    const notes: Note[] = bar.map(({ pitch, length }) => {
      const n = numberOf(pitch);
      if (n < 55 || n > 79 || n <= chords[i].shape.at(-1)!)
        throw Error("Melody outside range or crossing guide");
      const note: Note = { beat, length, pitches: [n], hand: "Right" };
      beat += length;
      return note;
    });
    if (beat !== 4) throw Error("Incomplete measure");
    return [
      ...notes,
      { hand: "Left" as const, length: 4, beat: 0, pitches: chords[i].shape },
    ];
  });
  const steps: Step[] = chords.map(({ shape }, bar) => ({
    beat: 4 * bar,
    bar,
    pitches: shape,
    notes: [bars[bar].at(-1)!],
  }));
  const tonic = label(spell(1));
  const piece: Piece = {
    title: "Blue Hour · " + tonic,
    author: "Aria original · Lead sheet",
    key: tonic + " major",
    meter: 4,
    tempo: 76,
    description: "Play the changes beneath a flowing melody.",
    bars,
  };
  return {
    key,
    tonic,
    piece,
    steps,
    chords,
    melody,
    id: "blue-hour-" + key.toLowerCase(),
  };
}
export const charts = [
  realize("C", 48),
  realize("F", 53),
  realize("G", 55),
  realize("Bb", 46),
];
export type Chart = (typeof charts)[number];

export function assess(c: Harmony, notes: number[], pedal = false) {
  const pcs = notes.map((n) => n % 12);
  const missing = c.required.filter((pc) => !pcs.includes(pc));
  const extra = notes.find((n) => !c.allowed.includes(n % 12));
  const name = (n: number) => pitchName(60 + (n % 12), c.key).slice(0, -1);
  if (notes.some((n) => n < c.low || n > c.high))
    return "Stay between C2 and C5";
  if (extra !== undefined) {
    if (missing.some((pc) => [1, 11].includes((pc - (extra % 12) + 12) % 12)))
      return "Check chord quality · " + name(extra) + " outside " + c.symbol;
    return "Leave out " + name(extra);
  }
  if (missing.length)
    return pedal
      ? "Hold the keys through the change"
      : "Add " + missing.map(name).join(" + ");
  if (c.bass !== undefined && Math.min(...notes) % 12 !== c.bass)
    return "Put " + name(c.bass) + " in the bass";
  return "";
}

export const settleMs = 150;
// One call per settled group, never per pedal or note-off. Only wrong
// notes count as retries. An incomplete voicing can still be built slowly.
export function playChord(
  s: Session,
  chart: Chart,
  notes: number[],
  pedal: boolean,
) {
  const c = chart.chords[s.index];
  if (s.status !== "ready" || !notes.length) return;
  s.message = assess(c, notes, pedal);
  s.error =
    notes.some((n) => n < c.low || n > c.high || !c.allowed.includes(n % 12)) ||
    (c.bass !== undefined && Math.min(...notes) % 12 !== c.bass);
  if (s.message) {
    if (s.error) {
      s.wrong++;
      s.flawed = true;
    }
    return;
  }
  s.hits++;
  s.results[s.index] = s.flawed ? "partial" : "correct";
  s.flawed = false;
  if (s.index === chart.chords.length - 1) s.status = "done";
  else s.index++;
}
