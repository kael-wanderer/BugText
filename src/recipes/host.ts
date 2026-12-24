/** Connects the Actions sheet and runs that ask first to the app: indexes, tabs, disk, Chat. Loaded on first run. */
import { invoke } from "@tauri-apps/api/core";
import type { SavedAction } from "../ai/actions-store";
import type { AISettings } from "../ai/aisettings";
import { streamChat } from "../ai/client";
import { isContextExcluded } from "../ai/context-exclude";
import { engineLabel, type CliInfo } from "../ai/engines";
import type { AIPanel } from "../ai/panel";
import type { WorkspaceIndex } from "../ai/workspace-index";
import { isMarkdownFile } from "../document-kind";
import type { LinkIndex } from "../links/index";
import { loadProperties } from "../properties/loader";
import { manualSnapshot } from "../recovery";
import { createSavedViewStore, type SavedViewStore } from "../saved-views/store";
import type { TextChange } from "../tasks";
import { findTabByPath } from "../windowops";
import type { ActionEditorDeps } from "../settings-screen/action-inputs";
import { freshAction } from "../settings-screen/action-draft";
import { resolveInputs } from "./inputs";
import { openActionsSheet, statusText } from "./list";
import { outputPath } from "./path";
import { NEEDS_FILES, runOnce, runRecipe, type RunDeps } from "./run";
import { changedSources, digests, parseRuns, runKey } from "./runs";
import { recipeUI } from "./sheet";
import type { StarterAction } from "./starters";

type Editor = { getText(id: string): string; applyChanges(id: string, changes: TextChange[], options?: { isolate?: boolean }): void };
export type RecipeHost = {
  actions: () => SavedAction[];
  state: () => { folder: string | null; windows: Parameters<typeof findTabByPath>[0] };
  activePath: () => string | null;
  editorForTab: (tabId: string) => Editor;
  linkIndex: LinkIndex;
  workspaceIndex: WorkspaceIndex;
  settings: () => AISettings;
  clis: () => CliInfo[];
  toast: (text: string) => void;
  views: (create: () => SavedViewStore) => SavedViewStore;
  chatPanel: () => AIPanel | null; // shows the panel first
  chatBusy: () => string | null; // why the panel cannot take a run now, without showing it
  refreshExplorer: () => Promise<void>;
  files: () => string[]; // the open folder's files, relative to it
  openActions: () => void; // Settings ▸ AI ▸ Actions
  runAction: (id: string) => void; // one that runs at once
};

let pendingEdit: SavedAction | null = null;

/** Opens Settings ▸ AI ▸ Actions with this action (or a new one) in the editor. */
export function editAction(host: RecipeHost, action?: SavedAction | StarterAction): void {
  pendingEdit = { ...freshAction(), ...structuredClone(action) };
  host.openActions();
}

/** What the action editor in Settings needs from the open folder. */
export function actionEditorDeps(host: RecipeHost, redraw: () => void): ActionEditorDeps {
  const store = host.views(createSavedViewStore);
  if (!store.loaded) void store.reload().then(redraw, () => {});
  return {
    folder: () => host.state().folder,
    notes: () => host.files().filter(isMarkdownFile),
    pickNote: files => import("../capture/note-picker").then(({ pickNote }) => pickNote(document, files)),
    views: () => { const folder = host.state().folder; return store.items.filter(v => v.folder === folder).map(v => ({ id: v.id, name: v.name })); },
    takeEdit: () => { const edit = pendingEdit; pendingEdit = null; return edit; },
  };
}

/** The Actions sheet (AI: Actions…). */
export function openActionsList(host: RecipeHost): void {
  const folder = host.state().folder;
  let context: Promise<{ deps: RunDeps; runs: ReturnType<typeof parseRuns> }> | null = null;
  const load = (folder: string) => context ??= Promise.all([recipeDeps(folder, host), invoke<string>("recipe_runs_read")]).then(([deps, text]) => ({ deps, runs: parseRuns(text) }));
  openActionsSheet(document.getElementById("app") ?? document.body, {
    actions: host.actions,
    status: async action => {
      if (!action.recipe) return "";
      if (!folder) return "Needs an open folder";
      const { deps, runs } = await load(folder);
      const recipe = action.recipe;
      const last = runs[runKey(action.id, folder)];
      if (recipe.inputs.some(i => i.kind === "current-note")) return statusText(recipe, last, 0);
      const out = recipe.output.kind === "note" ? outputPath(recipe.output.path, { now: deps.now, current: null }) : null;
      const output = out && "relative" in out ? `${folder.replace(/\/$/, "")}/${out.relative}` : null;
      const resolved = resolveInputs(recipe, { ...deps, recipeName: action.name, output });
      return statusText(recipe, last, changedSources(last, digests(resolved.sources, folder)));
    },
    run: action => { if (action.recipe) void runRecipeById(action.id, host); else host.runAction(action.id); },
    newAction: starter => editAction(host, starter),
  });
}

export async function runRecipeById(id: string, host: RecipeHost): Promise<void> {
  const action = host.actions().find(a => a.id === id);
  if (!action?.recipe) return;
  const folder = host.state().folder;
  if (!folder) { host.toast(`Open a folder to run ${action.name}.`); return; }
  const run = async () => {
    const deps = await recipeDeps(folder, host);
    if (host.state().folder !== folder) return;
    const ui = recipeUI(document.getElementById("app") ?? document.body, host.toast);
    // An action with an empty file list opens its editor so the files can be chosen.
    const fail = ui.fail;
    ui.fail = text => { if (text === NEEDS_FILES) { host.toast(text); editAction(host, action); } else fail(text); };
    await runRecipe({ ...action, recipe: action.recipe! }, deps, ui);
  };
  try {
    if (!await runOnce(action.id, run)) host.toast(`${action.name} is already running.`);
  } catch { host.toast(`Could not run ${action.name}.`); }
}

export async function recipeDeps(folder: string, host: RecipeHost): Promise<RunDeps> {
  const props = await loadProperties();
  // Stamps change only on a scan: refresh so "changed in N days" sees notes saved a minute ago.
  await host.linkIndex.ensure(folder);
  await host.linkIndex.refresh();
  const store = host.views(createSavedViewStore);
  if (!store.loaded) await store.reload();
  const prefix = folder.replace(/\/$/, "") + "/";
  const active = host.activePath();
  const current = active && isMarkdownFile(active) && active.startsWith(prefix) ? active : null;
  const openTab = (path: string) => {
    const found = findTabByPath(host.state().windows, path);
    if (!found) return null;
    const editor = host.editorForTab(found.tab.id);
    return {
      text: editor.getText(found.tab.id),
      apply: (changes: TextChange[]) => { editor.applyChanges(found.tab.id, changes, { isolate: true }); return true; },
    };
  };
  const settings = host.settings();
  return {
    folder, current, notes: host.linkIndex.notes(), views: store.items, now: new Date(),
    textOf: path => openTab(path)?.text ?? host.linkIndex.get(path)?.source ?? null,
    modifiedMs: path => host.linkIndex.modifiedMs(path),
    isExcluded: path => isContextExcluded(path, folder, settings.context.exclude),
    includeSuperseded: settings.context.includeSuperseded,
    folderNow: () => host.state().folder,
    findOpen: openTab,
    read: path => invoke<string>("read_file", { path }),
    changed: (path, text, saved) => { host.linkIndex.onFileChanged(path, text, saved); host.workspaceIndex.onFileChanged(path, text); },
    snapshot: (path, text) => manualSnapshot(path, text, "Before action run", true),
    write: async (path, contents, expected) => { await invoke("write_file_atomic", { path, contents, folder, expected }); },
    create: async args => {
      const path = await invoke<string>("create_from_template", args);
      void host.refreshExplorer().catch(() => {});
      return path;
    },
    settings: host.settings, clis: host.clis, props,
    stream: (row, messages, onChunk, signal) => streamChat(row, host.settings(), messages, onChunk, { folder: null, write: false, signal }),
    chatBlocked: () => host.settings().enabled.chat ? host.chatBusy() : "Turn on Chat in Settings ▸ AI to run an action that answers in Chat.",
    chat: async args => {
      const panel = host.chatPanel();
      return panel ? panel.runPrepared(args) : false;
    },
    runs: { read: () => invoke<string>("recipe_runs_read"), write: contents => invoke<void>("recipe_runs_write", { contents }) },
    engineLabel: row => engineLabel(row, host.settings()),
    abort: () => new AbortController(),
  };
}
