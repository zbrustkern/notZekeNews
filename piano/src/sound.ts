// Lightweight piano-like monitor for the score and touch keys. The MIDI input is silent.
let context: AudioContext | undefined;
let bus: GainNode;
let listener: (() => void) | undefined;
export function watchAudio(onLost: () => void) {
  listener = onLost;
  return () => {
    if (listener === onLost) listener = undefined;
  };
}
export function audibleClock() {
  return context?.state === "running" && Number.isFinite(context.currentTime);
}
export async function unlock() {
  if (!context || context.state === "closed") {
    const next = new AudioContext();
    context = next;
    bus = next.createGain();
    bus.connect(next.destination);
    next.onstatechange = () => {
      if (next === context && !audibleClock()) listener?.();
    };
  }
  const current = context;
  if (!audibleClock()) {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      await Promise.race([
        current.resume(),
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(Error("Audio timeout")), 3000);
        }),
      ]);
      if (!audibleClock()) throw Error("Audio unavailable");
    } catch (error) {
      // A failed WebKit resume can leave this context interrupted forever.
      // Let the next gesture construct a fresh one, even if close() hangs.
      if (current === context && !audibleClock()) {
        context = undefined;
        current.onstatechange = null;
        bus.disconnect();
        void current.close().catch(() => {});
      }
      throw error;
    } finally {
      clearTimeout(timer);
    }
  }
  if (current !== context || !audibleClock()) throw Error("Audio unavailable");
  return current;
}
export function silence() {
  if (!context || context.state === "closed") return;
  const old = bus;
  if (!audibleClock()) old.disconnect();
  else {
    old.gain.setTargetAtTime(0, context.currentTime, 0.008);
    setTimeout(() => old.disconnect(), 80);
  }
  bus = context.createGain();
  bus.connect(context.destination);
}
export function sound(n: number, length: number, delay = 0, click = false) {
  const ctx = context;
  if (!ctx || !audibleClock()) return;
  const t = ctx.currentTime + Math.max(0, delay);
  const f = 440 * 2 ** ((n - 69) / 12);
  const sustain = Math.min(3, length);
  const partials = click ? [0.09] : [0.145, 0.072, 0.031, 0.014, 0.008, 0.004];
  partials.forEach((volume, i) => {
    const o = ctx.createOscillator();
    const gain = ctx.createGain();
    o.frequency.value = f * (i + 1) * (1 + 0.00016 * i * i);
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(volume, t + 0.005);
    gain.gain.exponentialRampToValueAtTime(
      volume * (click ? 0.002 : 0.48),
      t + Math.min(0.12, sustain),
    );
    gain.gain.exponentialRampToValueAtTime(
      0.0001,
      t + sustain + (click ? 0.02 : 0.34) / (1 + i),
    );
    o.connect(gain).connect(bus);
    o.start(t);
    o.stop(t + sustain + 0.4);
  });
}
