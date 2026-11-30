// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { EditorView } from "@codemirror/view";
vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));
import { createEditor } from "../editor";
Range.prototype.getClientRects = () => [] as unknown as DOMRectList;
Range.prototype.getBoundingClientRect = () => new DOMRect();

describe("turning live preview on or off", () => {
  it("keeps the scroll anchored, so a heading that grows is not clipped at the top", async () => {
    const parent = document.createElement("div"); document.body.append(parent);
    const editor = createEditor(parent, vi.fn());
    editor.openState("t", "# Title\n\nBody");
    editor.switchTo("t");
    const view = EditorView.findFromDOM(parent.querySelector<HTMLElement>(".cm-editor")!)!;
    const snapshot = vi.spyOn(view, "scrollSnapshot");
    editor.setLivePreview(true);
    // The extension loads on first use and is applied a second time once it arrives.
    await vi.waitFor(() => expect(snapshot.mock.calls.length).toBeGreaterThanOrEqual(2));
    editor.setLivePreview(false);
    expect(snapshot.mock.calls.length).toBeGreaterThanOrEqual(3);
    view.destroy(); parent.remove();
  });
});
