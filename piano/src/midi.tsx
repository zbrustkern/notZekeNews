import { useEffect, useRef, useState } from "react";
import { ExternalLink, Copy, Check, PlugZap } from "lucide-react";
import { nameOf } from "./music";
import { midiOn } from "./practice";

export function useMidi(onPlay: (pitch: number, now: number) => void) {
  const [access, setAccess] = useState<MIDIAccess>();
  const [ports, setPorts] = useState<MIDIInput[]>([]);
  const [chosen, select] = useState("");
  const [last, heard] = useState("");
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const handler = useRef(onPlay);
  handler.current = onPlay;
  const input = ports.find((p) => p.id === chosen);
  async function connect() {
    setBusy(true);
    setStatus("");
    try {
      const midi = await navigator.requestMIDIAccess();
      setAccess(midi);
      update(midi);
    } catch {
      setStatus(
        "MIDI access failed. Check the browser’s MIDI permission, reconnect the cable and try again.",
      );
    } finally {
      setBusy(false);
    }
  }
  function update(midi: MIDIAccess) {
    const list = Array.from(midi.inputs.values()).filter(
      (p) => p.state !== "disconnected",
    );
    setPorts(list);
    select(
      (prev) =>
        list.find((p) => p.id === prev)?.id ??
        list.find(
          (p) => !/virtual|midiweb in|network session/i.test(p.name || ""),
        )?.id ??
        list[0]?.id ??
        "",
    );
  }
  useEffect(() => {
    if (!access) return;
    access.onstatechange = () => update(access);
    return () => {
      access.onstatechange = null;
    };
  }, [access]);
  useEffect(() => {
    heard("");
    if (!input) return;
    input.onmidimessage = (e) => {
      const pitch = midiOn(e.data);
      if (pitch === undefined) return;
      heard(nameOf(pitch));
      const now = performance.now();
      handler.current(
        pitch,
        e.timeStamp > 0 && Math.abs(e.timeStamp - now) < 300
          ? e.timeStamp
          : now,
      );
    };
    return () => {
      input.onmidimessage = null;
    };
  }, [input]);
  return { input, chosen, select, ports, last, busy, status, connect, access };
}

export function MidiSetup({
  midi,
  close,
}: {
  midi: ReturnType<typeof useMidi>;
  close: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const [shortcut, setShortcut] = useState(false);
  const supported = typeof navigator.requestMIDIAccess === "function";
  const url = location.href;
  const launch =
    "midiweb://open-url?url=" + encodeURIComponent(url) + "&fullscreen=1";
  return (
    <>
      <p>
        Connect your piano’s USB TO HOST port to the iPad with a data cable.
        Turn the piano on and leave its own sound enabled.
      </p>
      {supported ? (
        <div className="port">
          {midi.ports.length > 0 ? (
            <>
              <label>
                Piano input
                <select
                  value={midi.chosen}
                  onChange={(e) => midi.select(e.target.value)}
                >
                  {midi.ports.map((p, i) => (
                    <option key={p.id} value={p.id}>
                      {p.name || "Input " + (i + 1)}
                    </option>
                  ))}
                </select>
              </label>
              <p role="status" className="signal">
                {midi.last
                  ? "✓ Received " + midi.last
                  : "Press a key to check the connection."}
              </p>
              <button className="primary" onClick={close}>
                Back to practice
              </button>
            </>
          ) : (
            <>
              {midi.access && (
                <p>
                  No input detected. Check power and the USB cable, then try
                  again.
                </p>
              )}
              <button
                className="primary"
                onClick={midi.connect}
                disabled={midi.busy}
              >
                <PlugZap size={18} />
                {midi.busy
                  ? "Requesting access…"
                  : midi.access
                    ? "Rescan inputs"
                    : "Allow MIDI access"}
              </button>
            </>
          )}
          {midi.status && <p role="alert">{midi.status}</p>}
        </div>
      ) : (
        <>
          <h3>Use MIDIWeb on iPad</h3>
          <p>
            This browser doesn’t offer Web MIDI. Install{" "}
            <a
              href="https://apps.apple.com/us/app/midiweb-browser/id6757226617"
              target="_blank"
              rel="noreferrer"
            >
              MIDIWeb Browser
            </a>{" "}
            on iPadOS 17.6 or later, then open this score there. On a computer,
            try Chrome or Edge over HTTPS.
          </p>
          <a className="primary" href={launch}>
            <ExternalLink size={16} />
            Open in MIDIWeb
          </a>
        </>
      )}
      <details>
        <summary>Make an iPad Home Screen shortcut</summary>
        <p>
          Copy the launch link. In Shortcuts, create a shortcut with a URL
          action, paste the link and add Open URLs. Name it Aria and choose Add
          to Home Screen.
        </p>
        <input
          aria-label="Launch link"
          readOnly
          value={launch}
          onClick={(e) => e.currentTarget.select()}
        />
        <button
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(launch);
              setShortcut(true);
            } catch {
              document
                .querySelector<HTMLInputElement>("details input")
                ?.select();
            }
          }}
        >
          <Copy size={16} />
          {shortcut ? "Copied" : "Copy launch link"}
        </button>
      </details>
      <div className="copy">
        <input
          readOnly
          value={url}
          aria-label="Practice URL"
          onClick={(e) => e.currentTarget.select()}
        />
        <button
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(url);
              setCopied(true);
            } catch {
              document.querySelector<HTMLInputElement>(".copy input")?.select();
            }
          }}
        >
          {copied ? <Check size={16} /> : <Copy size={16} />}
          {copied ? "Copied" : "Copy link"}
        </button>
      </div>
      <p className="fine">
        In MIDIWeb, bookmark this page and choose “Open Site as App” for full
        screen. The on-screen keys work without MIDI.
      </p>
    </>
  );
}
