"use client";
import { useEffect, useRef, useState } from "react";
import { redeem } from "@/lib/notzeke";

export default function Callback() {
  const started = useRef(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void redeem().then(() => location.replace("/")).catch(() => setFailed(true));
  }, []);
  return <main className="mx-auto max-w-md p-8 text-[#182B33]">
    <h1 className="font-serif text-3xl font-bold">NotZeke News</h1>
    {failed ? <p role="alert">This sign-in couldn’t finish. <a className="underline" href="/">Start again</a></p>
      : <p role="status">Opening your briefing…</p>}
  </main>;
}
