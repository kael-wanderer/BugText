import { syntaxTree } from "@codemirror/language";
import { EditorState, type Extension } from "@codemirror/state";
import { Decoration, EditorView, ViewPlugin, type DecorationSet, type ViewUpdate } from "@codemirror/view";

export type LiveOptions = {
  /** True when a link's target is a note in the folder that does not exist. */
  missing?: (url: string) => boolean;
};
export type LiveBuild = { decorations: DecorationSet; hidden: DecorationSet };

const INLINE: Record<string, string> = {
  StrongEmphasis: "cm-live-strong",
  Emphasis: "cm-live-emphasis",
  InlineCode: "cm-live-code",
  Strikethrough: "cm-live-strike",
};
const INLINE_MARKS = new Set(["EmphasisMark", "CodeMark", "StrikethroughMark"]);
const hide = Decoration.replace({});

/**
 * View-only presentation of Markdown syntax. Inline marks stay literal while a selection
 * touches their node; heading marks stay literal while a selection is on their line.
 * Nothing here edits the document.
 */
export function liveBuild(state: EditorState, from = 0, to = state.doc.length, options: LiveOptions = {}): LiveBuild {
  const marks: { from: number; to: number; decoration: Decoration }[] = [];
  const hidden: { from: number; to: number }[] = [];
  const touches = (start: number, end: number) => state.selection.ranges.some(range => range.from <= end && range.to >= start);
  // Never replace a line break: block layout belongs to a later stage.
  const conceal = (start: number, end: number) => { if (end > start && !state.sliceDoc(start, end).includes("\n")) hidden.push({ from: start, to: end }); };

  syntaxTree(state).iterate({ from, to, enter(node) {
    const kind = node.name;
    const heading = /^ATXHeading([1-6])$/.exec(kind);
    if (heading) {
      const line = state.doc.lineAt(node.from);
      // The size belongs to the line, so revealing its marks never changes its height.
      marks.push({ from: line.from, to: line.from, decoration: Decoration.line({ class: `cm-live-h${heading[1]}` }) });
      if (touches(line.from, line.to)) return false;
      for (let child = node.node.firstChild; child; child = child.nextSibling) {
        if (child.name !== "HeaderMark") continue;
        if (child.from === node.from) {
          // "#" with no text after it stays visible, or the line would look empty.
          if (!state.sliceDoc(child.to, node.to).trim()) return false;
          conceal(child.from, state.sliceDoc(child.to, child.to + 1) === " " ? child.to + 1 : child.to);
        } else conceal(child.from, child.to);
      }
      return;
    }
    if (kind === "Link") {
      const children: { name: string; from: number; to: number }[] = [];
      for (let child = node.node.firstChild; child; child = child.nextSibling) children.push({ name: child.name, from: child.from, to: child.to });
      const url = children.find(child => child.name === "URL");
      // "[text]" with no target is ordinary bracketed text, not a link.
      if (!url && !children.some(child => child.name === "LinkLabel")) return;
      if (touches(node.from, node.to)) return false;
      const linkMarks = children.filter(child => child.name === "LinkMark");
      if (linkMarks.length < 2) return;
      const missing = url ? options.missing?.(state.sliceDoc(url.from, url.to)) === true : false;
      marks.push({ from: node.from, to: node.to, decoration: Decoration.mark({ class: missing ? "cm-live-link cm-live-link-missing" : "cm-live-link" }) });
      conceal(linkMarks[0].from, linkMarks[0].to);
      // Everything from "]" on: the target, a title, the closing ")".
      conceal(linkMarks[1].from, node.to);
      return;
    }
    const className = INLINE[kind];
    if (!className) return;
    if (touches(node.from, node.to)) return false;
    marks.push({ from: node.from, to: node.to, decoration: Decoration.mark({ class: className }) });
    for (let child = node.node.firstChild; child; child = child.nextSibling) if (INLINE_MARKS.has(child.name)) conceal(child.from, child.to);
  }});

  const decorations = Decoration.set([
    ...marks.map(mark => mark.decoration.range(mark.from, mark.to)),
    ...hidden.map(range => hide.range(range.from, range.to)),
  ], true);
  return { decorations, hidden: Decoration.set(hidden.map(range => hide.range(range.from, range.to)), true) };
}

export function liveDecorations(state: EditorState, from = 0, to = state.doc.length, options: LiveOptions = {}): DecorationSet {
  return liveBuild(state, from, to, options).decorations;
}

export function livePreviewExtension(options: LiveOptions = {}): Extension {
  const plugin = ViewPlugin.fromClass(class {
    decorations: DecorationSet = Decoration.none;
    hidden: DecorationSet = Decoration.none;
    composing = false;
    destroyed = false;
    destroy() { this.destroyed = true; }
    constructor(view: EditorView) { this.build(view); }
    build(view: EditorView): void {
      if (this.composing || view.composing) { this.decorations = this.hidden = Decoration.none; return; }
      ({ decorations: this.decorations, hidden: this.hidden } = liveBuild(view.state, view.viewport.from, view.viewport.to, options));
    }
    update(update: ViewUpdate) {
      if (update.docChanged || update.selectionSet || update.viewportChanged || update.transactions.length) this.build(update.view);
    }
  }, { decorations: value => value.decorations, eventHandlers: {
    compositionstart(_event, view) { this.composing = true; view.dispatch({}); return false; },
    compositionend(_event, view) { this.composing = false; queueMicrotask(() => { if (!this.destroyed) view.dispatch({}); }); return false; },
  } });
  return [
    plugin,
    // Arrow keys step over a hidden mark in one move instead of landing inside it.
    EditorView.atomicRanges.of(view => view.plugin(plugin)?.hidden ?? Decoration.none),
    EditorView.baseTheme({
      ".cm-live-strong": { fontWeight: "700" },
      ".cm-live-emphasis": { fontStyle: "italic" },
      ".cm-live-strike": { textDecoration: "line-through" },
      ".cm-live-code": { backgroundColor: "var(--selection)", borderRadius: "3px" },
      ".cm-live-link": { color: "var(--accent)", textDecoration: "underline" },
      ".cm-live-link-missing": { textDecorationStyle: "dashed", opacity: "0.85" },
      ".cm-live-h1": { fontSize: "1.6em", fontWeight: "700" },
      ".cm-live-h2": { fontSize: "1.35em", fontWeight: "700" },
      ".cm-live-h3": { fontSize: "1.17em", fontWeight: "700" },
      ".cm-live-h4, .cm-live-h5, .cm-live-h6": { fontWeight: "700" },
    }),
  ];
}
