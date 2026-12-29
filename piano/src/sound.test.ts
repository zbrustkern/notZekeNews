import { it, expect, vi, afterEach } from "vitest";
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.resetModules();
});
it.each(["reject", "stuck", "timeout"])(
  "discards a context after %s and retries on a new gesture",
  async (failure) => {
    vi.useFakeTimers();
    const closed = vi.fn().mockResolvedValue(undefined);
    let created = 0;
    vi.stubGlobal(
      "AudioContext",
      class {
        state = ++created === 1 ? "interrupted" : "running";
        currentTime = 1;
        createGain() {
          return { connect() {}, disconnect() {} };
        }
        close = closed;
        resume() {
          if (failure === "reject") return Promise.reject(Error("blocked"));
          if (failure === "timeout") return new Promise<void>(() => {});
          return Promise.resolve();
        }
      },
    );
    const { unlock, audibleClock } = await import("./sound");
    const failed = expect(unlock()).rejects.toThrow();
    await vi.advanceTimersByTimeAsync(3001);
    await failed;
    expect(closed).toHaveBeenCalledTimes(1);
    expect(audibleClock()).toBe(false);
    await unlock();
    expect(created).toBe(2);
    expect(audibleClock()).toBe(true);
  },
);
