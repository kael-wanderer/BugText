// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import { showCaptureSheet } from "../capture/sheet";
import { createPalette } from "../palette";
import { sheetOpen } from "../sheet-open";
import { showSaveWorkspaceSheet } from "../workspaces/save-sheet";

// jsdom has no layout, so the tests say what is visible.
const open = () => sheetOpen(document, () => true);

describe("sheetOpen", () => {
  beforeEach(() => { document.body.innerHTML = ""; });

  it("sees the excerpt sheet", () => {
    void showCaptureSheet(document, {
      kind: "excerpt", quote: "q", label: "l", target: { kind: "companion" }, targetHint: () => "", chooseNote: async () => null,
    });
    expect(open()).toBe(true);
  });

  it("sees a workspace sheet", () => {
    showSaveWorkspaceSheet(null, async () => {});
    expect(open()).toBe(true);
  });

  it.each([
    '<div class="recovery-scrim"></div>',
    '<div class="organize-scrim"></div>',
    '<div class="tpl-scrim"></div>',
    '<section role="dialog" aria-modal="true"></section>',
    "<dialog open></dialog>",
  ])("sees %s", (html) => {
    document.body.innerHTML = html;
    expect(open()).toBe(true);
  });

  it("ignores hidden sheets, closed dialogs and the palette itself", () => {
    createPalette(() => []).open();
    document.body.insertAdjacentHTML("beforeend", "<dialog></dialog>");
    expect(open()).toBe(false);
    document.body.innerHTML = '<div class="recovery-scrim"></div>';
    expect(sheetOpen(document, () => false)).toBe(false);
  });
});
