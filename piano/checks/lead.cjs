const { chromium } = require("playwright");
const assert = require("node:assert/strict");
(async () => {
  const browser = await chromium.launch({ channel: "chrome" });
  try {
    const page = await browser.newPage({
      hasTouch: true,
      viewport: { width: 1024, height: 768 },
    });
    const errors = [];
    page.on("pageerror", (e) => {
      errors.push(e.message);
      console.error(e.message);
    });
    page.setDefaultTimeout(5000);
    await page.addInitScript(() => {
      const input = {
        name: "Test piano",
        state: "connected",
        id: "1",
        connection: "pending",
        async open() {
          return this;
        },
      };
      Object.defineProperty(navigator, "requestMIDIAccess", {
        value: async () => ({ inputs: new Map([["1", input]]) }),
      });
      window.play = (...notes) =>
        notes.forEach((n) =>
          input.onmidimessage({
            data: new Uint8Array([144, Math.abs(n), n < 0 ? 0 : 90]),
            timeStamp: performance.now(),
          }),
        );
    });
    const url = process.argv[2] || "http://127.0.0.1:4197/";
    const tap = (name) => page.getByRole("button", { name, exact: true }).tap();
    const play = async (...notes) => {
      await page.evaluate((ns) => window.play(...ns), notes);
      await page.waitForTimeout(220);
    };
    const bar = async (n) =>
      assert.equal(
        await page.locator(".scoreline strong").innerText(),
        String(n),
      );
    const load = async () => {
      await page.goto(url);
      if (await page.locator(".offline-check").count())
        await page.locator(".offline-check summary").tap();
      await tap("Library");
      await page.getByText("Blue Hour", { exact: true }).tap();
    };
    await load();
    const select = (key) => page.getByLabel("Chart key").selectOption(key);
    for (const [key, symbols] of Object.entries({
      C: "C G Am F Dm7 G7 Cmaj7 Cmaj7",
      F: "F C Dm B♭ Gm7 C7 Fmaj7 Fmaj7",
      G: "G D Em C Am7 D7 Gmaj7 Gmaj7",
      Bb: "B♭ F Gm E♭ Cm7 F7 B♭maj7 B♭maj7",
    })) {
      await select(key);
      await page.waitForSelector(".shape");
      assert.equal(
        (await page.locator(".chord").allTextContents()).join(" "),
        symbols,
      );
      await page.screenshot({
        path: "/private/tmp/aria-chart-" + key + ".png",
      });
      await tap("Shapes");
      assert.equal(await page.locator(".shape,.keys .target").count(), 0);
      assert.equal(await page.locator(".chord").count(), 8);
      await tap("Shapes");
      await tap("Listen");
      await page.waitForSelector(".feedback strong:text('Playing')");
      await tap("Stop");
    }
    await tap("Reading view");
    assert.equal(await page.locator(".keys").count(), 0);
    await page.waitForTimeout(250);
    await page.screenshot({ path: "/private/tmp/aria-chart-reading.png" });
    await tap("Reading view");
    await tap("Play B♭2");
    await tap("Play D3");
    await tap("Play F3");
    await bar(2);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(200);
    await page.screenshot({ path: "/private/tmp/aria-chart-phone.png" });
    assert(await page.evaluate(() => document.body.scrollWidth <= innerWidth));
    await tap("Next page");
    await tap("Previous page");
    await page.setViewportSize({ width: 1024, height: 768 });
    await tap("Toggle keyboard");
    await load();
    assert.equal(await page.locator(".keys").count(), 0);
    await tap("Connect MIDI");
    await tap("Allow MIDI access");
    await play(60, -60);
    await tap("Back to practice");
    assert.equal(await page.locator(".keys").count(), 0);
    await tap("Measure 5");
    await play(53, 60);
    await bar(6);
    await play(-60, 59);
    await bar(7);
    await play(52, -53);
    await bar(8);
    await play(-52, -59);
    await bar(8);
    await play(52, 59);
    await page.getByText("Session complete").waitFor();
    assert.match(await page.locator("dialog").innerText(), /100%/);
    await tap("Close");
    await tap("History");
    assert.match(
      await page.locator("dialog").innerText(),
      /4 changes · 0 retries/,
    );
    await tap("Close");
    await tap("Restart piece");
    await page.evaluate(() => window.play(-52, -59, 48, 52, 55));
    await tap("Measure 5");
    await page.waitForTimeout(350);
    await bar(5);
    await play(-48, -52, -55, 53, 60);
    await bar(6);
    await play(59);
    await bar(6);
    await play(-60);
    await bar(7);
    await select("Bb");
    await tap("Measure 5");
    await play(-59, -53, 51, 58);
    await bar(6);
    await play(-58, 57);
    await bar(7);
    await play(-51, -57, 50, 56);
    await bar(7);
    assert.match(await page.locator(".feedback").innerText(), /quality/);
    await play(-56, 57);
    await bar(8);
    await play(-50, -57, 57, 62);
    await page.getByText("Session complete").waitFor();
    await tap("Close");
    await tap("History");
    assert.match(
      await page.locator("dialog").innerText(),
      /4 changes · 1 retry/,
    );
    assert.deepEqual(errors, []);
    console.log(
      "PASS four keys, guide, Listen, reading view, mobile, touch, pending bridge, legato, retries, stale timer, histories",
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
