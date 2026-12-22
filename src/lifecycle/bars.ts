/** Lifecycle bar (spec 4.1): superseded and review-due lines over a note in Reading view, and marking a note superseded. */
import { invoke } from "@tauri-apps/api/core";
import { isMarkdownFile } from "../document-kind";
import type { RenameWriter } from "../links/rename-plan";
import { basename } from "../paths";
import { loadProperties } from "../properties/loader";
import { getState, getWindow } from "../store";
import { showToast } from "../toast";
import { findTabByPath } from "../windowops";
import type { WindowView } from "../windowview";
import { lifecycleOf, localToday } from "./model";

type LifecycleBarsDeps = {
  views: ReadonlyMap<string, WindowView>;
  /** Settings ▸ AI ▸ Context ▸ Include superseded notes. */
  includeSuperseded(): boolean;
  activePath(): string | null | undefined;
  files(): readonly string[];
  editorForTab(id: string): WindowView["editor"];
  noteWriter(folder: string, snapshotLabel: string): RenameWriter;
  written(path: string, contents: string): void;
  openPath(path: string): Promise<unknown>;
};

export function createLifecycleBars(deps: LifecycleBarsDeps) {
  const keys = new Map<string, string>();
  function refresh(): void { for (const wid of deps.views.keys()) void update(wid); }
  async function update(wid: string): Promise<void> {
    const view = deps.views.get(wid);
    const windowState = getWindow(wid);
    if (!view || !windowState) return;
    const tab = windowState.tabs.find(t => t.id === windowState.activeTabId);
    const shown = windowState.mode === "preview" && tab?.path && isMarkdownFile(tab.path) ? tab : null;
    const text = shown ? view.editor.getText(shown.id) : "";
    const key = shown ? `${shown.id}|${localToday()}|${deps.includeSuperseded()}|${text}` : "";
    if (keys.get(wid) === key) return;
    keys.set(wid, key);
    if (!shown) { view.lifecycleHost.replaceChildren(); view.lifecycleHost.hidden = true; return; }
    const [{ readProperties }, { renderLifecycleBar }, { supersedingPath }] = await Promise.all([loadProperties(), import("./bar"), import("./open")]);
    if (keys.get(wid) !== key) return;
    const result = readProperties(text);
    const lifecycle = lifecycleOf(result?.ok ? result.props : null);
    const notePath = shown.path!;
    renderLifecycleBar(view.lifecycleHost, {
      lifecycle, today: localToday(),
      leftOutOfAI: lifecycle.status === "superseded" && !deps.includeSuperseded(),
      targetInFolder: lifecycle.supersededBy ? "path" in supersedingPath(lifecycle.supersededBy, notePath, getState().folder) : true,
    }, { open: target => void openSupersedingNote(target, notePath) });
  }
  function markActive(): Promise<void> {
    const path = deps.activePath();
    if (!path || !isMarkdownFile(path)) { showToast("Open a Markdown note first."); return Promise.resolve(); }
    return markNote(path);
  }
  async function markNote(path: string): Promise<void> {
    const folder = getState().folder;
    const [{ markSuperseded }, { pickNote }, { setProperty }] = await Promise.all([import("./mark"), import("../capture/note-picker"), loadProperties()]);
    const writer = folder ? deps.noteWriter(folder, "Before mark superseded") : null;
    await markSuperseded(path, {
      folder, setProperty,
      notes: () => deps.files().filter((file) => isMarkdownFile(file)),
      pick: (files) => pickNote(document, files),
      findOpen: (p) => { const found = findTabByPath(getState().windows, p); if (!found) return null; const editor = deps.editorForTab(found.tab.id); return { text: editor.getText(found.tab.id), apply: (changes) => editor.applyChanges(found.tab.id, changes, { isolate: true }) }; },
      read: (p) => writer!.read(p), snapshot: (p, text) => writer!.snapshot(p, text),
      write: async (p, contents, expected) => { await writer!.write(p, contents, expected); deps.written(p, contents); },
      toast: (text) => showToast(text),
    });
  }
  async function openSupersedingNote(target: string, notePath: string): Promise<void> {
    const folder = getState().folder;
    const { supersedingPath } = await import("./open");
    const resolved = supersedingPath(target, notePath, folder);
    if ("error" in resolved) { showToast(resolved.error); return; }
    try { await invoke<string>("read_file", { path: resolved.path, folder }); }
    catch { showToast(`Note not found: ${basename(resolved.path)}`); return; }
    await deps.openPath(resolved.path);
  }

  return { refresh, update, markActive, markNote };
}
