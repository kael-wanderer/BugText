import { describe, expect, it } from "vitest";
import { KEYMAP_COMMANDS } from "../keymap";
import menuSource from "../../src-tauri/src/menu.rs?raw";

// Menu-scoped keymap commands and native menu item ids (src-tauri/src/menu.rs) must
// match, so a shortcut change in one place reaches the other. A native item may also
// carry an app-scoped command (its shortcut is handled by the page, not the menu).
const nativeIds = new Set([...menuSource.matchAll(/(?:with_id|table_item)\(\s*(?:app,\s*)?"([^"]+)"/g)].map(m => m[1]));
const keymapIds = new Set(KEYMAP_COMMANDS.filter(c => c.scope === "menu").map(c => c.id));
const anyKeymapIds = new Set(KEYMAP_COMMANDS.map(c => c.id));

// Intended exceptions. Keep these small; each needs a reason.
const NATIVE_ONLY: Record<string, string> = {
  workspaces: "submenu container, not a command",
  "default.markdown": "default-app choice, native only",
  "default.pdf": "default-app choice, native only",
  "export.document.pdf": "export items, no rebindable shortcut",
  "export.document.docx": "export items, no rebindable shortcut",
  "export.image.png": "export items, no rebindable shortcut",
  "export.image.svg": "export items, no rebindable shortcut",
  "view.keymap": "opens Settings at the shortcut list; handled in the menu route only",
  "view.wrap.off": "wrap radio group",
  "view.wrap.window": "wrap radio group",
  "view.wrap.guide": "wrap radio group",
  "help.guide": "help menu, native only",
  "help.online_guide": "help menu, native only",
  "help.check_updates": "help menu, native only",
  "help.automatic_updates": "help menu, native only",
};
const KEYMAP_ONLY: Record<string, string> = {
  // (none yet)
};

describe("menu id parity", () => {
  it("finds native menu ids in menu.rs", () => {
    expect(nativeIds.size).toBeGreaterThan(30);
  });

  it("every menu-scoped command has a native menu item", () => {
    const missing = [...keymapIds].filter(id => !nativeIds.has(id) && !(id in KEYMAP_ONLY));
    expect(missing, `in keymap.ts (scope menu) but not in menu.rs: ${missing.join(", ")}`).toEqual([]);
  });

  it("every native menu item has a command in keymap.ts", () => {
    const missing = [...nativeIds].filter(id => !anyKeymapIds.has(id) && !(id in NATIVE_ONLY));
    expect(missing, `in menu.rs but not in keymap.ts: ${missing.join(", ")}`).toEqual([]);
  });

  it("allow-list entries are still real differences", () => {
    for (const id of Object.keys(NATIVE_ONLY)) expect(nativeIds.has(id) && !anyKeymapIds.has(id), id).toBe(true);
    for (const id of Object.keys(KEYMAP_ONLY)) expect(keymapIds.has(id) && !nativeIds.has(id), id).toBe(true);
  });
});
