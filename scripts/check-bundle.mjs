#!/usr/bin/env node
// Startup chunk size check. Run after `npm run build`. The entry chunk (the one
// index.html loads as a script) must stay under 800,000 bytes; lazy chunks are listed
// separately and not limited here.
import { readFileSync, readdirSync, statSync, existsSync } from "node:fs";
import { resolve, dirname, basename } from "node:path";
import { fileURLToPath } from "node:url";

const LIMIT = 800_000;
const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const dist = resolve(root, "dist");
const indexHtml = resolve(dist, "index.html");
if (!existsSync(indexHtml)) {
  console.error("dist/index.html not found. Run npm run build first.");
  process.exit(1);
}

const html = readFileSync(indexHtml, "utf8");
const entries = [...html.matchAll(/<script\b[^>]*\bsrc="([^"]+\.js)"/g)].map(m => basename(m[1]));
if (entries.length === 0) {
  console.error("No entry script found in dist/index.html.");
  process.exit(1);
}

const assets = resolve(dist, "assets");
const sizes = readdirSync(assets)
  .filter(name => name.endsWith(".js"))
  .map(name => ({ name, bytes: statSync(resolve(assets, name)).size }));
const fmt = n => `${n.toLocaleString("en-US")} bytes`;
const entryChunks = sizes.filter(s => entries.includes(s.name));
if (entryChunks.length === 0) {
  console.error(`Entry chunk ${entries.join(", ")} not found in dist/assets.`);
  process.exit(1);
}

let failed = false;
for (const chunk of entryChunks) {
  const over = chunk.bytes > LIMIT;
  failed ||= over;
  console.log(`entry  ${chunk.name}  ${fmt(chunk.bytes)}  ${over ? `OVER the ${fmt(LIMIT)} limit` : "ok"}`);
}
console.log("lazy chunks:");
for (const chunk of sizes.filter(s => !entries.includes(s.name)).sort((a, b) => b.bytes - a.bytes)) {
  console.log(`  ${chunk.name}  ${fmt(chunk.bytes)}`);
}
process.exit(failed ? 1 : 0);
