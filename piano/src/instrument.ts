export type PortIdentity = {
  id: string;
  name?: string | null;
  manufacturer?: string | null;
};
const virtual = (p: PortIdentity) =>
  /virtual|midiweb in|network session|iac driver|through port/i.test(
    p.name || "",
  );

export function preferredInput<T extends PortIdentity>(
  ports: T[],
  previous?: PortIdentity,
) {
  const physical = ports.filter((p) => !virtual(p));
  if (!previous) return physical.length === 1 ? physical[0] : undefined;
  const exact = ports.find(
    (p) => p.id === previous.id && (!virtual(p) || virtual(previous)),
  );
  if (exact) return exact;
  if (!previous.name || virtual(previous)) return;
  const candidates = physical.filter(
    (p) =>
      p.name === previous.name &&
      (p.manufacturer || "") === (previous.manufacturer || ""),
  );
  return candidates.length === 1 ? candidates[0] : undefined;
}

export type MidiEvent = {
  status: number;
  key: number;
  value: number;
  deviceMs: number | null;
  receivedMs: number;
};

export const interruptionText = {
  disconnect: "Piano disconnected",
  input: "Input changed",
  hidden: "App left the screen",
  blur: "Practice lost focus",
  audio: "Audio interrupted",
  clock: "Timing interrupted",
};
export type Interruption = keyof typeof interruptionText;

export class Signal {
  // One tracker per selected input. Channels are one-based and 0 means all.
  held = new Map<number, Set<number>>();
  pedals = new Set<number>();
  on = 0;
  off = 0;
  zero = 0;
  sustain = 0;
  filtered = 0;
  accepted = 0;
  last?: MidiEvent;
  lastAttack?: MidiEvent;
  layerPairs = new Map<string, number>();
  suggestedChannel = 0;
  clearKeys() {
    this.held.clear();
    this.pedals.clear();
    this.lastAttack = undefined;
  }
  receive(event: MidiEvent, selected: number) {
    const { status, key, value, receivedMs } = event;
    const channel = (status & 15) + 1;
    const kind = status & 240;
    const attack = kind === 144 && value !== 0;
    this.last = event;
    if (attack) {
      this.on++;
      const prior = this.lastAttack;
      if (
        prior &&
        prior.key === key &&
        prior.status !== status &&
        receivedMs - prior.receivedMs <= 15
      ) {
        const other = (prior.status & 15) + 1;
        const first = Math.min(channel, other);
        const pair = first + "-" + Math.max(other, channel);
        const count = (this.layerPairs.get(pair) || 0) + 1;
        this.layerPairs.set(pair, count);
        if (count >= 3) this.suggestedChannel = first;
      }
      this.lastAttack = event;
    } else if (kind === 176) this.sustain++;
    else if (kind === 144) this.zero++;
    else this.off++;
    if (selected && selected !== channel) {
      this.filtered++;
      return false;
    }
    if (kind === 176) {
      if (value >= 64) this.pedals.add(channel);
      else this.pedals.delete(channel);
    } else if (attack) {
      this.accepted++;
      if (!this.held.has(channel)) this.held.set(channel, new Set());
      this.held.get(channel)!.add(key);
    } else {
      const keys = this.held.get(channel);
      keys?.delete(key);
      if (!keys?.size) this.held.delete(channel);
    }
    return attack;
  }
}

const preference = "aria.instrument.v1";
function remembered(): PortIdentity | undefined {
  try {
    const p = JSON.parse(localStorage.getItem(preference) || "null");
    if (p && typeof p.id === "string") return p;
  } catch {
    /* Selection also works without storage. */
  }
}

type Phase = "disconnected" | "opening" | "testing" | "verified" | "error";
export class Instrument {
  access?: MIDIAccess;
  ports: MIDIInput[] = [];
  input?: MIDIInput;
  private preferred = remembered();
  private reportedOpen = false;
  private attempt = 0;
  private request = 0;
  private timeout?: ReturnType<typeof setTimeout>;
  phase: Phase = "disconnected";
  channel = 0;
  signal = new Signal();
  status = "";
  last?: number;
  busy = false;
  // Explicit touch-only operation remains possible with no verified port.
  required = false;
  constructor(
    private changed: () => void,
    private interrupt: (reason: Interruption) => void,
    private message: (event: MidiEvent, play: boolean) => void,
  ) {}

  async connect() {
    if (this.busy) return;
    this.busy = true;
    this.status = "";
    const request = ++this.request;
    this.changed();
    try {
      const access = await navigator.requestMIDIAccess();
      if (request !== this.request) return;
      if (this.access) this.access.onstatechange = null;
      this.access = access;
      access.onstatechange = () => this.refresh();
      this.refresh(true);
    } catch {
      if (request === this.request)
        this.status =
          "MIDI access failed. Check permission and the cable, then try again.";
    } finally {
      if (request === this.request) {
        this.busy = false;
        this.changed();
      }
    }
  }

  refresh(retry = false) {
    if (!this.access) return;
    this.ports = Array.from(this.access.inputs.values()).filter(
      (p) => p.state !== "disconnected",
    );
    const current = this.input;
    if (current && this.ports.includes(current) && !retry) {
      if (current.connection === "open") this.reportedOpen = true;
      if (
        !this.reportedOpen ||
        this.phase === "opening" ||
        this.phase === "error" ||
        !current.connection ||
        current.connection === "open"
      )
        return this.changed();
    }
    const next = preferredInput(this.ports, this.preferred);
    if (!current && !next && !retry) return this.changed();
    this.attach(
      next,
      current && (!this.ports.includes(current) || !retry)
        ? "disconnect"
        : "input",
    );
  }

  private detach() {
    this.attempt++;
    clearTimeout(this.timeout);
    if (this.input) this.input.onmidimessage = null;
    this.reportedOpen = false;
    this.input = undefined;
    this.phase = "disconnected";
    this.signal.clearKeys();
    this.last = undefined;
  }

  private attach(port: MIDIInput | undefined, reason: Interruption) {
    const previous = this.input;
    this.detach();
    if (previous) this.interrupt(reason);
    this.status = "";
    if (!port) {
      if (previous)
        this.status =
          "Piano disconnected. Reconnect it or choose another input.";
      this.changed();
      return;
    }
    this.input = port;
    this.preferred = {
      id: port.id,
      name: port.name,
      manufacturer: port.manufacturer,
    };
    this.phase = "opening";
    this.signal = new Signal();
    const generation = this.attempt;
    this.changed();
    const failed = () => {
      if (generation !== this.attempt) return;
      clearTimeout(this.timeout);
      this.attempt++;
      port.onmidimessage = null;
      this.phase = "error";
      this.status = "Piano input did not open. Check the cable and rescan.";
      this.changed();
    };
    const opened = () => {
      if (generation !== this.attempt) return;
      if (port.state === "disconnected") return this.refresh();
      // Bridges may deliver events without ever reporting "open".
      // Require a physical key and still detect a subsequent loss of open.
      this.reportedOpen = port.connection === "open";
      clearTimeout(this.timeout);
      this.phase = "testing";
      port.onmidimessage = (e) => {
        if (generation !== this.attempt || !e.data || e.data.length < 3) return;
        if (port.state === "disconnected") return this.refresh();
        const [status, key, value] = e.data;
        const kind = status & 240;
        if (
          key > 127 ||
          value > 127 ||
          (kind !== 128 && kind !== 144 && !(kind === 176 && key === 64))
        )
          return;
        const event = {
          status,
          key,
          value,
          deviceMs:
            Number.isFinite(e.timeStamp) && e.timeStamp > 0
              ? e.timeStamp
              : null,
          receivedMs: performance.now(),
        };
        const attack = this.signal.receive(event, this.channel);
        const verifying = this.phase === "testing";
        if (attack) {
          this.last = key;
          this.phase = "verified";
          this.required = true;
          if (verifying) {
            try {
              localStorage.setItem(preference, JSON.stringify(this.preferred));
            } catch {
              /* in-memory only */
            }
          }
        }
        if (!verifying) this.message(event, attack);
        this.changed();
      };
      this.changed();
    };
    this.timeout = setTimeout(failed, 4000);
    try {
      if (typeof port.open === "function")
        Promise.resolve(port.open()).then(opened).catch(failed);
      else opened();
    } catch {
      failed();
    }
  }
  select(id: string) {
    this.attach(
      this.ports.find((p) => p.id === id),
      "input",
    );
  }
  setChannel(channel: number) {
    if (this.channel === channel) return;
    this.interrupt("input");
    this.channel = channel;
    this.signal = new Signal();
    this.recheck();
  }
  recheck() {
    this.signal.clearKeys();
    if (this.phase === "verified") {
      this.phase = "testing";
      this.last = undefined;
    }
    this.changed();
  }
  resetCounts() {
    this.signal = new Signal();
    this.changed();
  }
  available() {
    const p = this.input;
    if (p?.connection === "open") this.reportedOpen = true;
    if (
      p &&
      (p.state === "disconnected" ||
        this.access?.inputs.get(p.id) !== p ||
        (this.phase === "verified" &&
          this.reportedOpen &&
          p.connection &&
          p.connection !== "open"))
    )
      this.refresh();
    return this.phase === "verified";
  }
  useTouch() {
    this.interrupt("input");
    this.dispose();
    this.required = false;
    this.status = "";
    this.busy = false;
    this.channel = 0;
    this.signal = new Signal();
    this.changed();
  }
  dispose() {
    this.request++;
    if (this.access) this.access.onstatechange = null;
    this.access = undefined;
    this.ports = [];
    this.detach();
  }
}
