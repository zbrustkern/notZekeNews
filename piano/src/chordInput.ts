import { settleMs, type Harmony } from "./lead";
import type { Signal } from "./instrument";

// Only attacks since the latest seek can supply a held common tone. The
// physical key state lives in Signal, separate from sustain CC messages.
export class ChordInput {
  private timer?: ReturnType<typeof setTimeout>;
  private fresh = new Set<number>();
  private eligible = new Set<number>();
  private taps = new Set<number>();
  clear() {
    clearTimeout(this.timer);
    this.fresh.clear();
    this.eligible.clear();
    this.taps.clear();
  }
  touch(note: number) {
    clearTimeout(this.timer);
    this.fresh.clear();
    this.eligible.clear();
    this.taps.add(note);
    return [...this.taps];
  }
  attack(
    note: number,
    signal: Signal,
    c: Harmony,
    settle: (notes: number[], pedal: boolean) => void,
  ) {
    this.taps.clear();
    this.fresh.add(note);
    this.eligible.add(note);
    clearTimeout(this.timer);
    const finish = (grace: boolean) => {
      const notes = new Set(this.fresh);
      for (const keys of signal.held.values()) {
        for (const key of keys) {
          if (!this.eligible.has(key)) continue;
          // Give the previous voice a little longer to lift after an
          // overlapping change. A release by itself never arms a timer.
          if (grace && !notes.has(key) && !c.allowed.includes(key % 12)) {
            this.timer = setTimeout(() => finish(false), settleMs);
            return;
          }
          notes.add(key);
        }
      }
      this.fresh.clear();
      settle([...notes], signal.pedals.size > 0);
    };
    this.timer = setTimeout(() => finish(true), settleMs);
  }
}
