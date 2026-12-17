import { NextRequest, NextResponse } from "next/server";

export function pilotEnabled() {
  return process.env.NOTZEKE_NEWS_MODE !== undefined;
}

export function config() {
  const mode = process.env.NOTZEKE_NEWS_MODE;
  const origin = process.env.NEWS_ORIGIN;
  const local = mode === "local" && process.env.NODE_ENV !== "production" &&
    origin === "http://localhost:3102" && process.env.FIRESTORE_EMULATOR_HOST === "127.0.0.1:18280";
  const issuer = local ? "http://localhost:3100" : mode === "production" ? "https://notzeke.com" :
    mode === "staging" ? "https://staging.notzeke.com" : null;
  // Keep the issuer and the Firestore project in agreement, even when
  // framework and runtime variables are set independently.
  const projects = [process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID, process.env.GCLOUD_PROJECT,
    process.env.GOOGLE_CLOUD_PROJECT].filter(Boolean);
  const [project] = projects;
  if (!issuer || !origin || !project || projects.some(id => id !== project) ||
    (!local && !!process.env.FIRESTORE_EMULATOR_HOST) ||
    (local && project !== "demo-notzeke") || (!local && !/^https:\/\/[a-z0-9.-]+$/.test(origin)) ||
    (project === "notzekenews" && mode !== "production") ||
    (mode === "production" && (origin !== "https://news.notzeke.com" || project !== "notzekenews")) ||
    (mode === "staging" && origin === "https://news.notzeke.com")) throw new Error("Invalid News configuration");
  return { issuer, origin, mode, cookie: local ? "nz-local-news" : "__Host-nz-news", secure: !local };
}

export async function platform(path: "exchange" | "news-session", body: object) {
  const response = await fetch(config().issuer + "/api/" + path, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
    redirect: "error", cache: "no-store", signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) throw new Error("Sign-in required");
  return response.json();
}

export async function identify(session?: string): Promise<string | null> {
  if (!pilotEnabled()) return "zeke";
  if (!session || !/^[\w-]{43}$/.test(session)) return null;
  try {
    const { uid } = await platform("news-session", { session });
    return typeof uid === "string" && /^[\w-]{1,128}$/.test(uid) ? "nz_" + config().mode + "_" + uid : null;
  } catch { return null; }
}

// No caller-supplied reader IDs. Never fall back to the standalone reader
// after an expired session, a bad deployment setting or an issuer outage.
export async function reader(request: NextRequest, sharedWrite = false): Promise<string | NextResponse> {
  if (!pilotEnabled()) return "zeke";
  const deny = (status: number) => NextResponse.json({ error: "Access unavailable." },
    { status, headers: { "Cache-Control": "private, no-store" } });
  try {
    const { origin, cookie } = config();
    if (sharedWrite || (request.method !== "GET" && request.headers.get("origin") !== origin)) return deny(403);
    return (await identify(request.cookies.get(cookie)?.value)) ?? deny(401);
  } catch { return deny(503); }
}
