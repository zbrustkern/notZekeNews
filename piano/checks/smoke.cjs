const { chromium } = require("playwright");
const assert = require("node:assert/strict");
(async () => {
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  try {
    const page = await browser.newPage({
      viewport: { width: 1194, height: 834 },
      hasTouch: true,
    });
    const errors = [];
    page.on("pageerror", (e) => {
      errors.push(e);
      console.error(e);
    });
    page.setDefaultTimeout(3500);
    await page.addInitScript(() => {
      const port = { name: "USB Piano (test)", id: "1", state: "connected" };
      const api = { inputs: new Map([["1", port]]) };
      Object.defineProperty(navigator, "requestMIDIAccess", {
        value: async () => api,
      });
      window.sendMidi = (...bytes) =>
        port.onmidimessage({
          data: new Uint8Array(bytes),
          timeStamp: performance.now(),
        });
      window.unplug = () => {
        api.inputs.clear();
        api.onstatechange();
      };
    });
    await page.goto(process.argv[2] || "http://127.0.0.1:4173/");
    const b = (name) => page.getByRole("button", { name, exact: true });
    const tap = async (name) => b(name).tap();
    const shot = async (name) => {
      await page.waitForTimeout(200);
      await page.screenshot({ path: "/private/tmp/aria-" + name + ".png" });
    };
    const content = async (selector) =>
      (await page.locator(selector).innerText()).replace(/\s+/g, " ");
    const event = async (...args) => {
      await page.evaluate((a) => window.sendMidi(...a), args);
      await page.waitForTimeout(60);
    };
    const on = async (n) => event(144, n, 100);
    await page.waitForSelector(".vf-stavenote");
    await page.evaluate(() => document.fonts.ready);
    await shot("wide");
    for (const [width, height] of [
      [1024, 768],
      [834, 1194],
      [390, 844],
      [1366, 1024],
      [820, 670],
    ]) {
      await page.setViewportSize({ width, height });
      await shot(width);
      assert(
        await page.evaluate(() => document.body.scrollWidth <= innerWidth),
      );
    }
    await tap("Profile");
    if (new URL(page.url()).hostname.startsWith("notzeke-aria--")) {
      assert.match(await content("dialog"), /Practice as a guest/);
    } else await page.getByLabel("One-time code").waitFor();
    await shot("profile");
    await tap("Close");
    await tap("Connect MIDI");
    await tap("Allow MIDI access");
    await on(60);
    assert.match(await content(".signal"), /C4/);
    await tap("Back to practice");
    await on(64);
    assert.equal(await content(".feedback strong"), "Next C3");
    await event(128, 48, 64);
    await event(144, 48, 0);
    assert.equal(await content(".feedback strong"), "Next C3");
    await on(49);
    assert.match(await content(".feedback"), /Try again/);
    await on(48);
    assert.match(await content(".feedback"), /Next G4/);
    await tap("Play G4");
    assert.match(await content(".feedback"), /Next A4/);
    await tap("Restart piece");
    await tap("Listen");
    await page.waitForTimeout(1050);
    assert.match(await content(".feedback"), /Playing G4/);
    await tap("Stop");
    await tap("Next page");
    await tap("Previous page");
    await tap("Finger numbers");
    assert.equal(await page.locator(".finger").count(), 0);
    await tap("Finger numbers");
    await page.setViewportSize({ width: 1194, height: 834 });
    await tap("Library");
    await shot("lib");
    for (const title of ["Paper Lanterns", "Prelude in C", "Ode to Joy"]) {
      await page.locator(".work button").filter({ hasText: title }).tap();
      await shot(title.slice(0, 3));
      if (title !== "Ode to Joy") await tap("Library");
    }
    await tap("Measure 8");
    for (const n of [48, 62, 60, 60]) await on(n);
    assert.match(await content("dialog"), /100%/);
    await tap("Close");
    await tap("History");
    assert.match(await content("dialog"), /100%/);
    await tap("Close");
    await tap("Both hands");
    await tap("Right");
    await tap("In tempo");
    await tap("Done");
    await tap("Measure 8");
    await tap("Start");
    await page.waitForSelector("dialog", { timeout: 8500 });
    assert.match(await content("dialog"), /3 missed/);
    await tap("Close");
    await tap("History");
    assert.match(await content("dialog"), /3 missed/);
    await tap("Close");
    await page.evaluate(() => window.unplug());
    await b("Connect MIDI").waitFor();
    await page.reload();
    await tap("History");
    assert.match(await content("dialog"), /3 missed/);
    const safari = await browser.newPage();
    await safari.addInitScript(() =>
      Object.defineProperty(navigator, "requestMIDIAccess", {
        value: undefined,
      }),
    );
    await safari.goto(page.url());
    await safari.locator(".midi").click();
    assert.match(
      await safari.locator("a.primary").getAttribute("href"),
      /^midiweb:\/\/open-url\?url=.*fullscreen=1$/,
    );
    assert.deepEqual(errors, []);
    console.log(
      "PASS layouts, library, MIDI, touch, preview, hands, count-in, history, unsupported browser",
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
