import { syntaxTree } from "@codemirror/language";
import { EditorState, type Extension, type Text } from "@codemirror/state";
import { Decoration, EditorView, ViewPlugin, type DecorationSet, type ViewUpdate } from "@codemirror/view";
import { findFrontMatter } from "../properties/frontmatter";
import { BulletWidget, CheckboxWidget, ImageWidget, LabelWidget, MathWidget, RuleWidget, isLiveImageSrc } from "./widgets";
import { liveBlocksExtension, type BlockRenderer } from "./blocks";
import { renderBlock, renderInlineMath } from "./render-block";

export type LiveOptions = {
  /** True when a link's target is a note in the folder that does not exist. */
  missing?: (url: string) => boolean;
  /** Flips the task on the line holding `pos`. Without it, tasks stay source. */
  toggleTask?: (view: EditorView, pos: number) => void;
  /** A loadable URL for an image source, or null when the file is missing. Without it, images stay source. */
  image?: (src: string) => Promise<string | null>;
  /** Draws tables, display math and Mermaid; defaults to the preview's renderer. */
  renderBlock?: BlockRenderer;
  /** Inline `$…$` math as sanitized HTML; defaults to KaTeX. */
  renderMath?: (tex: string) => string;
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
const CALLOUTS = new Set(["note", "tip", "important", "warning", "caution"]);
/** Front matter can only start the file; a closing line past this is not looked for. */
const FRONT_MATTER_SCAN = 16_384;
/** `$tex$` with no space just inside either dollar, and not part of `$$`. */
const INLINE_MATH = /(?<![$\\])\$(?=[^\s$])([^$\n]*?[^\s$\\])\$(?!\$)/g;
/** A footnote reference `[^label]`; the label has no spaces, as in the preview's renderer. */
const FOOTNOTE_REF = /^\[\^([^\]\s]+)\]$/;
/** A footnote definition line `[^label]: …`. */
const FOOTNOTE_DEF = /^ {0,3}\[\^([^\]\s]+)\]:/;
const CODE_NODES = new Set(["InlineCode", "FencedCode", "CodeBlock", "URL", "HTMLTag", "HTMLBlock", "Comment", "CommentBlock"]);

/** Footnote labels with a definition, per document; caret moves keep the same `Text`. */
const footnoteCache = new WeakMap<Text, Set<string>>();
function footnoteLabels(doc: Text): Set<string> {
  let labels = footnoteCache.get(doc);
  if (!labels) {
    labels = new Set();
    for (const iter = doc.iterLines(); !iter.next().done;) {
      const def = FOOTNOTE_DEF.exec(iter.value);
      if (def) labels.add(def[1]);
    }
    footnoteCache.set(doc, labels);
  }
  return labels;
}

/**
 * View-only presentation of Markdown syntax. Inline marks stay literal while a selection
 * touches their node; heading marks stay literal while a selection is on their line.
 * Nothing here edits the document.
 */
export function liveBuild(state: EditorState, from = 0, to = state.doc.length, options: LiveOptions = {}): LiveBuild {
  const marks: { from: number; to: number; decoration: Decoration }[] = [];
  const hidden: { from: number; to: number; decoration: Decoration }[] = [];
  const touches = (start: number, end: number) => state.selection.ranges.some(range => range.from <= end && range.to >= start);
  const onLine = (pos: number) => { const line = state.doc.lineAt(pos); return touches(line.from, line.to); };
  const lineClass = (pos: number, className: string) => { const line = state.doc.lineAt(pos); marks.push({ from: line.from, to: line.from, decoration: Decoration.line({ class: className }) }); };
  // Never replace a line break: every widget lives inside one line.
  const conceal = (start: number, end: number, decoration = hide) => { if (end > start && !state.sliceDoc(start, end).includes("\n")) hidden.push({ from: start, to: end, decoration }); };
  const spaceAfter = (pos: number) => (state.sliceDoc(pos, pos + 1) === " " ? pos + 1 : pos);
  const frontEnd = findFrontMatter(state.sliceDoc(0, Math.min(state.doc.length, FRONT_MATTER_SCAN)))?.end ?? 0;
  const defined = (label: string) => footnoteLabels(state.doc).has(label);

  syntaxTree(state).iterate({ from, to, enter(node) {
    const kind = node.name;
    // Front matter is always source; the properties card covers it.
    if (kind !== "Document" && node.from < frontEnd) return false;
    if (kind === "FencedCode") {
      // Fence lines carry the language and are where people type: dimmed, never hidden.
      const first = state.doc.lineAt(node.from).number, last = state.doc.lineAt(node.to).number;
      for (let n = first; n <= last; n++) {
        const line = state.doc.line(n);
        const edge = (n === first || n === last) && /^\s*(`{3,}|~{3,})/.test(line.text);
        lineClass(line.from, edge ? "cm-live-fence cm-live-fence-edge" : "cm-live-fence");
      }
      return false;
    }
    if (kind === "Blockquote") {
      const firstLine = state.doc.lineAt(node.from);
      const callout = /^(\s*>\s*)\[!([A-Za-z]+)\]/.exec(firstLine.text);
      const type = callout ? (CALLOUTS.has(callout[2].toLowerCase()) ? callout[2].toLowerCase() : "note") : null;
      const classes = type ? `cm-live-quote cm-live-callout callout-${type}` : "cm-live-quote";
      for (let n = firstLine.number, last = state.doc.lineAt(node.to).number; n <= last; n++) lineClass(state.doc.line(n).from, classes);
      if (callout && !touches(firstLine.from, firstLine.to)) {
        const at = firstLine.from + callout[1].length;
        const name = callout[2];
        conceal(at, at + name.length + 3, Decoration.replace({ widget: new LabelWidget(name[0].toUpperCase() + name.slice(1).toLowerCase()) }));
      }
      return;
    }
    if (kind === "QuoteMark") {
      if (!onLine(node.from)) conceal(node.from, spaceAfter(node.to));
      return;
    }
    if (kind === "HorizontalRule") {
      if (!onLine(node.from)) conceal(node.from, node.to, Decoration.replace({ widget: new RuleWidget() }));
      return false;
    }
    if (kind === "ListMark") {
      const item = node.node.parent;
      // A task draws its own checkbox; ordered numbers are content and stay.
      if (item?.parent?.name !== "BulletList" || (node.node.nextSibling?.name === "Task" && options.toggleTask)) return;
      if (!onLine(node.from)) conceal(node.from, node.to, Decoration.replace({ widget: new BulletWidget() }));
      return;
    }
    if (kind === "Task") {
      const marker = node.node.firstChild;
      const listMark = node.node.prevSibling;
      if (!options.toggleTask || marker?.name !== "TaskMarker" || listMark?.name !== "ListMark") return;
      const line = state.doc.lineAt(node.from);
      if (touches(line.from, line.to)) return;
      const checked = /\[[xX]\]/.test(state.sliceDoc(marker.from, marker.to));
      const textFrom = spaceAfter(marker.to);
      const label = state.sliceDoc(textFrom, line.to).trim() || "Task";
      conceal(listMark.from, textFrom, Decoration.replace({ widget: new CheckboxWidget(checked, label, options.toggleTask) }));
      if (checked && line.to > textFrom) marks.push({ from: textFrom, to: line.to, decoration: Decoration.mark({ class: "cm-live-task-done" }) });
      return;
    }
    if (kind === "Image") {
      const line = state.doc.lineAt(node.from);
      // Only an image alone on its line is drawn; one inside a sentence stays source.
      if (!options.image || line.text.trim() !== state.sliceDoc(node.from, node.to) || touches(line.from, line.to)) return false;
      const url = node.node.getChild("URL");
      const linkMarks = node.node.getChildren("LinkMark");
      if (!url || linkMarks.length < 2) return false;
      const src = state.sliceDoc(url.from, url.to);
      if (!isLiveImageSrc(src)) return false;
      const alt = state.sliceDoc(linkMarks[0].to, linkMarks[1].from);
      conceal(node.from, node.to, Decoration.replace({ widget: new ImageWidget(src, alt, options.image) }));
      return false;
    }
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
      // "[^label]" is a footnote reference: drawn as a superscript label, as the preview
      // draws it, only when the note is defined. A definition line is never touched.
      const footnote = FOOTNOTE_REF.exec(state.sliceDoc(node.from, node.to));
      if (footnote && children.length === 2 && state.sliceDoc(node.to, node.to + 1) !== ":" && defined(footnote[1])) {
        if (touches(node.from, node.to)) return false;
        marks.push({ from: node.from + 2, to: node.to - 1, decoration: Decoration.mark({ class: "cm-live-footnote" }) });
        conceal(node.from, node.from + 2);
        conceal(node.to - 1, node.to);
        return false;
      }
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

  // Inline math, outside code and away from the caret.
  const render = options.renderMath ?? renderInlineMath;
  const tree = syntaxTree(state);
  for (let pos = state.doc.lineAt(from).from; pos <= to && pos <= state.doc.length;) {
    const line = state.doc.lineAt(pos);
    if (line.from >= frontEnd && line.text.includes("$")) {
      for (const match of line.text.matchAll(INLINE_MATH)) {
        const start = line.from + match.index!, end = start + match[0].length;
        // Away from the caret, and not overlapping marks already hidden (e.g. `$**x**$`).
        if (touches(start, end) || hidden.some(h => h.from < end && h.to > start)) continue;
        let inCode = false;
        for (let node: { name: string; parent: unknown } | null = tree.resolveInner(start, 1); node; node = node.parent as typeof node) if (CODE_NODES.has(node.name)) { inCode = true; break; }
        if (!inCode) conceal(start, end, Decoration.replace({ widget: new MathWidget(match[1], render) }));
      }
    }
    pos = line.to + 1;
  }

  const replaced = hidden.map(range => range.decoration.range(range.from, range.to));
  const decorations = Decoration.set([...marks.map(mark => mark.decoration.range(mark.from, mark.to)), ...replaced], true);
  return { decorations, hidden: Decoration.set(replaced, true) };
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
    liveBlocksExtension(options.renderBlock ?? renderBlock),
    // Arrow keys step over a hidden mark in one move instead of landing inside it.
    EditorView.atomicRanges.of(view => view.plugin(plugin)?.hidden ?? Decoration.none),
    EditorView.baseTheme({
      ".cm-live-strong": { fontWeight: "700" },
      ".cm-live-emphasis": { fontStyle: "italic" },
      ".cm-live-strike": { textDecoration: "line-through" },
      ".cm-live-code": { backgroundColor: "var(--selection)", borderRadius: "3px" },
      ".cm-live-link": { color: "var(--accent)", textDecoration: "underline" },
      ".cm-live-link-missing": { textDecorationStyle: "dashed", opacity: "0.85" },
      ".cm-live-footnote": { verticalAlign: "super", fontSize: "0.75em", lineHeight: "0", color: "var(--accent)" },
      ".cm-live-h1": { fontSize: "1.6em", fontWeight: "700" },
      ".cm-live-h2": { fontSize: "1.35em", fontWeight: "700" },
      ".cm-live-h3": { fontSize: "1.17em", fontWeight: "700" },
      ".cm-live-h4, .cm-live-h5, .cm-live-h6": { fontWeight: "700" },
      ".cm-live-bullet": { color: "var(--muted)" },
      ".cm-live-task": { margin: "0 0.45em 0 0", verticalAlign: "middle", accentColor: "var(--accent)", cursor: "pointer" },
      ".cm-live-task-done": { color: "var(--muted)", textDecoration: "line-through" },
      ".cm-live-quote": { borderLeft: "3px solid var(--border-soft)", paddingLeft: "10px" },
      ".cm-live-callout": { borderLeftColor: "var(--callout)", backgroundColor: "color-mix(in srgb, var(--callout) 8%, transparent)" },
      ".cm-live-callout-label": { color: "var(--callout)", fontWeight: "700" },
      ".cm-live-rule": { display: "inline-block", width: "100%", verticalAlign: "middle", borderTop: "1px solid var(--border-soft)" },
      ".cm-live-fence": { backgroundColor: "var(--code-bg)" },
      ".cm-live-fence-edge": { color: "var(--muted)" },
      ".cm-live-image": { display: "inline-block", maxWidth: "100%" },
      ".cm-live-image img": { display: "block", maxWidth: "100%", maxHeight: "360px", borderRadius: "4px" },
      ".cm-live-image-missing": { display: "inline-block", padding: "0.4em 0.7em", color: "var(--muted)", border: "1px dashed var(--border-soft)", borderRadius: "4px" },
    }),
  ];
}
