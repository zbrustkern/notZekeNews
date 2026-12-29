import { afterEach, expect, it, vi } from "vitest";
import {
  Instrument,
  preferredInput,
  Signal,
  type MidiEvent,
} from "./instrument";
import { beginTake, finishTake, recordMidi, validate, summary } from "./takes";
import { session } from "./practice";
import { backup, decode } from "./archive";

const port = (id: string, name = "Stage piano") =>
  ({ id, name, manufacturer: "Test", state: "connected" }) as MIDIInput;
function event(status: number, key = 64, value = 100, at = 0): MidiEvent {
  return { status, key, value, deviceMs: at || null, receivedMs: at };
}
function send(p: MIDIInput, status = 144, n = 60, v = 80) {
  p.onmidimessage?.({
    data: new Uint8Array([status, n, v]),
    timeStamp: performance.now(),
  } as MIDIMessageEvent);
}
function setup(...ports: MIDIInput[]) {
  const inputs = new Map(ports.map((p) => [p.id, p]));
  const access = { inputs, onstatechange: null } as unknown as MIDIAccess;
  vi.stubGlobal("navigator", {
    requestMIDIAccess: vi.fn().mockResolvedValue(access),
  });
  const interrupt = vi.fn(),
    message = vi.fn();
  const midi = new Instrument(() => {}, interrupt, message);
  return {
    midi,
    inputs,
    interrupt,
    message,
    change: () => access.onstatechange?.({} as MIDIConnectionEvent),
  };
}
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it("only chooses unambiguous physical matches or an explicitly chosen virtual ID", () => {
  const a = port("a"),
    b = port("b"),
    v = port("v", "MIDIWeb In");
  expect(preferredInput([v])).toBeUndefined();
  expect(preferredInput([v, a])).toBe(a);
  expect(preferredInput([v, a, b])).toBeUndefined();
  expect(preferredInput([v, a, b], b)).toBe(b);
  expect(preferredInput([a, b], port("old"))).toBeUndefined();
  expect(preferredInput([v], v)).toBe(v);
  expect(preferredInput([v], a)).toBeUndefined();
  expect(preferredInput([port("z", "Other")], a)).toBeUndefined();
});
it("handles a missing open(), disconnection, a virtual fallback and changed physical ID", async () => {
  const piano = port("a"),
    virtual = port("v", "Virtual MIDI");
  const { midi, inputs, interrupt, message, change } = setup(piano, virtual);
  await midi.connect();
  expect(midi.phase).toBe("testing");
  send(piano);
  expect(midi.phase).toBe("verified");
  expect(message).not.toHaveBeenCalled();
  const stale = piano.onmidimessage!;
  send(piano, 144, 61);
  inputs.delete("a");
  change();
  change();
  expect(midi.input).toBeUndefined();
  expect(midi.signal.held.size).toBe(0);
  expect(interrupt).toHaveBeenCalledExactlyOnceWith("disconnect");
  const next = port("b");
  inputs.set("b", next);
  change();
  expect(midi.input).toBe(next);
  expect(midi.phase).toBe("testing");
  stale.call(piano, {
    data: new Uint8Array([144, 61, 80]),
  } as MIDIMessageEvent);
  send(next);
  expect(message).toHaveBeenCalledTimes(1);
  send(next, 144, 61);
  expect(message).toHaveBeenCalledTimes(2);
  midi.dispose();
});
it("cancels stale opens and ignores late events from a superseded input", async () => {
  const a = port("a"),
    b = port("b", "Virtual");
  let resolve!: (p: MIDIInput) => void;
  a.open = () =>
    new Promise((r) => {
      resolve = r;
    });
  const { midi } = setup(a, b);
  await midi.connect();
  expect(midi.phase).toBe("opening");
  midi.select("b");
  resolve(a);
  await Promise.resolve();
  expect(a.onmidimessage).toBeNull();
  expect(midi.input).toBe(b);
  midi.dispose();
});
it("allows retry after permission denial, rejected open and a hung open", async () => {
  vi.useFakeTimers();
  const p = port("p");
  p.open = vi
    .fn()
    .mockRejectedValueOnce(Error("closed"))
    .mockImplementationOnce(() => new Promise(() => {}))
    .mockResolvedValue(p);
  const { midi } = setup(p);
  vi.mocked(navigator.requestMIDIAccess).mockRejectedValueOnce(Error("denied"));
  await midi.connect();
  expect(midi.status).toContain("permission");
  await midi.connect();
  await vi.advanceTimersByTimeAsync(0);
  expect(midi.phase).toBe("error");
  await midi.connect();
  await vi.advanceTimersByTimeAsync(4001);
  expect(midi.phase).toBe("error");
  await midi.connect();
  expect(midi.phase).toBe("testing");
  midi.dispose();
});
it("preserves repeated attacks and filters both edges of a layer only when selected", () => {
  const s = new Signal();
  expect(s.receive(event(144), 1)).toBe(true);
  expect(s.receive(event(145, 64, 90, 1), 1)).toBe(false);
  expect([s.on, s.accepted, s.filtered]).toEqual([2, 1, 1]);
  expect(s.receive(event(144, 64, 90, 2), 1)).toBe(true);
  s.receive(event(129), 1);
  expect(s.held.get(1)?.has(64)).toBe(true);
  s.receive(event(144, 64, 0), 1);
  expect(s.zero).toBe(1);
  expect(s.held.size).toBe(0);
});
it("keeps split channels and sustain separate, suggesting layers without changing policy", () => {
  const s = new Signal();
  for (let i = 0; i < 3; i++) {
    s.receive(event(144, 60 + i, 80, 100 * i), 0);
    s.receive(event(145, 60 + i, 70, 100 * i + 1), 0);
  }
  expect(s.suggestedChannel).toBe(1);
  expect(s.accepted).toBe(6);
  s.receive(event(177, 64, 127), 0);
  s.receive(event(129, 60), 0);
  expect(s.pedals.has(2)).toBe(true);
  expect(s.held.get(1)?.has(60)).toBe(true);
  expect(s.held.get(2)?.has(60)).toBe(false);
  s.clearKeys();
  expect(s.held.size + s.pedals.size).toBe(0);
});
it("keeps interrupted reports and raw times in portable backups with no synthetic misses", () => {
  const t = beginTake(
    { piece: "Stillwater", mode: "In tempo", part: "Right", first: 0, bpm: 72 },
    { fingers: true, keyboard: true, preview: false },
  );
  t.rawMidi = {
    channel: 1,
    messages: [],
    interruption: { reason: "disconnect", at: 80, measure: 1 },
    truncated: false,
  };
  recordMidi(t.rawMidi, event(144, 64, 80, 45));
  recordMidi(t.rawMidi, event(145, 64, 80, 46));
  const row = finishTake(t, session(), "interrupted");
  expect(decode(backup([row]))).toEqual([row]);
  expect(summary(row).misses).toBe(0);
  expect(() => validate({ ...row, rawMidi: null })).toThrow();
  expect(() =>
    validate({ ...row, rawMidi: { ...t.rawMidi, token: "not allowed" } }),
  ).toThrow();
  expect(() =>
    validate({ ...row, rawMidi: { ...t.rawMidi, messages: [event(176, 3)] } }),
  ).toThrow();
  expect(() =>
    validate({
      ...row,
      rawMidi: {
        ...t.rawMidi,
        messages: t.rawMidi!.messages.slice().reverse(),
      },
    }),
  ).toThrow();
});

it("rechecks a silent disappearance, ignores a changed virtual port and releases old handlers", async () => {
  const p = port("a"),
    virtual = port("b", "MIDIWeb In");
  const { midi, inputs, interrupt } = setup(p, virtual);
  await midi.connect();
  send(p);
  inputs.delete("a");
  expect(midi.available()).toBe(false);
  expect(p.onmidimessage).toBeNull();
  expect(midi.input).toBeUndefined();
  expect(interrupt).toHaveBeenCalledExactlyOnceWith("disconnect");
  midi.useTouch();
  expect(midi.required).toBe(false);
  expect(midi.access).toBeUndefined();
});
it("requires a real test key on a pending bridge and detects a subsequent loss of open", async () => {
  const p = Object.assign(port("a"), { connection: "pending" });
  p.open = vi.fn().mockResolvedValue(p);
  const { midi, message } = setup(p);
  await midi.connect();
  expect(midi.phase).toBe("testing");
  expect(midi.available()).toBe(false);
  send(p);
  midi.refresh();
  expect(message).not.toHaveBeenCalled();
  expect(midi.available()).toBe(true);
  Object.assign(p, { connection: "open" });
  expect(midi.available()).toBe(true);
  Object.assign(p, { connection: "pending" });
  expect(midi.available()).toBe(false);
  midi.dispose();
});
