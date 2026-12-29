const { chromium } = require("playwright");
const assert = require("node:assert/strict");
(async () => {
  const url = process.argv[2] || "http://127.0.0.1:4197/";
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  try {
    const page = await browser.newPage({
      hasTouch: true,
      viewport: { width: 1024, height: 768 },
    });
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.setDefaultTimeout(5000);
    await page.addInitScript(() => {
      const inputs = new Map([
        ["v", { name: "MIDIWeb In", state: "connected", id: "v" }],
      ]);
      const access = { inputs };
      Object.defineProperty(navigator, "requestMIDIAccess", {
        value: async () => access,
      });
      let piano;
      window.plug = (id) => {
        piano = {
          name: "Digital Piano",
          manufacturer: "Test",
          id,
          state: "connected",
          connection: "closed",
          async open() {
            this.connection = "open";
            return this;
          },
        };
        inputs.set(id, piano);
        access.onstatechange?.();
      };
      window.plug("first");
      window.unplug = () => {
        inputs.delete(piano.id);
        access.onstatechange();
      };
      window.midi = (n, v = 85, status = 144) =>
        piano.onmidimessage({
          data: new Uint8Array([status, n, v]),
          timeStamp: performance.now(),
        });
      const Original = window.AudioContext;
      window.AudioContext = class extends Original {
        constructor() {
          super();
          window.audio = this;
        }
        get state() {
          return window.forced || super.state;
        }
        resume() {
          if (window.rejectAudio) return Promise.reject(new Error("blocked"));
          window.forced = undefined;
          return super.resume();
        }
      };
      window.interruptAudio = () => {
        window.forced = "interrupted";
        window.audio.dispatchEvent(new Event("statechange"));
      };
    });
    await page.goto(url);
    const button = (name) => page.getByRole("button", { name, exact: true });
    const tap = (name) => button(name).tap();
    const key = (n) => page.evaluate((n) => window.midi(n), n);
    const pause = page.getByRole("dialog", { name: "Practice paused" });
    const history = () =>
      page.evaluate(() =>
        JSON.parse(localStorage.getItem("aria.takes.v2") || "[]").map(
          (e) => e.take,
        ),
      );
    if (await page.locator(".offline-check").count())
      await page.locator(".offline-check summary").tap();
    await tap("Toggle keyboard");
    await tap("Connect MIDI");
    await tap("Allow MIDI access");
    await page.getByText("Press a key to check the connection.").waitFor();
    await key(60);
    await page.locator(".diagnostics summary").tap();
    await tap("Reset counters");
    await page.evaluate(() => {
      for (let i = 0; i < 90; i++) {
        window.midi(i < 20 ? 50 + i : i < 50 ? 64 : [48, 52, 55, 60][i % 4]);
        window.midi(i < 20 ? 50 + i : i < 50 ? 64 : [48, 52, 55, 60][i % 4], 0);
      }
    });
    await page
      .locator(".counts b")
      .first()
      .filter({ hasText: /^90$/ })
      .waitFor();
    assert.deepEqual(await page.locator(".counts b").allTextContents(), [
      "90",
      "90",
      "0",
      "0",
      "90",
      "0",
    ]);
    await page.getByLabel("MIDI channel").selectOption("1");
    await key(60);
    await page.evaluate(() => {
      window.midi(60, 0);
      window.midi(48);
      window.midi(48, 80, 145);
      window.midi(64, 127, 176);
    });
    await page
      .locator(".counts b")
      .first()
      .filter({ hasText: /^3$/ })
      .waitFor();
    assert.deepEqual(await page.locator(".counts b").allTextContents(), [
      "3",
      "2",
      "1",
      "0",
      "1",
      "1",
    ]);
    assert.match(await page.locator(".diagnostics").innerText(), /Ch 1 · C3/);
    await page.screenshot({ path: "/private/tmp/aria-midi-panel.png" });
    await tap("Back to practice");
    await page.evaluate(() => {
      window.midi(48, 0);
      window.midi(64, 0, 176);
      window.midi(64);
      window.midi(64, 99, 145);
      window.unplug();
    });
    await pause.waitFor();
    assert.match(await pause.innerText(), /Piano disconnected/);
    assert.equal(await page.locator(".port select").first().inputValue(), "");
    assert.equal(await button("Restart measure").isEnabled(), false);
    const [follow] = await history();
    assert.equal(follow.rawMidi.interruption.reason, "disconnect");
    assert.equal(follow.rawMidi.messages.length, 2);
    assert.equal(follow.result.hits, 1);
    assert.equal(follow.result.extras + follow.result.misses, 0);
    await page.evaluate(() => window.plug("replacement"));
    await page.getByText("Press a key to check the connection.").waitFor();
    await key(60);
    await tap("Restart measure");
    assert.equal(
      await button("Toggle keyboard").getAttribute("aria-expanded"),
      "false",
    );
    assert.equal((await history()).length, 1);
    await key(64);
    await page
      .locator(".feedback")
      .filter({ hasText: /Next\s+C3/ })
      .waitFor();
    await page.evaluate(() => {
      window.dispatchEvent(new Event("blur"));
      window.dispatchEvent(new Event("blur"));
    });
    await pause.waitFor();
    assert.equal((await history()).length, 2);
    await key(60);
    await tap("Restart measure");
    await tap("Both hands");
    await tap("In tempo");
    await tap("Done");
    await tap("Start");
    await button("Stop").waitFor();
    await page.evaluate(() => window.unplug());
    await pause.waitFor();
    const timed = (await history()).at(-1);
    assert.equal(timed.result.misses, 0);
    assert.equal(timed.rawMidi.interruption.reason, "disconnect");
    await page.evaluate(() => window.plug("third"));
    await page.getByText("Press a key to check the connection.").waitFor();
    await key(60);
    await tap("Restart with count-in");
    await button("Stop").waitFor();
    await page.evaluate(() => window.interruptAudio());
    await pause.waitFor();
    assert.equal((await history()).at(-1).rawMidi.interruption.reason, "audio");
    await key(60);
    await page.evaluate(() => (window.rejectAudio = true));
    await tap("Restart with count-in");
    await pause.waitFor();
    assert.match(await pause.innerText(), /Audio interrupted/);
    assert.equal((await history()).length, 4);
    await page.evaluate(() => (window.rejectAudio = false));
    await key(60);
    await tap("Restart with count-in");
    await page
      .locator(".feedback")
      .filter({ hasText: /Count in/ })
      .waitFor();
    await tap("Stop");
    await tap("Listen");
    await button("Stop").waitFor();
    await page.evaluate(() => window.interruptAudio());
    await pause.waitFor();
    await tap("Restart Listen");
    await button("Stop").waitFor();
    await tap("Stop");
    assert.equal((await history()).length, 5);
    await tap("Start");
    await page
      .locator(".feedback")
      .filter({ hasText: /Count in/ })
      .waitFor();
    await page.evaluate(() => {
      Object.defineProperty(document, "hidden", {
        value: true,
        configurable: true,
      });
      document.dispatchEvent(new Event("visibilitychange"));
      window.dispatchEvent(new Event("blur"));
      delete document.hidden;
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await pause.waitFor();
    const hidden = (await history()).at(-1);
    assert.equal(hidden.rawMidi.interruption.reason, "hidden");
    assert.equal(hidden.result.misses, 0);
    await key(60);
    await tap("Restart with count-in");
    await page
      .locator(".feedback")
      .filter({ hasText: /Count in/ })
      .waitFor();
    await page.evaluate(() => window.audio.close());
    await pause.waitFor();
    await key(60);
    await tap("Restart with count-in");
    await page
      .locator(".feedback")
      .filter({ hasText: /Count in/ })
      .waitFor();
    await tap("Stop");
    await page.reload();
    await tap("History");
    assert.match(
      await page.locator("dialog").innerText(),
      /Piano disconnected · m. 1/,
    );
    assert.equal(
      await page
        .locator(".take-title")
        .filter({ hasText: "Interrupted" })
        .count(),
      6,
    );
    assert.deepEqual(errors, []);
    console.log(
      "PASS setup, 90 attacks, channel filtering, pedal, Follow, count-in, disconnect, changed ID, repeated blur, hidden page, closed audio, resume rejection, audio recovery, Listen and reloaded history",
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
