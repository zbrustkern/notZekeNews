import { useEffect, useRef, useState } from "react";
import { ExternalLink, Copy, Check, PlugZap } from "lucide-react";
import { nameOf } from "./music";
import { Instrument, type Interruption, type MidiEvent } from "./instrument";

export function useMidi(
  onInterrupt: (reason: Interruption) => void,
  onMessage: (event: MidiEvent, play: boolean) => void,
) {
  const [, update] = useState(0);
  const handlers = useRef({ onInterrupt, onMessage });
  handlers.current = { onInterrupt, onMessage };
  const [midi] = useState(
    () =>
      new Instrument(
        () => update((i) => i + 1),
        (reason) => handlers.current.onInterrupt(reason),
        (event, play) => handlers.current.onMessage(event, play),
      ),
  );
  useEffect(() => () => midi.dispose(), [midi]);
  return midi;
}

function Diagnostics({ midi }: { midi: Instrument }) {
  const s = midi.signal;
  const last = s.last;
  const notes = Array.from(
    s.held,
    ([channel, keys]) =>
      "Ch " + channel + " · " + Array.from(keys, nameOf).join(" "),
  );
  return (
    <details className="diagnostics">
      <summary>Input diagnostics</summary>
      <div className="counts">
        <div>
          <b>{s.on}</b>Note-ons
        </div>
        <div>
          <b>{s.accepted}</b>Accepted
        </div>
        <div>
          <b>{s.filtered}</b>Filtered
        </div>
        <div>
          <b>{s.off}</b>Note-offs
        </div>
        <div>
          <b>{s.zero}</b>Zero velocity
        </div>
        <div>
          <b>{s.sustain}</b>Pedal events
        </div>
      </div>
      <p className="fine">
        Port · {midi.input?.connection || "Unreported"}
        <br />
        Held keys · {notes.join(", ") || "None"}
        <br />
        Sustain ·{" "}
        {s.pedals.size ? "Down on " + Array.from(s.pedals).join(", ") : "Up"}
      </p>
      {last && (
        <p className="fine">
          Last message · Ch {(last.status & 15) + 1} · {last.status} /{" "}
          {last.key} / {last.value}
          <br />
          Device ·{" "}
          {last.deviceMs === null
            ? "Unavailable"
            : last.deviceMs.toFixed(1) + " ms"}{" "}
          · Received · {last.receivedMs.toFixed(1)} ms
        </p>
      )}
      <button onClick={() => midi.resetCounts()}>Reset counters</button>
      <p className="fine">
        Release keys and pedal before resetting. Play 20 single notes, 30
        repeats and ten four-note chords for 90 attacks. Setup notes stay out of
        your grade.
      </p>
    </details>
  );
}

export function PortPanel({
  midi,
  close,
}: {
  midi: Instrument;
  close?: () => void;
}) {
  return (
    <div className="port">
      {midi.ports.length > 0 ? (
        <>
          <label>
            Piano input
            <select
              value={midi.input?.id || ""}
              onChange={(e) => midi.select(e.target.value)}
            >
              <option disabled value="">
                Choose an input
              </option>
              {midi.ports.map((p, i) => (
                <option key={p.id} value={p.id}>
                  {p.name || "Input"}
                  {midi.ports.filter((q) => q.name === p.name).length > 1
                    ? " · " + (i + 1)
                    : ""}
                </option>
              ))}
            </select>
          </label>
          {midi.input && (
            <label>
              MIDI channel
              <select
                value={midi.channel}
                onChange={(e) => midi.setChannel(Number(e.target.value))}
              >
                <option value="0">All channels</option>
                {Array.from({ length: 16 }, (_, i) => (
                  <option key={i} value={i + 1}>
                    Channel {i + 1}
                  </option>
                ))}
              </select>
            </label>
          )}
          <p role="status" className="signal">
            {midi.phase === "opening"
              ? "Opening input…"
              : midi.last !== undefined
                ? "✓ Received " + nameOf(midi.last)
                : midi.phase === "testing"
                  ? "Press a key to check the connection."
                  : !midi.input
                    ? "Choose your piano above."
                    : ""}
          </p>
          {midi.channel === 0 && !!midi.signal.suggestedChannel && (
            <p>
              Repeated notes arrived on two channels together. If your piano is
              layered, try channel {midi.signal.suggestedChannel}.
            </p>
          )}
        </>
      ) : (
        midi.access && <p>No input detected. Check power and the USB cable.</p>
      )}
      {midi.status && <p role="alert">{midi.status}</p>}
      <div className="port-actions">
        {close && midi.phase === "verified" && (
          <button className="primary" onClick={close}>
            Back to practice
          </button>
        )}
        <button
          className={midi.access ? "" : "primary"}
          disabled={midi.busy}
          onClick={() => midi.connect()}
        >
          <PlugZap size={18} />
          {midi.busy
            ? "Requesting access…"
            : midi.access
              ? "Rescan inputs"
              : "Allow MIDI access"}
        </button>
        {close && midi.access && (
          <button
            onClick={() => {
              midi.useTouch();
              close();
            }}
          >
            Use touch only
          </button>
        )}
      </div>
      {midi.access && <Diagnostics midi={midi} />}
    </div>
  );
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
        <PortPanel midi={midi} close={close} />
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
      <a href="/ipad-guide.html" target="_blank" rel="noreferrer">
        iPad test guide
      </a>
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
