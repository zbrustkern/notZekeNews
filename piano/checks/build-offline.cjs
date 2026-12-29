// Only the isolated offline preview is built with this worker.
const { readFileSync, readdirSync, writeFileSync } = require("node:fs");
const { createHash } = require("node:crypto");
const path = require("node:path");
const dir = path.join(__dirname, "../dist");
const assets = readdirSync(path.join(dir, "assets")).filter((name) =>
  /^[\w.-]+\.(?:js|css|woff2)$/.test(name),
);
const files = [
  "index.html",
  "ipad-guide.html",
  "aria.png",
  "aria.svg",
  "lake.webp",
  ...assets.map((a) => "assets/" + a),
];
const integrity = Object.fromEntries(
  files.map((name) => [
    name === "index.html" ? "/" : "/" + name,
    "sha256-" +
      createHash("sha256")
        .update(readFileSync(path.join(dir, name)))
        .digest("base64"),
  ]),
);
const source = readFileSync(path.join(__dirname, "offline-worker.js"), "utf8");
const revision = createHash("sha256")
  .update(JSON.stringify(integrity))
  .update(source)
  .digest("hex")
  .slice(0, 12);
writeFileSync(
  path.join(dir, "offline-worker.js"),
  "const version = " +
    JSON.stringify(revision) +
    ";\nconst assets = " +
    JSON.stringify(integrity) +
    ";\n" +
    source,
);
console.log("Offline preview", revision, files.length, "public resources");
