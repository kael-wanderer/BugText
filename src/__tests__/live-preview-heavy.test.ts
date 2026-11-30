// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { EditorState } from "@codemirror/state";
import { EditorView, WidgetType } from "@codemirror/view";
import { markdown } from "@codemirror/lang-markdown";
import { Strikethrough, Table, TaskList } from "@lezer/markdown";
import { findBlocks, liveBlocksExtension, type BlockRenderer } from "../editor-live-preview/blocks";
import { liveBuild } from "../editor-live-preview/extension";
import { MathWidget } from "../editor-live-preview/widgets";
import { renderBlock, renderInlineMath } from "../editor-live-preview/render-block";

Range.prototype.getClientRects = () => [] as unknown as DOMRectList;
Range.prototype.getBoundingClientRect = () => new DOMRect();
const lang = markdown({ extensions: [Strikethrough, TaskList, Table] });
const state = (doc: string, caret = doc.length) => EditorState.create({ doc, selection: { anchor: caret }, extensions: lang });

const TABLE = "| Item | Cost |\n| --- | --- |\n| Hosting | $12 |";

describe("finding heavy blocks", () => {
  it("finds a table, a $$ math block, one-line $$ math and a Mermaid fence", () => {
    const doc = `${TABLE}\n\n$$\nx^2\n$$\n\n$$ y $$\n\n\`\`\`mermaid\ngraph TD; A-->B\n\`\`\`\n`;
    expect(findBlocks(state(doc)).map(b => [b.kind, b.source.split("\n")[0]])).toEqual([
      ["table", "| Item | Cost |"], ["math", "$$"], ["math", "$$ y $$"], ["mermaid", "```mermaid"],
    ]);
  });
  it("ignores $$ inside code, empty $$ blocks, unclosed $$, other fences and front matter", () => {
    const doc = "---\nmath: $$\n---\n\n```\n$$\nx\n$$\n```\n\n$$\n$$\n\n```js\nlet a\n```\n\n$$\nopen";
    expect(findBlocks(state(doc))).toEqual([]);
  });
});

describe("finding blocks in part of a note", () => {
  it("only looks in the range, but never splits a $$ pair that starts before it", () => {
    const doc = `${TABLE}\n\ntext\n\n$$\nx^2\ny\n$$\n\nend`;
    const s = state(doc);
    const inside = doc.indexOf("y\n$$");
    expect(findBlocks(s, inside, doc.length).map(b => b.kind)).toEqual(["math"]);
    expect(findBlocks(s, doc.indexOf("text"), doc.indexOf("text") + 4)).toEqual([]);
  });
});

describe("drawing heavy blocks", () => {
  function view(doc: string, caret: number, render: BlockRenderer) {
    const parent = document.createElement("div"); document.body.append(parent);
    return { parent, view: new EditorView({ parent, state: EditorState.create({ doc, selection: { anchor: caret }, extensions: [lang, liveBlocksExtension(render)] }) }) };
  }
  it("replaces a block with its drawing while the caret is elsewhere, and shows source when it enters", () => {
    const render = vi.fn<BlockRenderer>((host, block, done) => { host.textContent = `drawn ${block.kind}`; done(); });
    const doc = `intro\n\n${TABLE}\n\nend`;
    const { parent, view: v } = view(doc, 0, render);
    expect(parent.querySelector(".cm-live-block-table")?.textContent).toBe("drawn table");
    v.dispatch({ selection: { anchor: doc.indexOf("Hosting") } });
    expect(parent.querySelector(".cm-live-block-table")).toBeNull();
    expect(v.state.doc.toString()).toBe(doc);
    v.destroy();
  });
  it("does not draw a block again when only the caret moves elsewhere", () => {
    const render = vi.fn<BlockRenderer>((host, _block, done) => { host.textContent = "x"; done(); });
    const doc = `a\n\nb\n\n${TABLE}`;
    const { view: v } = view(doc, 0, render);
    v.dispatch({ selection: { anchor: 2 } });
    v.dispatch({ selection: { anchor: 3 } });
    expect(render).toHaveBeenCalledTimes(1);
    v.destroy();
  });
  it("lays out drawn HTML with normal white space, so its newlines are not blank rows", () => {
    const render: BlockRenderer = (host, _b, done) => { host.innerHTML = "<table>\n<tr><td>x</td></tr>\n</table>"; done(); };
    const { parent, view: v } = view(`a\n\n${TABLE}`, 0, render);
    expect(getComputedStyle(parent.querySelector(".cm-live-block")!).whiteSpace).toBe("normal");
    v.destroy();
  });
  it("keeps a link inside a drawn table from navigating", () => {
    const render: BlockRenderer = (host, _b, done) => { const a = document.createElement("a"); a.href = "https://example.com"; a.textContent = "l"; host.append(a); done(); };
    const { parent, view: v } = view(`a\n\n${TABLE}`, 0, render);
    const click = new MouseEvent("click", { bubbles: true, cancelable: true });
    parent.querySelector(".cm-live-block a")!.dispatchEvent(click);
    expect(click.defaultPrevented).toBe(true);
    v.destroy();
  });
});

describe("the preview renderer for blocks", () => {
  it("renders a table and display math through the sanitizer", () => {
    const host = document.createElement("div");
    const done = vi.fn();
    renderBlock(host, { kind: "table", from: 0, to: 0, source: "| a | b |\n| - | - |\n| <img src=x onerror=alert(1)> | 2 |" }, done);
    expect([...host.querySelectorAll("table td")].map(td => td.textContent)).toContain("2");
    expect(host.innerHTML).not.toMatch(/onerror/i);
    expect(done).toHaveBeenCalled();
    renderBlock(host, { kind: "math", from: 0, to: 0, source: "$$\nx^2\n$$" }, done);
    expect(host.querySelector(".katex")).not.toBeNull();
  });
  it("renders inline math, and never script from TeX", () => {
    expect(renderInlineMath("x^2")).toContain("katex");
    // KaTeX does not trust \\href by default: it shows the TeX as text, so no link exists.
    const host = document.createElement("span");
    host.innerHTML = renderInlineMath("\\href{javascript:alert(1)}{x}");
    expect(host.querySelector("a, [href]")).toBeNull();
  });
});

describe("inline math", () => {
  const widgets = (doc: string, caret = doc.length) => {
    const s = state(doc, caret);
    const out: string[] = [];
    liveBuild(s, 0, s.doc.length, { renderMath: tex => tex }).decorations.between(0, s.doc.length, (from, to, deco) => {
      const widget = (deco.spec as { widget?: WidgetType }).widget;
      if (widget instanceof MathWidget) out.push(s.sliceDoc(from, to));
    });
    return out;
  };
  it("draws $x$ off the caret, not prices, $$ or code", () => {
    expect(widgets("Area $a^2$ here\n\nend")).toEqual(["$a^2$"]);
    expect(widgets("It costs $5 and $10.\n\nend")).toEqual([]);
    expect(widgets("`$x$` and $$y$$\n\nend")).toEqual([]);
  });
  it("shows the source while the caret touches it", () => {
    expect(widgets("Area $a^2$ here", 7)).toEqual([]);
  });
});
