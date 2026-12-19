// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { undoDepth } from "@codemirror/commands";
import { EditorView } from "@codemirror/view";
import { createEditor } from "../editor";

// jsdom has no layout; CodeMirror only needs these to exist.
Range.prototype.getClientRects = () => [] as unknown as DOMRectList;
Range.prototype.getBoundingClientRect = () => new DOMRect();

function setup() {
  const parent = document.createElement("div");
  document.body.append(parent);
  const onChange = vi.fn();
  const editor = createEditor(parent, onChange);
  editor.openState("note", "# Title\n\nBody", "markdown");
  editor.switchTo("note");
  const view = EditorView.findFromDOM(parent.querySelector<HTMLElement>(".cm-editor")!)!;
  return { editor, view, onChange };
}

describe("refreshTextMetrics", () => {
  it("swaps the editor theme each time, so CodeMirror measures line heights again", () => {
    const { editor, view } = setup();
    const before = view.state;
    const classes = () => view.dom.className;
    const first = classes();
    editor.refreshTextMetrics();
    const second = classes();
    editor.refreshTextMetrics();
    // Each empty theme carries its own class; a theme change is what makes CodeMirror
    // measure its content again (a plain requestMeasure may not).
    expect(second).not.toBe(first);
    expect(classes()).toBe(first);
    expect(view.state.doc.toString()).toBe(before.doc.toString());
    expect(view.state.selection.eq(before.selection)).toBe(true);
  });

  it("never edits the note: no change event, no undo step, works repeatedly", () => {
    const { editor, view, onChange } = setup();
    const depth = undoDepth(view.state);
    for (let i = 0; i < 5; i += 1) editor.refreshTextMetrics();
    expect(onChange).not.toHaveBeenCalled();
    expect(undoDepth(view.state)).toBe(depth);
    expect(view.state.doc.toString()).toBe("# Title\n\nBody");
  });
});
