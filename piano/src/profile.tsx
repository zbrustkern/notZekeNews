import { useEffect, useRef, useState } from "react";
import type { Part } from "./music";
import type { Mode } from "./practice";

const goals = [
  "Melody",
  "Reading",
  "Chords",
  "Lead sheets",
  "Rhythm",
  "Both hands",
];
export type Preferences = {
  piece: string;
  part: Part;
  mode: Mode;
  bpm: number;
  fingers: boolean;
  keys: boolean;
};
type Profile = Preferences & { name: string; goal: string };
type Link =
  | { linked: true; device: string; version: number; profile: Profile | null }
  | { linked: false };
type Action = "load" | "pair" | "save" | "logout";
export const guestPreview =
  import.meta.env.MODE === "offline" ||
  location.hostname.startsWith("notzeke-aria--");
const local = location.origin === "http://localhost:4173";
const issuer = local ? "http://localhost:3100" : "https://notzeke.com";
const account = issuer + "/aria";
const deviceKey = "aria.link.v1";

export function useProfile(restore: (p: Preferences, paired: boolean) => void) {
  const [link, setLink] = useState<Link>({ linked: false });
  const [busy, setBusy] = useState(true);
  const [message, notify] = useState("");
  const [error, warn] = useState("");
  const pending = useRef(false);
  async function request(action: Action, body: object = {}) {
    if (guestPreview || pending.current) return;
    pending.current = true;
    setBusy(true);
    notify("");
    warn("");
    try {
      const session = localStorage.getItem(deviceKey);
      if (!session && action === "load") return;
      if (!session && action !== "pair") {
        setLink({ linked: false });
        warn("Link this device again.");
        return;
      }
      const res = await fetch(issuer + "/api/aria", {
        method: "POST",
        credentials: "omit",
        headers: {
          "Content-Type": "application/json",
          ...(session ? { Authorization: "Bearer " + session } : {}),
        },
        cache: "no-store",
        redirect: "error",
        signal: AbortSignal.timeout(12000),
        body: JSON.stringify({
          action,
          ...body,
          ...(link.linked
            ? { device: link.device, version: link.version }
            : {}),
        }),
      });
      if (session !== localStorage.getItem(deviceKey)) {
        setLink({ linked: false });
        warn("Your device link changed in another window. Reload Aria.");
        return;
      }
      if (!res.ok) {
        if (res.status === 401) {
          if (action !== "pair") localStorage.removeItem(deviceKey);
          setLink({ linked: false });
          warn(
            action === "pair"
              ? "This code didn’t work. Create a new one and try again."
              : "Your link expired. Link this device again.",
          );
        } else if (res.status === 409)
          warn(
            "Your saved settings changed in another window. Reload Aria to see them.",
          );
        else warn("Couldn’t reach your profile. Try again in a moment.");
        return;
      }
      const { session: issued, ...result } = (await res.json()) as Link & {
        session?: string;
      };
      if (action === "pair") {
        if (!issued || !result.linked || !/^[\w-]{43}$/.test(issued))
          throw new Error("Missing link");
        localStorage.setItem(deviceKey, issued);
      }
      if (action === "logout") localStorage.removeItem(deviceKey);
      setLink(result);
      if (
        result.linked &&
        result.profile &&
        (action === "load" || action === "pair")
      )
        restore(result.profile, action === "pair");
      if (action === "save") notify("Saved to your NotZeke profile.");
      if (action === "pair")
        notify(
          result.linked && result.profile
            ? "Profile linked. Your saved settings are ready."
            : "Linked. Save your first practice setup below.",
        );
      if (action === "logout")
        notify("Device disconnected. Local history remains in this browser.");
    } catch {
      warn("Profile unavailable. You can still practice on this device.");
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }
  useEffect(() => {
    if (guestPreview) {
      setBusy(false);
      return;
    }
    void request("load");
    const changed = (event: StorageEvent) => {
      if (event.key === deviceKey || event.key === null) {
        setLink({ linked: false });
        notify("");
        warn("Your device link changed in another window. Reload Aria.");
      }
    };
    window.addEventListener("storage", changed);
    return () => window.removeEventListener("storage", changed);
  }, []);
  return { link, busy, message, error, request, clear: () => notify("") };
}
export function ProfilePanel({
  client,
  settings,
  blocked,
  localExercise,
  restore,
}: {
  client: ReturnType<typeof useProfile>;
  settings: Preferences;
  blocked: boolean;
  localExercise: boolean;
  restore: (p: Preferences) => void;
}) {
  const { link, busy, message, error, request, clear } = client;
  const [code, setCode] = useState("");
  const [copied, setCopied] = useState(false);
  const saved = link.linked ? link.profile : null;
  const [name, setName] = useState(saved?.name ?? "");
  const [goal, setGoal] = useState(saved?.goal ?? goals[0]);
  useEffect(() => {
    setName(saved?.name ?? "");
    setGoal(saved?.goal ?? goals[0]);
  }, [saved]);
  return (
    <div className="profile">
      {link.linked ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (blocked) return;
            void request("save", {
              profile: { ...settings, name: name.trim(), goal },
            });
          }}
        >
          <p>
            Linked to NotZeke. Save the setup you want to start with on your
            other devices.
          </p>
          <label>
            Display name
            <input
              value={name}
              required
              maxLength={40}
              onChange={(e) => {
                clear();
                setName(e.currentTarget.value);
              }}
              placeholder="Your name"
            />
          </label>
          <label>
            Practice goal
            <select
              value={goal}
              onChange={(e) => {
                clear();
                setGoal(e.currentTarget.value);
              }}
            >
              {goals.map((g) => (
                <option key={g}>{g}</option>
              ))}
            </select>
          </label>
          {blocked ? (
            <p role="alert">
              Your saved title is unavailable here. Choose a written score in
              Library before replacing it.
            </p>
          ) : (
            localExercise && (
              <p>
                Blue Hour stays on this device. Your tempo and goal will save
                with the written score below.
              </p>
            )
          )}
          <div className="snapshot">
            <b>{settings.piece}</b>
            <div>
              {settings.mode} · {settings.bpm} BPM · {settings.part}{" "}
              {settings.part === "Both" ? "hands" : "hand"}
            </div>
            <div>
              Fingering {settings.fingers ? "on" : "off"} · Keyboard{" "}
              {settings.keys ? "shown" : "hidden"}
            </div>
          </div>
          <button
            className="primary"
            disabled={blocked || busy || !name.trim()}
          >
            Save profile
          </button>
          {saved && (
            <button
              type="button"
              disabled={busy}
              onClick={() => restore(saved)}
            >
              Restore saved setup
            </button>
          )}
          <p className="fine">
            Only these settings sync. This browser stays linked for seven days.
          </p>
          <button
            type="button"
            disabled={busy}
            onClick={() => void request("logout")}
          >
            Disconnect this device
          </button>
        </form>
      ) : (
        <>
          <p>
            Save your name, practice goal and favorite setup across devices.
            Note history stays in this browser.
          </p>
          <h3>1. Get a code from NotZeke</h3>
          <p>
            On iPad, open{" "}
            <a href={account} target="_blank" rel="noreferrer">
              notzeke.com/aria
            </a>{" "}
            in Safari. Sign in and copy your one-time code.
          </p>
          <button
            className="copy-address"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(account);
                setCopied(true);
              } catch {
                warnCopy();
              }
            }}
          >
            {copied ? "Address copied" : "Copy sign-in address"}
          </button>
          <h3>2. Link this device</h3>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void request("pair", { code: code.trim() });
              setCode("");
            }}
          >
            <label>
              One-time code
              <input
                value={code}
                autoComplete="off"
                autoCapitalize="none"
                spellCheck={false}
                onChange={(e) => {
                  clear();
                  setCode(e.target.value);
                }}
                placeholder="Paste your code here"
              />
            </label>
            <button className="primary" disabled={busy || !code.trim()}>
              Link profile
            </button>
          </form>
          <p className="fine">
            Codes expire in five minutes. You can keep practicing as a guest.
          </p>
        </>
      )}
      {error && <p role="alert">{error}</p>}
      {message && (
        <p className="signal" role="status">
          {message}
        </p>
      )}
    </div>
  );
}
function warnCopy() {
  window.prompt("Copy the sign-in address", account);
}
