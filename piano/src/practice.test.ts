import { describe, it, expect } from "vitest";
import { pieces, timeline, type Part } from "./music";
import {
  session,
  playNote,
  start,
  tick,
  midiOn,
  accuracy,
  windowMs,
} from "./practice";
import { replay, report, type Take } from "./takes";

for (const piece of pieces)
  describe(piece.title, () => {
    it("contains complete bars, legal fingers and playable keys", () => {
      for (const notes of piece.bars) {
        for (const hand of ["Left", "Right"]) {
          let duration = 0;
          for (const n of notes.filter((n) => n.hand === hand)) {
            expect(n.beat).toEqual(duration);
            expect(n.length).toBeGreaterThan(0);
            if (n.finger) expect(n.finger).toBeOneOf([1, 2, 3, 4, 5]);
            for (const pitch of n.pitches)
              expect(pitch >= 36 && pitch <= 79).toBe(true);
            duration += n.length;
          }
          expect(duration).toEqual(piece.meter);
        }
      }
    });
    for (const part of ["Left", "Right", "Both"] as Part[])
      it(part + " grades a full performance and replays identically", () => {
        const steps = timeline(piece, part);
        const ms = 500;
        const s = start(session(), steps, piece.meter, ms, 0, false);
        const take: Take = {
          version: 1,
          piece: piece.title,
          part,
          mode: "In tempo",
          first: 0,
          bpm: 120,
          events: [],
          recorded: 0,
        };
        for (const [i, step] of steps.entries()) {
          const when = (piece.meter + step.beat) * ms;
          tick(s, steps, ms, when - 80);
          expect(s.index).toEqual(i);
          for (const [k, note] of [...step.pitches].reverse().entries()) {
            const at = when + 20 * k;
            take.events.push({ note, at, via: "midi" });
            playNote(s, steps, note, ms, at);
          }
        }
        expect(s.status).toEqual("done");
        expect(accuracy(s)).toEqual(100);
        const copy = replay(JSON.parse(JSON.stringify(take)), piece);
        expect(report(copy)).toEqual(report(s));
        expect(copy.results).toEqual(s.results);
      });
  });

it("ignores note-offs, controller messages and velocity zero across channels", () => {
  for (const data of [
    [128, 60, 90],
    [144, 60, 0],
    [176, 64, 127],
    [240],
    [144, 60],
  ])
    expect(midiOn(new Uint8Array(data))).toBeUndefined();
  expect(midiOn(new Uint8Array([159, 60, 127]))).toEqual(60);
});

it("waits for a chord, counts repeats and extras and preserves the next onset", () => {
  const steps = timeline(pieces[0], "Both");
  expect(steps[0].pitches).toEqual([64, 48]);
  const s = session();
  for (const n of [48, 48, 63]) playNote(s, steps, n, 500, 0);
  expect(s.index).toEqual(0);
  expect(s.wrong).toEqual(2);
  playNote(s, steps, 64, 500, 9999);
  expect(steps[s.index].pitches).toEqual([67]);
  expect(accuracy(s)).toEqual(50);
});
it("handles count-in, partial chord, missed beats, and late notes deterministically", () => {
  const steps = timeline(pieces[0], "Both");
  const s = start(session(), steps, 4, 500, 0, false);
  const take: Take = {
    version: 1,
    piece: pieces[0].title,
    part: "Both",
    mode: "In tempo",
    first: 0,
    bpm: 120,
    events: [],
    recorded: 0,
  };
  for (const [note, at] of [
    [48, 10],
    [64, 1980],
    [66, 2420],
    [67, 2570],
    [69, 2820],
  ]) {
    tick(s, steps, 500, at - 5);
    take.events.push({ note, at, via: "touch" });
    playNote(s, steps, note, 500, at);
  }
  expect(s.misses).toBe(1);
  expect(s.wrong).toBe(1);
  expect(s.deviations).toEqual([20, 70, 70]);
  expect(windowMs(steps, 1, 500)).toEqual(115);
  tick(s, steps, 500, 60000);
  expect(report(s)).toEqual(report(replay(take, pieces[0])));
});
it("replays a Follow take begun on the last measure", () => {
  const piece = pieces[2],
    steps = timeline(piece, "Right");
  const first = steps.findIndex((x) => x.bar === 7);
  const s = replay(
    {
      version: 1,
      first,
      part: "Right",
      piece: piece.title,
      bpm: 60,
      mode: "Follow",
      recorded: 0,
      events: [62, 60, 60].map((note, i) => ({
        note,
        at: i * 12000,
        via: "midi",
      })),
    },
    piece,
  );
  expect(s.status).toEqual("done");
  expect(report(s)).toEqual({
    hits: 3,
    misses: 0,
    extras: 0,
    meanOffset: null,
  });
});
