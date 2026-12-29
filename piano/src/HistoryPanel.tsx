import { useRef, useState } from "react";
import { interruptionText } from "./instrument";
import { Copy, Download, Upload, Trash2 } from "lucide-react";
import {
  backup,
  clearTakes,
  decode,
  maxBytes,
  readArchive,
  restore,
} from "./archive";
import { summary, type RecordTake, type Snapshot } from "./takes";

function quantity(n: number) {
  return n + (n === 1 ? " take" : " takes");
}

function TakeRow({ take: t, label }: { take: RecordTake; label: string }) {
  const r = summary(t);
  const lead = t.version === 2 && t.task === "lead-chords";
  const complete = t.version === 1 || t.outcome === "complete";
  const input = new Set(t.events.map((e) => e.via));
  return (
    <article className="work take">
      <div className="take-title">
        <h3>{t.piece}</h3>
        <b>
          {!complete
            ? t.outcome === "hidden" || t.outcome === "interrupted"
              ? "Interrupted"
              : "Stopped"
            : r.accuracy === null
              ? "Unscored"
              : r.accuracy + "%"}
        </b>
      </div>
      <small>
        {new Date(t.recorded).toLocaleString()} · {lead ? "Chords" : t.part} ·
        from m. {r.firstBar}
      </small>
      <p>
        {t.mode}
        {t.mode === "In tempo" && " · " + t.bpm + " BPM"} ·{" "}
        {lead ? (
          <>
            {r.hits} changes · {r.extras} {r.extras === 1 ? "retry" : "retries"}
            {t.assistance.fingers ? " · Shapes" : ""}
          </>
        ) : (
          <>
            {r.hits} correct · {r.extras} extra · {r.misses} missed
          </>
        )}
        {r.meanOffset !== null && " · " + r.meanOffset + " ms mean error"}
      </p>
      {t.version === 2 && t.rawMidi?.interruption && (
        <p>
          {interruptionText[t.rawMidi.interruption.reason]} · m.{" "}
          {t.rawMidi.interruption.measure} ·{" "}
          {(t.rawMidi.interruption.at / 1000).toFixed(1)} s
        </p>
      )}
      <small>
        {label}
        {input.size > 1
          ? " · MIDI + touch"
          : input.has("touch")
            ? " · Touch"
            : input.has("midi")
              ? " · MIDI"
              : ""}
        {t.version === 2 && t.rawMidi?.channel
          ? " · Ch " + t.rawMidi.channel
          : ""}
        {t.version === 2 && t.rawMidi?.truncated && " · Partial MIDI log"}
        {t.version === 2 && t.assistance.preview && " · Preview played"}
      </small>
    </article>
  );
}

export function HistoryPanel({
  pending,
  cleared,
}: {
  pending: Snapshot[];
  cleared: () => void;
}) {
  const [archive, update] = useState(readArchive);
  const [notice, say] = useState("");
  const [error, warn] = useState("");
  const [text, change] = useState("");
  const [preview, setPreview] = useState<{
    takes: RecordTake[];
    added: number;
    skipped: number;
  }>();
  const [unsavedOnly, selectUnsaved] = useState(false);
  const [manual, showManual] = useState(false);
  const [busy, wait] = useState(false);
  const [limit, more] = useState(20);
  const file = useRef<HTMLInputElement>(null);
  const rows = [
    ...archive.entries,
    ...pending.map((take) => ({ take, imported: false })),
  ].sort((a, b) => b.take.recorded - a.take.recorded);
  function reset() {
    warn("");
    say("");
    setPreview(undefined);
  }
  function fail(e: unknown) {
    warn(e instanceof Error ? e.message : "Couldn’t complete the backup.");
  }
  function exportText() {
    return backup(
      unsavedOnly && pending.length ? pending : rows.map((e) => e.take),
    );
  }
  function download() {
    reset();
    try {
      const url = URL.createObjectURL(
        new Blob([exportText()], { type: "application/json" }),
      );
      const link = document.createElement("a");
      link.href = url;
      link.download =
        "aria-history-" + new Date().toISOString().slice(0, 10) + ".json";
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
      say(
        "Check Files for the JSON backup. If it didn’t download, use Copy or paste below.",
      );
    } catch (e) {
      fail(e);
    }
  }
  async function copy() {
    reset();
    try {
      const data = exportText();
      change(data);
      try {
        await navigator.clipboard.writeText(data);
        say("Copied. Paste into a private file to keep your backup.");
      } catch {
        say("Select the backup text below and copy it to a private file.");
      }
    } catch (e) {
      fail(e);
    }
  }
  function review(data: string) {
    reset();
    try {
      const takes = decode(data);
      setPreview({ takes, ...restore(takes) });
    } catch (e) {
      fail(e);
    }
  }
  function apply() {
    if (!preview) return;
    reset();
    try {
      const { added } = restore(preview.takes, true);
      update(readArchive());
      change("");
      say("Restored " + quantity(added) + ". Existing takes were kept.");
    } catch (e) {
      fail(e);
    }
  }
  return (
    <div className="history">
      <div className="archive-tools">
        <strong>{quantity(rows.length)} on this device</strong>
        <p>
          Save a private copy to Files or restore a backup here. Your profile
          and sign-in stay separate.
        </p>
        {!!pending.length && (
          <label className="only-unsaved">
            <input
              type="checkbox"
              checked={unsavedOnly}
              onChange={(e) => {
                selectUnsaved(e.target.checked);
                change("");
                reset();
              }}
            />{" "}
            Export only unsaved takes
          </label>
        )}
        <div className="archive-actions">
          <button
            className="primary"
            onClick={download}
            disabled={!rows.length || busy}
          >
            <Download />
            Export
          </button>
          <button
            onClick={() => file.current?.click()}
            disabled={busy || !!pending.length}
          >
            <Upload />
            Import
          </button>
          <input
            hidden
            type="file"
            accept=".json,application/json"
            aria-label="Choose backup"
            ref={file}
            onChange={async (e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (!f) return;
              reset();
              wait(true);
              try {
                if (f.size > maxBytes) throw Error("Backup exceeds 16 MB.");
                review(await f.text());
              } catch (e) {
                fail(e);
              } finally {
                wait(false);
              }
            }}
          />
        </div>
        <details
          open={manual}
          onToggle={(e) => showManual(e.currentTarget.open)}
        >
          <summary>Copy or paste backup</summary>
          <p>
            Shared clipboards may send practice data to other devices. Paste
            only Aria history JSON.
          </p>
          <textarea
            aria-label="Backup text"
            placeholder="Paste backup here"
            value={text}
            spellCheck={false}
            onChange={(e) => {
              change(e.target.value);
              reset();
            }}
          />
          <div className="archive-actions">
            <button onClick={copy} disabled={busy || !rows.length}>
              <Copy />
              Copy
            </button>
            <button
              disabled={!text.trim() || busy || !!pending.length}
              onClick={() => review(text)}
            >
              Review import
            </button>
          </div>
        </details>
        {preview && (
          <div className="restore-preview">
            <p role="status">
              {quantity(preview.added)} to add · {preview.skipped} already here.
              Existing takes will stay.
            </p>
            <div className="archive-actions">
              {preview.added > 0 && (
                <button className="primary" onClick={apply}>
                  Restore
                </button>
              )}
              <button onClick={reset}>
                {preview.added ? "Cancel" : "Done"}
              </button>
            </div>
          </div>
        )}
        {busy && <p role="status">Checking file…</p>}
        {notice && <p role="status">{notice}</p>}
        {error && <p role="alert">{error}</p>}
        {!!pending.length && (
          <p role="alert">
            {quantity(pending.length)} in memory only. Export before leaving.
            Restore is paused until you save a copy and clear space.
          </p>
        )}
        {!!archive.unavailable && (
          <p role="alert">
            History unavailable for {archive.unavailable} record(s) or data
            stores. Only readable takes can be exported.
          </p>
        )}
      </div>
      {!rows.length && !archive.unavailable && (
        <p>Finish a piece or passage to see your first result.</p>
      )}
      {rows.slice(0, limit).map(({ take, imported }, i) => (
        <TakeRow
          key={take.version === 2 ? take.id : i}
          take={take}
          label={
            (imported ? "Imported · " : "") +
            (take.version === 1
              ? "Reconstructed · v1"
              : pending.includes(take)
                ? "Unsaved"
                : "Recorded · v2")
          }
        />
      ))}
      {limit < rows.length && (
        <button onClick={() => more(limit + 20)}>Show more</button>
      )}
      {(rows.length > 0 || archive.unavailable > 0) && (
        <button
          className="clear-history"
          disabled={busy}
          onClick={() => {
            if (
              !confirm(
                "Delete all practice history on this device, including unsaved and legacy takes? Export a backup first. Your profile will stay linked.",
              )
            )
              return;
            reset();
            try {
              clearTakes();
              cleared();
              change("");
              say("History cleared.");
            } catch {
              warn("Couldn’t clear all history on this device.");
            }
            update(readArchive());
          }}
        >
          <Trash2 />
          Clear history
        </button>
      )}
    </div>
  );
}
