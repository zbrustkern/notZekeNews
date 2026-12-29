import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { createRoot } from "react-dom/client";
import {
  BookOpen,
  BookOpenCheck,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Check,
  History,
  Minus,
  Plus,
  Piano,
  Play,
  RotateCcw,
  Square,
  X,
  Music2,
  UserRound,
  Hand,
  Timer,
  Headphones,
  Pointer,
  ChevronUp,
} from "lucide-react";
import { pieces, timeline, nameOf, type Part } from "./music";
import {
  session,
  accuracy,
  playNote,
  start,
  tick,
  type Mode,
} from "./practice";
import {
  report,
  beginTake,
  recordMidi,
  finishTake,
  type Draft,
  type Snapshot,
} from "./takes";
import { saveTake } from "./archive";
import { HistoryPanel } from "./HistoryPanel";
import {
  interruptionText,
  type Interruption,
  type MidiEvent,
} from "./instrument";
import { MidiSetup, PortPanel, useMidi } from "./midi";
import { charts, playChord, pitchName, type Chart, type Key } from "./lead";
import { ChordInput } from "./chordInput";
import { Score } from "./Score";
import { audibleClock, watchAudio, silence, sound, unlock } from "./sound";
import {
  guestPreview,
  ProfilePanel,
  useProfile,
  type Preferences,
} from "./profile";
import { offlineTest, OfflineCheck } from "./offline";
import "./style.css";

function Modal({
  title,
  close,
  children,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      onCancel={close}
      aria-label={title}
      onPointerDown={(e) => {
        if (e.target === ref.current) close();
      }}
    >
      <section>
        <div className="modalheading">
          <h2>{title}</h2>
          <button aria-label="Close" onClick={close}>
            <X />
          </button>
        </div>
        {children}
      </section>
    </dialog>
  );
}
function Keyboard({
  notes,
  chartKey,
  played,
  press,
}: {
  notes: number[];
  chartKey?: Key;
  played: number | null;
  press: (n: number) => void;
}) {
  // C2 through G5 covers every pitch in the collection, including the low waltz bass.
  const keys = Array.from({ length: 44 }, (_, i) => 36 + i);
  const white = keys.filter((n) => !nameOf(n).includes("#"));
  return (
    <div className="keys">
      {keys.map((n) => {
        const black = !white.includes(n);
        const label = chartKey ? pitchName(n, chartKey) : nameOf(n);
        return (
          <button
            key={n}
            aria-label={"Play " + label}
            className={
              (black ? "black" : "white") +
              (played === n
                ? notes.includes(n)
                  ? " pressed"
                  : " played"
                : notes.includes(n)
                  ? " target"
                  : "")
            }
            style={
              black
                ? {
                    left:
                      ((white.indexOf(n - 1) + 1) * 100) / white.length + "%",
                  }
                : {}
            }
            onPointerDown={(e) => {
              e.preventDefault();
              press(n);
            }}
            onClick={(e) => {
              if (e.detail === 0) press(n);
            }}
          >
            {notes.includes(n) ||
            (label.startsWith("C") && !black) ||
            played === n
              ? label.replace("#", "♯")
              : ""}
          </button>
        );
      })}
    </div>
  );
}

function App() {
  const [catalog, choose] = useState(pieces[0]);
  const [chart, setChart] = useState<Chart>();
  const [replacement, setReplacement] = useState<number>();
  const [shapes, setShapes] = useState(true);
  const [reading, setReading] = useState(false);
  const [chordInput] = useState(() => new ChordInput());
  useEffect(() => () => chordInput.clear(), [chordInput]);
  const piece = chart?.piece ?? catalog;
  const [catalogPart, setPart] = useState<Part>("Both");
  const [catalogMode, setMode] = useState<Mode>("Follow");
  const part = chart ? "Both" : catalogPart;
  const mode = chart ? "Follow" : catalogMode;
  const [bpm, tempo] = useState(piece.tempo);
  const [fingers, toggle] = useState(true);
  const [keys, show] = useState(() => {
    try {
      return localStorage.getItem("aria.keys") !== "hidden";
    } catch {
      return true;
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem("aria.keys", keys ? "shown" : "hidden");
    } catch {
      /* in-memory only */
    }
  }, [keys]);
  const keyboard = keys && !reading;
  const [modal, open] = useState("");
  const [played, flash] = useState<number | null>(null);
  const [pending, setPending] = useState<Snapshot[]>([]);
  const [completed, setCompleted] = useState<Snapshot>();
  const previewed = useRef(new Set<string>());
  const [s, render] = useState(() => session());
  const live = useRef(s);
  const [box, resize] = useState({ width: 0, height: 0 });
  const frame = useRef<HTMLDivElement>(null);
  const take = useRef<Draft | undefined>(undefined);
  const epoch = useRef(0);
  const lastUpdate = useRef(0);
  const attempt = useRef(0);
  const starting = useRef<boolean | null>(null);
  const [waiting, setWaiting] = useState(false);
  const [pause, setPause] = useState<{
    reason: Interruption;
    measure: number;
    preview: boolean;
    requireKey: boolean;
  }>();
  const clearKey = useRef<number>(0);
  const playback = useMemo(() => timeline(piece, part), [piece, part]);
  const steps = chart?.steps ?? playback;
  const ms = 60000 / bpm;
  const listen = s.status === "listening";
  const active = s.status === "running" || listen;
  const target = steps[s.index];
  const remaining = target.pitches.filter((n) => !s.matched.includes(n));
  const columns =
    box.width >= 838 ? 4 : box.width >= 564 ? 3 : box.width >= 380 ? 2 : 1;
  const rows = Math.max(
    1,
    Math.min(
      4,
      Math.ceil(piece.bars.length / columns),
      Math.floor(box.height / (chart ? 135 : 169)),
    ),
  );
  const size = columns * rows;
  const first = Math.floor(target.bar / size) * size;
  // A slow profile fetch must never interrupt practice or overwrite local choices.
  const touched = useRef(false);
  const currentPanel = useRef(modal);
  currentPanel.current = modal;
  function restore(p: Preferences) {
    const work = pieces.find((x) => x.title === p.piece);
    reset();
    if (work) choose(work);
    setChart(undefined);
    setReplacement(undefined);
    setPart(p.part);
    setMode(p.mode);
    tempo(p.bpm);
    toggle(p.fingers);
    show(p.keys);
  }
  const account = useProfile((p, paired) => {
    if (!touched.current) restore(p);
    else if (paired && currentPanel.current === "Profile") {
      restore(p);
      open("Profile");
    }
  });
  const saved = account.link.linked ? account.link.profile : null;
  const unknown = !!saved && !pieces.some((p) => p.title === saved.piece);
  const blocked =
    unknown && account.link.linked && replacement !== account.link.version;
  const saveTitle = chart && saved && !unknown ? saved.piece : catalog.title;
  const modalClose = () => {
    open("");
    account.clear();
  };
  const stats = report(s);
  function persist(record: Snapshot) {
    if (!saveTake(record)) setPending((prev) => [...prev, record]);
  }
  // A completion is immutable. Persist it after the live input handler returns.
  useEffect(() => {
    if (completed) persist(completed);
  }, [completed]);
  function reset(index = 0, reason: "stopped" | "interrupted" = "stopped") {
    chordInput.clear();
    attempt.current++;
    starting.current = null;
    setWaiting(false);
    clearTimeout(clearKey.current);
    silence();
    if (take.current) {
      persist(finishTake(take.current, live.current, reason));
      take.current = undefined;
    }
    live.current = session(index);
    render(live.current);
    flash(null);
    open("");
  }
  function interrupt(reason: Interruption) {
    const curr = live.current;
    const preview = curr.status === "listening" || starting.current === true;
    if (!take.current && !preview && starting.current === null) return;
    const measure = steps[curr.index].bar + 1;
    const index = steps.findIndex((step) => step.bar === measure - 1);
    const requireKey = midi.required && !preview;
    if (take.current?.rawMidi) {
      const at = performance.now() - epoch.current;
      take.current.rawMidi.interruption = {
        reason,
        measure,
        at: Number.isFinite(at) ? Math.max(0, at) : curr.clock,
      };
    }
    reset(index, "interrupted");
    if (requireKey) midi.recheck();
    else midi.signal.clearKeys();
    setPause({ reason, measure, preview, requireKey });
    open("Practice paused");
  }
  function seek(bar: number) {
    const index = steps.findIndex((x) => x.bar === bar);
    if (index >= 0) reset(index);
  }
  function begin(first: number, now: number) {
    epoch.current = now;
    take.current = beginTake(
      { piece: piece.title, part, bpm, mode, first },
      {
        fingers: chart ? shapes : fingers,
        keyboard,
        preview: previewed.current.has(piece.title),
      },
    );
    take.current.rawMidi = {
      channel: midi.channel,
      messages: [],
      truncated: false,
      interruption: null,
    };
  }
  function expose(hint: "fingers" | "keyboard") {
    if (take.current) take.current.assistance[hint] = true;
  }
  function publish() {
    const curr = live.current;
    render({ ...curr });
    if (curr.status === "done" && take.current) {
      setCompleted(finishTake(take.current, curr, "complete"));
      take.current = undefined;
      open("Session complete");
    }
  }
  function clockLost(now: number) {
    // A stalled UI must not close a group of windows before the scheduler
    // sees the gap. This is an interruption guard, not a grading tolerance.
    return (
      !Number.isFinite(now) ||
      now < lastUpdate.current ||
      now - lastUpdate.current > Math.min(500, ms)
    );
  }
  function hit(
    note: number,
    now: number,
    via: "touch" | "midi",
    event?: MidiEvent,
  ) {
    if (
      modal ||
      listen ||
      document.hidden ||
      starting.current !== null ||
      live.current.status === "done"
    )
      return;
    if (live.current.status === "running") {
      if (!audibleClock()) return interrupt("audio");
      if (clockLost(performance.now())) return interrupt("clock");
      if (midi.required && !midi.available()) return interrupt("disconnect");
    }
    touched.current = true;
    if (via === "touch") {
      const id = attempt.current;
      void unlock()
        .then(() => {
          if (attempt.current === id) sound(note, 0.52);
        })
        .catch(() => {
          if (attempt.current === id && live.current.status === "running")
            interrupt("audio");
        });
    }
    flash(note);
    clearTimeout(clearKey.current);
    clearKey.current = window.setTimeout(() => flash(null), 320);
    if (mode === "In tempo" && live.current.status === "ready") return;
    if (!take.current) begin(live.current.index, now);
    if (event) recordMidi(take.current!.rawMidi, event);
    const prev = take.current!.events.at(-1)?.at ?? 0;
    // Do not backdate a delayed MIDI event across a window already graded by the timer.
    const at = Math.max(now - epoch.current, prev, live.current.clock);
    take.current!.events.push({ note, at, via });
    if (chart) {
      const draft = take.current!;
      const settle = (notes: number[], pedal: boolean) => {
        if (draft !== take.current || document.hidden || currentPanel.current)
          return;
        if (via === "midi" && !midi.available()) return interrupt("disconnect");
        draft.groups!.push({ end: draft.events.length, notes, pedal });
        const state = live.current;
        const hits = state.hits;
        playChord(state, chart, notes, pedal);
        if (via === "touch" && (state.error || state.hits !== hits))
          chordInput.clear();
        publish();
      };
      if (via === "touch") settle(chordInput.touch(note), false);
      else
        chordInput.attack(
          note,
          midi.signal,
          chart.chords[live.current.index],
          settle,
        );
      return;
    }
    playNote(live.current, steps, note, ms, at);
    publish();
  }
  const midi = useMidi(interrupt, (event, play) => {
    if (modal || document.hidden) return;
    if (!play) {
      if (take.current) recordMidi(take.current.rawMidi, event);
      return;
    }
    const { key, deviceMs, receivedMs } = event;
    hit(
      key,
      deviceMs !== null && Math.abs(deviceMs - receivedMs) < 300
        ? deviceMs
        : receivedMs,
      "midi",
      event,
    );
  });
  async function run(preview: boolean) {
    const index = live.current.status === "done" ? 0 : live.current.index;
    if (!preview && (midi.required || midi.input) && !midi.available()) {
      open("Connect MIDI");
      return;
    }
    reset(index);
    const id = attempt.current;
    starting.current = preview;
    setWaiting(true);
    try {
      await unlock();
    } catch {
      if (id === attempt.current) interrupt("audio");
      return;
    }
    if (id !== attempt.current) return;
    if (document.hidden) return interrupt("hidden");
    if (!audibleClock()) return interrupt("audio");
    if (!preview && midi.required && !midi.available())
      return interrupt("disconnect");
    starting.current = null;
    setWaiting(false);
    const now = performance.now();
    lastUpdate.current = now;
    if (!preview) begin(index, now);
    else {
      previewed.current.add(piece.title);
      epoch.current = now;
    }
    live.current = start(live.current, steps, piece.meter, ms, 0, preview);
    publish();
  }
  useEffect(() => {
    if (!active) return;
    const curr = live.current;
    const stop = piece.bars.length * piece.meter;
    let nextNote = chart
      ? playback.findIndex((step) => step.bar === curr.from)
      : curr.from;
    let nextClick = curr.downbeat - piece.meter;

    const update = () => {
      if (curr !== live.current || curr.status === "done") return;
      if (document.hidden) return interrupt("hidden");
      if (!audibleClock()) return interrupt("audio");
      if (!listen && midi.required && !midi.available())
        return interrupt("disconnect");
      const clock = performance.now();
      if (clockLost(clock)) return interrupt("clock");
      lastUpdate.current = clock;
      const now = clock - epoch.current;
      const beat = (now - curr.start) / ms;
      if (listen) {
        if (beat >= stop) {
          reset(curr.from);
          return;
        }
        while (
          nextNote < playback.length &&
          (playback[nextNote].beat - beat) * ms < 100
        ) {
          const event = playback[nextNote++];
          for (const note of event.notes)
            for (const n of note.pitches)
              sound(
                n,
                note.length * ms * 0.00091,
                ((event.beat - beat) * ms) / 1000,
              );
        }
      } else {
        while (nextClick < stop && (nextClick - beat) * ms < 100) {
          sound(
            nextClick % piece.meter === 0 ? 93 : 86,
            0.04,
            ((nextClick - beat) * ms) / 1000,
            true,
          );
          nextClick++;
        }
      }
      const index = curr.index,
        prev = curr.beat;
      tick(curr, steps, ms, now);
      if (
        curr.index !== index ||
        curr.beat !== prev ||
        live.current.status === "done"
      )
        publish();
    };
    update();
    const interval = setInterval(update, 16);

    return () => clearInterval(interval);
  }, [active, listen, steps, ms, playback, chart]);
  const interruptionHandler = useRef(interrupt);
  interruptionHandler.current = interrupt;
  useEffect(() => {
    const lost = (reason: Interruption) => {
      midi.signal.clearKeys();
      interruptionHandler.current(reason);
    };
    const onBlur = () => lost("blur");
    const onHide = () => lost("hidden");
    const onFocus = () => midi.refresh();
    const visibility = () => (document.hidden ? onHide() : onFocus());
    document.addEventListener("visibilitychange", visibility);
    window.addEventListener("blur", onBlur);
    window.addEventListener("pagehide", onHide);
    window.addEventListener("focus", onFocus);
    const unwatch = watchAudio(() => {
      if (
        live.current.status === "running" ||
        live.current.status === "listening"
      )
        lost("audio");
    });
    return () => {
      unwatch();
      document.removeEventListener("visibilitychange", visibility);
      window.removeEventListener("blur", onBlur);
      window.removeEventListener("pagehide", onHide);
      window.removeEventListener("focus", onFocus);
    };
  }, [midi]);
  useLayoutEffect(() => {
    const watcher = new ResizeObserver(([e]) => {
      const { width, height } = e.contentRect;
      resize({ width: Math.floor(width), height: Math.floor(height) });
    });
    watcher.observe(frame.current!);
    return () => watcher.disconnect();
  }, []);
  function panel(title: string) {
    if (active || starting.current !== null || (chart && take.current))
      reset(s.index);
    open(title);
  }
  const last = piece.bars.length;

  const done = s.status === "done";
  const count = s.status === "running" && s.beat < 0;
  const status = count
    ? "Count in · " + -s.beat
    : listen
      ? "Listening"
      : done
        ? "Complete"
        : s.message ||
          (chart
            ? target.bar === 7
              ? "Strike the final chord again"
              : target.bar < 4
                ? "Play root, third and fifth"
                : "Play third and seventh"
            : mode === "Follow"
              ? "Play the highlighted keys"
              : "Press Start for a count-in");
  const next = chart
    ? chart.chords[target.bar].symbol
    : remaining
        .slice()
        .sort((a, b) => a - b)
        .map(nameOf)
        .join(" + ");
  const score = accuracy(s);
  return (
    <main
      className={(reading ? "reading " : "") + (chart ? "guided" : "")}
      onPointerDownCapture={() => {
        touched.current = true;
      }}
      onKeyDownCapture={() => {
        touched.current = true;
      }}
    >
      {offlineTest && <OfflineCheck />}
      <header>
        <div className="inner">
          <div className="brand">
            <img src="/aria.svg" width="33" height="33" alt="" />
            Aria
          </div>
          <nav>
            <button className="here" onClick={() => panel("Practice settings")}>
              <Music2 />
              Practice
            </button>
            <button onClick={() => panel("Library")}>
              <BookOpen />
              Library
            </button>
            <button onClick={() => panel("History")}>
              <History />
              History
            </button>
            <button
              aria-label="Profile"
              className="profile-link"
              onClick={() => panel("Profile")}
            >
              <UserRound />
              <span>
                {account.link.linked
                  ? account.link.profile?.name || "Linked"
                  : "Profile"}
              </span>
            </button>
          </nav>
          <button
            className={"midi" + (midi.phase === "verified" ? " connected" : "")}
            onClick={() => panel("Connect MIDI")}
          >
            <Piano />
            <span>
              {midi.phase === "verified"
                ? midi.input?.name || "MIDI active"
                : midi.input
                  ? "Test MIDI"
                  : "Connect MIDI"}
            </span>
            <i />
          </button>
        </div>
      </header>
      <div className="hero">
        <div className="inner">
          <div className="author">{piece.author}</div>
          <button
            className="title"
            onClick={() => panel("Library")}
            aria-label="Choose a piece"
          >
            <h1>{piece.title}</h1>
            <ChevronDown />
          </button>
          <div className="meta">
            {piece.key}
            <b /> {piece.meter}/4 time <b />
            {last} measures
          </div>
        </div>
      </div>
      <div className="controls">
        <div className="inner">
          <button
            className="primary"
            onClick={() =>
              active || waiting ? reset(s.index) : run(mode === "Follow")
            }
          >
            {active || waiting ? (
              <Square fill="currentColor" />
            ) : (
              <Play fill="currentColor" />
            )}
            {active || waiting
              ? "Stop"
              : mode === "Follow"
                ? "Listen"
                : "Start"}
          </button>
          {mode === "In tempo" && !active && !waiting && (
            <button aria-label="Listen" onClick={() => run(true)}>
              <Headphones />
            </button>
          )}
          <button onClick={() => reset()} aria-label="Restart piece">
            <RotateCcw />
          </button>
          <div className="divide" />
          <div className="tempo">
            <button
              disabled={active || waiting || bpm <= 40}
              onClick={() => tempo(Math.max(40, bpm - 4))}
              aria-label="Slower"
            >
              <Minus />
            </button>
            <button
              disabled={active}
              onClick={() => panel("Practice settings")}
            >
              {bpm} <small>BPM</small>
            </button>
            <button
              disabled={active || waiting || bpm >= 144}
              onClick={() => tempo(Math.min(144, bpm + 4))}
              aria-label="Faster"
            >
              <Plus />
            </button>
          </div>
          <div className="grow" />
          <button onClick={() => panel("Practice settings")} className="mode">
            <Timer />
            {mode}
            <ChevronDown />
          </button>
          <div className="divide" />
          {chart ? (
            <select
              className="chart-key"
              aria-label="Chart key"
              value={chart.key}
              onChange={(e) => {
                reset();
                setChart(charts.find((c) => c.key === e.target.value));
              }}
            >
              {charts.map((c) => (
                <option key={c.key} value={c.key}>
                  {c.tonic} major
                </option>
              ))}
            </select>
          ) : (
            <button className="part" onClick={() => panel("Practice settings")}>
              <Hand />
              {part} <span>{part === "Both" ? "hands" : "hand"}</span>
              <ChevronDown />
            </button>
          )}
          <button
            className="toggle"
            aria-label={chart ? "Shapes" : "Finger numbers"}
            aria-pressed={chart ? shapes : fingers}
            onClick={() => {
              if (chart) {
                if (!shapes) expose("fingers");
                setShapes(!shapes);
                return;
              }
              if (!fingers) expose("fingers");
              toggle(!fingers);
            }}
          >
            <Pointer />
            <span>{chart ? "Shapes" : "Fingering"}</span>
          </button>
        </div>
      </div>
      <div className="paper">
        <div className="inner">
          <div className="scoreline">
            <button
              className="reading-button"
              aria-label="Reading view"
              aria-pressed={reading}
              onClick={() => {
                if (reading && keys) expose("keyboard");
                setReading(!reading);
              }}
            >
              <BookOpenCheck />
              <span>{reading ? "Exit reading" : "Reading view"}</span>
            </button>
            <span>
              Measure <strong>{target.bar + 1}</strong> / {last}
            </span>
            <div className="progress">
              {piece.bars.map((_, i) => (
                <button
                  key={i}
                  aria-label={"Measure " + (i + 1)}
                  className={i <= target.bar ? "filled" : ""}
                  onClick={() => seek(i)}
                />
              ))}
            </div>
            <button
              aria-label="Previous page"
              disabled={!first}
              onClick={() => seek(first - size)}
            >
              <ChevronLeft />
            </button>
            <span>
              {Math.floor(first / size) + 1} / {Math.ceil(last / size)}
            </span>
            <button
              aria-label="Next page"
              disabled={first + size >= last}
              onClick={() => seek(first + size)}
            >
              <ChevronRight />
            </button>
          </div>
          <div className="scorebox" ref={frame}>
            <Score
              {...box}
              state={s}
              {...{
                part,
                piece,
                steps,
                first,
                rows,
                columns,
                chart,
                fingers: chart ? shapes : fingers,
              }}
              onSeek={seek}
            />
          </div>
        </div>
      </div>
      <footer>
        <div className="inner">
          <div className="feedback">
            <strong>
              {done ? "Finished" : (listen ? "Playing" : "Next") + "   " + next}
            </strong>
            <span className={s.error ? "error" : ""} role="status">
              {status}
            </span>
            <div className="grow" />
            {score !== null && (
              <span className="accuracy">
                {score}% <span>accuracy</span>
              </span>
            )}
            <button
              onClick={() => {
                if (!keyboard) expose("keyboard");
                setReading(false);
                show(!keyboard);
              }}
              aria-expanded={keyboard}
              aria-label="Toggle keyboard"
            >
              <Piano />
              <span>Keyboard</span>
              {keyboard ? <ChevronDown /> : <ChevronUp />}
            </button>
          </div>
          {keyboard && (
            <Keyboard
              chartKey={chart?.key}
              notes={done || (chart && !shapes) ? [] : remaining}
              played={played}
              press={(n) => hit(n, performance.now(), "touch")}
            />
          )}
        </div>
      </footer>
      {modal && (
        <Modal title={modal} close={modalClose}>
          {modal === "Profile" &&
            (guestPreview ? (
              <p>
                Practice as a guest on this preview. Use the live Aria site to
                link a profile. Browser history is separate here.
              </p>
            ) : (
              <ProfilePanel
                client={account}
                settings={{
                  piece: saveTitle,
                  part: catalogPart,
                  mode: catalogMode,
                  bpm,
                  fingers,
                  keys,
                }}
                blocked={blocked}
                localExercise={!!chart}
                restore={restore}
              />
            ))}
          {modal === "Library" && (
            <>
              <p>Choose a lead sheet or practice a written score.</p>
              <div className="work">
                <button
                  onClick={() => {
                    reset();
                    setChart(chart ?? charts[0]);
                    tempo(charts[0].piece.tempo);
                  }}
                >
                  <div className="cover blue">
                    <BookOpenCheck />
                  </div>
                  <div>
                    <h3>Blue Hour</h3>
                    <small>Lead sheet · C, F, G, B♭ · 8 measures</small>
                  </div>
                  {chart ? <Check /> : <ChevronRight />}
                </button>
                <p>
                  Follow the chords at your pace. Try inversions, then hold
                  common tones through the jazz turnaround. Listen adds the
                  melody.
                </p>
              </div>
              {pieces.map((p, i) => (
                <div className="work" key={p.title}>
                  <button
                    onClick={() => {
                      setChart(undefined);
                      setReplacement(
                        account.link.linked ? account.link.version : undefined,
                      );
                      choose(p);
                      tempo(p.tempo);
                      reset();
                    }}
                  >
                    <div className={"cover c" + i}>
                      <Music2 />
                    </div>
                    <div>
                      <h3>{p.title}</h3>
                      <small>
                        {p.author} · {p.bars.length} measures
                      </small>
                    </div>
                    {piece === p ? <Check /> : <ChevronRight />}
                  </button>
                  <p>{p.description}</p>
                  {p.source && (
                    <a href={p.source} target="_blank" rel="noreferrer">
                      {p.edition}
                    </a>
                  )}
                </div>
              ))}
            </>
          )}
          {modal === "Practice paused" && pause && (
            <>
              <h3>
                {interruptionText[pause.reason]} · Measure {pause.measure}
              </h3>
              <p>
                {pause.preview
                  ? "Playback stopped."
                  : pause.reason === "audio"
                    ? "Check the iPad audio output. Tap restart to enable sound again, or use Follow without a click."
                    : "Your take stopped here. The remaining measures are ungraded."}
              </p>
              {pause.requireKey && <PortPanel midi={midi} />}
              <div className="port-actions">
                <button
                  className="primary"
                  disabled={pause.requireKey && midi.phase !== "verified"}
                  onClick={() => {
                    if (pause.preview || mode === "In tempo")
                      void run(pause.preview);
                    else reset(live.current.index);
                  }}
                >
                  {pause.preview
                    ? "Restart Listen"
                    : mode === "In tempo"
                      ? "Restart with count-in"
                      : "Restart measure"}
                </button>
                {pause.requireKey && (
                  <button
                    onClick={() => {
                      midi.useTouch();
                      reset(live.current.index);
                    }}
                  >
                    Use touch only
                  </button>
                )}
                {pause.reason === "audio" && mode === "In tempo" && (
                  <button
                    onClick={() => {
                      setMode("Follow");
                      reset(live.current.index);
                    }}
                  >
                    Use Follow
                  </button>
                )}
              </div>
            </>
          )}
          {modal === "Connect MIDI" && (
            <MidiSetup midi={midi} close={modalClose} />
          )}
          {modal === "Practice settings" && (
            <>
              {chart ? (
                <>
                  <h3>Blue Hour · Chords only</h3>
                  <p>
                    Play one chord per measure between C2 and C5. Use any
                    inversion or double a note. Include the root, third and
                    fifth for triads. For seventh chords play the third and
                    seventh. The root and fifth are optional.
                  </p>
                  <p>
                    Hold common tones with your fingers. Strike the last chord
                    again. On screen, tap the notes one at a time. Tap the
                    measure to start over.
                  </p>
                  <p>
                    Shapes shows one voicing. Listen adds the melody. Tempo
                    affects playback only. The score counts correct changes and
                    retries for wrong notes.
                  </p>
                </>
              ) : (
                <>
                  <h3>Practice mode</h3>
                  <div className="switch">
                    {(["Follow", "In tempo"] as const).map((m) => (
                      <button
                        key={m}
                        aria-pressed={m === mode}
                        onClick={() => {
                          if (m !== mode) {
                            reset();
                            setMode(m);
                            open(modal);
                          }
                        }}
                      >
                        {m}
                      </button>
                    ))}
                  </div>
                  <p>
                    {mode === "Follow"
                      ? "The score waits for you. Play highlighted notes together or one at a time. Listen previews the selected hand."
                      : "Press Start and play after a one-bar count-in. The beat keeps going through mistakes. Tap the headphones icon to preview the piece."}
                  </p>
                  <h3>Hands</h3>
                  <div className="switch">
                    {(["Left", "Both", "Right"] as const).map((h) => (
                      <button
                        key={h}
                        aria-pressed={h === part}
                        onClick={() => {
                          if (h !== part) {
                            reset();
                            setPart(h);
                            open(modal);
                          }
                        }}
                      >
                        {h}
                      </button>
                    ))}
                  </div>
                </>
              )}
              <h3>Tempo · {bpm} BPM</h3>
              <input
                type="range"
                aria-label="Tempo"
                min="40"
                max="144"
                value={bpm}
                onChange={(e) => tempo(+e.target.value)}
              />
              <p>
                Tap a measure to begin there. Changing hands or mode starts a
                new take. Takes stay in this browser. Use History to save a
                backup.
              </p>
              <button className="primary" onClick={modalClose}>
                Done
              </button>
            </>
          )}
          {modal === "Session complete" && (
            <>
              <h3>
                {piece.title} · {score}% accuracy
              </h3>
              <p>
                {chart ? (
                  <>
                    {stats.hits} chord changes · {stats.extras}{" "}
                    {stats.extras === 1 ? "retry" : "retries"} · Untimed
                  </>
                ) : (
                  <>
                    {stats.hits} correct · {stats.extras} extra · {stats.misses}{" "}
                    missed
                  </>
                )}
              </p>
              {stats.meanOffset !== null && (
                <p>
                  Average timing error of {stats.meanOffset} ms for correct
                  notes.
                </p>
              )}
              <p>
                {completed && pending.includes(completed)
                  ? "Storage unavailable. Export your take from History before leaving."
                  : "Saved in this browser’s history."}
              </p>
              <button className="primary" onClick={() => reset(s.from)}>
                Play again
              </button>
            </>
          )}
          {modal === "History" && (
            <HistoryPanel
              pending={pending}
              cleared={() => {
                setPending([]);
                setCompleted(undefined);
              }}
            />
          )}
        </Modal>
      )}
    </main>
  );
}

createRoot(document.getElementById("root")!).render(<App />);
