import { spellExtension, misspellingAt, refreshSpelling } from "./spell/extension";
import { typewriterExtension } from "./editor-typewriter";
import { cursorPosition } from "./status-bar/model";
import { applyPropertyEdit } from "./properties/write";
import type { PropertyEdit } from "./properties/edit";
import { linkCompletion } from "./links/complete";
import { followEditorLink, linkContext, noteLinkMissing } from "./links/follow";
import { liveImageUrl } from "./preview-images";
import { Strikethrough, Table, TaskList } from "@lezer/markdown";
import { defaultKeymap, history, historyKeymap, isolateHistory, indentWithTab, insertBlankLine } from "@codemirror/commands";
import { HighlightStyle, codeFolding, foldCode, foldEffect, foldGutter, foldedRanges, syntaxHighlighting, unfoldCode, unfoldEffect } from "@codemirror/language";
import { findFrontMatter } from "./properties/frontmatter";
import { languages } from "@codemirror/language-data";
import { html } from "@codemirror/lang-html";
import { javascript } from "@codemirror/lang-javascript";
import { json } from "@codemirror/lang-json";
import { markdown } from "@codemirror/lang-markdown";
import { sql } from "@codemirror/lang-sql";
import { yaml } from "@codemirror/lang-yaml";
import {
  search,
  gotoLine as openGotoLine,
  searchKeymap,
} from "@codemirror/search";
import { Compartment, EditorState, StateEffect, Transaction, type Extension, type TransactionSpec } from "@codemirror/state";
import {
  drawSelection,
  EditorView,
  highlightActiveLine,
  keymap,
  lineNumbers,
} from "@codemirror/view";
import { tags } from "@lezer/highlight";
import {
  applyMarkdownFormat,
  type MarkdownFormat,
} from "./markdown-format";
import { scanMarkdownLines } from "./markdown-blocks";
import { insideInlineCode, linkForPaste } from "./editor-paste-link";
import { runTableCommand, tableContextAt, tableKeymap } from "./table-keys";
import type { TableCommand, TableContext } from "./table";
import { taskToggleEdits, toggleTaskChanges } from "./tasks";
import { lazyLoad } from "./lazy-load";

// Shared by every editor; a failed load is retried on the next use.
const loadLivePreview = lazyLoad(() => import("./editor-live-preview/extension"));

export type EditorDocumentKind =
  | "markdown"
  | "html"
  | "typescript"
  | "javascript"
  | "json"
  | "yaml"
  | "sql"
  | "plain";

export type CursorPosition = {
  column: number;
  line: number;
};

export type SoftWrapMode = "off" | "window" | "guide";

export type EditorHandle = {
  openState(id: string, text: string, kind?: EditorDocumentKind): void;
  switchTo(id: string): void;
  closeState(id: string): void;
  setDocumentKind(id: string, kind: EditorDocumentKind): void;
  applyMarkdownFormat(format: MarkdownFormat): void;
  getText(id: string): string;
  revision(id: string): number;
  applyPropertyEdit(id: string, edit: PropertyEdit): void;
  /** Whether the shown document's front matter is folded away. */
  frontMatterFolded(): boolean;
  /** Folds or opens it: view only, no text change. The cursor, a search match or a jump inside opens it too. */
  foldFrontMatter(on: boolean): void;
  applyChanges(id: string, changes: { from: number; to: number; insert: string }[], options?: { isolate?: boolean; cursor?: number }): void;
  getSelection(): { from: number; to: number; text: string };
  /** 1-based first and last line of the main selection; null when the selection is empty. */
  selectionLines(): { from: number; to: number } | null;
  replaceRange(from: number, to: number, text: string): void;
  selectRange(from: number, to: number): void;
  /** Document position under a viewport point, or null when outside the text. */
  posAtPoint(x: number, y: number): number | null;
  /** Right-click: moves the caret to the point unless it falls inside the selection. */
  placeCaretAtPoint(x: number, y: number): void;
  /**
   * Inserts text into a document (at `at`, or over the selection) as one undo
   * step, then puts the cursor `cursor` characters into the inserted text.
   */
  insertText(id: string, text: string, at?: number, cursor?: number): void;
  /** Appends text at the end of a document as one undo step, leaving cursor and focus alone. */
  appendText(id: string, text: string): void;
  cursorOffset(id: string): number;
  /** Puts the cursor at `offset` of a document and scrolls it into view. */
  setCursor(id: string, offset: number): void;
  setText(text: string): void;
  setTextFor(id: string, text: string): void;
  setTypewriter(on: boolean): void;
  setSpellCheck(on: boolean): void;
  misspellingAtPoint(x: number, y: number): { from: number; to: number; word: string } | null;
  refreshSpelling(): void;
  setSoftWrap(on: boolean): void;
  setSoftWrapMode(mode: SoftWrapMode, column: number): void;
  setLineNumbers(on: boolean): void;
  setLivePreview(on: boolean): void;
  requestMeasure(): void;
  /** Measures line heights again after a font or size change made outside the editor. */
  refreshTextMetrics(): void;
  gotoLine(line: number): void;
  openGoToLine(): void;
  cursorPosition(): CursorPosition;
  scrollLineToTop(line: number, cursor?: boolean): void;
  /** Scrolls the caret into view without moving it. */
  scrollCaretIntoView(): void;
  visibleTopLine(): number;
  onScroll(callback: () => void): void;
  /** Toggle Task on every line touched by the selection; one undo step. */
  toggleTasks(): boolean;
  /**
   * Flips the task on 1-based `line` of a document without moving the cursor
   * or scroll; false when that line is no longer a task.
   */
  toggleTaskAt(id: string, line: number): boolean;
  /** Today's date for the completion stamp, or null when stamping is off (spec 4.3). */
  setTaskStamp(stamp: () => string | null): void;
  /** The table cell under the cursor, or null outside a table. */
  tableContext(): TableContext | null;
  runTableCommand(command: TableCommand): boolean;
  focus(): void;
};

/** Clipboard text offered to the document; returns what to insert instead, or null. */
export type PasteTextHandler = (id: string, html: string, text: string, inCode: boolean) => string | null;

export function agentChangeTransaction(
  state: EditorState,
  changes: { from: number; to: number; insert: string }[],
  options?: { isolate?: boolean; cursor?: number },
): Transaction {
  return state.update({
    changes,
    selection: options?.cursor === undefined ? undefined : { anchor: options.cursor },
    annotations: [Transaction.userEvent.of("input.agent"), ...(options?.isolate ? [isolateHistory.of("full")] : [])],
  });
}

const theme = EditorView.theme(
  {
    "&": { height: "100%", backgroundColor: "transparent", color: "var(--text)" },
    ".cm-scroller": {
      fontFamily: "var(--win-font, var(--font-mono))",
      fontSize: "calc(var(--win-size, 15px) * var(--editor-zoom, 1))",
      lineHeight: "1.65",
      padding: "var(--pane-pad) 0",
    },
    ".cm-content": { caretColor: "var(--accent)", paddingRight: "var(--pane-pad)" },
    ".cm-lineNumbers .cm-gutterElement": { paddingLeft: "8px", paddingRight: "12px" },
    "&.cm-focused .cm-cursor": { borderLeftColor: "var(--accent)" },
    "&.cm-focused .cm-selectionBackground, .cm-selectionBackground, ::selection": {
      backgroundColor: "var(--selection)",
    },
    ".cm-gutters": {
      backgroundColor: "transparent",
      color: "var(--faint)",
      border: "none",
      paddingLeft: "12px",
    },
    ".cm-activeLine": { backgroundColor: "rgba(255,255,255,0.025)" },
    ".cm-activeLineGutter": { backgroundColor: "transparent", color: "var(--muted)" },
    ".cm-foldPlaceholder": {
      margin: "0 4px", padding: "0 5px", color: "var(--muted)",
      backgroundColor: "var(--bg-elev)", border: "1px solid var(--border)", borderRadius: "4px",
    },
  },
  { dark: true },
);

const editorHighlight = HighlightStyle.define([
  { tag: tags.heading, color: "var(--tok-func)", fontWeight: "bold" },
  { tag: [tags.keyword, tags.modifier], color: "var(--tok-keyword)" },
  {
    tag: [tags.string, tags.special(tags.string), tags.link, tags.url],
    color: "var(--tok-string)",
  },
  {
    tag: [tags.comment, tags.quote],
    color: "var(--tok-comment)",
    fontStyle: "italic",
  },
  {
    tag: [tags.tagName, tags.typeName, tags.className, tags.namespace],
    color: "var(--tok-type)",
  },
  {
    tag: [
      tags.attributeName,
      tags.propertyName,
      tags.definition(tags.propertyName),
    ],
    color: "var(--tok-property)",
  },
  {
    tag: [
      tags.function(tags.variableName),
      tags.definition(tags.variableName),
      tags.labelName,
    ],
    color: "var(--tok-func)",
  },
  {
    tag: [tags.number, tags.bool, tags.null, tags.atom, tags.regexp],
    color: "var(--tok-number)",
  },
  {
    tag: [tags.operator, tags.logicOperator, tags.compareOperator],
    color: "var(--tok-operator)",
  },
  {
    tag: [
      tags.angleBracket,
      tags.brace,
      tags.squareBracket,
      tags.paren,
      tags.separator,
    ],
    color: "var(--tok-punctuation)",
  },
  { tag: tags.emphasis, fontStyle: "italic" },
  { tag: tags.strong, fontWeight: "bold" },
  { tag: tags.monospace, color: "var(--tok-string)" },
]);

const wrap = new Compartment();
const gutter = new Compartment();
const language = new Compartment();
// Fonts and sizes come from CSS variables the editor cannot see change, and a plain
// requestMeasure() can keep stale line heights (line numbers drift from their lines).
// Swapping between two empty themes is a theme change, which makes CodeMirror measure
// its content again.
const textMetrics = new Compartment();
const metricsThemes = [EditorView.theme({}), EditorView.theme({})];

function languageExtension(kind: EditorDocumentKind, id = ""): Extension {
  if (kind === "html") return html({ autoCloseTags: true });
  if (kind === "typescript") return javascript({ typescript: true, jsx: true });
  if (kind === "javascript") return javascript({ jsx: true });
  if (kind === "json") return json();
  if (kind === "yaml") return yaml();
  if (kind === "sql") return sql();
  if (kind === "plain") return [];
  // pasteURLAsLink is off: BugText's own link paste (editor-paste-link.ts) handles it.
  return [markdown({ codeLanguages: languages, pasteURLAsLink: false, extensions: [Strikethrough, TaskList, Table] }), tableKeymap(), linkCompletion(id), headingFolds()];
}

/** Fold the section under a heading: a gutter arrow, or ⌥⌘[ / ⌥⌘] at the cursor. */
function headingFolds(): Extension {
  return [
    codeFolding({ placeholderText: "…" }),
    foldGutter({ openText: "⌄", closedText: "›" }),
    keymap.of([
      { key: "Mod-Alt-[", run: foldCode },
      { key: "Mod-Alt-]", run: unfoldCode },
    ]),
  ];
}

/** Pasting one web address over selected words in Markdown prose makes a link. */
function linkPaste(view: EditorView, text: string): TransactionSpec | null {
  const { ranges, main } = view.state.selection;
  if (ranges.length > 1 || main.empty) return null;
  const link = linkForPaste(view.state.sliceDoc(main.from, main.to), text);
  if (link === null) return null;
  const line = view.state.doc.lineAt(main.from);
  if (scanMarkdownLines(view.state.doc.toString())[line.number - 1]?.code) return null;
  if (insideInlineCode(line.text, main.from - line.from)) return null;
  return { changes: { from: main.from, to: main.to, insert: link }, selection: { anchor: main.from + link.length } };
}

/** The fold that starts on the opening `---` line. A heading, list or code block on line 1 folds from there too, and isn't one. */
function frontMatterFold(state: EditorState): { from: number; to: number } | null {
  const first = state.doc.line(1), start = first.to;
  if (!/^---[ \t]*$/.test(first.text)) return null;
  let found: { from: number; to: number } | null = null;
  foldedRanges(state).between(0, start, (from, to) => { if (from === start) found = { from, to }; });
  return found;
}

const revisions = new Map<string, number>();

export function createEditor(
  parent: HTMLElement,
  onChange: (id: string, text: string) => void,
  onCursorChange: (position: CursorPosition) => void = () => {},
  /** Image files pasted into a document; return true to take over the paste. */
  onPasteFiles: (id: string, files: File[]) => boolean = () => false,
  onPasteText: PasteTextHandler = () => null,
  onBeforeSwitch: (id: string | null) => void = () => {},
  onPasteQuote: (id: string, text: string) => string | null = () => null,
): EditorHandle {
  const states = new Map<string, EditorState>();
  /** The line at the top of each inactive tab, so switching back keeps its place and a new tab starts at line 1. */
  const topLines = new Map<string, number>();
  const changed = (id: string, text: string): void => {
    revisions.set(id, (revisions.get(id) ?? 0) + 1);
    onChange(id, text);
  };
  let activeId: string | null = null;
  let taskStamp: () => string | null = () => null;
  let softWrapMode: SoftWrapMode = "window";
  let wrapColumn = 80;
  let lineNums = true;
  let livePreview = false;
  // Loaded on first use so the live-preview code stays out of the startup bundle.
  let livePreviewModule: typeof import("./editor-live-preview/extension") | null = null;
  const livePreviewExt = (id: string): Extension => (livePreviewModule ? livePreviewModule.livePreviewExtension({
    missing: (url) => noteLinkMissing(id, url),
    image: (src) => liveImageUrl(linkContext(id)?.path ?? null, src),
    // Same edit as Toggle Task: one undo step, completion date included.
    toggleTask: (target, pos) => {
      const line = target.state.doc.lineAt(pos);
      const change = taskToggleEdits(line.text, line.from, taskStamp());
      if (change.length) target.dispatch({ changes: change, userEvent: "input.task" });
    },
  }) : []);
  const live = new Compartment();
  const typewriter = new Compartment();
  const spell = new Compartment();
  let spellOn = true;
  const spellFor = (kind: EditorDocumentKind | undefined): Extension => spellOn && (kind === "markdown" || kind === "plain") ? spellExtension(kind) : [];
  let typewriterOn = false;
  const kinds = new Map<string, EditorDocumentKind>();

  const reportCursor = (state: EditorState): void => {
    onCursorChange(cursorPosition(state));
  };

  function wrapExtension(): Extension {
    if (softWrapMode === "off") return [];
    if (softWrapMode === "window") return EditorView.lineWrapping;
    return [
      EditorView.lineWrapping,
      EditorView.theme({
        ".cm-content": {
          backgroundImage: `linear-gradient(to right, transparent calc(${wrapColumn}ch), var(--faint, rgba(128,128,128,0.25)) calc(${wrapColumn}ch), var(--faint, rgba(128,128,128,0.25)) calc(${wrapColumn}ch + 1px), transparent calc(${wrapColumn}ch + 1px))`,
        },
      }),
    ];
  }

  const baseExtensions = (
    id: string,
    kind: EditorDocumentKind = "markdown",
  ): Extension[] => [
    gutter.of(lineNums ? lineNumbers() : []),
    textMetrics.of(metricsThemes[0]),
    typewriter.of(typewriterOn ? typewriterExtension() : []),
    spell.of(spellFor(kind)),
    EditorView.contentAttributes.of({ spellcheck: "false", autocorrect: "off", autocapitalize: "off" }),
    live.of(livePreview && kind === "markdown" ? livePreviewExt(id) : []),
    history(),
    drawSelection(),
    highlightActiveLine(),
    keymap.of([...searchKeymap, ...defaultKeymap, ...historyKeymap, indentWithTab]),
    search({ top: true }),
    language.of(languageExtension(kind, id)),
    syntaxHighlighting(editorHighlight, { fallback: true }),
    wrap.of(wrapExtension()),
    theme,
    EditorView.domEventHandlers({
      mousedown(event, view) {
        if (!event.metaKey && !event.ctrlKey) return false;
        const pos = view.posAtCoords({ x: event.clientX, y: event.clientY });
        if (pos === null || !followEditorLink(id, view.state.doc.toString(), pos)) return false;
        event.preventDefault(); return true;
      },
      paste(event, view) {
        const data = event.clipboardData;
        if (!data) return false;
        const text = data.getData("text/plain");
        if (text) {
          const quote = onPasteQuote(id, text);
          if (quote !== null) {
            event.preventDefault();
            view.dispatch(view.state.replaceSelection(quote), { scrollIntoView: true, userEvent: "input.paste" });
            return true;
          }
          const link = kinds.get(id) === "markdown" ? linkPaste(view, text) : null;
          if (link) {
            event.preventDefault();
            view.dispatch({ ...link, scrollIntoView: true, userEvent: "input.paste" });
            return true;
          }
          const html = data.getData("text/html");
          // Only tables are replaced; ordinary paste skips the document scan.
          if (view.state.selection.ranges.length > 1 || (!text.includes("\t") && !/<table/i.test(html))) return false;
          const head = view.state.selection.main.head;
          const line = view.state.doc.lineAt(head).number;
          const inCode = scanMarkdownLines(view.state.doc.toString())[line - 1]?.code ?? false;
          const replacement = onPasteText(id, html, text, inCode);
          if (replacement === null) return false;
          event.preventDefault();
          view.dispatch(view.state.replaceSelection(replacement), { scrollIntoView: true, userEvent: "input.paste" });
          return true;
        }
        const files = Array.from(data.files).filter((file) => file.type.startsWith("image/"));
        if (!files.length || !onPasteFiles(id, files)) return false;
        event.preventDefault();
        return true;
      },
    }),
    EditorView.updateListener.of((update) => {
      if (update.docChanged) changed(id, update.state.doc.toString());
      if (update.docChanged || update.selectionSet) reportCursor(update.state);
    }),
  ];

  const view = new EditorView({
    parent,
    state: EditorState.create({ doc: "", extensions: baseExtensions("") }),
  });

  const reapplyToggles = (scroll?: StateEffect<unknown>): void => {
    view.dispatch({
      effects: [
        wrap.reconfigure(wrapExtension()),
        typewriter.reconfigure(typewriterOn ? typewriterExtension() : []),
        spell.reconfigure(spellFor(activeId ? kinds.get(activeId) : undefined)),
        gutter.reconfigure(lineNums ? lineNumbers() : []),
        live.reconfigure(livePreview && activeId && kinds.get(activeId) === "markdown" ? livePreviewExt(activeId) : []),
        // Line heights change (Live Preview headings, wrapping): keep the same text at the top
        // instead of the old pixel offset, which clipped a heading that grew.
        scroll ?? view.scrollSnapshot(),
      ],
    });
  };

  const handle: EditorHandle = {
    openState(id, text, kind = "markdown") {
      kinds.set(id, kind);
      states.set(
        id,
        EditorState.create({ doc: text, extensions: baseExtensions(id, kind) }),
      );
      handle.switchTo(id);
    },
    switchTo(id) {
      if (id !== activeId) onBeforeSwitch(id);
      if (activeId && states.has(activeId)) {
        states.set(activeId, view.state);
        topLines.set(activeId, view.state.doc.lineAt(view.lineBlockAtHeight(view.scrollDOM.scrollTop).from).number);
      }
      const target = states.get(id);
      if (!target) return;
      activeId = id;
      view.setState(target);
      // setState keeps the previous tab's pixel offset; a short new note then opened below its first line.
      const top = target.doc.line(Math.min(topLines.get(id) ?? 1, target.doc.lines)).from;
      reapplyToggles(EditorView.scrollIntoView(top, { y: "start" }));
      reportCursor(view.state);
    },
    closeState(id) {
      if (id === activeId) onBeforeSwitch(null);
      states.delete(id);
      topLines.delete(id);
      kinds.delete(id);
      if (activeId === id) {
        activeId = null;
        view.setState(EditorState.create({ doc: "", extensions: baseExtensions("") }));
        reapplyToggles();
      }
    },
    setDocumentKind(id, kind) {
      kinds.set(id, kind);
      if (id === activeId) {
        view.dispatch({
          effects: [language.reconfigure(languageExtension(kind, id)), live.reconfigure(livePreview && kind === "markdown" ? livePreviewExt(id) : []), spell.reconfigure(spellFor(kind))],
        });
        return;
      }
      const state = states.get(id);
      if (!state) return;
      states.set(
        id,
        state.update({
          effects: [language.reconfigure(languageExtension(kind, id)), live.reconfigure(livePreview && kind === "markdown" ? livePreviewExt(id) : []), spell.reconfigure(spellFor(kind))],
        }).state,
      );
    },
    applyMarkdownFormat(format) {
      if (!activeId) return;
      const selection = view.state.selection.main;
      const result = applyMarkdownFormat(
        view.state.doc.toString(),
        selection.from,
        selection.to,
        format,
      );
      view.dispatch({
        changes: {
          from: 0,
          to: view.state.doc.length,
          insert: result.text,
        },
        selection: { anchor: result.anchor, head: result.head },
        scrollIntoView: true,
      });
      view.focus();
    },
    revision(id) { return revisions.get(id) ?? 0; },
    getText(id) {
      if (id === activeId) return view.state.doc.toString();
      return states.get(id)?.doc.toString() ?? "";
    },
    applyChanges(id, changes, options) {
      if (id === activeId) {
        view.dispatch(agentChangeTransaction(view.state, changes, options));
        return;
      }
      const state = states.get(id);
      if (!state) return;
      const updated = agentChangeTransaction(state, changes, options).state;
      states.set(id, updated);
      changed(id, updated.doc.toString());
    },
    selectionLines() {
      const selection = view.state.selection.main;
      if (selection.empty) return null;
      return { from: view.state.doc.lineAt(selection.from).number, to: view.state.doc.lineAt(selection.to).number };
    },
    getSelection() {
      const selection = view.state.selection.main;
      return {
        from: selection.from,
        to: selection.to,
        text: view.state.sliceDoc(selection.from, selection.to),
      };
    },
    selectRange(from, to) {
      view.dispatch({ selection: { anchor: from, head: to }, scrollIntoView: true }); view.focus();
    },
    replaceRange(from, to, text) {
      view.dispatch({ changes: { from, to, insert: text } });
    },
    posAtPoint(x, y) {
      return view.posAtCoords({ x, y });
    },
    placeCaretAtPoint(x, y) {
      const pos = view.posAtCoords({ x, y });
      if (pos === null) return;
      if (view.state.selection.ranges.some((range) => !range.empty && range.from <= pos && pos <= range.to)) return;
      view.dispatch({ selection: { anchor: pos } });
    },
    insertText(id, text, at, cursor = text.length) {
      const state = id === activeId ? view.state : states.get(id);
      if (!state) return;
      const length = state.doc.length;
      const range = at === undefined
        ? state.selection.main
        : { from: Math.min(at, length), to: Math.min(at, length) };
      const spec = {
        changes: { from: range.from, to: range.to, insert: text },
        selection: { anchor: range.from + cursor },
        scrollIntoView: true,
      };
      if (id === activeId) {
        view.dispatch(spec);
        view.focus();
        return;
      }
      const updated = state.update(spec).state;
      states.set(id, updated);
      changed(id, updated.doc.toString());
    },
    appendText(id, text) {
      const state = id === activeId ? view.state : states.get(id);
      if (!state) return;
      const spec = { changes: { from: state.doc.length, insert: text } };
      if (id === activeId) {
        view.dispatch(spec);
        return;
      }
      const updated = state.update(spec).state;
      states.set(id, updated);
      changed(id, updated.doc.toString());
    },
    applyPropertyEdit(id, edit) { if (id === activeId) applyPropertyEdit(view, edit); },
    frontMatterFolded() { return frontMatterFold(view.state) !== null; },
    foldFrontMatter(on) {
      const folded = frontMatterFold(view.state);
      if (on === (folded !== null)) return;
      if (folded) { view.dispatch({ effects: unfoldEffect.of(folded) }); return; }
      const front = findFrontMatter(view.state.doc.toString());
      if (!front) return;
      const from = view.state.doc.line(1).to;
      const to = view.state.doc.lineAt(Math.max(0, front.end - (view.state.sliceDoc(front.end - 1, front.end) === "\n" ? 1 : 0))).to;
      // A cursor left inside would type into hidden text.
      const inside = view.state.selection.ranges.some(range => range.from < to && range.to > from);
      view.dispatch({ effects: foldEffect.of({ from, to }), ...(inside ? { selection: { anchor: to } } : {}) });
    },
    cursorOffset(id) { return (id === activeId ? view.state : states.get(id))?.selection.main.head ?? 0; },
    setCursor(id, offset) {
      const state = id === activeId ? view.state : states.get(id);
      if (!state) return;
      const spec = { selection: { anchor: Math.min(Math.max(0, offset), state.doc.length) }, scrollIntoView: true };
      if (id === activeId) view.dispatch(spec);
      else states.set(id, state.update(spec).state);
    },
    setText(text) {
      view.dispatch({
        changes: { from: 0, to: view.state.doc.length, insert: text },
      });
    },
    setTextFor(id, text) {
      if (id === activeId) {
        handle.setText(text);
        return;
      }
      const state = states.get(id);
      if (!state) return;
      const transaction = state.update({ changes: { from: 0, to: state.doc.length, insert: text } });
      states.set(id, transaction.state);
      if (transaction.docChanged) changed(id, transaction.state.doc.toString());
    },
    setSpellCheck(on) { if (spellOn !== on) { spellOn = on; reapplyToggles(); } },
    misspellingAtPoint(x, y) { const pos = view.posAtCoords({ x, y }); return pos === null ? null : misspellingAt(view.state, pos); },
    refreshSpelling() { refreshSpelling(view); },
    setTypewriter(on) {
      if (typewriterOn === on) return;
      typewriterOn = on; reapplyToggles();
    },
    setSoftWrap(on) {
      softWrapMode = on ? "window" : "off";
      reapplyToggles();
    },
    setSoftWrapMode(mode, column) {
      softWrapMode = mode;
      wrapColumn = column;
      reapplyToggles();
    },
    setLivePreview(on) {
      if (livePreview === on) return;
      livePreview = on; reapplyToggles();
      if (on && !livePreviewModule) {
        void loadLivePreview().then(
          (mod) => { livePreviewModule = mod; reapplyToggles(); },
          (error: unknown) => {
            // Off again, so the next render (which sets it from the setting) retries the load.
            console.error("Live Preview failed to load", error);
            livePreview = false; reapplyToggles();
          },
        );
      }
    },
    setLineNumbers(on) {
      lineNums = on;
      reapplyToggles();
    },
    requestMeasure() {
      view.requestMeasure();
    },
    refreshTextMetrics() {
      const current = textMetrics.get(view.state);
      view.dispatch({ effects: textMetrics.reconfigure(current === metricsThemes[0] ? metricsThemes[1] : metricsThemes[0]) });
    },
    cursorPosition: () => cursorPosition(view.state),
    openGoToLine: () => { openGotoLine(view); },
    gotoLine(line) {
      const clamped = Math.min(Math.max(line, 1), view.state.doc.lines);
      const info = view.state.doc.line(clamped);
      view.dispatch({
        selection: { anchor: info.from },
        effects: EditorView.scrollIntoView(info.from, { y: "center" }),
        scrollIntoView: true,
      });
      view.focus();
    },
    scrollLineToTop(line, cursor = true) {
      const info = view.state.doc.line(Math.min(Math.max(Math.round(line), 1), view.state.doc.lines));
      view.dispatch({ ...(cursor ? { selection: { anchor: info.from } } : {}), effects: EditorView.scrollIntoView(info.from, { y: "start" }) });
      if (cursor) view.focus();
    },
    scrollCaretIntoView() {
      view.dispatch({ effects: EditorView.scrollIntoView(view.state.selection.main.head, { y: "nearest" }) });
    },
    visibleTopLine() {
      const block = view.lineBlockAtHeight(view.scrollDOM.scrollTop);
      return view.state.doc.lineAt(block.from).number;
    },
    onScroll(callback) { view.scrollDOM.addEventListener("scroll", callback); },
    toggleTasks() {
      if (!activeId) return false;
      const { state } = view;
      const lines = new Set<number>();
      for (const range of state.selection.ranges) {
        const first = state.doc.lineAt(range.from).number;
        // A selection ending at the start of a line does not include that line.
        const lastPos = range.to > range.from && state.doc.lineAt(range.to).from === range.to ? range.to - 1 : range.to;
        for (let n = first; n <= state.doc.lineAt(lastPos).number; n++) lines.add(n);
      }
      const changes = toggleTaskChanges(state.doc.toString(), [...lines], taskStamp());
      if (!changes.length) return false;
      view.dispatch({ changes, userEvent: "input.task" });
      view.focus();
      return true;
    },
    setTaskStamp(stamp) { taskStamp = stamp; },
    toggleTaskAt(id, line) {
      const state = id === activeId ? view.state : states.get(id);
      if (!state || line < 1 || line > state.doc.lines) return false;
      const info = state.doc.line(line);
      const change = taskToggleEdits(info.text, info.from, taskStamp());
      if (!change.length) return false;
      if (id === activeId) {
        view.dispatch({ changes: change, userEvent: "input.task" });
        return true;
      }
      const updated = state.update({ changes: change, userEvent: "input.task" }).state;
      states.set(id, updated);
      changed(id, updated.doc.toString());
      return true;
    },
    tableContext() {
      return activeId ? tableContextAt(view.state) : null;
    },
    runTableCommand(command) {
      if (!activeId) return false;
      // ⌘Enter is Insert Row Below; outside a table it keeps the editor's
      // usual "new line below" behavior, but only while the editor has focus.
      const done = runTableCommand(view, command) || (command === "row_below" && view.hasFocus && insertBlankLine(view));
      if (done) view.focus();
      return done;
    },
    focus() {
      view.focus();
    },
  };

  return handle;
}
