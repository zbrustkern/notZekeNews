// Lightweight piano-like monitor for the score and touch keys. The MIDI input is silent.
let context: AudioContext | undefined;
let bus: GainNode;
export function unlock() {
  if (!context) context = new AudioContext();
  if (!bus) {
    bus = context.createGain();
    bus.connect(context.destination);
  }
  if (context.state === "suspended") void context.resume();
  return context;
}
export function silence() {
  if (!context) return;
  const old = bus;
  old.gain.setTargetAtTime(0, context.currentTime, 0.008);
  setTimeout(() => old.disconnect(), 80);
  bus = context.createGain();
  bus.connect(context.destination);
}
export function sound(n: number, length: number, delay = 0, click = false) {
  const ctx = unlock();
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
