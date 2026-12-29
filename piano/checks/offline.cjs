const { chromium } = require("playwright");
const { mkdtemp, readFile, rm } = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const assert = require("node:assert/strict");
(async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "aria-offline-"));
  const url = process.argv[2] || "http://127.0.0.1:4197/";
  const errors = [];
  let backup;
  try {
    for (let run = 0; run <= 2; run++) {
      const context = await chromium.launchPersistentContext(dir, {
        channel: "chrome",
        headless: true,
        offline: run > 0,
        hasTouch: true,
        viewport: { width: 1024, height: 768 },
        acceptDownloads: true,
      });
      try {
        const page = context.pages()[0];
        page.on("pageerror", (e) => errors.push(e.message));
        page.on("request", (r) => {
          if (new URL(r.url()).pathname.startsWith("/api/"))
            errors.push(r.url());
        });
        page.on("console", (m) => {
          if (m.type() === "error") console.log(m.text());
        });
        page.setDefaultTimeout(8000);
        await page.addInitScript(() => {
          const input = { name: "Test piano", id: "1", state: "connected" };
          Object.defineProperty(navigator, "requestMIDIAccess", {
            value: async () => ({ inputs: new Map([["1", input]]) }),
          });
          window.key = (n) =>
            input.onmidimessage({
              data: new Uint8Array([144, n, 90]),
              timeStamp: performance.now(),
            });
        });
        const response = await page.goto(url, {
          waitUntil: "domcontentloaded",
        });
        if (run) assert.equal(response.fromServiceWorker(), true);
        const state = page.locator(".offline-check");
        await state
          .getByText(/Cached \d+ files/)
          .waitFor({ timeout: 16000 })
          .catch(async (e) => {
            console.log(await state.innerText());
            throw e;
          });
        await state.getByText(/IndexedDB Available/).waitFor();
        console.log(
          "Launch",
          run,
          await state.locator("summary").innerText(),
          await state.locator("[role=status]").innerText(),
        );
        await page.waitForSelector(".vf-stavenote");
        await page.evaluate(() => document.fonts.ready);
        const paths = await page.evaluate(async () => {
          const result = [];
          for (const k of await caches.keys())
            for (const r of await (await caches.open(k)).keys())
              result.push(new URL(r.url).pathname);
          return result;
        });
        assert(
          paths.includes("/") &&
            paths.includes("/ipad-guide.html") &&
            paths.every((p) =>
              /^\/(?:assets\/[\w.-]+\.(js|css|woff2)|aria\.(png|svg)|ipad-guide\.html|lake\.webp)?$/.test(
                p,
              ),
            ),
        );
        if (!run) continue;
        assert.match(await state.innerText(), /Started offline/);
        assert.equal(
          await page.evaluate(() =>
            fetch("/uncached-test", { cache: "no-store" }).then(
              () => true,
              () => false,
            ),
          ),
          false,
        );
        await state.locator("summary").tap();
        const tap = (name) =>
          page.getByRole("button", { name, exact: true }).tap();
        await tap("Connect MIDI");
        await tap("Allow MIDI access");
        await page.getByText("Press a key to check the connection.").waitFor();
        await page.evaluate(() => window.key(60));
        await tap("Back to practice");
        await tap("Listen");
        await page
          .locator(".feedback strong")
          .filter({ hasText: /Playing/ })
          .waitFor();
        await tap("Stop");
        if (run === 2) {
          await tap("Library");
          await page.getByText("Blue Hour", { exact: true }).tap();
          await tap("Measure 8");
          await page.evaluate(() => [52, 59].forEach((n) => window.key(n)));
          await page.getByText("Session complete").waitFor();
          await tap("Close");
        }
        if (run === 1) {
          await tap("Library");
          await page
            .locator(".work button")
            .filter({ hasText: "Ode to Joy" })
            .tap();
          await tap("Measure 8");
          await page.evaluate(() =>
            [48, 62, 60, 60].forEach((n) => window.key(n)),
          );
          await page.getByText("Session complete").waitFor();
          await tap("Close");
          await tap("History");
          const file = page.waitForEvent("download");
          await tap("Export");
          backup = await readFile(await (await file).path());
          assert.equal(JSON.parse(backup).takes[0].result.accuracy, 100);
        } else {
          await tap("History");
          assert.match(
            await page.locator("dialog").innerText(),
            /Recorded · v2/,
          );
          // This browser profile was created solely for this synthetic test.
          page.once("dialog", (d) => d.accept());
          await tap("Clear history");
          await page.getByText("History cleared.").waitFor();
          await page.locator("input[type=file]").setInputFiles({
            name: "test.json",
            mimeType: "application/json",
            buffer: backup,
          });
          await tap("Restore");
          assert.match(
            await page.locator("dialog").innerText(),
            /Imported · Recorded · v2/,
          );
          await page
            .locator("summary")
            .filter({ hasText: "Copy or paste" })
            .tap();
          await tap("Copy");
          const text = await page.getByLabel("Backup text").inputValue();
          assert.deepEqual(JSON.parse(text), JSON.parse(backup));
          await page.getByLabel("Backup text").fill(text);
          await tap("Review import");
          await page.getByText(/0 takes to add/).waitFor();
        }
      } finally {
        await context.close();
      }
    }
    assert.deepEqual(errors, []);
    console.log(
      "PASS two offline browser relaunches, score, simulated MIDI, Listen, retained history, file restore and manual backup text",
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
