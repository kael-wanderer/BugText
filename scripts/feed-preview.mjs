#!/usr/bin/env node
// Prints the proposed kael.io.vn feed JSON for the current build. Reads files only;
// no network, nothing written. Usage: npm run feed-preview [-- <last handed-out build>]
// The version string matches appFeedVersion() in src/updater.ts: "<version>-build.<n>".
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const readJson = file => JSON.parse(readFileSync(resolve(root, file), "utf8"));

const pkg = readJson("package.json");
const tauri = readJson("src-tauri/tauri.conf.json");
const version = tauri.version ?? pkg.version;
const build = String(tauri.bundle?.macOS?.bundleVersion ?? "");

if (!/^\d+\.\d+\.\d+$/.test(String(version))) {
  console.error(`Version "${version}" is not MAJOR.MINOR.PATCH.`);
  process.exit(1);
}
if (!/^\d+$/.test(build)) {
  console.error(`bundle.macOS.bundleVersion "${build}" is not a number.`);
  process.exit(1);
}
if (pkg.version !== version) {
  console.error(`Warning: package.json version ${pkg.version} differs from tauri.conf.json ${version}.`);
}

const last = process.argv[2];
if (last !== undefined) {
  if (!/^\d+$/.test(last)) {
    console.error(`Last handed-out build "${last}" is not a number.`);
    process.exit(1);
  }
  if (Number(build) <= Number(last)) {
    console.error(`Build ${build} is not greater than the last handed-out build ${last}. Raise bundleVersion.`);
    process.exit(1);
  }
}

console.log(JSON.stringify({
  version: `${version}-build.${Number(build)}`,
  release_url: "https://kael.io.vn/api/download/releases/<RELEASE_ID>",
}));
