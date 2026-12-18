#!/usr/bin/env node
// Local tool check: the test and type-check scripts must use the tools installed in
// node_modules, never fetch packages through npx. Fails with a fixed message otherwise.
import { existsSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const missing = ["vitest", "tsc"].filter(tool => !existsSync(resolve(root, "node_modules", ".bin", tool)));
if (missing.length > 0) {
  console.error(`Missing local tools: ${missing.join(", ")}. Run npm install first.`);
  process.exit(1);
}
