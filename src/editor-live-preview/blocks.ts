import { syntaxTree } from "@codemirror/language";
import { EditorState, StateEffect, StateField, type Extension, type Range } from "@codemirror/state";
import { Decoration, EditorView, ViewPlugin, WidgetType, type DecorationSet } from "@codemirror/view";
import { findFrontMatter } from "../properties/frontmatter";

/** A multi-line block Live Preview draws: a table, display math or a Mermaid diagram. */
export type LiveBlock = { kind: "table" | "math" | "mermaid"; from: number; to: number; source: string };

/** Turns a block's Markdown into sanitized HTML inside `host`; may finish later (Mermaid). */
export type BlockRenderer = (host: HTMLElement, block: LiveBlock, done: () => void) => void;

const FRONT_MATTER_SCAN = 16_384;

/** Finds tables, `$$` math blocks and Mermaid fences in [from, to]. Code blocks and front matter are skipped. */
export function findBlocks(state: EditorState, from = 0, to = state.doc.length): LiveBlock[] {
  const blocks: LiveBlock[] = [];
  const tree = syntaxTree(state);
  // Start the math scan at the top-level block holding `from`, so a "$$" pair is never split.
  let start = from;
  for (let node = tree.resolve(from, 1); node.parent; node = node.parent) if (!node.parent.parent) { start = Math.min(start, node.from); break; }
  const frontEnd = findFrontMatter(state.sliceDoc(0, Math.min(state.doc.length, FRONT_MATTER_SCAN)))?.end ?? 0;
  const code: { from: number; to: number }[] = [];
  tree.iterate({ from: start, to, enter(node) {
    if (node.from < frontEnd && node.name !== "Document") return false;
    if (node.name === "Table") {
      blocks.push({ kind: "table", from: node.from, to: node.to, source: state.sliceDoc(node.from, node.to) });
      return false;
    }
    if (node.name === "FencedCode" || node.name === "CodeBlock") {
      code.push({ from: node.from, to: node.to });
      const info = node.node.getChild("CodeInfo");
      if (info && state.sliceDoc(info.from, info.to).trim().toLowerCase() === "mermaid") {
        blocks.push({ kind: "mermaid", from: node.from, to: node.to, source: state.sliceDoc(node.from, node.to) });
      }
      return false;
    }
    // Nothing to find inside these; skipping them keeps the walk cheap on long notes.
    if (/^(Paragraph|ATXHeading\d|SetextHeading\d|HTMLBlock)$/.test(node.name)) return false;
  } });
  const inCode = (pos: number) => code.some(range => range.from <= pos && pos <= range.to);
  // Display math: a "$$" line opens and the next "$$" line closes, or "$$ … $$" on one line.
  let open: number | null = null;
  for (let n = state.doc.lineAt(start).number, last = state.doc.lineAt(to).number; n <= last; n++) {
    const line = state.doc.line(n);
    if (line.to <= frontEnd || inCode(line.from)) continue;
    if (open === null && /^\s*\$\$.*\S.*\$\$\s*$/.test(line.text) && !/^\s*\$\$\s*\$\$\s*$/.test(line.text)) {
      blocks.push({ kind: "math", from: line.from, to: line.to, source: line.text });
    } else if (/^\s*\$\$\s*$/.test(line.text)) {
      if (open === null) open = line.from;
      else {
        if (state.sliceDoc(open, line.to).split("\n").slice(1, -1).join("").trim()) blocks.push({ kind: "math", from: open, to: line.to, source: state.sliceDoc(open, line.to) });
        open = null;
      }
    }
  }
  return blocks.sort((a, b) => a.from - b.from);
}

class BlockWidget extends WidgetType {
  constructor(readonly block: LiveBlock, readonly render: BlockRenderer) { super(); }
  eq(other: BlockWidget): boolean { return other.block.kind === this.block.kind && other.block.source === this.block.source; }
  toDOM(view: EditorView): HTMLElement {
    const host = document.createElement("div");
    // "doc" picks up the preview's table, math and diagram styles.
    host.className = `doc cm-live-block cm-live-block-${this.block.kind}`;
    host.title = "Click to edit";
    // A link inside a drawn table must not navigate the app; the click edits the block instead.
    host.addEventListener("click", event => { if (event.target instanceof Element && event.target.closest("a")) event.preventDefault(); });
    this.render(host, this.block, () => view.requestMeasure());
    return host;
  }
  // Clicks reach the editor, so a click puts the caret in the block and shows its source.
  ignoreEvent(): boolean { return false; }
  get estimatedHeight(): number { return this.block.kind === "mermaid" ? 240 : 24 * (this.block.source.split("\n").length + 1); }
}

function decorate(state: EditorState, blocks: LiveBlock[], render: BlockRenderer): DecorationSet {
  const ranges: Range<Decoration>[] = [];
  for (const block of blocks) {
    // The source shows while any selection touches the block.
    if (state.selection.ranges.some(range => range.from <= block.to && range.to >= block.from)) continue;
    ranges.push(Decoration.replace({ widget: new BlockWidget(block, render), block: true }).range(block.from, block.to));
  }
  return Decoration.set(ranges, true);
}

const setRange = StateEffect.define<{ from: number; to: number }>();
/** Text around the viewport, in characters, that blocks are looked for in before the view reports. */
const INITIAL_RANGE = 20_000;

/**
 * Tables, display math and Mermaid drawn as view-only blocks. Block widgets that span lines
 * must come from a state field. The field only looks in the visible text plus one screen
 * either side (a small view plugin reports the viewport), so typing in a long note stays
 * cheap. A selection change only decides which blocks show their source.
 */
export function liveBlocksExtension(render: BlockRenderer): Extension {
  type Value = { from: number; to: number; blocks: LiveBlock[]; decorations: DecorationSet };
  const build = (state: EditorState, from: number, to: number): Value => {
    const blocks = findBlocks(state, from, to);
    return { from, to, blocks, decorations: decorate(state, blocks, render) };
  };
  const field = StateField.define<Value>({
    create(state) { return build(state, 0, Math.min(state.doc.length, INITIAL_RANGE)); },
    update(value, tr) {
      let { from, to } = value;
      let moved = false;
      for (const effect of tr.effects) if (effect.is(setRange)) { ({ from, to } = effect.value); moved = true; }
      if (tr.docChanged && !moved) { from = tr.changes.mapPos(from, -1); to = tr.changes.mapPos(to, 1); }
      from = Math.max(0, Math.min(from, tr.state.doc.length)); to = Math.max(from, Math.min(to, tr.state.doc.length));
      const treeChanged = syntaxTree(tr.state) !== syntaxTree(tr.startState);
      if (tr.docChanged || treeChanged || moved) return build(tr.state, from, to);
      if (tr.selection) return { ...value, decorations: decorate(tr.state, value.blocks, render) };
      return value;
    },
    provide: f => EditorView.decorations.from(f, value => value.decorations),
  });
  const reporter = ViewPlugin.fromClass(class {
    pending = false;
    destroyed = false;
    constructor(view: EditorView) { this.check(view); }
    update(update: { view: EditorView; viewportChanged: boolean; docChanged: boolean }) { if (update.viewportChanged || update.docChanged) this.check(update.view); }
    destroy() { this.destroyed = true; }
    check(view: EditorView) {
      const { from, to } = view.viewport;
      const value = view.state.field(field);
      if (from >= value.from && to <= value.to) return;
      if (this.pending) return;
      this.pending = true;
      // A view plugin may not dispatch during an update.
      queueMicrotask(() => {
        this.pending = false;
        if (this.destroyed) return;
        const { from: f, to: t } = view.viewport;
        const screen = Math.max(t - f, 2000);
        view.dispatch({ effects: setRange.of({ from: Math.max(0, f - screen), to: Math.min(view.state.doc.length, t + screen) }) });
      });
    }
  });
  return [field, reporter, EditorView.baseTheme({
    // The editor keeps line breaks (pre-wrap); the drawn HTML must not, or its newlines show as blank rows.
    ".cm-live-block.doc": { padding: "0.3em 0", fontFamily: "inherit", fontSize: "inherit", lineHeight: "1.5", whiteSpace: "normal", cursor: "text" },
    ".cm-live-block.doc table": { margin: "0" },
    // The preview's paragraph and display-math margins would leave a tall gap around a block.
    ".cm-live-block.doc > :first-child": { marginTop: "0" },
    ".cm-live-block.doc > :last-child": { marginBottom: "0" },
    ".cm-live-block.doc .katex-display": { margin: "0.2em 0" },
  })];
}
