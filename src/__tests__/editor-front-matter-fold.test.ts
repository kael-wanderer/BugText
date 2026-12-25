// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { undoDepth } from "@codemirror/commands";
import { foldEffect } from "@codemirror/language";
import { EditorView } from "@codemirror/view";
import { createEditor } from "../editor";

Range.prototype.getClientRects = () => [] as unknown as DOMRectList;
Range.prototype.getBoundingClientRect = () => new DOMRect();
vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
afterEach(() => document.body.replaceChildren());

const NOTE = "---\nstatus: current\ntags: [website, launch]\n---\n# Relaunch\nPublish on Friday.\n";
function setup(text = NOTE) {
  const host = document.createElement("div"); document.body.append(host);
  const changed = vi.fn();
  const editor = createEditor(host, changed);
  editor.openState("a", text);
  const view = EditorView.findFromDOM(host)!;
  return { editor, view, changed, shown: () => host.querySelector(".cm-content")!.textContent! };
}

it("hides and shows the header without changing the note", () => {
  const { editor, view, changed, shown } = setup();
  editor.setCursor("a", NOTE.length);
  for (let i = 0; i < 3; i++) {
    editor.foldFrontMatter(true);
    expect(editor.frontMatterFolded()).toBe(true); expect(shown()).not.toContain("status"); expect(shown()).toContain("Relaunch");
    editor.foldFrontMatter(false);
    expect(editor.frontMatterFolded()).toBe(false); expect(shown()).toContain("status: current");
  }
  expect(editor.getText("a")).toBe(NOTE);
  expect(changed).not.toHaveBeenCalled(); expect(undoDepth(view.state)).toBe(0);
  expect(editor.cursorPosition().line).toBe(7);
});

it("opens for a match, a jump or a cursor inside, and selects it", () => {
  const { editor } = setup();
  editor.setCursor("a", NOTE.length); editor.foldFrontMatter(true);
  const at = NOTE.indexOf("launch");
  editor.selectRange(at, at + 6);
  expect(editor.frontMatterFolded()).toBe(false); expect(editor.getSelection().text).toBe("launch");
  editor.setCursor("a", NOTE.length); editor.foldFrontMatter(true);
  editor.gotoLine(3); expect(editor.frontMatterFolded()).toBe(false);
});

it("moves a cursor out of the text it hides", () => {
  const { editor } = setup();
  editor.setCursor("a", 8); editor.foldFrontMatter(true);
  expect(editor.frontMatterFolded()).toBe(true);
  expect(editor.cursorOffset("a")).toBe(NOTE.indexOf("\n# Relaunch"));
});

it("stays folded through a property edit and for the life of the tab", () => {
  const { editor } = setup();
  editor.setCursor("a", NOTE.length); editor.foldFrontMatter(true);
  const at = NOTE.indexOf("current");
  editor.applyPropertyEdit("a", { from: at, to: at + 7, insert: "draft" });
  expect(editor.frontMatterFolded()).toBe(true); expect(editor.getText("a")).toContain("status: draft");
  editor.openState("b", "---\nx: 1\n---\nother"); expect(editor.frontMatterFolded()).toBe(false);
  editor.switchTo("a"); expect(editor.frontMatterFolded()).toBe(true);
});

it("folds a CRLF note, an empty header and a header that ends the file, and nothing else", () => {
  for (const text of [NOTE.replace(/\n/g, "\r\n"), "---\n---\nbody", "---\na: 1\n---"]) {
    const { editor } = setup(text); editor.foldFrontMatter(true); expect(editor.frontMatterFolded(), text).toBe(true);
  }
  for (const text of ["---\na: 1\nno end", "# Plain", ""]) {
    const { editor } = setup(text); editor.foldFrontMatter(true); expect(editor.frontMatterFolded(), text).toBe(false);
  }
});

it("does not take the fold of a heading on line 1 for the header", () => {
  const text = "# Part one\nText\n\n# Part two\nMore\n";
  const { editor, view, shown } = setup(text);
  editor.setCursor("a", text.length);
  view.dispatch({ effects: foldEffect.of({ from: 10, to: 16 }) });
  expect(shown()).not.toContain("Text");
  expect(editor.frontMatterFolded()).toBe(false);
  editor.foldFrontMatter(false); expect(shown()).not.toContain("Text");
});

it("still counts as folded when the header loses its closing line", () => {
  const { editor, view } = setup();
  editor.setCursor("a", NOTE.length); editor.foldFrontMatter(true);
  const at = NOTE.indexOf("\n---\n#") + 1;
  view.dispatch({ changes: { from: at, to: at + 3, insert: "x" } });
  expect(editor.frontMatterFolded()).toBe(true);
});
