import { nameOf, type Step } from "./music";

export type Mode = "Follow" | "In tempo";
export type Status = "ready" | "listening" | "running" | "done";
export function midiOn(data: Uint8Array | null) {
  if (!data || data.length < 3 || (data[0] & 240) !== 144 || !data[2]) return;
  return data[1];
}
export function session(index = 0) {
  return {
    index,
    status: "ready" as Status,
    start: 0,
    clock: 0,
    downbeat: 0,
    from: index,
    matched: [] as number[],
    wrong: 0,
    hits: 0,
    misses: 0,
    deviations: [] as number[],
    message: "",
    error: false,
    beat: 0,
    results: {} as Record<number, "correct" | "missed" | "partial">,
    flawed: false,
  };
}
export type Session = ReturnType<typeof session>;
export function start(
  s: Session,
  steps: Step[],
  meter: number,
  ms: number,
  now: number,
  listen: boolean,
) {
  const count = listen ? 0 : meter;
  const first = steps[s.index];
  const downbeat =
    steps[s.index - 1]?.bar === first.bar ? first.beat : first.bar * meter;
  return {
    ...session(s.index),
    downbeat,
    status: (listen ? "listening" : "running") as Status,
    start: now + (count - downbeat) * ms,
    beat: -count,
  };
}
function advance(s: Session, steps: Step[]) {
  const missing = steps[s.index].pitches.length - s.matched.length;
  s.results[s.index] = missing ? "missed" : s.flawed ? "partial" : "correct";
  if (missing) {
    s.misses += missing;
    s.message =
      "Missed " +
      steps[s.index].pitches
        .filter((n) => !s.matched.includes(n))
        .map(nameOf)
        .join(" + ");
    s.error = true;
  }
  s.flawed = false;
  s.matched = [];
  if (s.index === steps.length - 1) s.status = "done";
  else s.index++;
}
export function windowMs(steps: Step[], i: number, ms: number) {
  const gap = Math.min(
    (steps[i + 1]?.beat ?? Infinity) - steps[i].beat,
    steps[i].beat - (steps[i - 1]?.beat ?? -Infinity),
  );
  return Math.min(190, ms * gap * 0.46);
}
// All timing stays on the browser's monotonic clock. Advance even through silent beats.
export function tick(s: Session, steps: Step[], ms: number, now: number) {
  s.clock = now;
  const elapsed = now - s.start;
  s.beat = Math.floor(elapsed / ms - s.downbeat);
  if (s.status === "listening") {
    while (
      s.index < steps.length - 1 &&
      elapsed >= steps[s.index + 1].beat * ms
    )
      s.index++;
    return;
  }
  while (
    s.status === "running" &&
    elapsed > steps[s.index].beat * ms + windowMs(steps, s.index, ms)
  )
    advance(s, steps);
}
export function playNote(
  s: Session,
  steps: Step[],
  pitch: number,
  ms: number,
  now: number,
) {
  if (s.status === "running") tick(s, steps, ms, now);
  if (s.status !== "ready" && s.status !== "running") return;
  const target = steps[s.index];
  const deviation = now - s.start - target.beat * ms;
  const timed = s.status === "running";
  if (timed && deviation < -windowMs(steps, s.index, ms)) {
    if (s.beat < 0) return;
    s.wrong++;
    s.flawed = s.error = true;
    s.message = nameOf(pitch) + " · Too early";
    return;
  }
  if (!target.pitches.includes(pitch) || s.matched.includes(pitch)) {
    s.wrong++;
    s.flawed = s.error = true;
    s.message = nameOf(pitch) + " · Try again";
    return;
  }
  s.matched.push(pitch);
  s.hits++;
  if (timed) s.deviations.push(Math.abs(deviation));
  s.error = false;
  const timing =
    Math.abs(deviation) < 55
      ? "On time"
      : Math.round(Math.abs(deviation)) +
        " ms " +
        (deviation < 0 ? "early" : "late");
  s.message = nameOf(pitch) + " · " + (timed ? timing : "Correct");
  if (target.pitches.length === s.matched.length) advance(s, steps);
}
export function accuracy(s: Session) {
  const total = s.hits + s.misses + s.wrong;
  return total ? Math.round((100 * s.hits) / total) : null;
}
