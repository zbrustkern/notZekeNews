const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");

(async () => {
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  try {
    const url = process.argv[2] || "http://127.0.0.1:4197/";
    const errors = [];
    async function tablet() {
      const page = await browser.newPage({
        hasTouch: true,
        viewport: { width: 1024, height: 768 },
      });
      page.setDefaultTimeout(6000);
      page.on("pageerror", (e) => errors.push(e.message));
      page.on("request", (req) => {
        if (req.url().includes("/api/aria"))
          errors.push("unexpected profile request");
      });
      await page.goto(url);
      await page.waitForSelector(".vf-stavenote");
      return page;
    }
    const tap = (p, name) => p.getByRole("button", { name, exact: true }).tap();
    const report = (p) => p.locator("dialog").innerText();
    const page = await tablet();
    const legacy = [
      {
        version: 1,
        piece: "Stillwater",
        first: 0,
        bpm: 72,
        part: "Both",
        mode: "In tempo",
        recorded: 1700000000000,
        events: [],
      },
    ];
    await page.evaluate(
      (data) => localStorage.setItem("aria.takes.v1", JSON.stringify(data)),
      legacy,
    );
    await tap(page, "Library");
    await page.locator(".work button").filter({ hasText: "Ode to Joy" }).tap();
    async function play(p) {
      await tap(p, "Measure 8");
      for (const n of ["C3", "D4", "C4", "C4"]) {
        await tap(p, "Play " + n);
      }
      await p.getByText("Session complete").waitFor();
    }
    await play(page);
    await tap(page, "Close");
    await page.reload();
    await tap(page, "History");
    assert.match(await report(page), /Recorded · v2/);
    assert.match(await report(page), /Reconstructed · v1/);
    await page.screenshot({ path: "/private/tmp/aria-history.png" });
    const download = page.waitForEvent("download");
    await tap(page, "Export");
    const json = await fs.readFile(await (await download).path(), "utf8");
    const records = JSON.parse(json).takes;
    assert.equal(records.length, 2);
    assert.equal(records[0].result.accuracy, 100);
    assert.deepEqual(records[1], legacy[0]);
    const target = await tablet();
    await tap(target, "History");
    const upload = () =>
      target.locator("input[type=file]").setInputFiles({
        name: "history.json",
        mimeType: "application/json",
        buffer: Buffer.from(json),
      });
    await upload();
    await target.getByText(/2 takes to add/).waitFor();
    assert.equal(
      await target.evaluate(() => localStorage.getItem("aria.takes.v2")),
      null,
    );
    await tap(target, "Restore");
    await target.reload();
    await tap(target, "History");
    assert.match(await report(target), /Imported · Recorded · v2/);
    await upload();
    await target.getByText(/0 takes to add/).waitFor();
    await tap(target, "Done");
    await target.locator("summary").tap();
    await tap(target, "Copy");
    const input = target.getByLabel("Backup text");
    assert.deepEqual(JSON.parse(await input.inputValue()).takes, records);
    const conflict = JSON.parse(json);
    conflict.takes[0].bpm = 92;
    await input.fill(JSON.stringify(conflict));
    await tap(target, "Review import");
    assert.match(await report(target), /conflicting/);
    await target.setViewportSize({ width: 390, height: 844 });
    assert(
      await target
        .locator("dialog")
        .evaluate((d) => d.scrollWidth <= d.clientWidth),
    );
    await target.screenshot({ path: "/private/tmp/aria-history-mobile.png" });
    target.once("dialog", (dialog) => dialog.accept());
    await tap(target, "Clear history");
    await target.getByText("History cleared.").waitFor();
    await target.locator("summary").evaluate((el) => {
      el.parentElement.open = true;
    });
    await input.fill(json);
    await tap(target, "Review import");
    await tap(target, "Restore");
    assert.equal(await target.locator("article.take").count(), 2);
    await tap(page, "Close");
    await page.evaluate(() => {
      Storage.prototype.setItem = () => {
        throw new DOMException("Full", "QuotaExceededError");
      };
    });
    await tap(page, "Library");
    await page.locator(".work button").filter({ hasText: "Ode to Joy" }).tap();
    await play(page);
    await page.getByText(/Storage unavailable/).waitFor();
    await tap(page, "Close");
    await tap(page, "History");
    assert.match(await report(page), /in memory only/);
    assert.equal(await page.locator("article.take").count(), 3);
    await page.locator("summary").tap();
    await tap(page, "Copy");
    assert.equal(
      JSON.parse(await page.getByLabel("Backup text").inputValue()).takes
        .length,
      3,
    );
    assert.deepEqual(errors, []);
    console.log(
      "PASS isolated tablet export, file preview, restore, deduplication, legacy replay, conflict rejection, phone layout, clear, paste, quota recovery, no profile requests",
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
