// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { EditorState } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { markdown } from "@codemirror/lang-markdown";
import { Strikethrough } from "@lezer/markdown";
import { liveBuild, livePreviewExtension, type LiveOptions } from "../editor-live-preview/extension";

const lang = markdown({ extensions: [Strikethrough] });
function state(doc: string, caret = doc.length) {
  return EditorState.create({ doc, selection: { anchor: caret }, extensions: lang });
}
/** Hidden text spans and decorated classes, read from a build. */
function read(doc: string, caret = doc.length, options: LiveOptions = {}) {
  const s = state(doc, caret);
  const { decorations, hidden } = liveBuild(s, 0, s.doc.length, options);
  const hiddenText: string[] = [];
  hidden.between(0, s.doc.length, (from, to) => { hiddenText.push(s.sliceDoc(from, to)); });
  const classes: { cls: string; text: string }[] = [];
  decorations.between(0, s.doc.length, (from, to, deco) => {
    const cls = (deco.spec as { class?: string }).class;
    if (cls) classes.push({ cls, text: s.sliceDoc(from, to) });
  });
  return { hiddenText, classes, doc: s.doc.toString() };
}

describe("live preview headings", () => {
  const doc = "## Tasks\n\nBody text\n";
  it("hides the heading mark and its space off the caret line", () => {
    const off = read(doc, doc.length);
    expect(off.hiddenText).toEqual(["## "]);
    expect(off.classes.some(c => c.cls === "cm-live-h2")).toBe(true);
  });
  it("shows the mark on the caret line but keeps the line's size class", () => {
    const on = read(doc, 4);
    expect(on.hiddenText).toEqual([]);
    expect(on.classes.some(c => c.cls === "cm-live-h2")).toBe(true);
  });
  it("leaves a bare # visible so the line does not look empty", () => {
    expect(read("#\n\ntext", 6).hiddenText).toEqual([]);
  });
});

describe("live preview inline", () => {
  it("strikes through and hides the tildes", () => {
    const r = read("a ~~gone~~ b\n");
    expect(r.classes).toContainEqual({ cls: "cm-live-strike", text: "~~gone~~" });
    expect(r.hiddenText).toEqual(["~~", "~~"]);
  });
  it("keeps tildes inside inline code literal", () => {
    const r = read("a `~~x~~` b\n");
    expect(r.classes.some(c => c.cls === "cm-live-strike")).toBe(false);
    expect(r.hiddenText).toEqual(["`", "`"]);
  });
  it("hides the whole link target, title included", () => {
    const r = read('See [docs](https://example.com "Docs") now\n');
    expect(r.hiddenText).toEqual(["[", '](https://example.com "Docs")']);
  });
  it("treats [text] with no target as plain text", () => {
    const r = read("Pick [one] or [[two]]\n");
    expect(r.hiddenText).toEqual([]);
    expect(r.classes).toEqual([]);
  });
  it("marks a link to a missing note, and only that one", () => {
    const missing = (url: string) => url === "gone.md";
    const r = read("[a](gone.md) [b](here.md)\n", undefined, { missing });
    expect(r.classes).toContainEqual({ cls: "cm-live-link cm-live-link-missing", text: "[a](gone.md)" });
    expect(r.classes).toContainEqual({ cls: "cm-live-link", text: "[b](here.md)" });
  });
  it("shows the marks of the node the caret touches", () => {
    expect(read("x **bold** y\n", 5).hiddenText).toEqual([]);
  });
  it("never changes the document", () => {
    const doc = "# T\n\n**b** ~~s~~ [l](x.md)\n";
    expect(read(doc, 0).doc).toBe(doc);
  });
});

describe("live preview footnotes", () => {
  it("draws a footnote reference as a superscript label without its brackets", () => {
    const r = read("Text[^1] and [^note] here.\n\n[^1]: One.\n[^note]: Two.\n", 0);
    expect(r.hiddenText).toEqual(["[^", "]", "[^", "]"]);
    expect(r.classes).toContainEqual({ cls: "cm-live-footnote", text: "1" });
    expect(r.classes).toContainEqual({ cls: "cm-live-footnote", text: "note" });
  });
  it("shows the source of the reference the caret touches", () => {
    const r = read("Text[^1] and [^2].\n\n[^1]: a\n[^2]: b\n", 6);
    expect(r.hiddenText).toEqual(["[^", "]"]);
    expect(r.classes.filter(c => c.cls === "cm-live-footnote").map(c => c.text)).toEqual(["2"]);
  });
  it("leaves definitions unchanged, including an empty one", () => {
    const doc = "A[^1].\n\n[^1]: First.\n[^x]:\n";
    const r = read(doc, 0);
    // Only the reference in the first line is drawn.
    expect(r.hiddenText).toEqual(["[^", "]"]);
    expect(r.classes.filter(c => c.cls === "cm-live-footnote")).toEqual([{ cls: "cm-live-footnote", text: "1" }]);
    expect(r.doc).toBe(doc);
  });
  it("leaves a reference with no definition as source, as the preview does", () => {
    const r = read("A[^1] and B[^2].\n\n[^2]: b\n", 0);
    expect(r.classes.filter(c => c.cls === "cm-live-footnote").map(c => c.text)).toEqual(["2"]);
  });
  it("leaves brackets that are not a footnote alone", () => {
    const r = read("a [^] b [^two words] c [x^1] d\n");
    expect(r.hiddenText).toEqual([]);
    expect(r.classes).toEqual([]);
  });
});

describe("live preview caret motion", () => {
  it("makes every hidden mark an atomic range, so a caret never lands inside one", () => {
    const parent = document.createElement("div");
    document.body.append(parent);
    const doc = "end\n\nx **b** [l](t.md)";
    const v = new EditorView({ parent, state: EditorState.create({ doc, selection: { anchor: 0 }, extensions: [lang, livePreviewExtension()] }) });
    const atomic: string[] = [];
    for (const source of v.state.facet(EditorView.atomicRanges)) source(v).between(0, doc.length, (from, to) => { atomic.push(doc.slice(from, to)); });
    expect(atomic).toEqual(["**", "**", "[", "](t.md)"]);
    expect(v.state.doc.toString()).toBe(doc);
    v.destroy();
  });
});
