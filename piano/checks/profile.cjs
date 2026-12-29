// Only connects to the local demo Auth emulator and loopback applications.
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
async function run() {
  const email = randomUUID() + "@example.test";
  const res = await fetch(
    "http://127.0.0.1:19299/identitytoolkit.googleapis.com/v1/accounts:signInWithIdp?key=demo",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        postBody: new URLSearchParams({
          providerId: "google.com",
          id_token: JSON.stringify({ sub: email, email, email_verified: true }),
        }).toString(),
        requestUri: "http://localhost",
        returnSecureToken: true,
      }),
    },
  );
  const { idToken } = await res.json();
  assert(idToken);
  const browser = await chromium.launch({ channel: "chrome" });
  try {
    const page = await browser.newPage({
      viewport: { width: 1024, height: 768 },
      hasTouch: true,
    });
    page.on("pageerror", (e) => console.error(e.message));
    page.on("response", (r) => {
      if (r.url().includes("/api/aria")) console.log("API", r.status());
    });
    await page.goto("http://localhost:3100/aria");
    await page.getByText("Continue with Google").waitFor({ timeout: 18000 });
    const issue = (browserPage = page) =>
      browserPage.evaluate(async (token) => {
        const r = await fetch("/api/aria-link", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: "Bearer " + token,
          },
          body: JSON.stringify({ action: "issue" }),
        });
        return (await r.json()).code;
      }, idToken);
    const code = await issue();
    assert(code);
    const tap = (name) => page.getByRole("button", { name, exact: true }).tap();
    const accountPage = await browser.newPage();
    await accountPage.goto("http://localhost:3100/aria");
    await page.goto("http://localhost:4173");
    page.setDefaultTimeout(7000);
    await tap("Library");
    await page.getByText("Blue Hour", { exact: true }).tap();
    await page.getByLabel("Chart key").selectOption("Bb");
    await tap("Profile");
    await page.getByLabel("One-time code").fill(code);
    await tap("Link profile");
    await page.getByText("Stillwater", { exact: true }).waitFor();
    await page.getByLabel("Display name").fill("Player");
    await tap("Save profile");
    await page.getByText("Saved to your NotZeke profile.").waitFor();
    await tap("Close");
    await tap("Library");
    await page.getByText("Stillwater", { exact: true }).tap();
    await tap("Faster");
    await tap("Finger numbers");
    await tap("Profile");
    await page.getByLabel("Display name").fill("Player");
    await page.getByLabel("Practice goal").selectOption("Chords");
    await tap("Save profile");
    await page.getByText("Saved to your NotZeke profile.").waitFor();
    await page.reload();
    await page.getByText("Player", { exact: true }).waitFor();
    assert.match(await page.locator(".tempo").innerText(), /76/);
    assert.equal(await page.locator(".finger").count(), 0);
    await tap("Profile");
    assert.equal(await page.getByLabel("Practice goal").inputValue(), "Chords");
    await page.screenshot({ path: "/private/tmp/aria-linked.png" });
    const other = await browser.newPage();
    await other.goto("http://localhost:4173");
    await other.getByRole("button", { name: "Profile", exact: true }).click();
    await other.getByLabel("One-time code").fill(await issue(accountPage));
    await other.getByRole("button", { name: "Link profile" }).click();
    await other.getByLabel("Display name").waitFor({ timeout: 8000 });
    assert.equal(await other.getByLabel("Display name").inputValue(), "Player");
    assert.equal(
      await other.getByLabel("Practice goal").inputValue(),
      "Chords",
    );
    assert.match(await other.locator(".tempo").innerText(), /76/);
    assert.equal(await other.locator(".finger").count(), 0);
    await tap("Close");
    await tap("Library");
    await page.getByText("Paper Lanterns", { exact: true }).tap();
    await tap("Library");
    await page.getByText("Blue Hour", { exact: true }).tap();
    await page.getByLabel("Chart key").selectOption("Bb");
    await tap("Profile");
    await page.getByLabel("Practice goal").selectOption("Lead sheets");
    const response = page.waitForResponse(
      (r) => r.url().endsWith("/api/aria") && r.request().method() === "POST",
    );
    await tap("Save profile");
    const saved = await response;
    assert.equal(saved.status(), 200);
    assert.deepEqual(saved.request().postDataJSON().profile, {
      name: "Player",
      goal: "Lead sheets",
      bpm: 76,
      piece: "Stillwater",
      part: "Both",
      mode: "Follow",
      keys: true,
      fingers: false,
    });
    await page.getByText("Saved to your NotZeke profile.").waitFor();
    await other.getByRole("button", { name: "Save profile" }).click();
    await other.getByText(/changed in another window/).waitFor();
    await page.reload();
    await page.getByText("Player", { exact: true }).waitFor();
    assert.equal(await page.locator("h1").innerText(), "Stillwater");
    await tap("Profile");
    assert.equal(
      await page.getByLabel("Practice goal").inputValue(),
      "Lead sheets",
    );
    await page.context().setOffline(true);
    await tap("Save profile");
    await page.getByText(/Profile unavailable/).waitFor();
    await page.context().setOffline(false);
    // Simulate a future title while keeping the rest of the real profile response.
    await page.route("**/api/aria", async (route) => {
      const reply = await route.fetch();
      const body = await reply.json();
      body.profile.piece = "Future catalog";
      body.profile.bpm = 91;
      return route.fulfill({ response: reply, json: body });
    });
    await page.reload();
    await page.getByText("Player", { exact: true }).waitFor();
    assert.match(await page.locator(".tempo").innerText(), /91/);
    await tap("Profile");
    assert(
      await page.getByRole("button", { name: "Save profile" }).isDisabled(),
    );
    await tap("Close");
    await tap("Library");
    await page.getByText("Paper Lanterns", { exact: true }).tap();
    await tap("Profile");
    assert(
      await page.getByRole("button", { name: "Save profile" }).isEnabled(),
    );
    await page.unroute("**/api/aria");
    await tap("Disconnect this device");
    await page.getByText(/Device disconnected/).waitFor();
    await page.reload();
    await tap("Profile");
    await page.getByLabel("One-time code").fill(code);
    await tap("Link profile");
    await page.getByText(/code didn’t work/).waitFor();
    console.log(
      "PASS browser pairing, save, reload, disconnect and reuse rejection",
    );
  } finally {
    await browser.close();
  }
}
run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
