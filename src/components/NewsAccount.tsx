"use client";
import { useState } from "react";
import { startSignIn } from "@/lib/notzeke";

export function NewsAccount({ issuer }: { issuer?: string }) {
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  async function change() {
    setBusy(true);
    setError(false);
    try {
      if (issuer) return await startSignIn(issuer);
      const res = await fetch("/api/notzeke", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ logout: true }),
      });
      if (!res.ok) throw new Error("Failed to sign out");
      location.replace("/");
    } catch { setError(true); setBusy(false); }
  }
  return <div>
    <button disabled={busy} onClick={change}
      className={issuer ? "min-h-11 rounded-md bg-[#21665D] px-5 py-2 text-white" :
        "min-h-11 text-sm font-medium text-[#21665D] underline underline-offset-4"}>
      {busy ? "Please wait…" : issuer ? "Continue with NotZeke" : "Sign out of News"}
    </button>
    {error && <p role="alert">Account service unavailable. Please retry.</p>}
  </div>;
}
