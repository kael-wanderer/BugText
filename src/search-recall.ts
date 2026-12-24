/** Recent and saved searches under an empty Find field, and Save search… under a finished one. Names and queries are text only. */
import { showToast } from "./toast";
import { createRecentSearches, NAME_LIMIT, optionsLabel, QUERY_LIMIT, searchKey, textSearch, type SavedSearch, type SavedSearchStore, type TextSearch } from "./search-saved";

type RecallDeps = { folder(): string | null; store?: SavedSearchStore; run(search: TextSearch): void };
/** `lists` under an empty field, `save` under a finished search, `none` in Replace or without a folder. */
type View = { kind: "none" } | { kind: "lists" } | { kind: "save"; search: TextSearch };
/** The one open name field: a new search, or a saved one being renamed. */
type Naming = { key: string; id: string | null; name: string; error: string; busy: boolean };

function node<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text = ""): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag); el.className = className; el.textContent = text; return el;
}
function button(text: string, run: () => void, className = "search-recall-action"): HTMLButtonElement {
  const el = node("button", className, text); el.type = "button"; el.addEventListener("click", run); return el;
}

export function createSearchRecall(host: HTMLElement, deps: RecallDeps) {
  const recent = createRecentSearches();
  let view: View = { kind: "none" };
  let naming: Naming | null = null;
  let requested = false;
  const { store } = deps;
  store?.subscribe(() => { if (!naming) render(); });

  const saved = (): SavedSearch[] => store?.items.filter(s => s.folder === deps.folder()) ?? [];
  function entry(search: TextSearch, title: string, detail: string): HTMLElement {
    const open = button("", () => deps.run(textSearch(search)), "search-recall-entry");
    open.title = search.query;
    open.append(node("span", "search-recall-query", title), node("span", "search-recall-detail", detail));
    return open;
  }
  function nameForm(state: Naming, search: TextSearch): HTMLElement {
    const form = node("form", "search-recall-form");
    const name = node("input", "search-input"); name.value = state.name; name.maxLength = NAME_LIMIT; name.placeholder = "Name"; name.setAttribute("aria-label", "Search name");
    name.addEventListener("input", () => { state.name = name.value; });
    const error = node("div", "search-note search-error", state.error); error.setAttribute("role", "alert");
    const submit = node("button", "search-recall-action", "Save"); submit.type = "submit"; submit.disabled = state.busy;
    const close = () => { naming = null; render(); };
    form.append(name, submit, button("Cancel", close), error);
    form.addEventListener("submit", event => { event.preventDefault(); void save(state, search); });
    form.addEventListener("keydown", event => { if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); close(); } });
    return form;
  }
  async function save(state: Naming, search: TextSearch): Promise<void> {
    const folder = deps.folder(), name = state.name.trim();
    if (!store || !folder || state.busy) return;
    const fail = (text: string) => { state.error = text; state.busy = false; if (naming === state) { render(); host.querySelector<HTMLInputElement>(".search-recall-form input")?.focus(); } };
    if (!name) return fail("Give the search a name.");
    if (store.items.some(s => s.folder === folder && s.id !== state.id && s.name.toLowerCase() === name.toLowerCase())) return fail("Another saved search has this name.");
    state.busy = true;
    try {
      await store.update(items => state.id === null
        ? [...items, { ...textSearch(search), id: crypto.randomUUID(), name, folder }]
        : items.map(s => s.id === state.id ? { ...s, name } : s));
    } catch (error) { return fail(error instanceof Error ? error.message : String(error)); }
    if (naming === state) naming = null;
    render();
    showToast(state.id === null ? `Saved search "${name}"` : `Renamed to "${name}"`);
  }
  async function remove(search: SavedSearch): Promise<void> {
    const failed = () => showToast("Could not change the saved searches. Try again.");
    try { await store!.update(items => items.filter(s => s.id !== search.id)); } catch { failed(); return; }
    showToast(`Deleted "${search.name}"`, 8000, { label: "Undo", run: () => { void store!.update(items => items.some(s => s.id === search.id) ? items : [...items, search]).catch(failed); } });
  }
  function startNaming(id: string | null, search: TextSearch, name: string): void {
    naming = { key: searchKey(search), id, name, error: "", busy: false };
    render();
    const input = host.querySelector<HTMLInputElement>(".search-recall-form input"); input?.focus(); input?.select();
  }

  function render(): void {
    host.replaceChildren();
    const folder = deps.folder();
    host.hidden = view.kind === "none" || !folder;
    if (host.hidden || !folder) return;
    if (view.kind === "save") {
      const { search } = view;
      if (!store) return;
      if (naming && naming.id === null && naming.key === searchKey(search)) host.append(nameForm(naming, search));
      else if ([...search.query].length <= QUERY_LIMIT) host.append(button("Save search…", () => startNaming(null, search, search.query.slice(0, NAME_LIMIT))));
      return;
    }
    const heading = node("div", "search-section", "Recent"); host.append(heading);
    const entries = recent.list(folder);
    if (entries.length) {
      host.append(...entries.map(s => entry(s, s.query, optionsLabel(s))), button("Clear recent", () => { recent.clear(folder); render(); }));
    } else host.append(node("div", "search-note", "Searches you run with Return or open a result from appear here until the window closes."));
    if (!store) return;
    host.append(node("div", "search-section", "Saved"));
    if (store.error) { host.append(node("div", "search-note search-error", "Saved searches could not be read."), button("Retry", () => void store.reload())); return; }
    const list = saved();
    if (!list.length) host.append(node("div", "search-note", "Run a search, then choose Save search… to keep it for this folder."));
    for (const search of list) {
      if (naming?.id === search.id) { host.append(nameForm(naming, search)); continue; }
      const row = node("div", "search-recall-row");
      const rename = button("Rename", () => startNaming(search.id, search, search.name)); rename.setAttribute("aria-label", `Rename ${search.name}`);
      const drop = button("Delete", () => void remove(search)); drop.setAttribute("aria-label", `Delete ${search.name}`);
      row.append(entry(search, search.name, `${search.query} · ${optionsLabel(search)}`), rename, drop);
      host.append(row);
    }
  }

  return {
    /** A name being typed survives a search running again with the same words and options. */
    show(next: View): void {
      if (next.kind === "lists" && !requested && store) { requested = true; void store.reload(); }
      if (naming && next.kind === "save" && view.kind === "save" && naming.key === searchKey(next.search)) { view = next; return; }
      if (naming && next.kind === "lists" && view.kind === "lists") return;
      naming = null; view = next; render();
    },
    /** While a search runs; keeps an open name field. */
    pending(search: TextSearch): void { if (!(naming && view.kind === "save" && naming.key === searchKey(search))) { naming = null; view = { kind: "none" }; render(); } },
    remember(search: TextSearch): void { const folder = deps.folder(); if (folder) recent.add(folder, search); },
  };
}
