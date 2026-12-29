import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  backup,
  clearTakes,
  decode,
  maxBytes,
  readArchive,
  restore,
  saveTake,
} from "./archive";
import { beginTake, finishTake, legacyKey, summary, type Take } from "./takes";
import { session, start, playNote, accuracy, tick } from "./v1/practice";
import { pieces, timeline } from "./v1/music";

const v1: Take = {
  version: 1,
  piece: "Stillwater",
  part: "Both",
  mode: "In tempo",
  bpm: 120,
  recorded: 12345,
  first: 0,
  events: [{ note: 64, at: 2000, via: "midi" }],
};

describe("archived bfbd85c results", () => {
  it.each([
    ["Stillwater", 1, 0, 68, 0, 1],
    ["Paper Lanterns", 0, 1, 41, null, 0],
    ["Ode to Joy", 1, 0, 38, 0, 3],
    ["Prelude in C", 0, 1, 64, null, 0],
  ] as const)("%s", (piece, hits, extras, misses, meanOffset, accuracy) => {
    expect(summary({ ...v1, piece })).toEqual({
      hits,
      extras,
      misses,
      meanOffset,
      accuracy,
      firstBar: 1,
    });
  });
  it("reconstructs silence and partial starts", () => {
    expect(summary({ ...v1, events: [] })).toMatchObject({
      misses: 69,
      meanOffset: null,
    });
    const first = timeline(pieces[2], "Right").findIndex((s) => s.bar === 7);
    expect(
      summary({
        ...v1,
        piece: "Ode to Joy",
        part: "Right",
        first,
        mode: "Follow",
        events: [62, 60, 60].map((note, at) => ({ note, at, via: "touch" })),
      }),
    ).toMatchObject({ firstBar: 8, hits: 3, accuracy: 100, meanOffset: null });
  });
  const cases: [
    string,
    number,
    Take["part"],
    number[][],
    number[],
    string[],
  ][] = [
    [
      "A",
      0,
      "Right",
      [
        [64, 2200],
        [67, 2500],
        [69, 2750],
      ],
      [2, 1, 1, 50],
      ["missed", "partial", "correct"],
    ],
    [
      "B",
      0,
      "Both",
      [
        [48, 2150],
        [64, 2200],
        [67, 2500],
      ],
      [2, 1, 1, 50],
      ["missed", "partial"],
    ],
    [
      "C1",
      2,
      "Right",
      [
        [64, 2320],
        [64, 2500],
        [65, 3000],
      ],
      [2, 1, 1, 50],
      ["missed", "correct", "partial"],
    ],
    [
      "C2",
      2,
      "Right",
      [
        [64, 2000],
        [64, 2001],
      ],
      [1, 0, 1, 50],
      ["correct"],
    ],
    [
      "D1a",
      0,
      "Right",
      [
        [64, 1850],
        [60, 1900],
      ],
      [1, 0, 0, 100],
      ["correct"],
    ],
    [
      "D1b",
      0,
      "Right",
      [
        [60, 1840],
        [64, 1850],
      ],
      [1, 0, 1, 50],
      ["partial"],
    ],
    ["D2", 0, "Right", [[64, 2185]], [0, 1, 1, 0], ["missed"]],
    [
      "E",
      2,
      "Right",
      [
        [64, 2350],
        [64, 2500],
        [65, 3000],
      ],
      [2, 1, 1, 50],
      ["missed", "correct", "partial"],
    ],
  ];
  it.each(cases)(
    "preserves legacy prefix %s",
    (id, i, part, events, totals, results) => {
      const steps = timeline(pieces[i], part);
      const s = start(session(), steps, 4, 500, 0, false);
      if (id === "D2") tick(s, steps, 500, 2195);
      for (const [pitch, at] of events)
        playNote(s, steps, pitch, 500, Math.max(at, s.clock));
      expect([s.hits, s.misses, s.wrong, accuracy(s)]).toEqual(totals);
      expect(Object.values(s.results)).toEqual(results);
    },
  );
});

function snapshot() {
  const draft = beginTake(
    { piece: "Stillwater", part: "Right", mode: "Follow", bpm: 72, first: 0 },
    { fingers: true, keyboard: false, preview: true },
  );
  draft.events.push(
    { note: 64, at: 0, via: "midi" },
    { note: 67, at: 50, via: "touch" },
  );
  const s = session();
  s.hits = 2;
  return finishTake(draft, s, "hidden");
}
const storage = new Map<string, string>();
beforeEach(() => {
  storage.clear();
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => storage.get(k) ?? null,
    setItem: (k: string, v: string) => storage.set(k, v),
    removeItem: (k: string) => storage.delete(k),
  });
});
afterEach(() => vi.unstubAllGlobals());

it("keeps v1 byte-for-byte across save, simulated rollback, upgrade and import", () => {
  const raw = JSON.stringify([v1, v1]);
  storage.set(legacyKey, raw);
  const t = snapshot();
  expect(saveTake(t)).toBe(true);
  expect(storage.get(legacyKey)).toBe(raw);
  storage.set(legacyKey, JSON.stringify([v1, v1, { ...v1, recorded: 100 }]));
  const exported = backup(readArchive().entries.map((e) => e.take));
  expect(restore(decode(exported), true)).toEqual({ added: 0, skipped: 4 });
  clearTakes();
  expect(restore(decode(exported))).toEqual({ added: 4, skipped: 0 });
  expect(storage.size).toBe(0);
  restore(decode(exported), true);
  expect(restore(decode(exported), true)).toEqual({ added: 0, skipped: 4 });
  expect(readArchive().entries.every((e) => e.imported)).toBe(true);
  expect(readArchive().entries.at(-1)?.take).toEqual(t);
});
it("reads the observed result without using the current evaluator", () => {
  const t = snapshot();
  t.result = { hits: 1, extras: 1, misses: 0, accuracy: 50, meanOffset: null };
  expect(saveTake(t)).toBe(true);
  expect(summary(readArchive().entries[0].take)).toMatchObject({
    accuracy: 50,
    extras: 1,
  });
});
it("preserves previous data on a conflict or quota failure and allows unsaved export", () => {
  const t = snapshot();
  saveTake(t);
  const before = [...storage];
  expect(() => restore([v1, { ...t, bpm: 80 }], true)).toThrow(/conflicting/);
  localStorage.setItem = () => {
    throw Error("quota");
  };
  const failed = snapshot();
  expect(saveTake(failed)).toBe(false);
  expect(() => restore([v1], true)).toThrow(/Storage/);
  expect([...storage]).toEqual(before);
  expect(decode(backup([failed]))).toEqual([failed]);
});
it("never overwrites damaged data and never exports or clears profile credentials", () => {
  storage.set("aria.link.v1", "private");
  storage.set(
    legacyKey,
    JSON.stringify([{ ...v1, piece: "gone" }, { ...v1, first: 999 }, v1]),
  );
  storage.set("aria.takes.v2", "broken");
  expect(readArchive()).toMatchObject({ blocked: true, unavailable: 3 });
  expect(saveTake(snapshot())).toBe(false);
  expect(storage.get("aria.takes.v2")).toBe("broken");
  expect(backup(readArchive().entries.map((e) => e.take))).not.toContain(
    "private",
  );
  clearTakes();
  expect([...storage]).toEqual([["aria.link.v1", "private"]]);
});
it("rejects unsupported schemas, references, unknown fields and invalid times before writes", () => {
  const t = snapshot();
  for (const row of [
    { ...t, scoreRev: 2 },
    { ...t, recorded: -1 },
    { ...t, pieceId: "other" },
    { ...v1, first: -1 },
    { ...t, events: t.events.slice().reverse() },
    { ...t, assistance: { ...t.assistance, key: "private" } },
    { ...v1, events: [{ ...v1.events[0], profile: "private" }] },
    { ...t, result: { ...t.result, accuracy: 55 } },
    { ...t, events: [{ note: 150, at: 2, via: "touch" }] },
  ])
    expect(() =>
      restore(
        decode(
          JSON.stringify({
            format: "aria.history",
            version: 1,
            takes: [v1, row],
          }),
        ),
        true,
      ),
    ).toThrow();
  expect(() => decode(" ".repeat(maxBytes + 1))).toThrow(/16 MB/);
  expect(() => decode('{"version":1,"format":"other","takes":[]}')).toThrow();
  expect(storage.size).toBe(0);
});
