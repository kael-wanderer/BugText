import { rankItems } from "./fuzzy";
import { cleanFileQuery, rankFiles } from "./file-rank";

export type PaletteItem = {
  id: string;
  label: string;
  kind: "command" | "file" | "symbol";
  run: () => void;
  /** Files only: open the file at a 1-based line (from a pasted `path:42`). */
  openAt?: (line: number) => void;
  /** Commands only: the current key binding, shown at the end of the row. */
  hint?: string;
  /** Commands only: a short mark and a description after the label. */
  badge?: string;
  detail?: string;
};

/** One content match from the quick text lookup. */
export type PaletteTextHit = {
  path: string;
  relative: string;
  line: number;
  snippet: string;
  matchStart: number;
  matchEnd: number;
  open: () => void;
};

export type PaletteTextResult = { hits: PaletteTextHit[]; more: boolean };

export type PaletteFilter = "all" | "files" | "commands" | "text";

export type PaletteOptions = {
  folder?: () => string | null;
  /** Read-only content lookup in the open folder; resolves null when it was cancelled. */
  searchText?: (query: string) => Promise<PaletteTextResult | null>;
  /** Stops a running content lookup (closing, a new query, another folder). */
  cancelText?: () => void;
  /** True while something modal is on screen; the palette then stays closed. */
  blocked?: () => boolean;
  /** Opens the full Find in Folder panel with the query. */
  findInFolder?: (query: string) => void;
  /** Debounce before the content lookup starts, in ms. */
  textDelay?: number;
  /** A picker (one kind of row) hides the filter row; Tab then stays in the field. */
  filters?: boolean;
  label?: string;
  placeholder?: string;
};

export type PaletteProvider = () => PaletteItem[];

/** At most this many content matches show in the palette; the panel has the rest. */
export const PALETTE_TEXT_LIMIT = 20;

type RowKind = PaletteItem["kind"] | "text" | "find";
type Row = {
  key: string;
  kind: RowKind;
  item?: PaletteItem;
  text?: PaletteTextHit;
  hits?: number[];
  exact?: boolean;
};

/** The content lookup for the current query: one value, changed only by setText. */
type TextLookup =
  | { phase: "idle" }
  | { phase: "waiting" | "loading"; key: string }
  | { phase: "done"; key: string; result: PaletteTextResult }
  | { phase: "error"; key: string };

const FILTERS: { id: PaletteFilter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "files", label: "Files" },
  { id: "commands", label: "Commands" },
  { id: "text", label: "Text" },
];

const HEADINGS: Record<RowKind, string> = {
  file: "Files",
  symbol: "Outline",
  command: "Commands",
  text: "Text",
  find: "Text",
};

let paletteCount = 0;

export function createPalette(
  provider: PaletteProvider,
  options: PaletteOptions = {},
): { open: (query?: string) => void; close: () => void; isOpen: () => boolean } {
  const uid = `palette-${++paletteCount}`;
  const overlay = document.createElement("div");
  overlay.id = paletteCount === 1 ? "palette" : uid;
  overlay.className = "palette hidden";
  overlay.innerHTML = `
    <div class="palette-box" role="dialog" aria-modal="true" aria-label="Search files, commands and text">
      <div class="palette-find">
        <span class="palette-find-icon" aria-hidden="true"></span>
        <input class="palette-input" type="text" role="combobox" aria-expanded="true" aria-autocomplete="list" autocapitalize="off" autocorrect="off" spellcheck="false" placeholder="Search files, commands or text…" aria-label="Search files, commands and text" />
      </div>
      <div class="palette-filters" role="radiogroup" aria-label="Show"></div>
      <div class="palette-list" role="listbox" aria-label="Results"></div>
      <div class="palette-hint" aria-hidden="true">↑↓ to move · Enter to open · Tab to change filter · Esc to close</div>
      <div class="palette-announce" role="status" aria-live="polite"></div>
    </div>`;
  document.body.appendChild(overlay);
  if (options.label) {
    overlay.querySelector(".palette-box")!.setAttribute("aria-label", options.label);
    overlay.querySelector(".palette-input")!.setAttribute("aria-label", options.label);
  }
  if (options.placeholder) overlay.querySelector<HTMLInputElement>(".palette-input")!.placeholder = options.placeholder;
  if (options.filters === false) {
    overlay.querySelector<HTMLElement>(".palette-filters")!.hidden = true;
    overlay.querySelector<HTMLElement>(".palette-hint")!.textContent = "↑↓ to move · Enter to choose · Esc to cancel";
  }

  const input = overlay.querySelector<HTMLInputElement>(".palette-input")!;
  const list = overlay.querySelector<HTMLElement>(".palette-list")!;
  const filterBar = overlay.querySelector<HTMLElement>(".palette-filters")!;
  const announce = overlay.querySelector<HTMLElement>(".palette-announce")!;
  list.id = `${uid}-list`;
  input.setAttribute("aria-controls", list.id);

  let items: PaletteItem[] = [];
  let rows: Row[] = [];
  let line: number | null = null;
  let activeKey: string | null = null;
  /** True once arrows chose a row: late results then keep that row highlighted. */
  let chosen = false;
  let filter: PaletteFilter = "all";
  let text: TextLookup = { phase: "idle" };
  let textTimer: number | undefined;
  let returnFocus: HTMLElement | null = null;
  let announceTimer: number | undefined;

  const filterButtons = FILTERS.map(({ id, label }) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "palette-filter";
    button.dataset.filter = id;
    button.textContent = label;
    button.setAttribute("role", "radio");
    button.tabIndex = -1;
    button.addEventListener("mousedown", (event) => {
      event.preventDefault();
      setFilter(id);
    });
    filterBar.append(button);
    return button;
  });

  const isOpen = (): boolean => !overlay.classList.contains("hidden");
  const query = (): string => input.value.trim();
  const textAllowed = (): boolean => filter === "all" || filter === "text";
  const lookupKey = (): string => `${options.folder?.() ?? ""}\u0000${query()}\u0000${filter}`;

  function setText(next: TextLookup): void {
    text = next;
  }
  /** Read after an await: the lookup may have been replaced meanwhile. */
  const stillLoading = (key: string): boolean => {
    const now: TextLookup = text;
    return isOpen() && now.phase === "loading" && now.key === key;
  };

  /** Drops the pending or running lookup; its late answer is ignored by key. */
  function stopText(): void {
    window.clearTimeout(textTimer);
    if (text.phase === "waiting" || text.phase === "loading") options.cancelText?.();
    setText({ phase: "idle" });
  }

  function scheduleText(): void {
    const key = lookupKey();
    if (text.phase !== "idle" && text.key === key) return;
    stopText();
    if (!options.searchText || !textAllowed() || !query() || !options.folder?.()) return;
    setText({ phase: "waiting", key });
    textTimer = window.setTimeout(() => void runText(key), options.textDelay ?? 180);
  }

  async function runText(key: string): Promise<void> {
    if (text.phase !== "waiting" || text.key !== key) return;
    setText({ phase: "loading", key });
    render();
    let result: PaletteTextResult | null;
    try {
      result = await options.searchText!(query());
    } catch {
      if (stillLoading(key)) { setText({ phase: "error", key }); render(); }
      return;
    }
    // A newer query, filter, folder or a close replaced this lookup while it ran.
    if (!stillLoading(key) || !result) return;
    setText({ phase: "done", key, result: { hits: result.hits.slice(0, PALETTE_TEXT_LIMIT), more: result.more || result.hits.length > PALETTE_TEXT_LIMIT } });
    render();
  }

  function localRows(): Row[] {
    const raw = input.value.trim();
    const cleaned = cleanFileQuery(raw, options.folder?.() ?? null);
    line = cleaned.line;
    const out: Row[] = [];
    if (filter === "all" || filter === "files") {
      const fileItems = new Map(items.filter((item) => item.kind === "file").map((item) => [item.label, item]));
      for (const file of rankFiles(cleaned.query, [...fileItems.keys()])) {
        const item = fileItems.get(file.path)!;
        out.push({ key: `file:${item.id}`, kind: "file", item, hits: file.hits, exact: file.exact });
      }
    }
    if (filter === "all") {
      for (const item of rankItems(raw, items.filter((entry) => entry.kind === "symbol"), (entry) => entry.label)) {
        out.push({ key: `symbol:${item.id}`, kind: "symbol", item });
      }
    }
    if (filter === "all" || filter === "commands") {
      for (const item of rankItems(raw, items.filter((entry) => entry.kind === "command"), (entry) => entry.label)) {
        out.push({ key: `command:${item.id}`, kind: "command", item });
      }
    }
    return out;
  }

  function textRows(): Row[] {
    if (!textAllowed() || !query() || !options.searchText) return [];
    const out: Row[] = [];
    if (text.phase === "done" && text.key === lookupKey()) {
      for (const hit of text.result.hits) {
        out.push({ key: `text:${hit.path}:${hit.line}:${hit.matchStart}`, kind: "text", text: hit });
      }
    }
    if (options.findInFolder && options.folder?.()) out.push({ key: "find", kind: "find" });
    return out;
  }

  function textStatus(): string | null {
    if (!textAllowed() || !query() || !options.searchText) return null;
    if (!options.folder?.()) return filter === "text" ? "Open a folder to search file contents." : null;
    if (text.phase === "waiting" || text.phase === "loading") return "Searching file contents…";
    if (text.phase === "error") return "Couldn't search file contents. Try Find in Folder.";
    if (text.phase === "done" && !text.result.hits.length) return "No matches in file contents.";
    if (text.phase === "done" && text.result.more) return `Showing the first ${text.result.hits.length} matches.`;
    return null;
  }

  function heading(kind: RowKind): HTMLElement {
    const node = document.createElement("div");
    node.className = "palette-heading";
    node.setAttribute("role", "presentation");
    node.textContent = kind === "file" && line !== null ? `Files · opens at line ${line}` : HEADINGS[kind];
    return node;
  }

  function fileRow(row: HTMLElement, item: PaletteItem, hits: number[], exact: boolean): void {
    const slash = item.label.lastIndexOf("/");
    const name = item.label.slice(slash + 1);
    const label = row.querySelector<HTMLElement>(".palette-label")!;
    label.classList.add("palette-file-name");
    const marked = new Set(hits);
    let plain = "";
    const flush = (): void => { if (plain) label.append(plain); plain = ""; };
    for (let i = 0; i < name.length; i++) {
      if (!marked.has(i)) { plain += name[i]; continue; }
      flush();
      const hit = document.createElement("span");
      hit.className = "palette-hit";
      hit.textContent = name[i];
      label.append(hit);
    }
    flush();
    if (slash > 0) {
      const dir = document.createElement("span");
      dir.className = "palette-detail";
      const inner = document.createElement("bdi");
      inner.textContent = item.label.slice(0, slash);
      dir.append(inner);
      row.append(dir);
    }
    if (exact) {
      const badge = document.createElement("span");
      badge.className = "palette-badge";
      badge.textContent = "exact";
      row.append(badge);
    }
  }

  function textRow(row: HTMLElement, hit: PaletteTextHit): void {
    const label = row.querySelector<HTMLElement>(".palette-label")!;
    label.classList.add("palette-snippet");
    const snippet = hit.snippet;
    const start = Math.max(0, Math.min(snippet.length, hit.matchStart));
    const end = Math.max(start, Math.min(snippet.length, hit.matchEnd));
    // Keep the match in view on a long line.
    const from = Math.max(0, start - 40);
    if (from > 0) label.append("…");
    label.append(snippet.slice(from, start).trimStart());
    const mark = document.createElement("span");
    mark.className = "palette-hit";
    mark.textContent = snippet.slice(start, end);
    label.append(mark, snippet.slice(end));
    const detail = document.createElement("span");
    detail.className = "palette-detail";
    const inner = document.createElement("bdi");
    inner.textContent = `${hit.relative}:${hit.line}`;
    detail.append(inner);
    row.append(detail);
  }

  function render(): void {
    const local = localRows();
    rows = [...local, ...textRows()];
    if (!chosen || !rows.some((row) => row.key === activeKey)) activeKey = rows[0]?.key ?? null;
    list.replaceChildren();
    let previous: RowKind | null = null;
    rows.forEach((row, index) => {
      const groupKind = row.kind === "find" ? "text" : row.kind;
      if (groupKind !== previous) {
        list.append(heading(groupKind));
        previous = groupKind;
      }
      const node = document.createElement("div");
      node.id = `${uid}-opt-${index}`;
      node.dataset.rowKey = row.key;
      node.className = `palette-row palette-row-${row.kind}${row.key === activeKey ? " active" : ""}`;
      node.setAttribute("role", "option");
      node.setAttribute("aria-selected", String(row.key === activeKey));
      const kind = document.createElement("span");
      kind.className = `palette-kind ${row.kind}`;
      kind.setAttribute("aria-hidden", "true");
      kind.textContent = row.kind === "command" ? "›" : row.kind === "symbol" ? "#" : row.kind === "text" ? "≡" : row.kind === "find" ? "⌕" : "";
      const label = document.createElement("span");
      label.className = "palette-label";
      node.append(kind, label);
      if (row.kind === "file") fileRow(node, row.item!, row.hits ?? [], row.exact ?? false);
      else if (row.kind === "text") textRow(node, row.text!);
      else if (row.kind === "find") label.textContent = `Find in Folder “${query()}”`;
      else {
        const { badge, detail } = row.item!;
        label.textContent = row.item!.label;
        if (badge) node.append(Object.assign(document.createElement("span"), { className: "palette-badge", textContent: badge }));
        if (detail) node.append(Object.assign(document.createElement("span"), { className: "palette-about", textContent: detail }));
        if (row.item!.hint) {
          const hint = document.createElement("kbd");
          hint.className = "palette-shortcut";
          hint.textContent = row.item!.hint;
          node.append(hint);
        }
      }
      node.addEventListener("mousedown", (event) => {
        event.preventDefault();
        run(row);
      });
      list.append(node);
    });
    const status = textStatus();
    if (status) {
      if (previous !== "text") list.append(heading("text"));
      const note = document.createElement("div");
      note.className = "palette-note";
      note.setAttribute("role", "presentation");
      note.textContent = status;
      list.append(note);
    }
    if (!rows.length && !status && query()) {
      const empty = document.createElement("div");
      empty.className = "palette-note";
      empty.setAttribute("role", "presentation");
      empty.textContent = "No matches.";
      list.append(empty);
    }
    syncActive();
    for (const button of filterButtons) {
      const on = button.dataset.filter === filter;
      button.classList.toggle("active", on);
      button.setAttribute("aria-checked", String(on));
    }
    window.clearTimeout(announceTimer);
    announceTimer = window.setTimeout(() => {
      if (isOpen()) announce.textContent = rows.length ? `${rows.length} ${rows.length === 1 ? "result" : "results"}` : "No results";
    }, 250);
  }

  function syncActive(): void {
    const node = [...list.querySelectorAll<HTMLElement>(".palette-row")].find((row) => row.dataset.rowKey === activeKey) ?? null;
    if (node) input.setAttribute("aria-activedescendant", node.id);
    else input.removeAttribute("aria-activedescendant");
    node?.scrollIntoView?.({ block: "nearest" });
  }

  function move(step: number): void {
    if (!rows.length) return;
    const index = rows.findIndex((row) => row.key === activeKey);
    const next = Math.max(0, Math.min(rows.length - 1, (index < 0 ? 0 : index) + step));
    activeKey = rows[next].key;
    chosen = true;
    for (const node of list.querySelectorAll<HTMLElement>(".palette-row")) {
      const on = node.dataset.rowKey === activeKey;
      node.classList.toggle("active", on);
      node.setAttribute("aria-selected", String(on));
    }
    syncActive();
  }

  function setFilter(next: PaletteFilter): void {
    if (next === filter) return;
    filter = next;
    activeKey = null;
    chosen = false;
    scheduleText();
    render();
    input.focus();
  }

  function hide(): void {
    stopText();
    window.clearTimeout(announceTimer);
    overlay.classList.add("hidden");
  }

  /** Cancel: close and give focus back to where it was. */
  function cancel(): void {
    if (!isOpen()) return;
    hide();
    const target = returnFocus;
    returnFocus = null;
    if (target?.isConnected) target.focus();
  }

  /** Close first, then run; the destination decides where focus goes. */
  function run(row: Row | undefined): void {
    if (!row) return;
    const q = query();
    hide();
    returnFocus = null;
    if (row.kind === "find") options.findInFolder?.(q);
    else if (row.kind === "text") row.text!.open();
    else if (line !== null && row.item!.openAt) row.item!.openAt(line);
    else row.item!.run();
  }

  input.addEventListener("input", () => {
    chosen = false;
    scheduleText();
    render();
  });
  input.addEventListener("keydown", (event) => {
    // Keys that finish an IME composition belong to the input method.
    if (event.isComposing || event.keyCode === 229) return;
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      cancel();
    } else if (event.key === "ArrowDown") {
      event.preventDefault();
      move(1);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      move(-1);
    } else if (event.key === "Enter") {
      event.preventDefault();
      run(rows.find((row) => row.key === activeKey));
    } else if (event.key === "Tab") {
      event.preventDefault();
      if (options.filters === false) return;
      const index = FILTERS.findIndex((entry) => entry.id === filter);
      setFilter(FILTERS[(index + (event.shiftKey ? FILTERS.length - 1 : 1)) % FILTERS.length].id);
    }
  });
  overlay.addEventListener("mousedown", (event) => {
    if (event.target === overlay) cancel();
  });

  return {
    open: (initial = "") => {
      if (options.blocked?.()) return;
      if (!isOpen()) {
        const focused = document.activeElement;
        returnFocus = focused instanceof HTMLElement && focused !== document.body ? focused : null;
      }
      items = provider();
      stopText();
      filter = "all";
      activeKey = null;
      chosen = false;
      announce.textContent = "";
      input.value = initial;
      overlay.classList.remove("hidden");
      scheduleText();
      render();
      input.focus();
    },
    close: cancel,
    isOpen,
  };
}
