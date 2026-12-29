// Exercise install failure and successive worker versions on a disposable origin.
// Nothing is installed on staging or the production site by this check.
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const http = require("node:http");
const { readFileSync } = require("node:fs");
const path = require("node:path");
const dir = path.join(__dirname, "../dist");
const files = JSON.parse(
  readFileSync(path.join(dir, "offline-worker.js"), "utf8")
    .split("\n")[1]
    .slice("const assets = ".length, -1),
);
let revision = "initial";
const server = http.createServer((req, res) => {
  const url = req.url;
  res.setHeader("Cache-Control", "no-store");
  if (url === "/offline-worker.js") {
    res.setHeader("Content-Type", "text/javascript");
    return res.end(
      readFileSync(path.join(dir, "offline-worker.js"), "utf8").replace(
        /^const version = .*?;/,
        "const version = " + JSON.stringify(revision) + ";",
      ),
    );
  }
  if (
    !Object.hasOwn(files, url) ||
    (url === "/lake.webp" && revision === "broken")
  ) {
    res.writeHead(404);
    return res.end();
  }
  const name = url === "/" ? "index.html" : url.slice(1);
  const types = {
    html: "text/html",
    js: "text/javascript",
    css: "text/css",
    woff2: "font/woff2",
    svg: "image/svg+xml",
    png: "image/png",
    webp: "image/webp",
  };
  res.setHeader("Content-Type", types[name.split(".").pop()]);
  res.end(readFileSync(path.join(dir, name)));
});
(async () => {
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const url = "http://127.0.0.1:" + server.address().port + "/";
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  try {
    const context = await browser.newContext();
    let page = await context.newPage();
    const open = async (version) => {
      await page.goto(url);
      await page
        .locator(".offline-check [role=status]")
        .filter({ hasText: version })
        .waitFor({ timeout: 8000 });
      assert.deepEqual(await page.evaluate(() => caches.keys()), [
        "aria-probe-" + version,
      ]);
    };
    async function update() {
      return page.evaluate(async () => {
        const reg = await navigator.serviceWorker.ready;
        const changed = new Promise((resolve) => {
          reg.onupdatefound = () => {
            const worker = reg.installing;
            worker.onstatechange = () => {
              if (["installed", "redundant"].includes(worker.state))
                resolve(worker.state);
            };
          };
        });
        await reg.update();
        return Promise.race([
          changed,
          new Promise((resolve) =>
            setTimeout(() => resolve("timed out"), 7000),
          ),
        ]);
      });
    }
    await open("initial");
    revision = "broken";
    assert.equal(await update(), "redundant");
    await context.setOffline(true);
    const response = await page.reload();
    assert(response.fromServiceWorker());
    await page.getByText(/Cached .*initial/).waitFor({ timeout: 6000 });
    await context.setOffline(false);
    for (const next of ["upgrade", "initial"]) {
      revision = next;
      assert.equal(await update(), "installed");
      assert(
        await page.evaluate(
          async () => !!(await navigator.serviceWorker.ready).waiting,
        ),
      );
      await page.close();
      page = await context.newPage();
      await open(next);
    }
    console.log(
      "PASS interrupted cache install, offline prior version, update only after close, rollback",
    );
  } finally {
    await browser.close();
  }
})()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => server.close());
