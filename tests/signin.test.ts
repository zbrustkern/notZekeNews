import { describe, it, afterEach, beforeEach, vi, expect } from "vitest";
import { NextRequest } from "next/server";
import { reader } from "@/lib/reader";
import { POST as signin } from "@/app/api/notzeke/route";
import { GET, PUT } from "@/app/api/preferences/route";
import { GET as profile } from "@/app/api/profile/route";
import { POST as feedback } from "@/app/api/stories/[id]/feedback/route";
import { DELETE as removeSource } from "@/app/api/sources/route";
import { repository } from "@/lib/storage/sqlite-repository";

vi.mock("@/lib/storage/sqlite-repository", () => ({
  repository: {
    getPreferences: vi.fn().mockResolvedValue(null), savePreferences: vi.fn(),
    getLatestProfile: vi.fn().mockResolvedValue(null), logEvent: vi.fn(),
    getStoryById: vi.fn(), updateStoryScore: vi.fn(), deleteSource: vi.fn(),
  },
}));

const origin = "https://news.notzeke.com";
const token = "s".repeat(43);
const request = (method = "GET", body?: object, cookie = token, source = origin) =>
  new NextRequest(origin + "/api/profile?readerId=other", {
    method, headers: { origin: source, cookie: "__Host-nz-news=" + cookie, "Content-Type": "application/json" },
    body: body && JSON.stringify(body),
  });
const service = vi.fn();
beforeEach(() => {
  vi.stubEnv("NOTZEKE_NEWS_MODE", "production");
  vi.stubEnv("GOOGLE_CLOUD_PROJECT", "notzekenews");
  vi.stubEnv("NEWS_ORIGIN", origin);
  vi.stubGlobal("fetch", service);
  service.mockImplementation(async () => Response.json({ uid: "alice" }));
});
afterEach(() => {
  vi.clearAllMocks();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("per-reader access", () => {
  it("uses a checked identity instead of URL or body overrides", async () => {
    await profile(request());
    expect(repository.getLatestProfile).toHaveBeenCalledWith("nz_production_alice");
    await PUT(request("PUT", { readerId: "zeke", allowTopics: ["TECH"] }));
    expect(repository.savePreferences).toHaveBeenCalledWith(expect.objectContaining({ readerId: "nz_production_alice" }));
    service.mockResolvedValueOnce(Response.json({ uid: "bob" }));
    await GET(request("GET", undefined, "b".repeat(43)));
    expect(repository.getPreferences).toHaveBeenLastCalledWith("nz_production_bob");
  });
  it("never shares a reader on absent, revoked or unavailable sessions", async () => {
    expect((await GET(request("GET", undefined, ""))).status).toBe(401);
    service.mockResolvedValueOnce(new Response(null, { status: 403 })).mockRejectedValueOnce(new Error("offline"));
    expect((await GET(request())).status).toBe(401);
    expect((await GET(request())).status).toBe(401);
    vi.stubEnv("NOTZEKE_NEWS_MODE", "typo");
    expect((await GET(request())).status).toBe(503);
    expect(repository.getPreferences).not.toHaveBeenCalled();
  });
  it("blocks shared changes and cross-origin writes", async () => {
    expect((await removeSource(request("DELETE"))).status).toBe(403);
    expect((await PUT(request("PUT", {}, token, "https://other.test"))).status).toBe(403);
    expect(repository.deleteSource).not.toHaveBeenCalled();
    expect(repository.savePreferences).not.toHaveBeenCalled();
  });
  it("does not alter a global story score when a reader votes", async () => {
    await feedback(request("POST", { feedbackType: "relevance_positive" }), { params: Promise.resolve({ id: "story" }) });
    expect(repository.logEvent).toHaveBeenCalledWith(expect.objectContaining({ readerId: "nz_production_alice" }));
    expect(repository.getStoryById).not.toHaveBeenCalled();
  });
  it("keeps the session out of JavaScript and clears it on logout", async () => {
    service.mockResolvedValueOnce(Response.json({ session: token }));
    const login = await signin(request("POST", { code: token, verifier: token }, ""));
    expect(await login.json()).toEqual({ ok: true });
    expect(login.cookies.get("__Host-nz-news")).toMatchObject({ secure: true, httpOnly: true, maxAge: 3600 });
    expect(service).toHaveBeenCalledWith("https://notzeke.com/api/exchange", expect.objectContaining({ redirect: "error" }));
    const logout = await signin(request("POST", { logout: true }));
    expect(logout.cookies.get("__Host-nz-news")?.maxAge).toBe(0);
  });
  it("rejects conflicting Firestore and runtime projects before calling the issuer", async () => {
    vi.stubEnv("NEXT_PUBLIC_FIREBASE_PROJECT_ID", "another-project");
    expect((await GET(request())).status).toBe(503);
    expect(service).not.toHaveBeenCalled();
  });
  it("keeps standalone service available without a pilot configuration", async () => {
    vi.stubEnv("NOTZEKE_NEWS_MODE", undefined);
    expect(await reader(request())).toBe("zeke");
    expect(service).not.toHaveBeenCalled();
  });
});
