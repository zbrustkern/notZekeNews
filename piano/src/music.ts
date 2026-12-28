export type Hand = "Right" | "Left";
export type Part = Hand | "Both";
export type Note = {
  pitches: number[];
  beat: number;
  length: number;
  finger?: number;
  hand: Hand;
};
export type Piece = {
  title: string;
  author: string;
  key: string;
  meter: number;
  tempo: number;
  description: string;
  bars: Note[][];
  source?: string;
  edition?: string;
};
const chromatic = [
  "C",
  "C#",
  "D",
  "D#",
  "E",
  "F",
  "F#",
  "G",
  "G#",
  "A",
  "A#",
  "B",
];
export const nameOf = (n: number) =>
  chromatic[n % 12] + (Math.floor(n / 12) - 1);
function pitch(key: string) {
  const pc = chromatic.indexOf(key.slice(0, -1));
  if (pc < 0) throw Error("Invalid note " + key);
  return (+key.slice(-1) + 1) * 12 + pc;
}

// Each token is a pitch or chord, optional length in quarter beats, then fingering.
function line(text: string, hand: Hand) {
  let beat = 0;
  return text.split(" ").map((token) => {
    const [keys, len = "1", finger] = token.split(":");
    const note = {
      pitches: keys === "-" ? [] : keys.split("+").map(pitch),
      beat,
      length: +(len || 1),
      hand,
      finger: finger ? +finger : undefined,
    };
    beat += note.length;
    return note;
  });
}
function bar(upper: string, lower: string) {
  return [...line(upper, "Right"), ...line(lower, "Left")];
}
export const pieces: Piece[] = [
  {
    title: "Stillwater",
    author: "Aria original",
    key: "C major",
    meter: 4,
    tempo: 72,
    description: "Let the bass ring under a light, flowing melody.",
    bars: [
      bar("E4::1 G4:0.5:2 A4:0.5:3 C5::5 B4::4", "C3:2:5 G3:2:1"),
      bar("A4:2:3 G4::2 E4::1", "A2:2:5 E3:2:1"),
      bar("F4::1 A4:0.5:3 B4:0.5:4 C5::5 A4::3", "F2:2:5 C3:2:1"),
      bar("G4:2:2 D4::1 G4::3", "G2:2:5 D3:2:1"),
      bar("E4::1 G4:0.5:2 A4:0.5:1 C5::3 E5::5", "C3:2:5 G3:2:1"),
      bar("D5::4 C5::3 B4:0.5:3 A4:0.5:2 G4::1", "E3:2:5 B3:2:1"),
      bar("A4::3 F4::1 G4::2 D4::1", "F2:2:5 G2:2:4"),
      bar("E4:4:2", "C3+G3:4"),
      bar("C5::5 B4:0.5:4 A4:0.5:3 G4::2 E4::1", "A2:2:5 E3:2:1"),
      bar("F4::1 A4::3 C5:2:5", "F2:2:5 C3:2:1"),
      bar("B4::4 G4::2 D4::1 F4::3", "G2:2:5 D3:2:1"),
      bar("E4:2:2 C4:2:1", "C3+G3:4"),
    ],
  },
  {
    title: "Paper Lanterns",
    author: "Aria original",
    key: "A minor",
    meter: 3,
    tempo: 84,
    description: "A lilting waltz. Keep beats two and three quiet.",
    bars: [
      bar("A4::1 C5::3 E5::5", "A2::5 E3 A3"),
      bar("D5:2:4 B4::2", "G2::5 D3 G3"),
      bar("C5::3 A4::1 C5::3", "F2::5 C3 F3"),
      bar("B4:3:2", "E2::5 B2 E3"),
      bar("E5::5 D5::4 C5::3", "A2::5 E3 A3"),
      bar("A4:2:1 D5::4", "D3::5 A3 D4"),
      bar("B4::2 C5::3 B4::2", "E2::5 B2 E3"),
      bar("A4:3:1", "A2+E3:3"),
    ],
  },
  {
    title: "Ode to Joy",
    author: "L. van Beethoven",
    key: "C major",
    meter: 4,
    tempo: 88,
    description:
      "Symphony No. 9, finale. Opening theme in C with a simple bass.",
    source:
      "https://imslp.org/wiki/Symphony_No.9,_Op.125_(Beethoven,_Ludwig_van)",
    edition: "Breitkopf & Härtel, 1864 · Study arrangement",
    bars: [
      bar("E4::3 E4 F4::4 G4::5", "C3:4:5"),
      bar("G4 F4 E4 D4::2", "G2:4:5"),
      bar("C4::1 C4 D4 E4", "C3:4:1"),
      bar("E4:1.5:3 D4:0.5:2 D4:2", "G2:4:5"),
      bar("E4::3 E4 F4 G4", "C3:4:1"),
      bar("G4 F4 E4 D4", "G2:4:5"),
      bar("C4::1 C4 D4 E4", "C3:2:1 G2:2:5"),
      bar("D4:1.5:2 C4:0.5:1 C4:2", "C3:4:1"),
    ],
  },
  {
    title: "Prelude in C",
    author: "J. S. Bach",
    key: "C major",
    meter: 4,
    tempo: 68,
    description:
      "BWV 846, bars 1–4. Play the opening figures in eighth notes with the bass lowered an octave.",
    source:
      "https://imslp.org/wiki/The_Well-Tempered_Clavier,_Book_1,_BWV_846-869_(Bach,_Johann_Sebastian)",
    edition: "Bach-Gesellschaft XIV, Kroll, 1866 · Study arrangement",
    bars: [
      ["G4", "C5", "E5", "C3", "E3"],
      ["A4", "D5", "F5", "C3", "D3"],
      ["G4", "D5", "F5", "B2", "D3"],
      ["G4", "C5", "E5", "C3", "E3"],
    ].flatMap(([a, b, c, d, e]) =>
      Array.from({ length: 2 }, () =>
        bar(
          "- " +
            a +
            ":0.5:1 " +
            b +
            ":0.5:3 " +
            c +
            ":0.5:5 " +
            a +
            ":0.5 " +
            b +
            ":0.5 " +
            c +
            ":0.5",
          d + ":0.5:5 " + e + ":0.5:3 - -:2",
        ),
      ),
    ),
  },
];
export type Step = {
  beat: number;
  pitches: number[];
  bar: number;
  notes: Note[];
};
export function timeline(piece: Piece, part: Part): Step[] {
  return piece.bars.flatMap((notes, bar) => {
    const groups = new Map<number, Step>();
    for (const note of notes) {
      if (!note.pitches.length || (part !== "Both" && note.hand !== part))
        continue;
      const beat = bar * piece.meter + note.beat;
      const step =
        groups.get(beat) ?? ({ beat, bar, pitches: [], notes: [] } as Step);
      step.pitches.push(...note.pitches);
      step.notes.push(note);
      groups.set(beat, step);
    }
    return [...groups.values()].sort((a, b) => a.beat - b.beat);
  });
}
