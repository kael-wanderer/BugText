// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { EditorState } from "@codemirror/state";
import { EditorView, WidgetType } from "@codemirror/view";
import { markdown } from "@codemirror/lang-markdown";
import { undo, history } from "@codemirror/commands";
import { Strikethrough, TaskList } from "@lezer/markdown";
import { liveBuild, livePreviewExtension, type LiveOptions } from "../editor-live-preview/extension";
import { BulletWidget, CheckboxWidget, ImageWidget, LabelWidget, RuleWidget, isLiveImageSrc } from "../editor-live-preview/widgets";
import { taskToggleEdits } from "../tasks";

const lang = markdown({ extensions: [Strikethrough, TaskList] });
const toggleTask: LiveOptions["toggleTask"] = (view, pos) => {
  const line = view.state.doc.lineAt(pos);
  view.dispatch({ changes: taskToggleEdits(line.text, line.from, null), userEvent: "input.task" });
};
const image: LiveOptions["image"] = async src => (src === "gone.png" ? null : `preview://localhost/w/${src}`);
const full: LiveOptions = { toggleTask, image };

function read(doc: string, caret = doc.length, options: LiveOptions = full) {
  const s = EditorState.create({ doc, selection: { anchor: caret }, extensions: lang });
  const { decorations } = liveBuild(s, 0, s.doc.length, options);
  const widgets: { widget: WidgetType; text: string }[] = [];
  const lines: { cls: string; line: number }[] = [];
  const marks: { cls: string; text: string }[] = [];
  const hiddenText: string[] = [];
  decorations.between(0, s.doc.length, (from, to, deco) => {
    const spec = deco.spec as { class?: string; widget?: WidgetType };
    if (spec.widget) widgets.push({ widget: spec.widget, text: s.sliceDoc(from, to) });
    else if (from === to && spec.class) lines.push({ cls: spec.class, line: s.doc.lineAt(from).number });
    else if (spec.class) marks.push({ cls: spec.class, text: s.sliceDoc(from, to) });
    else hiddenText.push(s.sliceDoc(from, to));
  });
  return { widgets, lines, marks, hiddenText, doc: s.doc.toString() };
}

describe("live preview lists and tasks", () => {
  it("draws bullets off the caret line and keeps ordered numbers", () => {
    const r = read("- one\n1. two\n\nend");
    expect(r.widgets.map(w => [w.widget.constructor, w.text])).toEqual([[BulletWidget, "-"]]);
  });
  it("shows the raw bullet on the caret line", () => {
    expect(read("- one\n\nend", 2).widgets).toEqual([]);
  });
  it("draws a task as a checkbox and strikes a done one", () => {
    const r = read("- [ ] open\n- [x] done\n\nend");
    const boxes = r.widgets.filter(w => w.widget instanceof CheckboxWidget);
    expect(boxes.map(w => [(w.widget as CheckboxWidget).checked, (w.widget as CheckboxWidget).label, w.text])).toEqual([[false, "open", "- [ ] "], [true, "done", "- [x] "]]);
    expect(r.marks).toContainEqual({ cls: "cm-live-task-done", text: "done" });
  });
  it("leaves tasks as source without a toggle, so a box never does nothing", () => {
    const r = read("- [ ] open\n\nend", undefined, { image });
    expect(r.widgets.some(w => w.widget instanceof CheckboxWidget)).toBe(false);
  });
  it("ticks a task in one undo step without moving the caret", () => {
    const parent = document.createElement("div");
    document.body.append(parent);
    const doc = "- [ ] buy\n\nend";
    const view = new EditorView({ parent, state: EditorState.create({ doc, selection: { anchor: doc.length }, extensions: [lang, history(), livePreviewExtension(full)] }) });
    const box = parent.querySelector<HTMLInputElement>("input.cm-live-task")!;
    expect(box).not.toBeNull();
    expect(box.getAttribute("aria-label")).toBe("buy");
    box.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true }));
    expect(view.state.doc.toString()).toBe("- [x] buy\n\nend");
    expect(view.state.selection.main.head).toBe(view.state.doc.length);
    undo(view);
    expect(view.state.doc.toString()).toBe(doc);
    view.destroy();
  });
});

describe("live preview quotes, callouts, rules, code", () => {
  it("borders quote lines and hides > off the caret line", () => {
    const r = read("> a\n> b\n\nend");
    expect(r.lines.filter(l => l.cls === "cm-live-quote").map(l => l.line)).toEqual([1, 2]);
    expect(r.hiddenText).toEqual(["> ", "> "]);
  });
  it("labels a callout and colours it by type; unknown types fall back to note", () => {
    const r = read("> [!warning] Careful\n> text\n\nend");
    expect(r.lines[0].cls).toBe("cm-live-quote cm-live-callout callout-warning");
    expect(r.widgets.map(w => [(w.widget as LabelWidget).text, w.text])).toEqual([["Warning", "[!warning]"]]);
    expect(read("> [!odd] x\n\nend").lines[0].cls).toContain("callout-note");
  });
  it("draws a rule off the caret line, but never in front matter", () => {
    expect(read("a\n\n---\n\nend").widgets.map(w => w.widget.constructor)).toEqual([RuleWidget]);
    const front = read("---\nstatus: draft\n---\n\n# T\n\nend");
    expect(front.widgets).toEqual([]);
    expect(front.lines.map(l => l.cls)).toEqual(["cm-live-h1"]);
  });
  it("tints code fences, dims the fence lines and hides nothing", () => {
    const r = read("```js\nlet a = '**x**';\n```\n\nend");
    expect(r.lines.map(l => [l.line, l.cls])).toEqual([[1, "cm-live-fence cm-live-fence-edge"], [2, "cm-live-fence"], [3, "cm-live-fence cm-live-fence-edge"]]);
    expect(r.hiddenText).toEqual([]);
    expect(r.marks).toEqual([]);
  });
});

describe("live preview images", () => {
  it("draws an image alone on its line", () => {
    const r = read("![Hero](images/hero.png)\n\nend");
    const w = r.widgets[0].widget as ImageWidget;
    expect([w.src, w.alt]).toEqual(["images/hero.png", "Hero"]);
  });
  it("keeps images inside a sentence, on the caret line, or without a resolver as source", () => {
    expect(read("See ![a](a.png) here\n\nend").widgets).toEqual([]);
    expect(read("![a](a.png)", 3).widgets).toEqual([]);
    expect(read("![a](a.png)\n\nend", undefined, { toggleTask }).widgets).toEqual([]);
  });
  it("never draws unsafe or non-https sources", () => {
    for (const src of ["javascript:alert(1)", "file:///etc/passwd", "data:image/png;base64,AA", "http://x.test/a.png", "/abs/a.png", "//host/a.png"]) {
      expect(isLiveImageSrc(src)).toBe(false);
      expect(read(`![a](${src})\n\nend`).widgets).toEqual([]);
    }
    expect(isLiveImageSrc("https://x.test/a.png")).toBe(true);
  });
  it("shows a placeholder for a missing file, built without innerHTML", async () => {
    const parent = document.createElement("div");
    document.body.append(parent);
    const doc = "![<b>x</b>](gone.png)\n\nend";
    const view = new EditorView({ parent, state: EditorState.create({ doc, selection: { anchor: doc.length }, extensions: [lang, livePreviewExtension(full)] }) });
    await vi.waitFor(() => expect(parent.querySelector(".cm-live-image-missing")).not.toBeNull());
    expect(parent.querySelector(".cm-live-image-missing")!.textContent).toBe("Image not found · gone.png");
    expect(parent.querySelector(".cm-live-image b")).toBeNull();
    view.destroy();
  });
  it("never changes the document", () => {
    const doc = "---\na: 1\n---\n- [ ] t\n> q\n\n---\n\n![i](i.png)\n";
    expect(read(doc, 0).doc).toBe(doc);
  });
});
