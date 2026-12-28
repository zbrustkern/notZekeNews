import { timeline, type Piece, type Part } from "./music";
import {
  playNote,
  session,
  start,
  tick,
  type Mode,
  type Session,
} from "./practice";

export type Strike = { note: number; at: number; via: "midi" | "touch" };
export type Take = {
  version: 1;
  piece: string;
  part: Part;
  mode: Mode;
  bpm: number;
  first: number;
  recorded: number;
  events: Strike[];
};
export function report(s: Session) {
  const count = s.deviations.length;
  return {
    hits: s.hits,
    extras: s.wrong,
    misses: s.misses,
    meanOffset: count
      ? Math.round(s.deviations.reduce((a, b) => a + b, 0) / count)
      : null,
  };
}
export function replay(take: Take, piece: Piece) {
  const steps = timeline(piece, take.part);
  const ms = 60000 / take.bpm;
  let s = session(take.first);
  if (take.mode === "In tempo") s = start(s, steps, piece.meter, ms, 0, false);
  for (const event of take.events) playNote(s, steps, event.note, ms, event.at);
  tick(
    s,
    steps,
    ms,
    piece.bars.length * piece.meter * ms + piece.meter * ms + 500,
  );
  return s;
}

const key = "aria.takes.v1";
export function readTakes(): Take[] {
  try {
    return JSON.parse(localStorage.getItem(key) || "[]");
  } catch {
    return [];
  }
}
export function saveTake(take: Take) {
  try {
    localStorage.setItem(
      key,
      JSON.stringify([take, ...readTakes()].slice(0, 20)),
    );
    return true;
  } catch {
    return false;
  }
}
export function clearTakes() {
  localStorage.removeItem(key);
}
