import { NextRequest, NextResponse } from "next/server";
import { config, platform } from "@/lib/reader";

const headers = { "Cache-Control": "private, no-store" };
export async function POST(request: NextRequest) {
  try {
    const { origin, cookie, secure } = config();
    if (request.headers.get("origin") !== origin || request.headers.get("content-type") !== "application/json") {
      throw new Error("Invalid request");
    }
    const { code, verifier, logout } = await request.json();
    const previous = request.cookies.get(cookie)?.value;
    let session = "";
    if (logout !== true) {
      if (![code, verifier].every(v => typeof v === "string" && /^[\w-]{43}$/.test(v))) throw new Error("Invalid code");
      const grant = await platform("exchange", { app: "news", code, verifier });
      if (typeof grant.session !== "string" || !/^[\w-]{43}$/.test(grant.session)) throw new Error("Invalid grant");
      session = grant.session;
    }
    if (previous) await platform("news-session", { session: previous, logout: true }).catch(() => null);
    const res = NextResponse.json({ ok: true }, { headers });
    res.cookies.set(cookie, session, { secure, httpOnly: true, sameSite: "lax", path: "/", maxAge: session ? 3600 : 0 });
    return res;
  } catch {
    return NextResponse.json({ error: "Sign in again from News." }, { status: 403, headers });
  }
}
