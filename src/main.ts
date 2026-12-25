import { bodyWords, readNoteGoal, type NoteGoal } from "./writing-goals/note-goal";
import { createStatusBar } from "./status-bar/view";
import { createSessionTracker, crossed } from "./writing-goals/session";
import { reachedToast } from "./writing-goals/labels";
import { countWords } from "./status-bar/model";
import { suggestSpelling, ignoreSpelling, learnSpelling } from "./spell/api";
import { spellMenuItems, replaceMisspelling } from "./spell/menu";
import { spellCache } from "./spell/cache";
import "./git/git.css";
import { createSourceControl } from "./git/source-control";
import { createFileListLoader } from "./file-list";
import type { GuardDeps } from "./ai/agent-run-guard";
import { createFocusMode } from "./focus/controller";
import { isFocusEligible, escapeExitsFocus, focusExitScroll } from "./focus/rules";
import { createFirstRunHint } from "./empty-states/first-run";
import { createOnboarding } from "./empty-states/onboarding";
import { shouldShowHint } from "./empty-states/rules";
import { keyHint } from "./empty-states/key-hint";
import { readFileBytes } from "./file-bytes";
import { createBookmarkActions } from "./navigation/actions";
import { createNavigationController } from "./navigation/controller";
import { createTableSurface } from "./table-view/surface";
import { matchingNotes } from "./table-view/model";
import { syncPinnedWorkspaces } from "./workspaces/pinned-menu";
import { startupWorkspace, updateReopen } from "./workspaces/session";
import { createWorkspaceController } from "./workspaces/controller";
import { showSaveWorkspaceSheet } from "./workspaces/save-sheet";
import { showWorkspaceSwitcher } from "./workspaces/switcher";
import { showUnsavedWorkspaceSheet } from "./workspaces/unsaved-sheet";
import { missingStrip } from "./workspaces/missing-strip";
import { loadWorkspaces, workspacesIO, type Workspace } from "./workspaces/store";
import { retainMissingFiles, captureLayout, sessionLayout, type WorkspaceLayout } from "./workspaces/layout";
import { createPositionTracker } from "./workspaces/positions";
import { restoreLayout } from "./workspaces/restore";
import { ActionsChanged, actionsIO, loadActions, saveActions, type ActionsFile } from "./ai/actions-store";
import { fixTarget, fixMermaidAction, stripCodeFence, DIAGRAM_CHANGED } from "./ai/fix-mermaid";
import { actionEngine, runnableActions } from "./ai/actions";
import { describeAction } from "./ai/describe-action";
import { createSavedSearchStore } from "./search-saved";
import { shownScope, type ShownScope } from "./ai/action-scope";
import { appConfigDir, homeDir, join } from "@tauri-apps/api/path";
import { createLinksPanel } from "./links/panel";
import { createMentionsSection } from "./links/mentions-section";
import { applyRename } from "./links/rename-plan";
import { planRename, movedPath } from "./links/rename-plan";
import { showRenameReview } from "./links/rename-review";
import { parseNote, type IndexedNote } from "./links/index";
import { configureCitationCompletion } from "./citations/complete";
import { configureLinkCompletion } from "./links/complete";
import { showInsertLinkPicker } from "./links/insert-picker";
import { configureLinks, followEditorLink, followLink, refreshPreviewLinks } from "./links/follow";
import { watchSelections } from "./capture/trigger";
import { companionPath, findCompanion } from "./capture/paths";
import { countEntries, notesLabel } from "./capture/notes-button";
import type { Passage } from "./capture/selection";
import type { CaptureAction, CaptureMenu } from "./capture/menu";
import type { Capture } from "./capture/controller";
import { createHoverCard } from "./links/hover-card";
import { createLinkIndex, compactKnown, type LinkScan } from "./links/index";
import { createDiagnostics } from "./perf/diagnostics";
import { createFrameCoalescer } from "./render-coalescer";
import { createRefreshRunner, createFocusDeduper, decideLarge, tickKind, BASE_MS } from "./workspace-refresh";
import { createOutlineView } from "./outline-view";
import { createLifecycleBars } from "./lifecycle/bars";
import { createReviewBars } from "./review/bars";
import { createReviewController } from "./review/controller";
import { createReviewSession, placeIn } from "./review/session";
import { REVIEW_EVENT, type ReviewSnapshot } from "./review/types";
import { isLightTheme } from "./theme-catalog";
import type { CliInfo } from "./ai/engines";
import "./styles.css";
import { invoke } from "@tauri-apps/api/core";
import { emit, listen } from "@tauri-apps/api/event";
import { SETTINGS_CHANGED_EVENT, shouldReload, type SettingsFile } from "./settings-sync";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { confirm, message } from "@tauri-apps/plugin-dialog";
import { initActivityBar, setReviewBadge, setSearchKeyHint, syncSidebarToggle } from "./activitybar";
import { glyphs } from "./glyphs";
import { clampRatio, makeDividerAccessible } from "./divider-keys";
import type { AISettings } from "./ai/aisettings";
import { createAISettingsStore } from "./ai/aisettings-store";
import { createSettingsStore } from "./settings-store";
import { lazyLoad } from "./lazy-load";
import { createAIPanel, type AIPanel } from "./ai/panel";
import { showDiff, type EditReviewDeps } from "./ai/edit-review";
import {
  matchEdges,
  type QuickActionDeps,
} from "./ai/quick-actions";
import { clampAgentPanelWidth } from "./ai-layout";
import { showComparison } from "./compareview";
import { showContextMenu, type MenuItem } from "./contextmenu";
import {
  expandExplorerFolder,
  initExplorer,
  openFolder,
  setExplorerActivePath,
} from "./explorer";
import { revealExplorerPath, setExplorerNotice, setExplorerReviewPaths } from "./explorer";
import { showDiagnosticsSheet } from "./perf/diagnostics-sheet";
import { explorerDropDirectory, logicalDropPoint, type DropPoint } from "./file-drop";
import {
  pickOpenPath,
  pickSavePath,
  saveDocument,
  saveFailure,
} from "./files";
import {
  listFilesRecursive,
  pickFolder,
  copyText,
  copyIntoFolder,
  revealInFinder,
  searchInFolder,
  type SearchHit,
} from "./filesys";
import { resolvePaletteHit } from "./palette-hit";
import { runExclusiveFileOp } from "./file-op-guard";
import { sheetOpen } from "./sheet-open";
import { createPalette, PALETTE_TEXT_LIMIT, type PaletteItem, type PaletteTextResult } from "./palette";
import { windowTitle } from "./window-title";
import { lineMatchRange } from "./line-match";
import { openBinaryHistoryPanel, openHistoryPanel } from "./historyview";
import { markdownOutline } from "./outline";
import { knownPaths } from "./known-paths";
import { recentLocation, rememberRecentLocation, addRecent, loadRecent, onRecentSaved, saveRecent } from "./recent";
import { basename, breadcrumbsPath, joinPath, parentPath, relativePath } from "./paths";
import { createFromTemplate } from "./templates/library";
import { dailyNotePlan } from "./notes/daily";
import { movePdfAnnotations } from "./pdf-annotations/move";
import { relativeDestination } from "./templates/naming";
import { writeText as writeClipboardText } from "@tauri-apps/plugin-clipboard-manager";
import {
  isHtmlFile,
  isMarkdownFile,
  isPdfFile,
  fileLanguageInfo,
  normalizeDocumentViewMode,
} from "./document-kind";
import type { EditorDocumentKind, SoftWrapMode } from "./editor";
import {
  exportOptionsFor,
} from "./export-options";
import { applySidebarWidth, initialSidebarWidth, initResize } from "./resize";
import { clearPdfEditDraft, hasPdfEditDraft } from "./pdfview";
import {
  applySettings,
  DEFAULT_APP_ICON,
  normalizeThemeName,
  FOCUS_WIDTHS,
  type ThemeName,
  type Settings,
} from "./settings";
import {
  KEYMAP_COMMANDS,
  matchAccelerator,
  menuAccelerators,
  resolveAccelerator,
} from "./keymap";
import { createSettingsScreen } from "./settings-screen/screen";
import { createDocumentExport, errorText } from "./export/document-export";
import { shortcutsPage } from "./settings-screen/page-shortcuts";
import { aiPage } from "./settings-screen/page-ai";
import { appendMcpActivity, type McpPageDeps } from "./settings-screen/page-ai-mcp";
import { loadModelsCache } from "./ai/models-cache";
import { createWorkspaceIndex } from "./ai/workspace-index";
import { createMcpHandler, type McpRequest } from "./mcp/handler";
import { isContextExcluded } from "./ai/context-exclude";
import { noteBacklinks } from "./mcp/backlinks";
import { paneForTab } from "./mcp/pane-for-tab";
import { refreshAgentNotices, showAgentNotice } from "./mcp/notice";
import { getVersion } from "@tauri-apps/api/app";
import { createSearchPanel } from "./search";
import { createSavedViewStore, type SavedViewStore } from "./saved-views/store";
import {
  checkExternalChange,
  clearDraft,
  clearDraftById,
  discardDraft,
  bringBackDiscarded,
  forgetStat,
  adoptDraft,
  hasDiskChanged,
  keepReplacedFile,
  manualBinarySnapshot,
  manualSnapshot,
  recordStat,
  restoreDrafts,
  scheduleDraft,
  snapshotOnSave,
  writeDraftNow,
} from "./recovery";
import { draftIdFor, mayReloadTab, type DraftRecord } from "./recovery-policy";
import { alreadySettled, completeSave, runSerialized, type SaveBinding } from "./save-binding";
import { cleanText } from "./clean-text";
import { showRecoveryReview } from "./recovery-review";
import { appFeedVersion, createUpdateCheck, displayVersion, startDailyUpdateChecks, type UpdateSource } from "./updater";
import {
  freshState,
  type ViewMode,
  type UIState,
  validateLegacySession,
  firstCorruptLegacyWarning,
} from "./state";
import {
  getState,
  refreshDir,
  refreshExpandedDirs,
  setState,
  subscribe,
  getWindow,
  mainWindow,
  activeWindow,
  patchWindow,
} from "./store";
import {
  nextActiveAfterClose,
  otherTabIds,
  savedTabIds,
  tabIdsRightOf,
  isVirtualTab,
  type TabMeta,
} from "./tabops";
import { findNode } from "./treeops";
import { findTabByPath } from "./windowops";
import { createWindowView, type WindowView } from "./windowview";
import { openThenMove } from "./open-at";
import { dirOf, folderLabel, isImagePath, localImageLinks } from "./image-insert";
import { createNoteImages } from "./note-images";
import { showToast } from "./toast";
import { openUrl } from "@tauri-apps/plugin-opener";
import { guideUrl } from "./guide/guideLinks";
import { createTemplateActions } from "./templates/actions";
import { templatesFolder } from "./templates/library";
import { readText } from "@tauri-apps/plugin-clipboard-manager";
import { tableFromClipboard } from "./table-paste";
import { setTableFormatting } from "./table-keys";
import { tableCommandFromId, tableMenuItems } from "./table-menu";
import type { TableCommand } from "./table";
import helpDoc from "../HELP.md?raw";
import { forgetPropertiesExpansion } from "./properties/expansion";
import { lifecycleOf, localToday, type LifecycleStatus } from "./lifecycle/model";
import { propertiesModule } from "./properties/loader";
import { createLiveStatus } from "./lifecycle/live-status";
// Workbench shell overrides: imported last so they win over older shell rules.
import "./workbench.css";
import "./simple-window.css";
import { connectTabTransfer } from "./tab-transfer";
import { createTabMove } from "./tab-move";
import { createWindowActivity } from "./window-activity";
import { connectWindowClosing } from "./window-closing";
import { createWindowSession } from "./window-session";
import { mountSimpleWindow } from "./simple-window";
import { withoutProjectCommands } from "./simple-commands";
import { connectWindowOpening, routePaths, type Launch, type WindowKind } from "./window-opening";
import { planStartup, type SessionHandoff } from "./startup-plan";
import { hasDocuments, migrateWindowSession, readWindowSessions, sessionKind, startingUi } from "./window-sessions";

const workspaceIndex = createWorkspaceIndex(() => aiSettings.current.context.exclude);
const diagnostics = createDiagnostics();
const linkIndex = createLinkIndex(async (folder, paths, known) => {
  const start = performance.now();
  const compact = known && compactKnown(folder, known);
  const result = await invoke<LinkScan>(paths ? "scan_note_links_for" : "scan_note_links", { folder, paths, known: compact });
  const tick = diagnostics.current();
  if (tick) {
    tick.scanMs = performance.now() - start;
    tick.sentBytes = Object.entries(compact ?? {}).reduce((n, [path, value]) => n + path.length + value.length + 16, 0);
    tick.receivedBytes = result.notes.reduce((n, note) => n + note.path.length + note.source.length + 16 + 32 * (note.links.length + note.headings.length), 0)
      + Object.entries(result.stamps ?? {}).reduce((n, [path, value]) => n + path.length + value.length + 16, 0);
    tick.reread = result.notes.length;
  }
  return result;
});

const windowsHost = document.getElementById("windows")!;

const currentNativeWindow =
  typeof (window as any).__TAURI_INTERNALS__ === "object"
    ? getCurrentWindow()
    : null;
const nativeWindowLabel = currentNativeWindow?.label ?? "main";
// Scope event listeners to this window: the backend emits menu/open-path
// events only to the focused window, but the global `listen` receives events
// targeted at any window, which would fire the handler in every open window.
const listenScoped: typeof listen = currentNativeWindow
  ? (currentNativeWindow.listen.bind(currentNativeWindow) as typeof listen)
  : listen;
const isPrimaryNativeWindow = nativeWindowLabel === "main";
const legacySession = validateLegacySession();
let ui = { ...freshState(), explorerWidth: initialSidebarWidth(window.innerWidth), aiVisible: false };
let windowKind: WindowKind = "workspace";
let simpleShell: ReturnType<typeof mountSimpleWindow> | undefined;
const simpleModes = new Map<string, ViewMode>();
const hoverCard = createHoverCard();
let outlineKey = "";
const outlineView = createOutlineView(document.getElementById("outline-panel")!, (line) => activeView().jumpToLine(line), () => activeView().editor.focus(), (tab) => {
  ui = { ...ui, outlineTab: tab }; persistUiState();
  void linksPanel.show(tab === "links");
  if (tab === "filter" || loadFilterPanel.started()) void loadFilterPanel().then((panel) => panel.show(tab === "filter"));
}, {
  menu: (line, x, y) => showContextMenu(x, y, [{ label: "Go to Heading", action: () => activeView().jumpToLine(line) }, { label: "Rename Heading…", action: () => void renameHeading(line) }]),
  rename: line => void renameHeading(line),
});
/** "missing" only when the system says the file is not there. */
const onDisk = (path: string): Promise<"exists" | "missing" | "unknown"> => invoke("file_stat", { path }).then(() => "exists" as const, error => /\(os error (2|20)\)/.test(String(error)) ? "missing" as const : "unknown" as const);
/** Indexed notes with the unsaved text of open tabs. */
const liveNotes = () => linkIndex.notes().map(note => {
  const found = findTabByPath(getState().windows, note.path);
  return found ? parseNote(note.path, editorForTab(found.tab.id).getText(found.tab.id)) : note;
});
const liveText = async (path: string): Promise<string> => { const found = findTabByPath(getState().windows, path); return found ? editorForTab(found.tab.id).getText(found.tab.id) : invoke<string>("read_file", { path }); };
const mentionsSection = createMentionsSection({
  notes: liveNotes,
  folder: () => getState().folder,
  open: (path, line) => openPathAt(path, view => view.jumpToLine(line)),
  link: async (edits, batch) => {
    const folder = getState().folder;
    if (!folder) return { stale: edits.length, failed: 0 };
    const writer = noteLinkWriter(folder, "Before linking mentions"), findOpen = writer.findOpen;
    writer.findOpen = path => {
      const open = findOpen(path); if (!open) return null;
      return { ...open, apply: changes => { open.apply(changes); const found = findTabByPath(getState().windows, path); if (found) linkIndex.onFileChanged(path, editorForTab(found.tab.id).getText(found.tab.id), false); } };
    };
    if (batch) return showRenameReview(edits, folder, writer, showToast, {
      title: "Link mentions?", intro: "Choose the mentions to link.", outsideHeading: `Mentions in ${edits[0].path.split("/").pop()}`, insideHeading: "Mentions", cancel: "Don't Link", apply: n => `Link ${n} mention${n === 1 ? "" : "s"}`, snapshotNote: "Closed notes get a Recovery snapshot first.",
    });
    let failed = 0; writer.onFailure = () => { failed++; };
    const skipped = await applyRename(edits, folder, writer);
    return { stale: skipped - failed, failed };
  },
});
const linksPanel = createLinksPanel(outlineView.linksHost, linkIndex, () => {
  const tab = activeMeta();
  return tab && !isVirtualTab(tab) && views.has(getState().activeWindowId) && !views.get(getState().activeWindowId)!.graphActive() && isMarkdownFile(tab.path ?? tab.name)
    ? { path: tab.path ?? `${getState().folder}/untitled.md`, text: activeView().editor.getText(tab.id) } : null;
}, (path, line) => openPathAt(path, view => view.jumpToLine(line)), (line) => activeView().jumpToLine(line), (target) => {
  const tab = activeMeta();
  const context = tab && linkContext(tab.id);
  if (context) void followLink(target, context);
}, { card: hoverCard, enabled: () => appSettings.current.links.hoverPreview }, mentionsSection, () => { focusMode.exit(); settingsScreen.close(); activeView().showGraph("local"); }, async (host, back) => {
  const { createLinkCheck } = await import("./links/check-view");
  return createLinkCheck(host, {
    index: linkIndex, notes: liveNotes, back,
    text: liveText,
    onDisk,
    open: (path, line) => openPathAt(path, view => view.jumpToLine(line)),
  });
});
function showLinksPanel(): void {
  settingsScreen.close();
  if (document.body.classList.contains("search-active")) setSearchActive(false);
  if (document.body.classList.contains("review-active")) setReviewActive(false);
  ui = { ...ui, sidebarView: "outline", outlineTab: "links" };
  showExplorerColumn(); applySidebarView(); outlineView.selectTab("links"); updateOutline(true);
}
/** Renames the heading on `line`, or the one the cursor is under, with a preview of the links to it. */
async function renameHeading(line?: number): Promise<void> {
  const tab = activeMeta(), folder = getState().folder;
  if (!tab || isVirtualTab(tab) || !isMarkdownFile(tab.path ?? tab.name)) { showToast("Open a Markdown note first."); return; }
  const text = (): string | null => paneForTab(getState().windows, tab.id) ? editorForTab(tab.id).getText(tab.id) : null;
  const source = text() ?? "";
  const at = line ?? markdownOutline(source).filter(h => h.line <= activeView().navigationLine()).pop()?.line;
  if (at === undefined) { showToast("Put the cursor in a section with a heading first."); return; }
  const [{ showHeadingRename }, { editableHeading }] = await Promise.all([import("./links/heading-rename-sheet"), import("./links/heading-rename")]);
  if (text() !== source) return;
  if (!editableHeading(source, at)) { showToast("Only headings written with # can be renamed here. Change this one in the editor."); return; }
  const path = tab.path ?? `${folder ?? ""}/untitled.md`;
  const inFolder = folder && tab.path?.startsWith(`${folder}/`) ? folder : null;
  const followIndex = (file: string, id: string): void => linkIndex.onFileChanged(file, editorForTab(id).getText(id), false);
  const writer = noteLinkWriter(folder ?? "", "Before updating links to a heading"), findOpen = writer.findOpen;
  writer.findOpen = file => {
    const open = findOpen(file);
    return open && { ...open, apply: changes => { open.apply(changes); const found = findTabByPath(getState().windows, file); if (found) followIndex(file, found.tab.id); } };
  };
  showHeadingRename({
    host: document.getElementById("app")!, path, name: tab.name, line: at, folder: inFolder, text, writer,
    scan: async () => {
      if (!inFolder) return { notes: [], skipped: 0, capped: false };
      await linkIndex.ensure(inFolder); await linkIndex.refresh();
      if (getState().folder !== inFolder) throw new Error("Folder changed");
      return { notes: liveNotes(), skipped: linkIndex.skipped.length, capped: linkIndex.capped };
    },
    change: (expected, changes) => {
      if (text() !== expected) return false;
      editorForTab(tab.id).applyChanges(tab.id, changes, { isolate: true });
      if (tab.path) followIndex(tab.path, tab.id);
      updateOutline(true);
      return true;
    },
    open: file => openPathAt(file, view => view.jumpToLine(1)),
    checkLinks: checkFolderLinks,
  });
}
function checkFolderLinks(): void {
  if (!getState().folder) { showToast("Open a folder to check its links."); return; }
  focusMode.exit(); showLinksPanel();
  void linksPanel.showCheck();
}
// The Filter panel loads the first time its tab opens, which keeps it out of the startup bundle.
let savedViews: SavedViewStore | undefined;
// The saved-view store is small and already loaded by bookmarks, so only the panel is deferred.
const loadFilterPanel = lazyLoad(() => import("./filter/panel").then(({ createFilterPanel }) => {
  savedViews ??= createSavedViewStore();
  void savedViews.reload();
  return createFilterPanel(outlineView.filterHost, linkIndex, path => { void doOpenPath(path); }, { savedViews, openTable: () => { void showTableView(); }, onFilterChange: model => { if (JSON.stringify(currentTableFilter) !== JSON.stringify(model)) { currentTableFilter = model; queueMicrotask(renderAll); } } });
}));
function updateOutline(force = false): void {
  linkIndex.setFolder(getState().folder);
  const tab = activeMeta();
  const key = `${getState().activeWindowId}:${tab?.id ?? ""}`;
  if (force || key !== outlineKey) {
    outlineKey = key;
    // A window without tabs edits a new Markdown note once you type.
    const markdown = !tab || isMarkdownFile(tab.path ?? tab.name);
    outlineView.update(tab?.path ?? key, tab && markdown ? markdownOutline(activeView().editor.getText(tab.id)) : [], markdown);
  }
  linksPanel.render();
  const view = views.get(getState().activeWindowId);
  if (view) outlineView.setActive(view.navigationLine());
}
const appSettings = createSettingsStore({
  simpleBefore: !!legacySession && sessionKind(legacySession) === "simple" && hasDocuments(legacySession),
  view: () => { syncReviewTracking(); refreshFirstRunHint(); refreshStatusBar(); applySoftWrap(); syncViewMenu(); },
  keymap: applyKeymap,
  native: syncMcpEnabled,
  measure: requestWindowMeasure,
  redraw: renderAll,
  hoverPreview: on => hoverCard.setEnabled(on),
  previewLinks: refreshPreviewLinks,
  citations: refreshCitationPreviews,
  sourceControl: () => void sourceControl.refreshAvailability(),
  dockIcon: id => { if (isMac) void invoke<void>("set_dock_icon", { id }).catch(() => {}); },
  refreshScreen: () => settingsScreen.refresh(),
  saved: () => broadcastSettingsChange("settings"),
});
let openingDocuments = 1; // Startup restore may open a document asynchronously.
let firstRunHint: ReturnType<typeof createFirstRunHint> | null = null;
const onboarding = createOnboarding({ get: () => appSettings.current, set: appSettings.set, write: appSettings.write, toast: showToast, refresh: refreshFirstRunHint });
function refreshFirstRunHint(): void {
  firstRunHint?.update(windowKind !== "simple" && shouldShowHint({ dismissed: onboarding.dismissed(), folder: getState().folder, tabCount: getState().windows.reduce((n, w) => n + w.tabs.length, 0), loading: openingDocuments > 0, settingsOpen: document.body.classList.contains("settings-active"), recoveryOpen: !!document.querySelector(".recovery-scrim") }));
}
function markOnboarded(): void { onboarding.mark(); }
const aiSettings = createAISettingsStore({ changed: () => aiPanel?.render(), saved: () => broadcastSettingsChange("agent") });
let cliInfos: CliInfo[] = [];
let modelsCache: Record<string, string[]> = {};
async function rescanClis(): Promise<void> {
  const local = aiSettings.current.localCli;
  cliInfos = await invoke<CliInfo[]>("cli_scan", { overrides: {
    claudePath: local.claude.executablePath,
    codexPath: local.codex.executablePath,
    piPath: local.pi.executablePath,
    codexHome: local.codex.codexHome,
  }}).catch(() => []);
}
let aiPanel: AIPanel | null = null;
let fileList: string[] = [];
/** The folder `fileList` was listed from; it lags behind a folder switch. */
let fileListFolder: string | null = null;
let indexedFolder: string | null = null;
const nextId = () => `t${crypto.randomUUID()}`;
const cleanReloads = new Set<string>();
const recoveredDraftIds = new Map<string, string>();
const views = new Map<string, WindowView>();
let largeFolder = false;
let nativeFocused = document.hasFocus();
let lastFullAt = 0;

const activity = createWindowActivity(busy => { document.getElementById("app")!.inert = busy; });
const windowSession = createWindowSession({
  activity, kind: () => windowKind, capture: captureUiState, changed: () => workspaceController.changed(),
});
const readingPositions = createPositionTracker(persistUiState);
let missingLayout: { layout: WorkspaceLayout; files: Set<string>; folder: string | null } | null = null;

function capturedLayout(): WorkspaceLayout {
  const layout = captureLayout(getState(), ui, readingPositions.snapshot());
  return missingLayout ? retainMissingFiles(layout, missingLayout.layout, missingLayout.files) : layout;
}

function showMissingLayout(workspaceId: string | null, layout: WorkspaceLayout, plan: {
  missingFiles: string[]; missingFolder: string | null;
}): void {
  if (!plan.missingFiles.length && !plan.missingFolder) return;
  missingLayout = { layout, files: new Set(plan.missingFiles), folder: plan.missingFolder };
  windowsHost.before(missingStrip(workspacesIO(nativeWindowLabel), workspaceId, plan.missingFiles, plan.missingFolder, async () => {
    missingLayout = null;
    await workspaceController.flush();
    await windowSession.flush();
  }));
}
function captureUiState(): UIState {
  for (const view of views.values()) view.captureReadingPosition();
  const state = getState();
  const layout = capturedLayout();
  ui.windows = layout.panes.map((pane, index) => ({
    files: pane.files.map(file => {
      const tab = state.windows[index]?.tabs.find(item => item.path === file.path);
      const mode = tab && windowKind === "simple" ? simpleModes.get(tab.id) : undefined;
      rememberRecentLocation(file.path, { cursor: file.cursor, topLine: file.topLine, page: file.page, mode: mode ?? pane.mode });
      return mode ? { ...file, mode } : file;
    }),
    activePath: pane.active, mode: pane.mode,
  }));
  return { ...ui, folder: ui.folder ?? missingLayout?.folder ?? null };
}
function persistUiState(): void { windowSession.persist(); }
let workspaceDisplayName: string | null = null;
let shownWindowTitle = "";
const workspaceController = createWorkspaceController({
  io: workspacesIO(nativeWindowLabel),
  capture: () => {
    for (const view of views.values()) view.captureReadingPosition();
    return { folder: getState().folder ?? missingLayout?.folder ?? null, layout: capturedLayout() };
  },
  claim: id => invoke<string | null>("workspace_claim", { id }),
  release: () => invoke<void>("workspace_release"),
  activeChanged: (previous, next) => {
    // The primary window reopens its workspace through bugtext.ui; secondary windows are listed in "reopen".
    ui = { ...ui, activeWorkspaceId: next }; persistUiState();
    if (!isPrimaryNativeWindow) void updateReopen(workspacesIO(nativeWindowLabel), previous, next).catch(() => {});
  },
  display: name => {
    queueMicrotask(() => void refreshPinnedMenu());
    workspaceDisplayName = name;
    refreshWindowTitle();
    const header = document.querySelector<HTMLElement>("#explorer");
    if (!header) return;
    let element = header.querySelector<HTMLElement>(".workspace-name");
    if (!name) { element?.remove(); return; }
    if (!element) { element = document.createElement("div"); element.className = "workspace-name"; header.insertBefore(element, header.querySelector(".explorer-header")); }
    element.textContent = name;
  },
});
async function refreshPinnedMenu(): Promise<void> {
  await syncPinnedWorkspaces(workspacesIO(nativeWindowLabel), workspaceController.activeId(),
    (items, checkedId) => invoke("set_pinned_workspaces", { items, checkedId })).catch(() => {});
}
window.addEventListener("focus", () => { if (windowKind === "workspace") void refreshPinnedMenu(); });
function saveWorkspace(): void { if (windowKind === "simple") { openFolderDialog(); return; } showSaveWorkspaceSheet(getState().folder, workspaceController.save); }
// Best effort: the pending auto-save is otherwise lost when the window goes away.
window.addEventListener("pagehide", () => void workspaceController.flush().catch(() => {}));

connectWindowClosing({
  activity,
  session: windowSession,
  views,
  recoveredDraftIds,
  flushWorkspace: () => workspaceController.flush(),
  async forgetReopen() {
    const id = workspaceController.activeId();
    if (id) await updateReopen(workspacesIO(nativeWindowLabel), id, null);
  },
  listenScoped,
});

function refreshWindowTitle(): void {
  const s = getState();
  const pane = s.windows.find(w => w.id === s.activeWindowId);
  const tab = pane?.tabs.find(t => t.id === pane.activeTabId);
  const title = windowTitle({
    fileName: tab?.name ?? null,
    dirty: tab?.dirty ?? false,
    folderName: s.folder ? basename(s.folder) : null,
    workspaceName: workspaceDisplayName,
  });
  simpleShell?.render(tab?.name ?? "", tab?.dirty ?? false, s.windows.reduce((count, pane) => count + pane.tabs.length, 0),
    !!tab && !isPdfFile(tab.path ?? tab.name));
  if (title === shownWindowTitle) return;
  shownWindowTitle = title;
  const workspaceLabel = document.getElementById("titlebar-workspace");
  if (workspaceLabel) workspaceLabel.textContent = s.folder ? workspaceDisplayName || basename(s.folder) : "";
  document.title = title;
  void currentNativeWindow?.setTitle(title).catch(() => {});
}

function editorKind(pathOrName: string | null): EditorDocumentKind {
  return fileLanguageInfo(pathOrName).editor;
}

function refreshAllSpelling(): void { spellCache.clear(); for (const view of views.values()) view.editor.refreshSpelling(); }
function spellRefreshAll(): void { refreshAllSpelling(); void emit("bugtext://spell-changed").catch(() => {}); }
void listen("bugtext://spell-changed", refreshAllSpelling);

const statusWordCounts = new Map<string, number>();
const noteGoals = new Map<string, { goal: NoteGoal; words: number }>();
const writingSession = createSessionTracker();
const goalCrossings = new Map<string, number>();
const focusPills = new Map<string, ReturnType<typeof import("./writing-goals/pill").createFocusPill>>();
let focusSource: { windowId: string; tabId: string } | null = null;
function focusOverlayOpen(): boolean {
  return document.body.classList.contains("settings-active") || !!document.querySelector('.recovery-scrim, [aria-modal="true"], #palette:not(.hidden), .preview-find:not(.hidden), .cm-search, .cm-tooltip-autocomplete');
}
const focusMode = createFocusMode({
  eligible: () => { const tab = activeMeta(), view = views.get(getState().activeWindowId); return !!tab && !!view && isFocusEligible({ pathOrName: tab.path ?? tab.name, tableView: isVirtualTab(tab), graphActive: view.graphActive() }); },
  overlayOpen: focusOverlayOpen,
  captureView: () => { const view = activeView(), tab = activeMeta()!; focusSource = { windowId: getState().activeWindowId, tabId: tab.id }; const selection = view.editor.getSelection(); return { topLine: view.editor.visibleTopLine(), selection: { from: selection.from, to: selection.to } }; },
  restoreView: snapshot => { const source = focusSource; focusSource = null; requestAnimationFrame(() => { if (!source || getState().activeWindowId !== source.windowId || activeMeta()?.id !== source.tabId) return; const editor = activeView().editor; editor.requestMeasure(); const top = focusExitScroll(snapshot, editor.getSelection()); if (top === null) editor.scrollCaretIntoView(); else editor.scrollLineToTop(top, false); }); },
  onChange: () => { requestWindowMeasure(); syncViewMenu(); if (document.body.classList.contains("focus-active")) void ensureFocusPill(); refreshStatusBar(); }, toast: showToast, exitHint: () => keyHint("view.focus_mode", appSettings.current.keymap),
});
let presentController: ReturnType<typeof import("./present/controller").createPresentController> | null = null;
async function present(fromCursor: boolean): Promise<void> {
  if (presentController?.active()) { if (!fromCursor) await presentController.leave(); return; }
  if (!presentController) {
    const { createPresentController } = await import("./present/controller");
    const savePresentation = (patch: Partial<Settings["presentation"]>) =>
      appSettings.save({ ...appSettings.current, presentation: { ...appSettings.current.presentation, ...patch } });
    presentController = createPresentController({
      host: document.body,
      text: () => { const tab = activeMeta(); return tab && !isVirtualTab(tab) && isMarkdownFile(tab.path ?? tab.name) && !activeView().graphActive() ? activeView().editor.getText(tab.id) : null; },
      notePath: () => activeMeta()?.path ?? null,
      cursorLine: () => { const tab = activeMeta(); if (!tab) return 1; const editor = activeView().editor; return editor.getText(tab.id).slice(0, editor.cursorOffset(tab.id)).split("\n").length; },
      capture: () => { focusMode.exit(); settingsScreen.close(); const view = activeView(); view.captureReadingPosition(); return { view, windowId: getState().activeWindowId, tabId: activeMeta()?.id }; },
      restore: snapshot => { const place = snapshot as { view: WindowView; windowId: string; tabId: string }; if (getState().activeWindowId === place.windowId && activeMeta()?.id === place.tabId) void place.view.restoreReadingPosition(); },
      isFullscreen: () => currentNativeWindow?.isFullscreen() ?? Promise.resolve(false),
      setFullscreen: on => currentNativeWindow?.setFullscreen(on) ?? Promise.resolve(),
      appTone: () => isLightTheme(document.documentElement.dataset.theme ?? appSettings.current.theme) ? "light" : "dark",
      themeName: () => document.documentElement.dataset.theme ?? "dark",
      notesSize: () => appSettings.current.presentation.notesSize,
      saveNotesSize: notesSize => savePresentation({ notesSize }),
      presenterBounds: () => appSettings.current.presentation.presenterWindow,
      savePresenterBounds: presenterWindow => savePresentation({ presenterWindow }),
      toast: showToast,
      catchEscape: on => invoke<void>("present_escape_capture", { on }),
    });
  }
  await presentController.start(fromCursor);
}
// macOS hands Escape here while presenting: AppKit sees it even mid-fullscreen-animation.
void listenScoped("bugtext://present-escape", () => presentController?.escape());
// One presentation per app: another window starting one makes this one leave.
void listen<{ owner?: unknown }>("bugtext://presenting-started", ({ payload }) => {
  if (presentController?.active() && payload?.owner !== presentController.owner()) void presentController.leave();
});
const statusBar = createStatusBar(document.getElementById("app")!, () => {
  if (activeWindow().mode === "preview") setMode(getState().activeWindowId, "split");
  activeView().editor.openGoToLine();
}, openDiagnostics, anchor => { void openGoals(anchor); });

function openDiagnostics(): void {
  showDiagnosticsSheet(document.getElementById("app")!, { diagnostics, copy: writeClipboardText });
}
function refreshStatusBar(): void {
  const windowState = getWindow(getState().activeWindowId);
  const tab = windowState?.tabs.find(item => item.id === windowState.activeTabId);
  const editor = windowState ? views.get(windowState.id)?.editor : undefined;
  const noteData = tab ? noteGoals.get(tab.id) : undefined;
  const noteGoal = noteData?.goal.kind === "set" ? { goal: noteData.goal.goal, words: noteData.words } : null;
  const session = writingSession.state();
  statusBar.update({
    enabled: appSettings.current.showStatusBar,
    pathOrName: tab && editor && !isVirtualTab(tab) ? tab.path ?? tab.name : null,
    cursor: editor?.cursorPosition() ?? { line: 1, column: 1 },
    selection: editor?.getSelection().text ?? "",
    words: tab ? statusWordCounts.get(tab.id) ?? 0 : 0,
    dirty: tab?.dirty ?? false,
    recovered: tab ? recoveredDraftIds.has(tab.id) : false,
    largeFolder,
    readingTime: appSettings.current.writingGoals.readingTime, noteGoal, session,
  });
  focusMode.sync();
  if (focusMode.active() && windowState && !focusPills.has(windowState.id)) void ensureFocusPill();
  for (const [id, pill] of focusPills) {
    const shown = focusMode.active() && id === windowState?.id;
    pill.update(shown && noteGoal ? { ...noteGoal, session: false } : shown && session ? { words: session.written, goal: session.goal, session: true } : null);
  }
  if (tab && noteGoal && crossed(goalCrossings, `note:${tab.path ?? tab.id}:${noteGoal.goal}`, noteGoal.words, noteGoal.goal)) showToast(reachedToast(noteGoal.goal, false));
  if (session && crossed(goalCrossings, `session:${session.startedAt}`, session.written, session.goal)) showToast(reachedToast(session.goal, true));
}

async function ensureFocusPill(): Promise<void> {
  const id = getState().activeWindowId;
  if (focusPills.has(id)) return;
  const { createFocusPill } = await import("./writing-goals/pill");
  if (focusPills.has(id)) return;
  const pane = windowsHost.querySelector<HTMLElement>(`.window[data-window-id="${id}"] .pane-editor`);
  if (pane) { focusPills.set(id, createFocusPill(pane, anchor => void openGoals(anchor))); refreshStatusBar(); }
}
function rebaseWritingCount(id: string, text: string): void {
  const count = countWords(text);
  writingSession.rebase(id); writingSession.observe(id, count); statusWordCounts.set(id, count);
}
function goalAnchor(): HTMLElement {
  const visible = focusMode.active() ? document.querySelector<HTMLElement>(".goal-pill:not([hidden])") : document.querySelector<HTMLElement>(".status-bar button[aria-label='Writing goals'], .status-bar button:has(.goal-ring)");
  if (visible) return visible;
  let fallback = document.getElementById("goal-fallback-anchor");
  if (!fallback) { fallback = document.createElement("button"); fallback.id = "goal-fallback-anchor"; fallback.style.cssText = "position:fixed;bottom:0;left:50%;width:1px;height:1px;opacity:0"; document.body.append(fallback); }
  return fallback;
}
function goalNote() {
  const tab = activeMeta(), view = views.get(getState().activeWindowId);
  if (!tab || !view || isVirtualTab(tab) || (isPdfFile(tab.path ?? tab.name) || isHtmlFile(tab.path ?? tab.name))) return null;
  const source = view.editor.getText(tab.id);
  return { source, markdown: isMarkdownFile(tab.path ?? tab.name),
    current: () => activeMeta()?.id === tab.id && view.editor.getText(tab.id) === source,
    apply: (edit: import("./properties/edit").PropertyEdit) => view.editor.applyPropertyEdit(tab.id, edit) };
}
async function openGoals(anchor: HTMLElement): Promise<void> {
  const note = goalNote();
  const { showGoals } = await import("./writing-goals/actions");
  showGoals(anchor, { note, session: writingSession.state(), readingTime: appSettings.current.writingGoals.readingTime,
    update(session, readingTime) {
      if (session === null) writingSession.clear();
      else if (typeof session === "number") writingSession.start(session, statusWordCounts, Date.now());
      if (readingTime !== appSettings.current.writingGoals.readingTime) appSettings.save({ ...appSettings.current, writingGoals: { readingTime } });
      refreshStatusBar();
    },
  });
}
async function clearWritingGoals(): Promise<void> {
  const note = goalNote();
  const { clearGoals } = await import("./writing-goals/actions");
  if (!clearGoals(note)) { showToast("The note changed. Try again."); return; }
  writingSession.clear(); refreshStatusBar();
}

function editorForTab(id: string): WindowView["editor"] {
  const paneId = paneForTab(getState().windows, id);
  const view = paneId ? views.get(paneId) : undefined;
  if (!view) throw new Error("The note is no longer open.");
  return view.editor;
}

// Review queue: Rust decides state; this only forwards scans and renders snapshots.
let cliRuns = 0;
let cliRunStarted = 0;
// A run that never reported its end stops pausing review scans after this long.
const CLI_PAUSE_MS = 15 * 60_000;
const cliPaused = (): boolean => cliRuns > 0 && Date.now() - cliRunStarted < CLI_PAUSE_MS;
const reviewListeners: ((snapshot: ReviewSnapshot | null, error: string | null) => void)[] = [];
const review = createReviewController({
  invoke: (command, args) => invoke(command, args),
  folder: () => getState().folder,
  listing: () => ({ folder: fileListFolder, files: fileList, complete: !linkIndex.capped }),
  exclude: () => aiSettings.current.context.exclude,
  enabled: () => appSettings.current.review.track,
  onChange(snapshot, error) {
    for (const listener of reviewListeners) listener(snapshot, error);
  },
});
void listen<ReviewSnapshot>(REVIEW_EVENT, ({ payload }) => review.accept(payload));
let reviewTracking = true;
function syncReviewTracking(): void {
  if (appSettings.current.review.track === reviewTracking) return;
  reviewTracking = appSettings.current.review.track;
  const folder = getState().folder;
  if (!reviewTracking && folder) void invoke("review_close", { folder }).catch(() => {});
  void (reviewTracking ? review.open() : Promise.resolve()).then(() => review.scan());
}

const mcpHandler = createMcpHandler({
  findOpenTab(path) {
    for (const windowState of getState().windows) {
      const tab = windowState.tabs.find((candidate) => candidate.path === path);
      if (tab) return { id: tab.id, dirty: tab.dirty, kind: isPdfFile(tab.path ?? tab.name) ? "other" : "text" };
    }
    return null;
  },
  getText(id) {
    return editorForTab(id).getText(id);
  },
  applyChanges(id, changes) {
    if (activity.current().kind === "closing" || activity.moving(id)) throw new Error("The tab is being moved or closed.");
    editorForTab(id).applyChanges(id, changes);
  },
  async saveTab(id) {
    if (activity.current().kind === "closing" || activity.moving(id)) throw new Error("The tab is being moved or closed.");
    const windowState = getState().windows.find((item) => item.tabs.some((tab) => tab.id === id));
    const tab = windowState?.tabs.find((item) => item.id === id);
    const view = windowState && views.get(windowState.id);
    if (!windowState || !tab?.path || !view) return;
    const path = tab.path;
    const text = view.editor.getText(id);
    const binding: SaveBinding = { windowId: windowState.id, tabId: id, path, revision: view.editor.revision(id) };
    await runSerialized(path, async (queued) => {
      const current = getState().windows.find((item) => item.tabs.some((candidate) => candidate.id === id));
      const currentTab = current?.tabs.find((candidate) => candidate.id === id);
      if (queued && currentTab && !currentTab.dirty && editorForTab(id).revision(id) === binding.revision) return;
      await review.routed(path, "mcp", () => invoke<void>("save_file", { path, contents: text, agent: true }));
      await recordStat(path);
      workspaceIndex.onFileChanged(path, text);
      linkIndex.onFileChanged(path, text);
      aiPanel?.updateWorkspaceFile(path, text);
      await finishBoundSave(binding, path);
    });
  },
  readDisk: (path) => invoke<string>("read_file", { path }),
  writeDiskAtomic: async (path, text, expected) => {
    if (!(await review.routed(path, "mcp", () => invoke<boolean>("mcp_write_note", { path, contents: text, expected })))) return false;
    workspaceIndex.onFileChanged(path, text);
    linkIndex.onFileChanged(path, text);
    return true;
  },
  createDiskNew: async (path, text) => {
    if (!(await review.routed(path, "mcp", () => invoke<boolean>("mcp_create_note", { path, contents: text })))) return false;
    workspaceIndex.onFileChanged(path, text);
    linkIndex.onFileChanged(path, text);
    return true;
  },
  snapshot: (path, text, label) => manualSnapshot(path, text, label, true),
  diskChanged: (path) => hasDiskChanged(path),
  async reloadTab(id) {
    const pane = getState().windows.find((item) => item.tabs.some((tab) => tab.id === id));
    if (pane && !isTabDirty(pane.id, id)) await checkActiveForExternalChange(pane.id, id);
  },
  refreshExplorer() {
    void refreshExpandedDirs().then(refreshFileList).catch(() => {});
  },
  searchIndex: async (q, k, within) => {
    const folder = getState().folder;
    if (!folder) return [];
    return (await workspaceIndex.queryScored(folder, q, k, undefined, within)).map(({ chunk, score }) => ({
      path: chunk.path,
      snippet: chunk.text.slice(0, 240),
      score,
    }));
  },
  async backlinks(relative) {
    const folder = getState().folder;
    if (!folder) throw new Error("The open folder changed. Try again.");
    return noteBacklinks(linkIndex, folder, relative, (path) => isContextExcluded(path, folder, aiSettings.current.context.exclude));
  },
  activeSelection() {
    const windowState = getWindow(getState().activeWindowId);
    const tab = windowState?.tabs.find((item) => item.id === windowState.activeTabId);
    if (!windowState || !tab) return null;
    const view = views.get(windowState.id);
    if (!view) return null;
    const kind = isPdfFile(tab.path ?? tab.name) ? "other" : "text";
    if (kind === "other") return { path: tab.path, kind, text: "", selections: [] };
    const text = view.editor.getText(tab.id);
    const selection = view.editor.getSelection();
    const selected = selection.text ? [{
      text: selection.text,
      fromLine: text.slice(0, selection.from).split("\n").length,
      toLine: text.slice(0, selection.to).split("\n").length,
    }] : [];
    return { path: tab.path, kind, text, selections: selected };
  },
  notice(client, path, undo, stillAgentResult) {
    const host = document.getElementById("agent-notices");
    if (host) showAgentNotice(host, { client, path, name: basename(path), onUndo: () => { void undo(); }, undoAvailable: stillAgentResult });
  },
});

let currentActions: ActionsFile = { version: 2, actions: [] };
let actionsError = false;
let actionsPath = "";
async function reloadActions(): Promise<void> {
  if (!actionsPath) actionsPath = await join(await appConfigDir(), "ai-actions.json");
  const result = await loadActions(actionsIO(nativeWindowLabel));
  actionsError = result.error;
  if (result.file) currentActions = result.file;
  aiPanel?.render();
}
function availableActions() { return runnableActions(aiSettings.current, currentActions.actions); }
let onSettingsSynced: (() => void) | null = null;

function broadcastSettingsChange(file: SettingsFile): void {
  void emit(SETTINGS_CHANGED_EVENT, { file, from: nativeWindowLabel }).catch(() => {});
}

/** Reload one settings file after another window changed it. Never writes or re-broadcasts. */
async function reloadSettingsFromDisk(file: SettingsFile): Promise<void> {
  try {
    if (file === "ai-actions") {
      await reloadActions();
    } else if (file === "settings") {
      return await appSettings.reread();
    } else if (file === "agent") {
      // Not loaded cleanly at launch (unreadable file, keys still in it): another
      // window may have fixed the file, so run the full load and its key move again.
      if (aiSettings.needsLoad()) {
        await aiSettings.load();
        if (aiSettings.ready()) { if (!aiSettings.current.enabled.chat) setAIVisible(false); applyAIVisibility(); }
        onSettingsSynced?.();
        return;
      }
      if (!(await aiSettings.reread())) return;
      if (!aiSettings.current.enabled.chat) setAIVisible(false);
      applyAIVisibility();
      aiPanel?.render();
    }
    onSettingsSynced?.();
  } catch {
    /* Keep current settings when the file cannot be read. */
  }
}

void listen<unknown>(SETTINGS_CHANGED_EVENT, (event) => {
  const file = shouldReload(event.payload, nativeWindowLabel);
  if (file === "workspaces") void workspaceController.reload().then(refreshPinnedMenu);
  else if (file) void reloadSettingsFromDisk(file);
});

let quickNoteAnywhereSent = "";
/** Registers or drops the Quick Note global shortcut to match settings (primary window only). */
function syncQuickNoteAnywhere(): void {
  if (!isPrimaryNativeWindow) return;
  const t = appSettings.current.templates;
  const wanted = JSON.stringify([t.anywhere, t.anywhereShortcut, t.anywhereFolder]);
  if (wanted === quickNoteAnywhereSent) return;
  quickNoteAnywhereSent = wanted;
  void invoke<void>("quick_note_global_configure", { enabled: t.anywhere, shortcut: t.anywhereShortcut, pinned: t.anywhereFolder })
    .catch((error: unknown) => showToast(`Quick Note from any app: ${typeof error === "string" ? error : "the shortcut could not be set."}`, 8000));
}

function syncMcpEnabled(): void {
  syncQuickNoteAnywhere();
  if (!isPrimaryNativeWindow) return;
  const enabled = (appSettings.current as Settings & { mcp?: { enabled?: boolean } }).mcp?.enabled === true;
  void invoke<void>("mcp_set_enabled", { enabled })
    .then(() => invoke<typeof mcpStatus>("mcp_status"))
    .then((status) => { mcpStatus = status; settingsScreen.refresh(); })
    .catch(() => {});
}

type QuickNoteRequest = { id: string; kind: string; requestId: string; text: string | null; folder: string };
void listenScoped<QuickNoteRequest>("bugtext://quick-note-request", async ({ payload }) => {
  const reply = (ok: boolean, result: unknown, error: string | null) =>
    void invoke<void>("quick_note_reply", { id: payload.id, ok, result, error }).catch(() => {});
  if (getState().folder !== payload.folder) return reply(false, null, "Open a folder in BugText first.");
  try {
    reply(true, await templateActions.remote(payload.kind, payload.requestId, payload.text), null);
  } catch (error) {
    reply(false, null, error instanceof Error ? error.message : "Could not add the note.");
  }
});

void listenScoped<McpRequest>("bugtext://mcp-request", async ({ payload }) => {
  const response = await mcpHandler.handle(payload);
  void invoke<void>("mcp_reply", {
    requestId: payload.requestId,
    ok: response.ok,
    result: response.ok ? response.result : null,
    error: response.ok ? null : response.error,
    code: response.ok ? null : response.code,
  }).catch(() => {});
});

const fileLister = createFileListLoader({ list: listFilesRecursive, currentFolder: () => getState().folder });
async function refreshFileList(): Promise<void> {
  await fileLister.refresh();
  ({ folder: fileListFolder, files: fileList } = fileLister.current());
}

// Opening a settings file shows it as a tab, so leave the settings screen first.
function openSettings(): void {
  settingsScreen.close();
  if (appSettings.path) void doOpenPath(appSettings.path);
}

function openAISettings(): void {
  settingsScreen.close();
  if (aiSettings.path) void doOpenPath(aiSettings.path);
}

function refreshCitationPreviews(): void {
  for (const [wid, view] of views) {
    const window = getWindow(wid); const tab = window?.tabs.find(t => t.id === window.activeTabId);
    if (tab && isMarkdownFile(tab.path ?? tab.name)) view.renderPreview(view.editor.getText(tab.id), tab.path ?? tab.name);
  }
}

function saveAISettingsFromPanel(settings: AISettings): void {
  const disabledChat = aiSettings.current.enabled.chat && !settings.enabled.chat;
  aiSettings.use(settings);
  if (disabledChat) setAIVisible(false);
  applyAIVisibility();
  aiPanel?.render();
  lifecycleBars.refresh();
  aiSettings.write(settings);
}

function commandItems(): PaletteItem[] {
  const items = allCommandItems();
  return windowKind === "simple" ? withoutProjectCommands(items) : items;
}

function allCommandItems(): PaletteItem[] {
  const command = (
    id: string,
    label: string,
    run: () => void,
  ): PaletteItem => {
    const hint = keyHint(id, appSettings.current.keymap);
    return hint ? { id, label, kind: "command", run, hint } : { id, label, kind: "command", run };
  };
  const activeWindowId = (): string => getState().activeWindowId;

  const recent = loadRecent();
  return [
    ...sourceControl.paletteItems(),
    command("show_table_view", "Show Table View", () => { void showTableView(); }),
    command("view.project_overview", "Project Overview", () => showOverview()),
    command("export.combine", "Combine Notes…", () => void combineNotes()),
    command("new", "New File", newDoc),
    command("file.new_typed_note", "New Typed Note", () => withOrganize((actions) => void actions.newTypedNote())),
    command("file.import_web", "Import: Web Page…", () => startImport("web")),
    command("file.import_word", "Import: Word Document…", () => startImport("word")),
    command("file.import_csv", "Import: CSV…", () => startImport("csv")),
    command("file.apply_note_type", "Apply Note Type", () => withOrganize((actions) => void actions.applyNoteType())),
    command("file.mark_superseded", "Mark as Superseded By…", () => void lifecycleBars.markActive()),
    command("edit.extract_note", "Extract Selection to Note", () => withOrganize((actions) => actions.extractSelection())),
    command("edit.show_tasks", "Tasks in Folder", () => withOrganize((actions) => actions.showTasks())),
    command("edit.writing_goal", "Set Writing Goal…", () => void openGoals(goalAnchor())),
    command("edit.clear_writing_goals", "Clear Writing Goals", () => void clearWritingGoals()),
    command("view.present", "Present", () => void present(false)),
    command("view.present_here", "Present from Current Slide", () => void present(true)),
    command("view.live_preview", "Toggle Live Preview", toggleLivePreview),
    command("ai.new_chat", "AI: New chat", newAIChat),
    command("ai.recipes", "AI: Actions…", openActionsList),
    command("newFromTemplate", "New from Template…", () => templateActions.newFromTemplate()),
    command("quickNote", "Quick Note…", () => templateActions.quickNote()),
    command("open", "Open File…", () => void doOpen()),
    ...(activeMeta() ? (windowKind === "simple" ? [
      command("open_beside", "Open Beside…", () => { const tab = activeMeta(); if (tab) void transferTab(activeWindow().id, tab.id, "workspace", true); }),
      command("move_workspace", "Move to Workspace…", () => { const tab = activeMeta(); if (tab) void transferTab(activeWindow().id, tab.id, "workspace"); }),
    ] : [command("move_simple", "Move to Simple Window…", () => { const tab = activeMeta(); if (tab) void transferTab(activeWindow().id, tab.id, "simple"); })]) : []),
    command("openFolder", "Open Folder…", openFolderDialog),
    command("save", "Save", () => void doSave(false)),
    command("saveAs", "Save As…", () => void doSave(true)),
    command("file.switch_workspace", "Switch Workspace…", () => void showSwitcher()),
    command("file.save_workspace", "Save Workspace As…", saveWorkspace),
    command("file.close_workspace", "Close Workspace", () => void workspaceController.close()),
    command("recover", "Recover unsaved documents", () => openRecoveryReview()),
    command("pdf.organize_pages", "PDF: Organize Pages", () => { if (!activeView().organizePdfPages()) showToast("Open a PDF to organize its pages."); }),
    command("close", "Close Tab", () => {
      if (activeView().closeGraph()) return;
      const windowState = activeWindow();
      if (windowState.activeTabId) {
        void closeTab(windowState.id, windowState.activeTabId);
      }
    }),
    command("split", "View: Editor + Preview", () =>
      setMode(activeWindowId(), "split"),
    ),
    command("editor", "View: Editor", () => setMode(activeWindowId(), "editor")),
    command("read", "View: Read", () => setMode(activeWindowId(), "preview")),
    command("perf.diagnostics", "Workspace: Show Performance Diagnostics", () => { settingsScreen.close(); openDiagnostics(); }),
    command("links.rename_heading", "Rename Heading…", () => void renameHeading()),
    command("quickNote.process", "Process Quick Note Entries…", () => void processQuickNotes()),
    command("capture.check_excerpts", "Check Saved Excerpts…", () => void checkSavedExcerpts()),
    command("links.check_folder", "Links: Check Folder Links", checkFolderLinks),
    command("view.graph", "Graph: Open Local Graph", () => { focusMode.exit(); settingsScreen.close(); activeView().showGraph("local"); }),
    command("view.folder_graph", "Graph: Open Folder Graph", () => { focusMode.exit(); settingsScreen.close(); activeView().showGraph("folder"); }),
    command("softwrap", "Cycle Soft Wrap", cycleSoftWrap),
    command("lines", "Toggle Line Numbers", toggleLineNumbers),
    command("sub", "Toggle Sub Window", () => void toggleSub()),
    command("newWindow", "New Window", () => void invoke("new_window")),
    command("explorer", "Toggle Explorer", () => {
      document.getElementById("ab-explorer")?.click();
    }),
    command("settings", "Settings", () => settingsScreen.open()),
    command("settingsJson", "Open settings.json", openSettings),
    command("file.add_bookmark", "Add Bookmark", () => void bookmarkActions.add()),
    command("file.show_bookmarks", "Show Bookmarks", () => bookmarkActions.show()),
    command("go.back", "Go Back", () => travelHistory("back")),
    command("go.forward", "Go Forward", () => travelHistory("forward")),
    command("historySnapshot", "Snapshot Now", snapshotActiveDocument),
    command("historyShow", "Show Version History", showActiveHistory),
    command("help", "BugText Help", openHelp),
    command("help.online_guide", "BugText Guide Online", () => void openOnlineGuide()),
    ...availableActions().map((action) =>
      command(action.id, `AI: ${action.name}`, () =>
        runQuickActionById(action.id),
      ),
    ),
    ...currentActions.actions.filter(action => action.recipe).map(action => ({
      ...command(`recipe:${action.id}`, `AI: ${action.name}`, () => withRecipes((r, host) => r.runRecipeById(action.id, host))),
      badge: "Asks first", detail: describeAction(action),
    })),
    ...recent.files.map((path) =>
      command(`recent-file:${path}`, `Open Recent File: ${basename(path)}`, () =>
        void routePaths([path]).catch(showOpenError),
      ),
    ),
    ...recent.folders.map((folder) =>
      command(
        `recent-folder:${folder}`,
        `Open Recent Folder: ${basename(folder)}`,
        () =>
          void routePaths([folder]).catch(showOpenError),
      ),
    ),
  ];
}

function outlineItems(): PaletteItem[] {
  const tab = activeMeta();
  if (!tab || !/\.md(?:own)?$/i.test(tab.path ?? tab.name)) return [];
  const editor = activeView().editor;
  return markdownOutline(editor.getText(tab.id)).map((heading, index) => ({
    id: `heading:${index}:${heading.line}`,
    label: `${"· ".repeat(Math.max(0, heading.level - 1))}${heading.text}`,
    kind: "symbol",
    run: () => activeView().jumpToLine(heading.line),
  }));
}

function fileItems(): PaletteItem[] {
  const folder = getState().folder;
  if (!folder) return [];
  return fileList.map((relativePath) => ({
    id: `file:${relativePath}`,
    label: relativePath,
    kind: "file",
    run: () => void doOpenPath(joinPath(folder, relativePath)),
    openAt: line => openPathAt(joinPath(folder, relativePath), view => view.jumpToLine(line)),
  }));
}

const palette = createPalette(() => [
  ...fileItems(),
  ...outlineItems(),
  ...commandItems(),
], {
  folder: () => getState().folder,
  searchText: paletteSearchText,
  cancelText: () => { ++paletteSearchRequest; void invoke<void>("search_cancel", { channel: PALETTE_SEARCH_CHANNEL }).catch(() => {}); },
  findInFolder: query => {
    if (settingsScreen.isOpen()) settingsScreen.close();
    setSearchActive(true);
    searchPanel.setQuery(query);
  },
  blocked: () => sheetOpen(), // it would open behind the sheet
});

// "Second file": choose another document to show beside the active one. It goes to the
// Sub group through the existing openInSub / moveTabToWindow paths, so an open tab is
// moved or focused, never duplicated. Cancel leaves the layout as it was.
const secondFilePicker = createPalette(secondFileItems, {
  filters: false,
  label: "Choose a second file",
  placeholder: "Choose a file to show beside this one…",
  blocked: () => sheetOpen(), // it would open behind the sheet
});
function secondFileItems(): PaletteItem[] {
  const folder = getState().folder;
  const current = activeMeta();
  const label = (path: string): string => folder && path.startsWith(`${folder}/`) ? relativePath(folder, path) : path;
  const items: PaletteItem[] = [];
  const seen = new Set<string>();
  if (current?.path) seen.add(current.path);
  for (const pane of getState().windows) {
    for (const tab of pane.tabs) {
      if (tab.id === current?.id || (tab.path && seen.has(tab.path))) continue;
      if (tab.path) seen.add(tab.path);
      items.push({ id: `tab:${tab.id}`, label: tab.path ? label(tab.path) : tab.name, kind: "file", run: () => void showSecondTab(pane.id, tab.id) });
    }
  }
  if (folder) {
    for (const relative of fileList) {
      const path = joinPath(folder, relative);
      if (seen.has(path)) continue;
      items.push({ id: `file:${relative}`, label: relative, kind: "file", run: () => void showSecondFile(() => openInSub(path)) });
    }
  }
  return items;
}
async function showSecondTab(windowId: string, tabId: string): Promise<void> {
  if (windowId === "sub") { activateTab("sub", tabId); return; }
  await showSecondFile(async () => { ensureSubWindow(); await moveTabToWindow(windowId, tabId, "sub"); });
}
async function showSecondFile(open: () => Promise<void>): Promise<void> {
  const before = getState().windows.find(w => w.id === "main")?.mode;
  const hadSub = Boolean(getWindow("sub"));
  try { await open(); }
  catch {
    showToast("Could not open that file");
    // A failed open leaves no empty Sub group behind.
    if (!hadSub && getWindow("sub")?.tabs.length === 0) toggleSub();
    return;
  }
  // The second file takes the place of the preview beside the main document.
  if (before === "split" && getWindow("sub")) setMode("main", "editor");
}

// The palette's quick content lookup runs on its own search channel, so it never stops
// or replaces the Search panel's run, query or replace preview. Read-only, case-insensitive,
// literal text; regex, PDF pages and replace stay in Find in Folder.
const PALETTE_SEARCH_CHANNEL = "palette";
let paletteSearchRequest = 0;
async function paletteSearchText(query: string): Promise<PaletteTextResult | null> {
  const folder = getState().folder;
  if (!folder) return null;
  const request = ++paletteSearchRequest;
  const result = await searchInFolder(folder, query, { caseSensitive: false, wholeWord: false, regex: false }, request, PALETTE_SEARCH_CHANNEL);
  if (result.cancelled || request !== paletteSearchRequest || getState().folder !== folder) return null;
  const hits = result.hits.filter(hit => !hit.page);
  return {
    more: result.hit_limit || hits.length > PALETTE_TEXT_LIMIT,
    hits: hits.slice(0, PALETTE_TEXT_LIMIT).map(hit => ({
      path: hit.path,
      relative: hit.relative,
      line: hit.line,
      snippet: hit.snippet,
      matchStart: hit.match_start,
      matchEnd: hit.match_end,
      open: () => void openPaletteHit(hit),
    })),
  };
}

/** Opens a palette content hit at the line it is on now; refuses a hit that moved. */
async function openPaletteHit(hit: SearchHit): Promise<void> {
  const line = await resolvePaletteHit(hit, {
    openText: path => { const found = findTabByPath(getState().windows, path); return found ? editorForTab(found.tab.id).getText(found.tab.id) : null; },
    readDisk: path => invoke<string>("read_file", { path }),
  });
  if (line === null) { showToast("This result changed since the search. Search again to open it."); return; }
  openSearchHit(hit.path, line, undefined, hit.snippet.slice(hit.match_start, hit.match_end));
}

// macOS windows use an overlay title bar: the title row leaves room for the traffic lights.
// Every platform shows the row; it holds the sidebar toggle, Search and Settings.
if (/Mac/.test(navigator.userAgent)) document.body.classList.add("overlay-titlebar");
document.getElementById("goto-file")?.addEventListener("click", () => palette.open());
const sidebarToggleIcon = document.querySelector("#sidebar-toggle .tb-icon");
if (sidebarToggleIcon) sidebarToggleIcon.innerHTML = glyphs.explorer;
const gotoIcon = document.querySelector("#goto-file .goto-icon");
if (gotoIcon) gotoIcon.innerHTML = glyphs.search;

/** Recovered drafts still waiting for a decision; the title-bar chip shows only while there are some. */
function setPendingDrafts(count: number): void {
  const chip = document.getElementById("titlebar-recovery");
  if (!chip) return;
  chip.hidden = count <= 0;
  chip.textContent = `${count} ${count === 1 ? "draft" : "drafts"} · Review`;
  chip.setAttribute("aria-label", `Review ${count} recovered unsaved ${count === 1 ? "document" : "documents"}`);
}
document.getElementById("titlebar-recovery")?.addEventListener("click", () => openRecoveryReview());

async function presentRecovery(reloaded = false): Promise<void> {
  await restoreDrafts({ reloaded, review: () => openRecoveryReview(), restoreAll: () => openRecoveryReview(true),
    onPending: setPendingDrafts, host: windowsHost.querySelector<HTMLElement>('.window[data-window-id="main"]')! });
}

let lastMarkdownFocus: { windowId: string; tabId: string } | null = null;

const handlers = {
  graphIndex: linkIndex,
  onGraphNew: () => newDoc(),
  onGraphOpen: (wid: string, path: string, newTab: boolean) => {
    void doOpenPath(path, wid, newTab, linkIndex.folder);
  },
  onGraphFolder: () => { void pickFolder().then(folder => { if (folder) void openFolder(folder); }); },
  renderTable: renderTableSurface,
  renderOverview: renderOverviewTab,
  tabStatus: (tab: TabMeta) => tabStatus(tab),
  livePreviewEnabled: () => appSettings.current.editor.livePreview,
  onActivateTab: (wid: string, tid: string) => activateTab(wid, tid),
  onCloseTab: (wid: string, tid: string) => void closeTab(wid, tid),
  onTabContextMenu: (
    wid: string,
    tid: string,
    x: number,
    y: number,
  ) => showTabContextMenu(wid, tid, x, y),
  onSetMode: (wid: string, m: ViewMode) => setMode(wid, m),
  onToggleLineNumbers: () => toggleLineNumbers(),
  onToggleSub: () => toggleSub(),
  onSecondFile: () => secondFilePicker.open(),
  shortcut: (id: string) => keyHint(id, appSettings.current.keymap),
  onToggleSyncScroll: () => {
    appSettings.change({ syncScroll: !appSettings.current.syncScroll });
    renderAll();
  },
  onFocusWindow: (wid: string) => {
    if (getState().activeWindowId !== wid) {
      const tab = getWindow(wid)?.tabs.find(tab => tab.id === getWindow(wid)?.activeTabId);
      if (tab?.path && !isPdfFile(tab.path)) {
        const editor = views.get(wid)!.editor;
        navigation.visit({ path: tab.path, line: editor.getText(tab.id).slice(0, editor.cursorOffset(tab.id)).split("\n").length });
      }
      setState({ activeWindowId: wid });
      renderAll();
    }
  },
  getReadingPosition: (id: string) => readingPositions.get(id),
  onReadingPosition: (id: string, position: import("./workspaces/layout").FilePosition) => readingPositions.remember(id, position),
  onMarkdownFocus: (windowId: string, tabId: string) => { lastMarkdownFocus = { windowId, tabId }; },
  onExportAnnotations: (items: import("./pdf-annotations/model").Annotation[], title: string, path: string) => {
    const folder = getState().folder;
    const pdfDir = parentPath(path);
    const inFolder = folder && (pdfDir === folder || pdfDir.startsWith(`${folder}/`));
    const target = lastMarkdownFocus;
    const note = target && tabIn(target.windowId, target.tabId);
    const noteDir = note?.path && folder && (note.path.startsWith(`${folder}/`)) ? parentPath(note.path) : null;
    const returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    void import("./pdf-annotations/export-sheet").then(({ showAnnotationExport }) => showAnnotationExport({
      returnFocus, items, title, path, folder: inFolder ? folder : null, newDir: pdfDir, noteDir,
      initialName: `${basename(path).replace(/\.pdf$/i, "")} — notes.md`,
      run: async (destination, name, content) => {
        if (destination === "copy") { await writeClipboardText(content); return; }
        if (destination === "insert") {
          if (!target || !noteDir || !tabIn(target.windowId, target.tabId)) throw new Error("The note is no longer open.");
          const editor = views.get(target.windowId)?.editor;
          if (!editor) throw new Error("The note is no longer open.");
          const at = editor.cursorOffset(target.tabId); editor.applyChanges(target.tabId, [{ from: at, to: at, insert: content }]); return;
        }
        if (!folder || !inFolder) throw new Error("Open the PDF inside a folder to create a note.");
        const plan = relativeDestination(relativePath(folder, pdfDir), name.replace(/\.md$/i, ""));
        if ("error" in plan) throw new Error(plan.error);
        const created = await createFromTemplate({ folder, relativeDir: plan.dir, stem: plan.stem, contents: content });
        await doOpenPath(created);
      },
    })).catch((error) => showToast(`Could not export annotations: ${String(error)}`));
  },
  canFixMermaid,
  onFixMermaid: fixMermaid,
  onPreviewRendered: (wid: string) => {
    reviewBars.previewRendered(wid);
    void lifecycleBars.update(wid);
  },
  onNavigation: (wid: string) => { if (wid === getState().activeWindowId && views.has(wid)) { updateOutline(); aiPanel?.resize(); } },
  onStatusChange: refreshStatusBar,
  onWordCount: (tabId: string, count: number, text: string) => {
    statusWordCounts.set(tabId, count);
    const tab = getState().windows.flatMap(w => w.tabs).find(t => t.id === tabId);
    if (tab && isMarkdownFile(tab.path ?? tab.name)) noteGoals.set(tabId, { goal: readNoteGoal(text), words: bodyWords(text) });
    else noteGoals.delete(tabId);
    writingSession.observe(tabId, count);
    if (focusMode.active() && activeMeta()?.id === tabId) focusPills.get(getState().activeWindowId)?.typing();
    refreshStatusBar();
  },
  syncScrollEnabled: () => appSettings.current.syncScroll,
  onDocChange: (wid: string, tid: string, text: string) => onDocChange(wid, tid, text),
  onPdfEditDirtyChange: (wid: string, tid: string, dirty: boolean) =>
    onPdfEditDirtyChange(wid, tid, dirty),
  onSave: (wid: string) => {
    setState({ activeWindowId: wid });
    void doSave(false);
  },
  notesLabel: (path: string) => notesButtonLabel(path),
  onNotes: (wid: string) => { setState({ activeWindowId: wid }); void withCapture((c) => c.openNotes()); },
  onAddNote: (wid: string) => { setState({ activeWindowId: wid }); void withCapture((c) => c.addNote()); },
  onOpen: (wid: string) => {
    setState({ activeWindowId: wid });
    void doOpen();
  },
  onThemeChange: (theme: ThemeName) => setMenuTheme(theme),
  getTheme: () => appSettings.current.theme,
  getCitationStyle: () => appSettings.current.export.citationStyle ?? "chicago",
  onEditorContextMenu: async (wid: string, x: number, y: number) => {
    if (getState().activeWindowId !== wid) {
      const tab = getWindow(wid)?.tabs.find(tab => tab.id === getWindow(wid)?.activeTabId);
      if (tab?.path && !isPdfFile(tab.path)) {
        const editor = views.get(wid)!.editor;
        navigation.visit({ path: tab.path, line: editor.getText(tab.id).slice(0, editor.cursorOffset(tab.id)).split("\n").length });
      }
      setState({ activeWindowId: wid });
      renderAll();
    }
    const editor = views.get(wid)!.editor;
    const tabId = getWindow(wid)?.activeTabId;
    const hit = appSettings.current.editor.spellCheck ? editor.misspellingAtPoint(x, y) : null;
    const suggestions = hit ? await suggestSpelling(hit.word) : [];
    if (getWindow(wid)?.activeTabId !== tabId) return;
    const spelling = hit && tabId && appSettings.current.editor.spellCheck ? spellMenuItems(hit.word, suggestions, {
      replace: text => { if (getWindow(wid)?.activeTabId === tabId) replaceMisspelling(editor, tabId, hit, text); },
      ignore: () => { void ignoreSpelling(hit.word).then(ok => { if (ok) spellRefreshAll(); }); },
      learn: () => { void learnSpelling(hit.word).then(ok => { if (ok) spellRefreshAll(); }); },
    }) : [];
    const table = editor.tableContext();
    const scope = shownScope(quickActionDeps("").getDoc());
    showContextMenu(x, y, [
      ...spelling,
      {
        label: "AI",
        children: availableActions().flatMap((action, index, all) => [
          ...(index > 0 && !action.feature && all[index - 1].feature ? ["separator" as const] : []), {
          label: action.name,
          action: () => runQuickActionById(action.id, scope),
        }]),
      },
      ...(table ? ["separator" as const, { label: "Table", children: tableMenuItems(table, runTableCommand) }] : []),
    ]);
  },
  onTableMenu: (wid: string, x: number, y: number) => {
    const table = views.get(wid)?.editor.tableContext();
    if (table) showContextMenu(x, y, tableMenuItems(table, runTableCommand));
  },
  onPasteText: (wid: string, tid: string, html: string, text: string, inCode: boolean) => {
    if (inCode || !appSettings.current.tables.pasteAsTable || !isImageNote(wid, tid)) return null;
    const table = tableFromClipboard(html, text);
    if (table) showToast("Pasted as a table. ⌘Z to undo.");
    return table;
  },
  onPasteImages: (wid: string, tid: string, files: File[]) => {
    if (!isImageNote(wid, tid)) return false;
    void noteImages.paste(wid, tid, files);
    return true;
  },
};

function tabIn(windowId: string, tabId: string): TabMeta | undefined {
  return getWindow(windowId)?.tabs.find((tab) => tab.id === tabId);
}

function isTabDirty(windowId: string, tabId: string): boolean {
  return tabIn(windowId, tabId)?.dirty ?? false;
}

/** Markdown notes take pasted and dropped images; other documents do not. */
function isImageNote(windowId: string, tabId: string): boolean {
  const tab = tabIn(windowId, tabId);
  return !!tab && isMarkdownFile(tab.path ?? tab.name);
}

async function ensureNoteSaved(windowId: string, tabId: string): Promise<string | null> {
  const path = tabIn(windowId, tabId)?.path;
  if (path) return path;
  const save = await confirm("Save this note first so BugText knows where to keep images.", {
    title: "Save this note first",
    kind: "info",
    okLabel: "Save…",
    cancelLabel: "Cancel",
  });
  if (!save || !tabIn(windowId, tabId)) return null;
  activateTab(windowId, tabId);
  if (!(await doSave(false))) return null;
  return tabIn(windowId, tabId)?.path ?? null;
}

const noteImages = createNoteImages({
  folder: () => appSettings.current.images.folder,
  pasteName: () => appSettings.current.images.pasteName,
  ensureSaved: ensureNoteSaved,
  insert: (windowId, tabId, text, at, cursor) => views.get(windowId)?.editor.insertText(tabId, text, at, cursor),
  toast: showToast,
  error: (text) => message(text, { title: "Add image", kind: "error" }).then(() => {}),
});

async function closeTabs(windowId: string, tabIds: string[]): Promise<void> {
  const w = getWindow(windowId);
  if (!w) return;
  if (w.activeTabId && tabIds.includes(w.activeTabId) && !(await views.get(windowId)?.requestPdfOrganizerClose())) return;

  const toClose = new Set<string>();
  for (const tabId of tabIds) {
    const t = w.tabs.find((x) => x.id === tabId);
    if (!t) continue;
    if (t.dirty) {
      const approved = await confirm(`Discard unsaved changes to "${t.name}"?`, {
        title: "Close tab",
        kind: "warning",
      });
      if (!approved) break;
    }
    toClose.add(tabId);
  }
  if (toClose.size === 0) return;

  const view = views.get(windowId)!;
  for (const id of toClose) {
    const tab = w.tabs.find((item) => item.id === id);
    if (tab) {
      if (!(await discardTabDraft(windowId, tab))) { toClose.delete(id); continue; }
      if (tab.path && isPdfFile(tab.path)) void clearPdfEditDraft(tab.path);
      if (tab.path) forgetStat(tab.path);
    }
    view.editor.closeState(id);
    cleanText.forget(id);
    forgetPropertiesExpansion(id);
    liveStatus.forget(id);
  }

  // Tabs may have opened, closed or moved during the dialogs: work from the window now.
  const now = getWindow(windowId);
  if (!now) return;
  const remaining = now.tabs.filter((x) => !toClose.has(x.id));
  let nextActive = now.activeTabId;
  if (!nextActive || toClose.has(nextActive)) {
    nextActive = remaining.length ? remaining[remaining.length - 1].id : null;
  }
  patchWindow(windowId, { tabs: remaining, activeTabId: nextActive });

  if (nextActive) {
    activateTab(windowId, nextActive);
  } else {
    view.renderPreview("");
    if (windowId === getState().activeWindowId) {
      clearDocumentSurface();
    } else {
      renderAll();
    }
  }
}

function pinTab(windowId: string, tabId: string): void {
  const windowState = getWindow(windowId);
  if (!windowState) return;
  const target = windowState.tabs.find((tab) => tab.id === tabId);
  if (!target) return;
  const pinned = !target.pinned;
  const updated = { ...target, pinned };
  const rest = windowState.tabs.filter((tab) => tab.id !== tabId);
  patchWindow(windowId, {
    tabs: pinned ? [updated, ...rest] : [...rest, updated],
  });
  renderAll();
}

const { transferTab, receivingPane, stageTransferredTab } = createTabMove({
  activity,
  views,
  windowKind: () => windowKind,
  windowLabel: nativeWindowLabel,
  simpleModes,
  recoveredDraftIds,
  readingPositions,
  pauseWorkspace: paused => workspaceController.pause(paused),
  activateTab,
  ensureSubWindow,
  removeSplitter,
  renderAll,
  reportWindow,
  persist: persistUiState,
  closeEmptyWindow: () => windowSession.end(() => invoke("finish_document_close")),
});

function showTabContextMenu(
  windowId: string,
  tabId: string,
  x: number,
  y: number,
): void {
  const windowState = getWindow(windowId);
  const tab = windowState?.tabs.find((candidate) => candidate.id === tabId);
  if (!windowState || !tab) return;
  const folder = getState().folder;
  const pathItems: MenuItem[] = tab.path
    ? [
        "separator",
        {
          label: "Copy Path",
          action: () => void copyText(tab.path!),
        },
        {
          label: "Copy Relative Path",
          action: () =>
            void copyText(folder ? relativePath(folder, tab.path!) : tab.path!),
        },
        {
          label: "Copy Breadcrumbs Path",
          action: () =>
            void copyText(breadcrumbsPath(folder, tab.path!)),
        },
      ]
    : [];
  showContextMenu(x, y, [
    ...(!isVirtualTab(tab) ? windowKind === "simple" ? [
      { label: "Open Beside…", action: () => void transferTab(windowId, tabId, "workspace", true) },
      { label: "Move to Workspace…", action: () => void transferTab(windowId, tabId, "workspace") },
    ] : [{ label: "Move to Simple Window…", action: () => void transferTab(windowId, tabId, "simple") }] : []),
    ...(tab.path
      ? [
          {
            label: "Reveal in Finder",
            action: () => void revealInFinder(tab.path!),
          } satisfies MenuItem,
          {
            label: "Reveal in Explorer View",
            action: () => {
              if (!getState().explorerVisible) {
                document.getElementById("ab-explorer")?.click();
              }
              void revealExplorerPath(tab.path!);
            },
          } satisfies MenuItem,
          "separator" as const,
        ]
      : []),
    {
      label: tab.pinned ? "Unpin" : "Pin",
      action: () => pinTab(windowId, tabId),
    },
    "separator",
    {
      label: "Split Right",
      action: () =>
        void moveTabToWindow(windowId, tabId, windowId === "main" ? "sub" : "main"),
    },
    {
      label: "Split & Move",
      children: [
        {
          label: "Main Window",
          disabled: windowId === "main",
          action: () => void moveTabToWindow(windowId, tabId, "main"),
        },
        {
          label: "Sub Window",
          disabled: windowId === "sub",
          action: () => void moveTabToWindow(windowId, tabId, "sub"),
        },
      ],
    },
    "separator",
    { label: "Close", action: () => void closeTab(windowId, tabId) },
    {
      label: "Close Others",
      action: () => void closeTabs(windowId, otherTabIds(windowState.tabs, tabId)),
    },
    {
      label: "Close to the Right",
      action: () => void closeTabs(windowId, tabIdsRightOf(windowState.tabs, tabId)),
    },
    {
      label: "Close Saved",
      action: () => void closeTabs(windowId, savedTabIds(windowState.tabs)),
    },
    {
      label: "Close All",
      action: () =>
        void closeTabs(windowId, windowState.tabs.map((candidate) => candidate.id)),
    },
    ...pathItems,
  ]);
}

function makeView(windowId: string, isMain: boolean): WindowView {
  const v = createWindowView(windowsHost, windowId, isMain, handlers);
  v.setLineNumbersFlag(ui.lineNumbers);
  v.editor.setSoftWrapMode(appSettings.current.softWrapMode, appSettings.current.wrapColumn);
  v.editor.setTypewriter(appSettings.current.editor.typewriterScrolling);
  v.editor.setSpellCheck(appSettings.current.editor.spellCheck);
  v.editor.setLineNumbers(ui.lineNumbers);
  v.editor.setTaskStamp(() => (appSettings.current.tasks.stampCompletion ? localToday() : null));
  views.set(windowId, v);
  return v;
}

const tableSurfaces = new Map<HTMLElement, ReturnType<typeof createTableSurface>>();
async function showTableView(): Promise<void> {
  focusMode.exit();
  settingsScreen.close();
  const w = activeWindow();
  const existing = w.tabs.find(tab => tab.tableView);
  if (existing) activateTab(w.id, existing.id);
  else {
    const id = nextId();
    views.get(w.id)!.editor.openState(id, "");
    patchWindow(w.id, { tabs: [...w.tabs, { id, path: null, name: `Table: ${basename(getState().folder ?? "No folder")}`, dirty: false, tableView: true }], activeTabId: id });
    renderAll();
  }
  await loadFilterPanel();
  try { await linkIndex.ensure(); renderAll(); } catch { showToast("Could not index notes."); }
}
// Project Overview (spec 4.4): a generated tab per folder, rebuilt from the index and the review queue.
function showOverview(folder = getState().folder): void {
  if (!folder) { showToast("Open a folder first."); return; }
  focusMode.exit();
  settingsScreen.close();
  const w = activeWindow();
  const existing = w.tabs.find(tab => tab.overview === folder);
  if (existing) activateTab(w.id, existing.id);
  else {
    const id = nextId();
    views.get(w.id)!.editor.openState(id, "");
    patchWindow(w.id, { tabs: [...w.tabs, { id, path: null, name: `Overview — ${basename(folder)}`, dirty: false, overview: folder }], activeTabId: id });
    renderAll();
  }
  void linkIndex.ensure().then(renderAll, () => showToast("Could not index notes."));
}
const overviewKeys = new WeakMap<HTMLElement, unknown[]>();
let indexVersion = 0; // linkIndex.notes() is a fresh array per call; the overview keys on this instead.
linkIndex.subscribe(() => { indexVersion++; });
function renderOverviewTab(host: HTMLElement, folder: string): void {
  const snapshot = review.snapshot(), today = localToday();
  const key = [folder, indexVersion, snapshot, today];
  const last = overviewKeys.get(host);
  if (last && last.every((part, i) => part === key[i])) return;
  overviewKeys.set(host, key);
  void Promise.all([import("./overview/model"), import("./overview/view"), import("./task-inbox/write")]).then(([model, view, write]) => {
    if (overviewKeys.get(host) !== key) return;
    const overview = model.buildOverview({ folder, reviewRoot: snapshot?.folder ?? null, notes: linkIndex.notes(), review: snapshot?.items ?? [], today, now: Date.now() });
    view.renderOverview(host, overview, {
      today,
      open: (path, line) => openPathAt(path, view => view.jumpToLine(line ?? 1)),
      toggle: task => write.toggleTask(task, taskWriter()),
      copy: async markdown => { try { await writeClipboardText(markdown); showToast("Copied"); } catch { showToast("Could not copy."); } },
      openReview: () => { settingsScreen.close(); setReviewActive(true); },
      refresh: async () => { await linkIndex.refresh(); for (const v of views.values()) v.render(); },
    });
  });
}
reviewListeners.push(() => { if (getState().windows.some(w => w.tabs.some(tab => tab.overview))) for (const v of views.values()) v.render(); });
function renderTableSurface(host: HTMLElement): void {
  let surface = tableSurfaces.get(host);
  if (!surface) {
    surface = createTableSurface(host, {
      open: path => openPathAt(path, view => view.jumpToLine(1)),
      folderKeys: () => [...new Set(linkIndex.notes().filter(note => !note.propertyError).flatMap(note => Object.keys(note.properties ?? {})))],
      edit: async (notes, edit) => {
        const folder = getState().folder;
        if (!folder) return { changed: [], skipped: notes.map(note => ({ path: note.path, reason: "Outside the open folder." })) };
        // Loaded on first edit: the writer pulls in the yaml parser, which stays out of the startup chunk.
        const { applyTableEdit } = await import("./table-view/edits");
        return applyTableEdit(notes, edit, {
          folder,
          findOpen: path => {
            if (getState().folder !== folder) throw new Error("Folder changed");
            const found = findTabByPath(getState().windows, path); if (!found) return null;
            const editor = editorForTab(found.tab.id);
            return { text: editor.getText(found.tab.id), apply: change => {
              if (getState().folder !== folder) throw new Error("Folder changed");
              editor.applyChanges(found.tab.id, [change], { isolate: true });
              const text = editor.getText(found.tab.id); linkIndex.onFileChanged(path, text, false); workspaceIndex.onFileChanged(path, text);
            } };
          },
          read: path => invoke<string>("read_file", { path }),
          snapshot: (path, text) => manualSnapshot(path, text, "Before table edit", true),
          write: async (path, contents, expected) => {
            if (getState().folder !== folder) throw new Error("Folder changed");
            await invoke("write_file_atomic", { path, contents, folder, expected });
            linkIndex.onFileChanged(path, contents); workspaceIndex.onFileChanged(path, contents);
          },
        });
      },
    });
    tableSurfaces.set(host, surface);
  }
  const filter = filterPanelModel();
  surface.update(matchingNotes(linkIndex.notes(), filter), getState().folder);
}
function filterPanelModel() {
  return currentTableFilter ?? { tags: [], rows: [], folder: null, mode: "all" as const };
}
let currentTableFilter: import("./properties/filter-query").FilterModel | null = null;
const indexRender = createFrameCoalescer(renderAll);
linkIndex.subscribe(() => indexRender.request());
// Lifecycle status per note (spec 4.1), for tab chips and AI folder search.
const statusByPath = new Map<string, LifecycleStatus>();
const liveStatus = createLiveStatus(() => propertiesModule()?.readProperties ?? null);
/** A saved tab shows the index's status; an unsaved Markdown tab shows what its own text says. */
function tabStatus(tab: TabMeta): LifecycleStatus | null {
  if (!tab.path) return null;
  const indexed = statusByPath.get(tab.path) ?? null;
  return tab.dirty && isMarkdownFile(tab.path) ? liveStatus.status(tab.id, editorForTab(tab.id).getText(tab.id), indexed) : indexed;
}
linkIndex.subscribe(() => {
  const next = new Map<string, LifecycleStatus>();
  for (const note of linkIndex.notes()) { const status = lifecycleOf(note.properties).status; if (status) next.set(note.path, status); }
  const same = next.size === statusByPath.size && [...next].every(([path, status]) => statusByPath.get(path) === status);
  if (same) return;
  statusByPath.clear(); for (const [path, status] of next) statusByPath.set(path, status);
  for (const view of views.values()) view.render();
  lifecycleBars.refresh();
});

function renderAll(): void {
  refreshFirstRunHint();
  indexRender.cancel();
  diagnostics.countRender();
  const openIds = new Set(getState().windows.flatMap(w => w.tabs.map(tab => tab.id)));
  for (const id of statusWordCounts.keys()) if (!openIds.has(id)) statusWordCounts.delete(id);
  for (const id of noteGoals.keys()) if (!openIds.has(id)) noteGoals.delete(id);
  refreshStatusBar();
  for (const w of getState().windows) {
    const name = `Table: ${basename(getState().folder ?? "No folder")}`;
    if (w.tabs.some(tab => tab.tableView && tab.name !== name)) patchWindow(w.id, { tabs: w.tabs.map(tab => tab.tableView ? { ...tab, name } : tab) });
  }
  for (const v of views.values()) v.render();
  if (views.has(getState().activeWindowId)) { updateOutline(); aiPanel?.resize(); }
  document.getElementById("windows")!.classList.toggle("has-sub", getState().windows.length > 1);
  const tab = activeMeta();
  const exportButton = document.getElementById("ab-export") as HTMLButtonElement | null;
  if (exportButton) {
    exportButton.disabled =
      !tab || exportOptionsFor(tab.path ?? tab.name).length === 0;
  }
}

function requestWindowMeasure(): void {
  requestAnimationFrame(() => {
    // refreshTextMetrics, not requestMeasure: settings changes that land here (fonts,
    // sizes) leave CodeMirror's line heights stale otherwise.
    for (const view of views.values()) view.refreshTextMetrics();
  });
}

function activeView(): WindowView {
  return views.get(getState().activeWindowId)!;
}

const navigation = createNavigationController({
  position: path => {
    const found = findTabByPath(getState().windows, path);
    if (!found) return null;
    const editor = views.get(found.windowId)!.editor;
    const offset = editor.cursorOffset(found.tab.id);
    return { path, line: editor.getText(found.tab.id).slice(0, offset).split("\n").length };
  },
  open: async (location, isCurrent) => {
    const text = await invoke<string>("read_file", { path: location.path });
    if (!isCurrent()) return false;
    await openNavigationNote(location.path, text, location.line ?? 1, false);
    return true;
  },
});
const bookmarkActions = createBookmarkActions({
  host: () => document.getElementById("app")!,
  folder: () => getState().folder,
  current: () => {
    const tab = activeMeta();
    if (!tab?.path || isPdfFile(tab.path)) return null;
    const editor = activeView().editor;
    return { path: tab.path, name: tab.name, line: editor.getText(tab.id).slice(0, editor.cursorOffset(tab.id)).split("\n").length };
  },
  exists: async path => { await invoke("file_stat", { path }); },
  read: path => invoke<string>("read_file", { path }),
  open: (path, text, line) => openNavigationNote(path, text, line, true),
  toast: text => showToast(text),
});

/** Opens a file in the active window, then moves within it after its reading position is restored. */
function openPathAt(path: string, move: (view: WindowView) => void): void {
  void openThenMove(() => doOpenPath(path), () => ({ tabId: activeMeta()?.id, view: activeView() }), move);
}

async function openNavigationNote(path: string, text: string, line: number, record: boolean): Promise<void> {
  openInWindow(getState().activeWindowId, { path, name: basename(path), text }, record);
  const view = activeView();
  await view.restoreReadingPosition();
  // Do not move another document if the user changed tabs while restoring.
  if (activeMeta()?.path === path) view.jumpToLine(line);
}

function travelHistory(direction: "back" | "forward"): void {
  void navigation.travel(direction).then(opened => {
    if (!opened && navigation.history.target(direction)) showToast("Could not open history note.");
  });
}

type OrganizeActions = ReturnType<typeof import("./notes/actions").createOrganizeActions>;
let organizeActions: OrganizeActions | undefined;
// Loaded on first use so the organize code (extract, tasks, note types) stays out of the startup bundle.
/** Ticks tasks from Tasks in Folder and Project Overview (spec 4.3). */
function taskWriter(): import("./task-inbox/write").TaskWriteDeps {
  const folder = getState().folder;
  return {
    folder: () => (getState().folder === folder ? folder : null),
    findOpen: (path) => {
      const found = findTabByPath(getState().windows, path); if (!found) return null;
      const editor = editorForTab(found.tab.id);
      return { text: editor.getText(found.tab.id), apply: (changes) => { editor.applyChanges(found.tab.id, changes, { isolate: true }); return true; } };
    },
    read: (path) => invoke<string>("read_file", { path }),
    snapshot: async (path, text) => { await manualSnapshot(path, text, "Before task edit", true); },
    write: async (path, contents, expected) => { if (getState().folder !== folder) throw new Error("The folder changed. Refresh the tasks list."); await invoke("write_file_atomic", { path, contents, folder, expected }); },
    changed: (path, text, saved) => { linkIndex.onFileChanged(path, text, saved); workspaceIndex.onFileChanged(path, text); },
    stamp: () => (appSettings.current.tasks.stampCompletion ? localToday() : null),
  };
}
/** The Actions sheet and actions that ask first (`recipe` in the file; spec 5.1–5.4). Everything under src/recipes loads on first use. */
function recipeHost(): import("./recipes/host").RecipeHost {
  return {
    actions: () => currentActions.actions, state: getState,
    activePath: () => activeMeta()?.path ?? null, editorForTab, linkIndex, workspaceIndex,
    settings: () => aiSettings.current, clis: () => cliInfos, toast: showToast,
    views: create => (savedViews ??= create()),
    chatPanel: () => { setAIVisible(true); return aiPanel; }, chatBusy: () => aiPanel?.preparedBlocked() ?? null,
    refreshExplorer: () => refreshExpandedDirs().then(refreshFileList),
    files: () => fileList, openActions: () => settingsScreen.open("ai", "actions"), runAction: id => runQuickActionById(id),
  };
}
/** File ▸ Import (spec 5.5). Everything under src/import loads on first use. */
function startImport(kind: "web" | "word" | "csv"): void {
  void import("./import/host").then(m => m.startImport(kind, {
    folder: () => getState().folder, activePath: () => activeMeta()?.path ?? null, imagesFolder: () => appSettings.current.images.folder,
    linkIndex, workspaceIndex, refreshExplorer: () => refreshExpandedDirs().then(refreshFileList), openPath: path => doOpenPath(path),
    sheetHost: () => document.getElementById("app")!,
  }), () => showToast("Could not load import."));
}
function openActionsList(): void { withRecipes((recipes, host) => recipes.openActionsList(host)); }
function withRecipes(run: (recipes: typeof import("./recipes/host"), host: import("./recipes/host").RecipeHost) => unknown): void {
  void import("./recipes/host").then(recipes => run(recipes, recipeHost()), () => showToast("Could not load actions."));
}
function withOrganize(run: (actions: OrganizeActions) => void): void {
  if (organizeActions) { run(organizeActions); return; }
  void import("./notes/actions").then(({ createOrganizeActions }) => {
    organizeActions ??= createOrganizeActions({
      host: () => document.getElementById("app")!,
      getFolder: () => getState().folder,
      getSource: () => {
        const tab = activeMeta();
        if (!tab?.path || !isMarkdownFile(tab.path)) return null;
        const editor = activeView().editor;
        const selection = editor.getSelection();
        return { tabId: tab.id, path: tab.path, text: editor.getText(tab.id), revision: editor.revision(tab.id), from: selection.from, to: selection.to };
      },
      apply: (source, change) => {
        const editor = activeView().editor;
        if (editor.revision(source.tabId) !== source.revision) return false;
        editor.applyChanges(source.tabId, [change]);
        return true;
      },
      index: linkIndex,
      openPath: async (path) => { await doOpenPath(path); },
      refreshExplorer: async () => { await refreshExpandedDirs(); await refreshFileList(); },
      afterDiskWrite,
      getTemplates: () => appSettings.current.templates,
      taskWriter,
    });
    run(organizeActions!);
  });
}

function toggleLivePreview(): void {
  const on = !appSettings.current.editor.livePreview;
  appSettings.change({ editor: { ...appSettings.current.editor, livePreview: on } });
  showToast(on ? "Live preview on for Markdown notes." : "Live preview off.");
}

function insertNoteLink(): void {
  const tab = activeMeta();
  if (!tab || !isMarkdownFile(tab.path ?? tab.name)) return;
  const folder = getState().folder;
  if (!folder) { showToast("No folder open — links between notes need a folder."); return; }
  linkIndex.setFolder(folder);
  const editor = activeView().editor;
  const selection = editor.getSelection(); const revision = editor.revision(tab.id);
  void showInsertLinkPicker({ index: linkIndex, path: tab.path ?? `${folder}/untitled.md`, untitled: !tab.path, selection: selection.text,
    insert: (text) => {
      if (editor.revision(tab.id) !== revision) { showToast("Note changed; insert the link again."); return; }
      editor.applyChanges(tab.id, [{ from: selection.from, to: selection.to, insert: text }]);
    },
  });
}

async function loadCitationLibrary(path: string | null, text: string) {
  const { libraryFor } = await import("./citations/library");
  return libraryFor(path, text, getState().folder, {
    stat: path => invoke<{ mtimeMs: number; size: number }>("file_stat", { path }).catch(() => null),
    read: (path, folder) => invoke<string>("read_file", { path, folder }),
  });
}
function insertCitation(): void {
  const tab = activeMeta(); if (!tab || !isMarkdownFile(tab.path ?? tab.name)) return;
  const editor = activeView().editor; const text = editor.getText(tab.id); const selection = editor.getSelection(); const revision = editor.revision(tab.id);
  void Promise.all([import("./citations/picker"), loadCitationLibrary(tab.path, text)]).then(([picker, result]) => {
    picker.showCitationPicker({ result, insert: key => {
      if (editor.revision(tab.id) !== revision) { showToast("Note changed; insert the citation again."); return; }
      const change = picker.citationInsertion(text, selection.from, selection.to, key);
      editor.applyChanges(tab.id, [change], { isolate: true, cursor: change.from + change.insert.length });
    } });
  });
}

function activeMeta(): TabMeta | undefined {
  const w = activeWindow();
  if (views.get(w.id)?.graphActive()) return undefined;
  return w.tabs.find((t) => t.id === w.activeTabId);
}

function activateTab(windowId: string, tabId: string, recordNavigation = true, organizerAccepted = false): void {
  const view = views.get(windowId);
  if (!organizerAccepted && getWindow(windowId)?.activeTabId === tabId && view?.hasPdfOrganizer()) return;
  if (!organizerAccepted && getWindow(windowId)?.activeTabId !== tabId && view?.hasPdfOrganizer()) {
    void view.requestPdfOrganizerClose().then(accepted => { if (accepted) activateTab(windowId, tabId, recordNavigation, true); });
    return;
  }
  views.get(windowId)?.hideGraph();
  const target = getWindow(windowId)?.tabs.find(tab => tab.id === tabId);
  if (recordNavigation && target?.path && !isPdfFile(target.path)) {
    const editor = views.get(windowId)!.editor;
    navigation.visit({ path: target.path, line: editor.getText(tabId).slice(0, editor.cursorOffset(tabId)).split("\n").length });
  }
  reviewSession.activated(tabId, target?.path ?? null);
  setState({ activeWindowId: windowId });
  patchWindow(windowId, { activeTabId: tabId });
  const v = views.get(windowId)!;
  v.activateDocument(tabId);
  const text = v.editor.getText(tabId);
  const tab = getWindow(windowId)?.tabs.find((item) => item.id === tabId);
  const windowState = getWindow(windowId);
  const mode = normalizeDocumentViewMode(
    tab?.path ?? tab?.name,
    windowKind === "simple" ? simpleModes.get(tabId) ?? (tab?.path && editorKind(tab.path) === "markdown" ? "preview" : "editor") : windowState?.mode ?? "editor",
  );
  if (windowState && mode !== windowState.mode) {
    patchWindow(windowId, { mode });
  }
  v.renderPreview(text, tab?.path ?? tab?.name);
  syncExplorerActivePath();
  renderAll();
  v.focus();
  void v.restoreReadingPosition();
  void checkActiveForExternalChange(windowId);
}

function openInWindow(windowId: string, opts: { path: string | null; name: string; text: string }, recordNavigation = true, forceNewTab = false, organizerAccepted = false): void {
  const view = views.get(windowId);
  if (!organizerAccepted && view?.hasPdfOrganizer()) {
    void view.requestPdfOrganizerClose().then(accepted => { if (accepted) openInWindow(windowId, opts, recordNavigation, forceNewTab, true); });
    return;
  }
  // Every document-opening path ends here: leave settings so the tab is visible.
  settingsScreen.close();
  if (opts.path && !forceNewTab) {
    const found = findTabByPath(getState().windows, opts.path);
    if (found) {
      activateTab(found.windowId, found.tab.id, recordNavigation);
      return;
    }
  }
  const id = nextId();
  const w = getWindow(windowId)!;
  patchWindow(windowId, {
    tabs: [...w.tabs, { id, path: opts.path, name: opts.name, dirty: false }],
    activeTabId: id,
  });
  views
    .get(windowId)!
    .editor.openState(
      id,
      opts.text,
      editorKind(opts.path ?? opts.name),
    );
  if (opts.path) {
    cleanText.set(id, opts.text); void recordStat(opts.path);
    const position = recentLocation(opts.path);
    if (position) {
      readingPositions.remember(id, position);
      if (windowKind === "simple" && position.mode) simpleModes.set(id, position.mode);
    }
  }
  activateTab(windowId, id, recordNavigation);
}

async function discardTabDraft(windowId: string, tab: TabMeta): Promise<boolean> {
  if (isPdfFile(tab.path ?? tab.name)) return true;
  try {
    const editor = views.get(windowId)!.editor;
    const revision = editor.revision(tab.id);
    if (tab.dirty) {
      const contents = editor.getText(tab.id);
      await writeDraftNow({ windowId, tabId: tab.id, path: tab.path, name: tab.name, contents });
    }
    const file = await discardDraft(draftIdFor(tab.path, tab.id));
    if (file) showToast(`Discarded ${tab.name}`, 8000, { label: "Undo", run: () => { void bringBackDiscarded(file).catch(() => showToast("Could not bring back draft")); } });
    const recoveredId = recoveredDraftIds.get(tab.id);
    if (recoveredId && recoveredId !== draftIdFor(tab.path, tab.id)) await discardDraft(recoveredId);
    if (editor.revision(tab.id) !== revision) {
      await writeDraftNow({ windowId, tabId: tab.id, path: tab.path, name: tab.name, contents: editor.getText(tab.id) });
      showToast("Document changed while closing; it remains open.");
      return false;
    }
    recoveredDraftIds.delete(tab.id);
    // Unsaved text the link index was following goes away with the tab.
    const saved = tab.path ? linkIndex.savedSource(tab.path) : undefined;
    if (tab.path && saved !== undefined) linkIndex.onLiveEdit(tab.path, saved);
    return true;
  } catch {
    await message("Could not discard the draft. The document remains open.", { title: "Close tab", kind: "error" });
    return false;
  }
}

async function closeTab(windowId: string, tabId: string): Promise<boolean> {
  const w = getWindow(windowId)!;
  const t = w.tabs.find((x) => x.id === tabId);
  if (!t) return true;
  if (w.activeTabId === tabId && !(await views.get(windowId)?.requestPdfOrganizerClose())) return false;

  if (t.dirty) {
    const approved = await confirm(`Discard unsaved changes to "${t.name}"?`, {
      title: "Close tab",
      kind: "warning",
    });
    if (!approved) return false;
  }

  if (!(await discardTabDraft(windowId, t))) return false;
  // Tabs may have opened, closed or moved during the dialogs: work from the window now.
  const now = getWindow(windowId);
  if (!now?.tabs.some((x) => x.id === tabId)) return true;
  if (t.path && isPdfFile(t.path)) void clearPdfEditDraft(t.path);
  if (t.path) {
    views.get(windowId)?.captureReadingPosition();
    const position = readingPositions.get(tabId);
    if (position) rememberRecentLocation(t.path, { ...position, mode: simpleModes.get(tabId) ?? now.mode });
    forgetStat(t.path);
  }
  simpleModes.delete(tabId);
  readingPositions.forget(tabId);
  const next = nextActiveAfterClose(now.tabs, tabId, now.activeTabId);
  views.get(windowId)!.editor.closeState(tabId);
  cleanText.forget(tabId);
  forgetPropertiesExpansion(tabId);
  liveStatus.forget(tabId);
  patchWindow(windowId, {
    tabs: now.tabs.filter((x) => x.id !== tabId),
    activeTabId: next,
  });

  if (next) {
    reviewSession.neighbour(next);
    activateTab(windowId, next);
  } else {
    views.get(windowId)!.renderPreview("");
    if (windowId === getState().activeWindowId) {
      clearDocumentSurface();
    } else {
      renderAll();
    }
  }
  settingsScreen.refresh(); // keeps the back link naming the active tab
  return true;
}

function onDocChange(windowId: string, tabId: string, text: string): void {
  refreshAgentNotices();
  const w = getWindow(windowId)!;
  const t = w.tabs.find((x) => x.id === tabId);
  const changeKey = `${windowId}:${tabId}`;
  if (cleanReloads.has(changeKey)) return;
  // A PDF tab's hidden text editor is not the document; PDF edits track their own state.
  if (t && isPdfFile(t.path ?? t.name)) return;
  if (t?.path && t.dirty && cleanText.matches(tabId, text)) {
    // Undo (or retyping) brought the tab back to its saved text.
    patchWindow(windowId, {
      tabs: w.tabs.map((x) => (x.id === tabId ? { ...x, dirty: false } : x)),
    });
    clearDraft(t.path, tabId);
    renderAll();
  } else if (t && !t.dirty) {
    patchWindow(windowId, {
      tabs: w.tabs.map((x) => (x.id === tabId ? { ...x, dirty: true } : x)),
    });
  }
  if (t && !cleanText.matches(tabId, text)) {
    scheduleDraft({
      windowId,
      tabId,
      path: t.path,
      name: t.name,
      contents: text,
      replacedDraftId: recoveredDraftIds.get(tabId),
    });
  }
  if (t?.path) linkIndex.onLiveEdit(t.path, text);
  if (t?.path && isMarkdownFile(t.path)) {
    // Redraw the tab strip only when typing changed the status chip.
    const before = liveStatus.peek(tabId);
    if (liveStatus.status(tabId, text, statusByPath.get(t.path) ?? null) !== before && before !== undefined) views.get(windowId)?.render();
  }
  if (tabId === w.activeTabId) {
    schedulePreview(windowId, tabId, text);
  }
}

function onPdfEditDirtyChange(
  windowId: string,
  tabId: string,
  dirty: boolean,
): void {
  const w = getWindow(windowId);
  const t = w?.tabs.find((x) => x.id === tabId);
  if (!w || !t || !isPdfFile(t.path ?? t.name) || t.dirty === dirty) return;
  patchWindow(windowId, {
    tabs: w.tabs.map((x) => (x.id === tabId ? { ...x, dirty } : x)),
  });
  renderAll();
}

const timers = new Map<string, number>();
function schedulePreview(
  windowId: string,
  tabId: string,
  text: string,
): void {
  clearTimeout(timers.get(windowId));
  timers.set(
    windowId,
    window.setTimeout(() => {
      if (getWindow(windowId)?.activeTabId !== tabId) return;
      const tab = getWindow(windowId)?.tabs.find(
        (item) => item.id === tabId,
      );
      views
        .get(windowId)!
        .renderPreview(text, tab?.path ?? tab?.name);
      if (windowId === getState().activeWindowId && tabId === getWindow(windowId)?.activeTabId) updateOutline(true);
    }, 300)
  );
}

function clearDocumentSurface(): void {
  clearTimeout(timers.get(getState().activeWindowId));
  setExplorerActivePath(null);
  renderAll();
}

function syncExplorerActivePath(): void {
  const t = activeMeta();
  setExplorerActivePath(t?.path ?? null);
}

async function showOpenError(error: unknown): Promise<void> {
  const text = error instanceof Error ? error.message : String(error);
  await message(text, { title: "Open file", kind: "error" });
}

/** Opens today's daily note, creating it from the starter text on first use. */
async function openDailyNote(): Promise<void> {
  const folder = getState().folder;
  if (!folder) { showToast("Open a folder to use the daily note."); return; }
  const plan = dailyNotePlan(folder, new Date());
  try {
    await invoke("file_stat", { path: plan.path });
  } catch {
    // Missing (or unreadable): create it. createFromTemplate never overwrites, so a stray file is numbered, not lost.
    const created = await createFromTemplate({ folder, relativeDir: plan.dir, stem: plan.stem, contents: plan.contents });
    await doOpenPath(created);
    return;
  }
  await doOpenPath(plan.path);
}

async function doOpenPath(
  path: string,
  windowId = getState().activeWindowId,
  _forceNewTab = false,
  confinedFolder?: string | null,
): Promise<void> {
  openingDocuments++; refreshFirstRunHint();
  let claimed = false;
  let opened = false;
  try {
    const existing = findTabByPath(getState().windows, path);
    if (existing) { activateTab(existing.windowId, existing.tab.id); return; }
    const target = await invoke<{ path: string; local: boolean; owned: boolean }>("window_claim_document", {
      path, redirect: !confinedFolder,
    });
    if (!target.local) return;
    path = target.path;
    claimed = !target.owned;
    const owned = findTabByPath(getState().windows, path);
    if (owned) { activateTab(owned.windowId, owned.tab.id); return; }
    const view = views.get(windowId);
    if (view?.hasPdfOrganizer() && !(await view.requestPdfOrganizerClose())) return;
    if (isPdfFile(path)) {
      await invoke("file_stat", { path });
      openPdf(windowId, path);
    } else {
      const contents = await invoke<string>("read_file", { path, ...(confinedFolder ? { folder: confinedFolder } : {}) });
      if (confinedFolder && getState().folder !== confinedFolder) return;
      openInWindow(windowId, { path, name: basename(path), text: contents }, true, false, true);
    }
    opened = Boolean(findTabByPath(getState().windows, path));
    if (opened) {
      const recent = loadRecent();
      saveRecent({ ...recent, files: addRecent(recent.files, path) });
    }
  } catch (error) {
    if (confinedFolder) showToast("Could not open note.");
    else await showOpenError(error);
  } finally {
    if (claimed) await invoke("window_finish_document", { path, opened }).catch(() => {});
    openingDocuments--; refreshFirstRunHint();
  }
}

type ExplorerDropTarget = {
  destinationDir: string;
  row: HTMLElement | null;
  folderPath: string | null;
};

let dropExpandTimer: number | null = null;
let pendingDropFolder: string | null = null;

function clearDropHighlight(): void {
  document
    .querySelectorAll<HTMLElement>(".tree-row.drop-copy-target")
    .forEach((row) => row.classList.remove("drop-copy-target"));
  document.getElementById("explorer")?.classList.remove("drop-copy-root");
}

function cancelDropExpansion(): void {
  if (dropExpandTimer !== null) window.clearTimeout(dropExpandTimer);
  dropExpandTimer = null;
  pendingDropFolder = null;
}

function explorerTargetAt(point: DropPoint): ExplorerDropTarget | null {
  const hit = document.elementFromPoint(point.x, point.y) as HTMLElement | null;
  if (!hit?.closest("#explorer")) return null;
  const rootFolder = getState().folder;
  if (!rootFolder) return null;

  const row = hit.closest<HTMLElement>(".tree-row[data-path]");
  const hoveredPath = row?.dataset.path ?? null;
  const hoveredIsDirectory = row?.dataset.isDir === "true";
  return {
    destinationDir: explorerDropDirectory(
      rootFolder,
      hoveredPath,
      hoveredIsDirectory,
    ),
    row,
    folderPath: hoveredIsDirectory ? hoveredPath : null,
  };
}

function windowAt(point: DropPoint): string {
  const hit = document.elementFromPoint(point.x, point.y) as HTMLElement | null;
  const windowElement = hit?.closest<HTMLElement>(".window[data-window-id]");
  const windowId = windowElement?.dataset.windowId;
  return windowId && getWindow(windowId) ? windowId : getState().activeWindowId;
}

function scheduleDropExpansion(folderPath: string): void {
  const node = getState().tree ? findNode(getState().tree!, folderPath) : null;
  if (!node?.isDir || node.expanded || pendingDropFolder === folderPath) return;
  cancelDropExpansion();
  pendingDropFolder = folderPath;
  dropExpandTimer = window.setTimeout(() => {
    void expandExplorerFolder(folderPath);
    dropExpandTimer = null;
    pendingDropFolder = null;
  }, 600);
}

function highlightDropTarget(point: DropPoint): void {
  clearDropHighlight();
  const target = explorerTargetAt(point);
  if (!target) {
    cancelDropExpansion();
    return;
  }
  if (target.row) {
    target.row.classList.add("drop-copy-target");
  } else {
    document.getElementById("explorer")?.classList.add("drop-copy-root");
  }
  if (target.folderPath) scheduleDropExpansion(target.folderPath);
  else cancelDropExpansion();
}

function dropPoint(position: { x: number; y: number }): DropPoint {
  return logicalDropPoint(
    position,
    { width: window.innerWidth, height: window.innerHeight },
    window.devicePixelRatio || 1,
  );
}

async function copyDroppedPaths(
  paths: string[],
  destinationDir: string,
): Promise<void> {
  const failures = await runExclusiveFileOp(async () => {
    const failed: string[] = [];
    for (const source of paths) {
      try {
        await copyIntoFolder(source, destinationDir);
      } catch (error) {
        failed.push(`${basename(source)}: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
    await refreshDir(destinationDir);
    await refreshFileList();
    return failed;
  });
  if (failures && failures.length > 0) {
    await message(failures.join("\n"), {
      title: "Copy dropped files",
      kind: "error",
    });
  }
}

// Native drags carry no modifier keys, so ⌥ is tracked from key events.
let optionHeld = false;
window.addEventListener("keydown", (event) => { optionHeld = event.altKey; }, true);
window.addEventListener("keyup", (event) => { optionHeld = event.altKey; }, true);
window.addEventListener("blur", () => { optionHeld = false; });

type ImageDrop = { windowId: string; tabId: string; images: string[]; editor: HTMLElement };

/** Image files dropped on a Markdown editor go into the note instead of opening. */
function imageDropAt(point: DropPoint, paths: string[]): ImageDrop | null {
  const images = paths.filter(isImagePath);
  if (!images.length) return null;
  const copy = appSettings.current.images.dropMode === "copy";
  if (copy === optionHeld) return null;
  const hit = document.elementFromPoint(point.x, point.y) as HTMLElement | null;
  const editor = hit?.closest<HTMLElement>(".pane-editor");
  const windowId = editor?.closest<HTMLElement>(".window[data-window-id]")?.dataset.windowId;
  const tabId = windowId ? getWindow(windowId)?.activeTabId : null;
  if (!editor || !windowId || !tabId || !isImageNote(windowId, tabId)) return null;
  return { windowId, tabId, images, editor };
}

let draggedPaths: string[] = [];

function clearImageDropHint(): void {
  document.querySelectorAll(".pane-editor.image-drop-target").forEach((node) => {
    node.classList.remove("image-drop-target");
  });
}

function showImageDropHint(point: DropPoint): void {
  clearImageDropHint();
  const drop = imageDropAt(point, draggedPaths);
  if (!drop) return;
  const count = drop.images.length === 1 ? "1 image" : `${drop.images.length} images`;
  drop.editor.dataset.dropLabel = `Drop to add ${count} to ${folderLabel(appSettings.current.images.folder)}`;
  drop.editor.classList.add("image-drop-target");
}

async function initNativeFileDrop(): Promise<void> {
  await getCurrentWindow().onDragDropEvent((event) => {
    if (event.payload.type === "enter" || event.payload.type === "over") {
      if (event.payload.type === "enter") draggedPaths = event.payload.paths;
      const point = dropPoint(event.payload.position);
      highlightDropTarget(point);
      showImageDropHint(point);
      return;
    }
    clearImageDropHint();
    if (event.payload.type === "leave") {
      clearDropHighlight();
      cancelDropExpansion();
      return;
    }

    const point = dropPoint(event.payload.position);
    const organizerTarget = (document.elementFromPoint(point.x, point.y) as HTMLElement | null)?.closest(".pdf-organizer");
    if (organizerTarget && views.get(windowAt(point))?.organizerDrop(event.payload.paths, point)) {
      clearDropHighlight(); cancelDropExpansion(); return;
    }
    const onAIPanel = (
      document.elementFromPoint(point.x, point.y) as HTMLElement | null
    )?.closest("#ai-panel");
    if (onAIPanel && !document.body.classList.contains("ai-hidden")) {
      aiPanel?.addAttachments(event.payload.paths);
      clearDropHighlight();
      cancelDropExpansion();
      return;
    }
    const explorerTarget = explorerTargetAt(point);
    clearDropHighlight();
    cancelDropExpansion();
    if (explorerTarget) {
      void copyDroppedPaths(event.payload.paths, explorerTarget.destinationDir);
      return;
    }

    const windowId = windowAt(point);
    const imageDrop = imageDropAt(point, event.payload.paths);
    if (imageDrop) {
      const at = views.get(imageDrop.windowId)?.editor.posAtPoint(point.x, point.y) ?? null;
      void noteImages.drop(imageDrop.windowId, imageDrop.tabId, imageDrop.images, at);
    }
    const dropped = event.payload.paths.filter(path => !imageDrop?.images.includes(path));
    void invoke<string[]>("route_dropped_folders", { paths: dropped }).then(async files => {
      for (const path of files) await doOpenPath(path, windowId);
    }).catch(showOpenError);
  });
}

async function doOpen(): Promise<void> {
  openingDocuments++; refreshFirstRunHint();
  try {
    const path = await pickOpenPath();
    if (path) await routePaths([path]);
  } catch (error) {
    await showOpenError(error);
  } finally { openingDocuments--; refreshFirstRunHint(); }
}

function openPdf(windowId: string, path: string): void {
  openInWindow(windowId, { path, name: basename(path), text: "" });
  setMode(windowId, "preview");
  // The PDF view reports its draft only once it renders, which a tab restored in
  // the background never does; without this, closing it would drop the edits unasked.
  const found = findTabByPath(getState().windows, path);
  if (!found) return;
  void hasPdfEditDraft(path).then((hasDraft) => {
    if (hasDraft) onPdfEditDirtyChange(found.windowId, found.tab.id, true);
  });
}

function afterDiskWrite(path: string): void {
  sourceControl.fileWritten(path);
  void invoke<string>("read_file", { path }).then((text) => {
    workspaceIndex.onFileChanged(path, text);
    linkIndex.onFileChanged(path, text);
    aiPanel?.updateWorkspaceFile(path, text);
  }).catch(() => {});
}

const templateActions = createTemplateActions({
  host: () => document.getElementById("app")!,
  getFolder: () => getState().folder,
  getTemplates: () => appSettings.current.templates,
  setLastUsed: (lastUsed) => {
    if (lastUsed === appSettings.current.templates.lastUsed) return;
    appSettings.set({ ...appSettings.current, templates: { ...appSettings.current.templates, lastUsed } });
    void appSettings.write(appSettings.current).catch(() => {});
  },
  refreshExplorer: async () => { await refreshExpandedDirs(); await refreshFileList(); },
  revealInExplorer: revealExplorerPath,
  openPath: (path) => doOpenPath(path),
  openUntitled: (text, cursor) => {
    const windowId = getState().activeWindowId;
    openInWindow(windowId, { path: null, name: "Untitled", text });
    const tabId = getWindow(windowId)?.activeTabId;
    if (!tabId) return;
    const w = getWindow(windowId)!;
    patchWindow(windowId, { tabs: w.tabs.map((tab) => (tab.id === tabId ? { ...tab, dirty: true } : tab)) });
    editorForTab(tabId).setCursor(tabId, cursor);
    editorForTab(tabId).focus();
  },
  placeCursor: (path, offset) => {
    const found = findTabByPath(getState().windows, path);
    if (!found) return;
    editorForTab(found.tab.id).setCursor(found.tab.id, offset);
    editorForTab(found.tab.id).focus();
  },
  revealInFinder,
  findOpenTab: (path) => {
    const found = findTabByPath(getState().windows, path);
    return found ? { tabId: found.tab.id, text: editorForTab(found.tab.id).getText(found.tab.id) } : null;
  },
  appendToTab: (tabId, text) => editorForTab(tabId).appendText(tabId, text),
  afterDiskWrite,
});

function newDoc(): void {
  openInWindow(getState().activeWindowId, { path: null, name: "Untitled", text: "" });
}

async function finishBoundSave(binding: SaveBinding, target: string): Promise<void> {
  sourceControl.fileWritten(target);
  const windowState = getState().windows.find((item) => item.tabs.some((tab) => tab.id === binding.tabId));
  const tab = windowState?.tabs.find((item) => item.id === binding.tabId);
  const view = windowState && views.get(windowState.id);
  if (!windowState || !tab || !view) return;
  const clean = completeSave(binding, view.editor.revision(tab.id)) === "clean";
  patchWindow(windowState.id, { tabs: windowState.tabs.map((item) => item.id === tab.id
    ? { ...item, path: target, name: basename(target), dirty: !clean } : item) });
  view.editor.setDocumentKind(tab.id, editorKind(target));
  reportWindow();
  if (windowState.activeTabId === tab.id) view.renderPreview(view.editor.getText(tab.id), target);
  if (clean) {
    cleanText.set(tab.id, view.editor.getText(tab.id));
    clearDraft(binding.path, tab.id);
    const recoveredId = recoveredDraftIds.get(tab.id);
    if (recoveredId) clearDraftById(recoveredId);
    recoveredDraftIds.delete(tab.id);
  } else {
    const draft = { windowId: windowState.id, tabId: tab.id, path: target, name: basename(target), contents: view.editor.getText(tab.id) };
    await writeDraftNow(draft).catch(() => scheduleDraft(draft));
    showToast("Saved · newer edits not saved yet", 3000);
  }
  renderAll();
}

async function doSave(saveAs = false): Promise<boolean> {
  const t = activeMeta();
  if (!t || isVirtualTab(t) || activity.moving(t.id)) return false;
  const view = activeView();
  if (isPdfFile(t.path ?? t.name)) {
    if (saveAs) {
      view.savePdfAs();
    } else {
      view.savePdf();
    }
    return false;
  }

  const text = view.editor.getText(t.id);
  const binding: SaveBinding = { windowId: getState().activeWindowId, tabId: t.id, path: t.path, revision: view.editor.revision(t.id) };
  try {
    const saved = await runSerialized(`tab:${t.id}`, async (queuedTab) => {
    const latest = getState().windows.flatMap((window) => window.tabs).find((tab) => tab.id === t.id);
    if (queuedTab && !saveAs && latest && !latest.dirty && editorForTab(t.id).revision(t.id) === binding.revision) return true;
    let target = saveAs ? null : (latest?.path ?? t.path);
    if (!target) {
      target = await pickSavePath();
      if (!target) return false;
      if (await invoke<boolean>("document_owned_elsewhere", { path: target })) {
        await message("That file is already open in another BugText window.", { title: "Save As", kind: "warning" });
        return false;
      }

      const found = findTabByPath(getState().windows, target);
      if (found) {
        await message("That file is already open in another tab.", {
          title: "Save As",
          kind: "warning",
        });
        activateTab(found.windowId, found.tab.id);
        return false;
      }
    }

    const saveTarget = target;
    return await runSerialized(saveTarget, async (queued) => {
    const currentWindow = getState().windows.find((item) => item.tabs.some((tab) => tab.id === t.id));
    const currentTab = currentWindow?.tabs.find((tab) => tab.id === t.id);
    if (alreadySettled(queued, currentTab, saveTarget)) return true;
    if (t.path && (await hasDiskChanged(t.path))) {
      const overwrite = await confirm(
        `"${t.path}" changed on disk since you opened it. Overwrite it with your version?`,
        {
          title: "Overwrite external changes?",
          kind: "warning",
          okLabel: "Overwrite",
          cancelLabel: "Cancel",
        },
      );
      if (!overwrite) return false;
    }
    const previousPath = t.path;
    if (!saveAs && currentTab?.path === saveTarget) await keepReplacedFile(saveTarget, cleanText.get(t.id), text);
    await saveDocument(target, text, new Map([[appSettings.path, "settings"], [aiSettings.path, "agent"], [actionsPath, "actions"], [workspacesPath, "workspaces"]]));
    if (saveAs && previousPath && dirOf(previousPath) !== dirOf(target) && isMarkdownFile(target)) {
      await offerImageCopy(previousPath, target, localImageLinks(text));
    }
    if (previousPath && previousPath !== target) {
      aiPanel?.removeWorkspaceFile(previousPath);
    }
    aiPanel?.updateWorkspaceFile(target, text);
    void recordStat(target);
    void snapshotOnSave(target, text);
    if (target === appSettings.path) {
      appSettings.useText(text);
    }
    if (target === aiSettings.path) {
      aiSettings.useText(text);
      if (!aiSettings.current.enabled.chat) setAIVisible(false);
      applyAIVisibility();
      aiPanel?.render();
      broadcastSettingsChange("agent");
    }
    if (target === actionsPath) {
      await reloadActions();
      broadcastSettingsChange("ai-actions");
    }
    if (workspacesPath && target === workspacesPath) {
      broadcastSettingsChange("workspaces");
      await workspaceController.reload();
    }
    await finishBoundSave(binding, saveTarget);
    syncExplorerActivePath();
    return true;
    });
    });
    if (saved) markOnboarded();
    return saved;
  } catch (error) {
    const refused = saveFailure(error, t.name);
    if (refused) { showToast(refused, 6000); return false; }
    const text = error instanceof Error ? error.message : String(error);
    await message(text, { title: "Save file", kind: "error" });
    return false;
  }
}

/** Save As to another folder: offer to bring the note's local images along. */
async function offerImageCopy(fromNote: string, toNote: string, links: string[]): Promise<void> {
  if (!links.length) return;
  const count = links.length === 1 ? "1 image" : `${links.length} images`;
  const copy = await confirm(`Copy ${count} to the new location? Links in the note stay the same.`, {
    title: "Save As",
    kind: "info",
    okLabel: "Copy Images",
    cancelLabel: "Keep Links",
  });
  if (!copy) return;
  try {
    const result = await invoke<{ copied: number; skipped: string[] }>("copy_note_images", {
      fromNote,
      toNote,
      links,
    });
    const copied = result.copied === 1 ? "1 image" : `${result.copied} images`;
    showToast(result.skipped.length ? `Copied ${copied}; ${result.skipped.length} skipped` : `Copied ${copied}`);
  } catch (error) {
    await message(error instanceof Error ? error.message : String(error), { title: "Copy images", kind: "error" });
  }
}


function snapshotActiveDocument(): void {
  const tab = activeMeta();
  if (!tab?.path) return;
  if (isPdfFile(tab.path)) {
    void readFileBytes(tab.path).then((bytes) =>
      manualBinarySnapshot(
        tab.path!,
        bytes,
        "Manual PDF snapshot",
      ),
    ).catch(() => {});
    return;
  }
  void manualSnapshot(tab.path, activeView().editor.getText(tab.id));
}

function showActiveHistory(): void {
  const windowState = activeWindow();
  const tab = windowState.tabs.find((item) => item.id === windowState.activeTabId);
  if (!tab?.path) return;
  if (isPdfFile(tab.path)) {
    void openBinaryHistoryPanel({
      host: document.getElementById("editorarea")!,
      path: tab.path,
      name: tab.name,
      onRestore: (bytes) => {
        void invoke("save_bytes", {
          path: tab.path!,
          bytes: Array.from(bytes),
        }).then(() => {
          void clearPdfEditDraft(tab.path!);
          void recordStat(tab.path!);
          const latestWindow = getWindow(windowState.id);
          if (latestWindow) {
            patchWindow(windowState.id, {
              tabs: latestWindow.tabs.map((item) =>
                item.id === tab.id ? { ...item, dirty: false } : item,
              ),
            });
          }
          renderAll();
          // The PDF view keeps its own copy of the pages; redraw it from the restored file.
          if (getWindow(windowState.id)?.activeTabId === tab.id) {
            views.get(windowState.id)?.renderPreview("", tab.path!);
          }
        }).catch((error) => {
          const text = error instanceof Error ? error.message : String(error);
          void message(text, { title: "Restore PDF snapshot", kind: "error" });
        });
      },
    });
    return;
  }
  const view = activeView();
  void openHistoryPanel({
    host: document.getElementById("editorarea")!,
    path: tab.path,
    name: tab.name,
    currentText: view.editor.getText(tab.id),
    onRestore: (text) => {
      rebaseWritingCount(tab.id, text);
      view.editor.setText(text);
      view.renderPreview(text, tab.path!);
    },
  });
}

/** Takes its turn with saves of the same file, so only one question about it is open at a time. */
async function checkActiveForExternalChange(windowId: string, tabId?: string): Promise<void> {
  const windowState = getWindow(windowId);
  const tab = windowState?.tabs.find((item) => item.id === (tabId ?? windowState.activeTabId));
  if (tab?.path && !isPdfFile(tab.path)) await runSerialized(tab.path, () => checkTabForExternalChange(windowId, tab.id));
}

async function checkTabForExternalChange(windowId: string, tabId: string): Promise<void> {
  const tab = getWindow(windowId)?.tabs.find((item) => item.id === tabId);
  if (!tab?.path) return;
  const view = views.get(windowId);
  if (!view) return;
  const changeKey = `${windowId}:${tab.id}`;
  const bufferText = view.editor.getText(tab.id);
  await checkExternalChange(tab.path, tab.dirty, bufferText, {
    reload: (text, { discardEdits }) => {
      // Edited while the disk was read: keep the edit unless the person chose Reload.
      if (!getWindow(windowId)?.tabs.some((item) => item.id === tab.id)) return false;
      if (!mayReloadTab({ dirty: isTabDirty(windowId, tab.id), bufferUnchanged: view.editor.getText(tab.id) === bufferText, discardEdits })) return false;
      cleanReloads.add(changeKey);
      try {
        rebaseWritingCount(tab.id, text);
        view.editor.setTextFor(tab.id, text);
      } finally {
        cleanReloads.delete(changeKey);
      }
      clearDraft(tab.path, tab.id);
      cleanText.set(tab.id, text);
      patchWindow(windowId, {
        tabs: getWindow(windowId)!.tabs.map((item) =>
          item.id === tab.id ? { ...item, dirty: false } : item,
        ),
      });
      if (getWindow(windowId)?.activeTabId === tab.id) {
        view.renderPreview(text, tab.path!);
      }
      renderAll();
      return true;
    },
    markDirty: () => {
      const current = getWindow(windowId);
      if (!current) return;
      cleanText.forget(tab.id);
      patchWindow(windowId, {
        tabs: current.tabs.map((item) =>
          item.id === tab.id ? { ...item, dirty: true } : item,
        ),
      });
      scheduleDraft({
        windowId,
        tabId: tab.id,
        path: tab.path,
        name: tab.name,
        contents: bufferText,
      });
      renderAll();
    },
    host: document.getElementById("editorarea")!,
  });
}

// Clean tabs are compared against the file's actual text rather than a cached
// mtime/size: a stale or failed stat used to leave a tab permanently stale, and
// re-reading the handful of open files is cheap.
async function refreshCleanOpenFilesFromDisk(): Promise<void> {
  let changed = false;
  for (const windowState of getState().windows) {
    const view = views.get(windowState.id);
    if (!view) continue;
    // A shown PDF compares its own bytes; background PDF tabs reload when shown.
    await view.checkPdfDisk();

    for (const tab of windowState.tabs) {
      if (!tab.path || tab.dirty) continue;
      if (isPdfFile(tab.path)) continue;
      let text: string;
      try {
        text = await invoke<string>("read_file", { path: tab.path });
        const tick = diagnostics.current();
        if (tick) tick.tabsChecked++;
      } catch {
        continue;
      }
      linkIndex.onFileChanged(tab.path, text);
      if (text === view.editor.getText(tab.id)) continue;
      // The read is async; an edit made meanwhile must not be replaced.
      if (isTabDirty(windowState.id, tab.id)) continue;

      const changeKey = `${windowState.id}:${tab.id}`;
      cleanReloads.add(changeKey);
      try {
        rebaseWritingCount(tab.id, text);
        view.editor.setTextFor(tab.id, text);
        changed = true;
      } finally {
        cleanReloads.delete(changeKey);
      }
      clearDraft(tab.path, tab.id);
      void recordStat(tab.path);
      if (windowState.activeTabId === tab.id) {
        view.renderPreview(text, tab.path);
      }
    }
  }
  if (changed) renderAll();
}

const refreshRunner = createRefreshRunner(async (kind, reason) => {
  const tick = diagnostics.begin(reason, kind);
  try {
    if (kind === "full") {
      lastFullAt = Date.now();
      const walkStart = performance.now();
      if (getState().folder) {
        await refreshExpandedDirs().catch(() => {});
        await refreshFileList();
      }
      tick.walkMs = performance.now() - walkStart;
      if (getState().folder && !linkIndex.ready) await linkIndex.ensure(getState().folder).catch(() => {});
      else await linkIndex.refresh().catch(() => {});
      largeFolder = decideLarge(largeFolder, linkIndex, appSettings.current.performance.largeFolders);
      setExplorerNotice(linkIndex.capped ? "Indexed the first 5,000 files. Some notes are not included." : null);
      // Not awaited: a first baseline must never delay the Explorer. Paused during a CLI run
      // so the run's edits are labelled when it ends.
      if (!cliPaused()) void review.scan();
      diagnostics.setTotals({ notes: linkIndex.markdownCount, walked: linkIndex.walked, capped: linkIndex.capped, heldTextBytes: linkIndex.notes().reduce((sum, note) => sum + note.source.length * 2, 0), aiChunks: workspaceIndex.chunkCount, large: largeFolder });
    }
    await refreshCleanOpenFilesFromDisk();
  } finally { diagnostics.end(); }
});

function openRecoveryReview(restoreAll = false): void {
  void showRecoveryReview({
    host: document.getElementById("app")!,
    findOpen: (path) => {
      const found = findTabByPath(getState().windows, path);
      return found ? { dirty: found.tab.dirty, text: editorForTab(found.tab.id).getText(found.tab.id) } : null;
    },
    restore: openDraft,
    mayChange: async path => !(await invoke<boolean>("document_owned_elsewhere", { path })),
    preserveOpen: async (path) => {
      const found = findTabByPath(getState().windows, path);
      if (!found?.tab.dirty) return;
      const editor = editorForTab(found.tab.id);
      await writeDraftNow({ windowId: found.windowId, tabId: found.tab.id, path, name: found.tab.name, contents: editor.getText(found.tab.id) });
    },
    onResolved: () => setPendingDrafts(0),
  }, restoreAll).catch(() => showToast("Could not open recovery"));
}

function openDraft(draft: DraftRecord): void {
  adoptDraft(draft.id);
  const preferredWindowId = getWindow(draft.windowId)
    ? draft.windowId
    : getState().activeWindowId;
  if (draft.path) {
    const found = findTabByPath(getState().windows, draft.path);
    if (found) {
      activateTab(found.windowId, found.tab.id);
      const view = views.get(found.windowId)!;
      rebaseWritingCount(found.tab.id, draft.contents);
      view.editor.setText(draft.contents);
      const current = getWindow(found.windowId)!;
      patchWindow(found.windowId, { tabs: current.tabs.map((tab) => tab.id === found.tab.id ? { ...tab, dirty: true } : tab) });
      recoveredDraftIds.set(found.tab.id, draft.id);
      cleanText.forget(found.tab.id);
      renderAll();
      return;
    }
  }
  openInWindow(preferredWindowId, {
    path: draft.path,
    name: draft.name,
    text: draft.contents,
  });
  const windowState = getWindow(preferredWindowId)!;
  if (windowState.activeTabId) {
    recoveredDraftIds.set(windowState.activeTabId, draft.id);
    cleanText.forget(windowState.activeTabId);
    patchWindow(preferredWindowId, {
      tabs: windowState.tabs.map((item) =>
        item.id === windowState.activeTabId
          ? { ...item, dirty: true }
          : item,
      ),
    });
    renderAll();
  }
}

const documentExport = createDocumentExport({
  activeTab: activeMeta, activeView,
  settings: () => appSettings.current, saveSettings: appSettings.save,
  openExportSettings: () => settingsScreen.open("export"), toast: showToast,
  combine: () => getState().folder ? () => void combineNotes() : null,
});

/** Combine Notes…: starts with the notes of `directory`, or with the note in front. */
async function combineNotes(directory?: string): Promise<void> {
  const folder = getState().folder;
  if (!folder) { showToast("Open a folder to combine its notes."); return; }
  const [{ combineNotes: open }, { explorerOrder }] = await Promise.all([import("./export/combine-export"), import("./export/combine-check")]);
  if (getState().folder !== folder || document.querySelector(".combine-sheet")) return;
  const root = folder.replace(/\/$/, ""), notes = () => explorerOrder(fileList.filter(isMarkdownFile));
  const path = activeMeta()?.path, active = path && isMarkdownFile(path) && path.startsWith(`${root}/`) ? path : null;
  const all = notes().map(note => `${root}/${note}`);
  open(document.getElementById("app")!, {
    folder, notes, active, title: basename((directory ?? folder).replace(/\/$/, "")),
    start: directory ? all.filter(note => note.startsWith(`${directory.replace(/\/$/, "")}/`)) : active ? [active] : [],
    read: async note => {
      const tab = findTabByPath(getState().windows, note)?.tab;
      return tab ? { text: editorForTab(tab.id).getText(tab.id), dirty: tab.dirty } : { text: await invoke<string>("read_file", { path: note, folder }), dirty: false };
    },
    settings: () => appSettings.current, saveSettings: appSettings.save,
    openExportSettings: () => settingsScreen.open("export"), toast: showToast,
  });
}

function openHelp(): void {
  openInWindow(getState().activeWindowId, { path: null, name: "BugText Help", text: helpDoc });
}

async function openOnlineGuide(slug = ""): Promise<void> {
  const url = guideUrl(slug);
  try {
    await openUrl(url);
  } catch {
    showToast(`Could not open the browser. The guide is at ${url}`, 8000);
  }
}

// ---- Updates ----
const updateSource: UpdateSource = {
  fetchFeed: () => invoke<string>("update_feed_fetch"),
  currentVersion: async () => {
    const [version, build] = await Promise.all([
      getVersion(),
      invoke<string | null>("app_build").catch(() => null),
    ]);
    return appFeedVersion(version, build);
  },
};
const updateCheck = createUpdateCheck(updateSource);

async function openReleasePage(url: string): Promise<void> {
  try {
    await openUrl(url);
  } catch {
    showToast(`Could not open the browser. The download page is at ${url}`, 8000);
  }
}

/** Help ▸ Check for Updates… shows the answer where Settings keeps it. */
function checkForUpdatesNow(): void {
  settingsScreen.open("general");
  void updateCheck.check();
}

let renameNotes: IndexedNote[] = [];
function handleExplorerPathChange(from: string, to: string | null): void {
  const folder = getState().folder;
  if (to) void movePdfAnnotations(from, to).catch(() => showToast("Could not move PDF annotations"));
  const plans = to && folder && appSettings.current.links.onRename === "ask" ? planRename(renameNotes, from, to, folder) : [];
  renameNotes = [];
  for (const note of linkIndex.notes()) {
    const path = to ? movedPath(note.path, from, to) : note.path;
    if (note.path === from || note.path.startsWith(from + "/")) {
      const saved = linkIndex.savedSource(note.path);
      linkIndex.onFileRemoved(note.path);
      if (to) {
        if (saved !== undefined) linkIndex.onFileChanged(path, saved);
        if (saved !== note.source) linkIndex.onFileChanged(path, note.source, false);
      }
    }
  }

  const separatorMatches = (path: string): boolean =>
    path === from || path.startsWith(`${from}/`) || path.startsWith(`${from}\\`);

  const previousWindows = getState().windows;
  const updatedWindows = previousWindows.map((w) => {
    const tabs = w.tabs.map((tab) => {
      if (!tab.path || !separatorMatches(tab.path)) return tab;
      if (to === null) {
        return { ...tab, path: null, dirty: true };
      }
      const path = `${to}${tab.path.slice(from.length)}`;
      return { ...tab, path, name: basename(path) };
    });
    return { ...w, tabs };
  });
  setState({ windows: updatedWindows });
  for (const previousWindow of previousWindows) {
    const nextWindow = updatedWindows.find(
      (windowState) => windowState.id === previousWindow.id,
    );
    if (!nextWindow) continue;
    for (const previousTab of previousWindow.tabs) {
      if (!previousTab.path || !separatorMatches(previousTab.path)) continue;
      const nextTab = nextWindow.tabs.find((tab) => tab.id === previousTab.id);
      if (!nextTab) continue;
      clearDraft(previousTab.path, previousTab.id);
      forgetStat(previousTab.path);
      if (nextTab.path) void recordStat(nextTab.path);
      if (nextTab.dirty) {
        scheduleDraft({
          windowId: previousWindow.id,
          tabId: nextTab.id,
          path: nextTab.path,
          name: nextTab.name,
          contents: views.get(previousWindow.id)!.editor.getText(nextTab.id),
        });
      }
    }
  }
  for (const windowState of updatedWindows) {
    const view = views.get(windowState.id);
    if (!view) continue;
    for (const tab of windowState.tabs) {
      view.editor.setDocumentKind(
        tab.id,
        editorKind(tab.path ?? tab.name),
      );
    }
    const activeTab = windowState.tabs.find(
      (tab) => tab.id === windowState.activeTabId,
    );
    if (activeTab) {
      view.renderPreview(
        view.editor.getText(activeTab.id),
        activeTab.path ?? activeTab.name,
      );
    }
  }

  syncExplorerActivePath();
  renderAll();
  if (folder && plans.length) void showRenameReview(plans, folder, noteLinkWriter(folder, "Before updating note links"), showToast);
}
function noteLinkWriter(folder: string, snapshotLabel: string): import("./links/rename-plan").RenameWriter {
  return {
    findOpen: (path) => {
      const found = findTabByPath(getState().windows, path);
      if (!found) return null;
      const editor = editorForTab(found.tab.id);
      return { text: editor.getText(found.tab.id), apply: (changes) => editor.applyChanges(found.tab.id, changes) };
    },
    read: (path) => invoke<string>("read_file", { path }),
    snapshot: (path, text) => manualSnapshot(path, text, snapshotLabel, true),
    write: async (path, contents, expected) => {
      if (getState().folder !== folder) throw new Error("Folder changed");
      await invoke("write_file_atomic", { path, contents, folder, expected });
      linkIndex.onFileChanged(path, contents);
    },
  };
}

function setMode(windowId: string, mode: ViewMode): void {
  const windowState = getWindow(windowId);
  const tab = windowState?.tabs.find((item) => item.id === windowState.activeTabId);
  const nextMode = normalizeDocumentViewMode(tab?.path ?? tab?.name, mode);
  if (windowKind === "simple" && tab) simpleModes.set(tab.id, nextMode);
  patchWindow(windowId, { mode: nextMode });
  const view = views.get(windowId)!;
  view.render();
  requestAnimationFrame(() => view.requestMeasure());
}

function toggleLineNumbers(): void {
  ui = { ...ui, lineNumbers: !ui.lineNumbers };
  for (const v of views.values()) {
    v.editor.setLineNumbers(ui.lineNumbers);
    v.setLineNumbersFlag(ui.lineNumbers);
  }
  persistUiState();
  renderAll();
}

function applyKeymap(): void {
  void invoke("set_accelerators", {
    accelerators: menuAccelerators(appSettings.current.keymap),
  });
  setSearchKeyHint(keyHint("palette.open", appSettings.current.keymap), keyHint("search.find_in_files", appSettings.current.keymap));
  for (const view of views.values()) view.render();
}

function resolvedAccel(id: string): string {
  const command = KEYMAP_COMMANDS.find((entry) => entry.id === id);
  return command ? resolveAccelerator(command, appSettings.current.keymap) : "";
}

function applySoftWrap(): void {
  document.body.dataset.wrap = appSettings.current.softWrapMode;
  document.body.style.setProperty("--focus-width", `${FOCUS_WIDTHS[appSettings.current.focus.width]}px`);
  if (appSettings.current.softWrapMode === "guide") document.body.style.setProperty("--guide-width", `${appSettings.current.wrapColumn}ch`);
  else document.body.style.removeProperty("--guide-width");
  for (const v of views.values()) {
    v.editor.setTypewriter(appSettings.current.editor.typewriterScrolling);
    v.editor.setSpellCheck(appSettings.current.editor.spellCheck);
    v.setLivePreviewFlag(appSettings.current.editor.livePreview);
    v.editor.setSoftWrapMode(
      appSettings.current.softWrapMode,
      appSettings.current.wrapColumn,
    );
  }
}

function syncViewMenu(): void {
  void invoke("sync_view_menu", {
    wrap: appSettings.current.softWrapMode,
    theme: appSettings.current.theme,
    font: appSettings.current.main.font,
    size: appSettings.current.main.size,
    explorerSize: appSettings.current.explorer.size,
    automaticUpdates: appSettings.current.updateMode === "auto",
    syncScroll: appSettings.current.syncScroll,
    showStatusBar: appSettings.current.showStatusBar,
    typewriter: appSettings.current.editor.typewriterScrolling,
    spellCheck: appSettings.current.editor.spellCheck,
    livePreview: appSettings.current.editor.livePreview,
    focusMode: focusMode.active(),
  });
}

function setWrapMode(mode: SoftWrapMode): void {
  appSettings.change({ softWrapMode: mode });
}

function cycleSoftWrap(): void {
  const order: SoftWrapMode[] = ["off", "window", "guide"];
  const next = order[(order.indexOf(appSettings.current.softWrapMode) + 1) % order.length];
  setWrapMode(next);
}

function setMenuFont(value: string): void {
  const { main, sub } = appSettings.current;
  appSettings.change({ main: { ...main, font: value }, sub: { ...sub, font: value } });
}

function setMenuSize(size: number): void {
  const { main, sub } = appSettings.current;
  appSettings.change({ main: { ...main, size }, sub: { ...sub, size } });
}

function setMenuExplorerSize(size: number): void {
  appSettings.change({ explorer: { ...appSettings.current.explorer, size } });
}

function setMenuTheme(theme: string): void {
  const selected = normalizeThemeName(theme) ?? appSettings.current.theme;
  appSettings.change({
    theme: selected,
    ...(selected !== "system" ? isLightTheme(selected) ? { lightTheme: selected } : { darkTheme: selected } : {}),
  });
}

function toggleAutomaticUpdates(): void {
  appSettings.change({ updateMode: appSettings.current.updateMode === "auto" ? "manual" : "auto" });
}

function ensureSubWindow(): void {
  const state = getState();
  if (state.windows.length > 1) return;
  setState({
    windows: [
      ...state.windows,
      { id: "sub", tabs: [], activeTabId: null, mode: "editor" },
    ],
  });
  addSplitter();
  makeView("sub", false);
  applySettings(appSettings.current);
  syncReviewTracking();
  refreshStatusBar();
  setTableFormatting(appSettings.current.tables.formatOnEdit);
  renderAll();
  requestWindowMeasure();
}

async function moveTabToWindow(
  sourceId: string,
  tabId: string,
  targetId: "main" | "sub",
): Promise<void> {
  if (sourceId === targetId) {
    activateTab(sourceId, tabId);
    return;
  }
  if (targetId === "sub") ensureSubWindow();
  const source = getWindow(sourceId);
  const target = getWindow(targetId);
  const tab = source?.tabs.find((candidate) => candidate.id === tabId);
  if (!source || !target || !tab) return;

  const sourceView = views.get(sourceId)!;
  const targetView = views.get(targetId)!;
  const text = sourceView.editor.getText(tabId);
  const sourceNext = nextActiveAfterClose(
    source.tabs,
    tabId,
    source.activeTabId,
  );
  sourceView.captureReadingPosition();
  sourceView.editor.closeState(tabId);
  patchWindow(sourceId, {
    tabs: source.tabs.filter((candidate) => candidate.id !== tabId),
    activeTabId: sourceNext,
  });
  if (sourceNext) {
    sourceView.activateDocument(sourceNext);
    const nextTab = getWindow(sourceId)?.tabs.find(
      (candidate) => candidate.id === sourceNext,
    );
    sourceView.renderPreview(
      sourceView.editor.getText(sourceNext),
      nextTab?.path ?? nextTab?.name,
    );
    void sourceView.restoreReadingPosition();
  } else {
    sourceView.renderPreview("");
  }

  const movedId = tabId;
  targetView.editor.openState(
    movedId,
    text,
    editorKind(tab.path ?? tab.name),
  );
  patchWindow(targetId, {
    tabs: [...target.tabs, { ...tab, id: movedId }],
    activeTabId: movedId,
  });
  activateTab(targetId, movedId);
}

async function toggleSub(): Promise<void> {
  const s = getState();
  if (s.windows.length > 1) {
    // close sub: move its tabs back to main (confirm dirty)
    const sub = getWindow("sub")!;
    for (const t of sub.tabs) {
      if (t.dirty && !(await confirm(`Discard unsaved changes to "${t.name}"?`, { title: "Close Sub window", kind: "warning" }))) return;
    }
    const subView = views.get("sub")!;
    const main = mainWindow();
    const moved: TabMeta[] = [];
    for (const t of sub.tabs) {
      const id = t.id;
      moved.push({ ...t, id });
      views
        .get("main")!
        .editor.openState(
          id,
          subView.editor.getText(t.id),
          editorKind(t.path ?? t.name),
        );
    }
    subView.destroy();
    views.delete("sub");
    setState({
      windows: [{ ...main, tabs: [...main.tabs, ...moved] }],
      activeWindowId: "main",
    });
    removeSplitter();
    renderAll();
    requestWindowMeasure();
    if (mainWindow().activeTabId) {
      activateTab("main", mainWindow().activeTabId!);
    } else if (moved.length > 0) {
      activateTab("main", moved[0].id);
    }
  } else {
    ensureSubWindow();
    setState({ activeWindowId: "sub" });
    renderAll();
  }
}

function addSplitter(): void {
  if (document.getElementById("window-splitter")) return;
  const splitter = document.createElement("div");
  splitter.id = "window-splitter";
  // insert between the two .window elements
  const mainEl = windowsHost.querySelector<HTMLElement>('.window[data-window-id="main"]')!;
  mainEl.after(splitter);
  let dragging = false;
  const onMove = (e: MouseEvent) => {
    if (!dragging) return;
    const rect = windowsHost.getBoundingClientRect();
    const ratio = Math.max(0.2, Math.min(0.8, (e.clientX - rect.left) / rect.width));
    const main = windowsHost.querySelector<HTMLElement>('.window[data-window-id="main"]')!;
    const sub = windowsHost.querySelector<HTMLElement>('.window[data-window-id="sub"]')!;
    ui.splitRatio = ratio;
    persistUiState();
    main.style.flex = `${ratio} 1 0`;
    sub.style.flex = `${1 - ratio} 1 0`;
  };
  const onUp = () => { dragging = false; document.removeEventListener("mousemove", onMove); document.removeEventListener("mouseup", onUp); };
  splitter.addEventListener("mousedown", (e) => { e.preventDefault(); dragging = true; document.addEventListener("mousemove", onMove); document.addEventListener("mouseup", onUp); });
  const setRatio = (ratio: number): void => {
    ui.splitRatio = clampRatio(ratio);
    persistUiState();
    windowsHost.querySelector<HTMLElement>('.window[data-window-id="main"]')!.style.flex = `${ui.splitRatio} 1 0`;
    windowsHost.querySelector<HTMLElement>('.window[data-window-id="sub"]')!.style.flex = `${1 - ui.splitRatio} 1 0`;
    requestWindowMeasure();
  };
  makeDividerAccessible(splitter, {
    label: "Resize Main and Sub",
    get: () => {
      const total = windowsHost.getBoundingClientRect().width;
      const main = windowsHost.querySelector<HTMLElement>('.window[data-window-id="main"]')!.getBoundingClientRect().width;
      return total > 0 ? main / total : 0.5;
    },
    set: setRatio,
  });
}

function removeSplitter(): void {
  document.getElementById("window-splitter")?.remove();
  windowsHost.querySelectorAll<HTMLElement>(".window").forEach((el) => (el.style.flex = ""));
}

const aiPanelElement = document.getElementById("ai-panel")!;

// Shared diff-review deps for both the AI panel's Apply and quick actions.
// beforeApply snapshots a saved document before an AI edit lands so the change
// is one-click revertible from the Version History panel.
function editReviewDeps(actionLabel: string): EditReviewDeps {
  return {
    lookupTabText: (windowId, tabId) => {
      const windowState = getWindow(windowId);
      if (!windowState?.tabs.some((tab) => tab.id === tabId)) return null;
      return views.get(windowId)?.editor.getText(tabId) ?? null;
    },
    applyEditTo: (windowId, tabId, newText, selection) => {
      activateTab(windowId, tabId);
      const editor = views.get(windowId)!.editor;
      if (selection.text) {
        editor.replaceRange(selection.from, selection.to, newText);
      } else {
        editor.setText(newText);
      }
    },
    beforeApply: (binding) => {
      const windowState = getWindow(binding.windowId);
      const tab = windowState?.tabs.find((t) => t.id === binding.tabId);
      if (!tab?.path) return; // untitled → editor undo covers it
      const text = views.get(binding.windowId)?.editor.getText(binding.tabId);
      if (text === undefined) return;
      void manualSnapshot(
        tab.path,
        text,
        `Before AI edit · ${actionLabel} · ${new Date().toLocaleTimeString()}`,
      );
    },
  };
}

const gitGuard: GuardDeps = {
      tabsInFolder: (folder) => {
        const prefix = folder.replace(/[\\/]$/, "") + "/";
        return getState().windows.flatMap((windowState) => {
          const view = views.get(windowState.id);
          return windowState.tabs.flatMap((tab) => {
            if (!tab.path || isPdfFile(tab.path) || !view) return [];
            if (folder && !tab.path.startsWith(prefix)) return [];
            return [{
              path: tab.path,
              dirty: tab.dirty,
              text: view.editor.getText(tab.id),
            }];
          });
        });
      },
      snapshot: (path, text, label) => manualSnapshot(path, text, label, true),
      checkTab: async (path) => {
        for (const windowState of getState().windows) {
          for (const tab of windowState.tabs) {
            if (tab.path === path) {
              await checkActiveForExternalChange(windowState.id, tab.id);
            }
          }
        }
      },
};

function buildAIPanel(): void {
  const panelReview = editReviewDeps("AI edit");
  aiPanel = createAIPanel(aiPanelElement, {
    workspaceIndex,
    getSettings: () => aiSettings.current,
    onSettingsChange: saveAISettingsFromPanel,
    getClis: () => cliInfos,
    getModelsCache: () => modelsCache,
    guard: gitGuard,
    onNewNote: (text) => {
      const windowId = getState().activeWindowId;
      openInWindow(windowId, { path: null, name: "Untitled", text });
      const tab = activeMeta();
      if (tab) onDocChange(windowId, tab.id, text);
      renderAll();
    },
    onOpenNote: (path) => void doOpenPath(path),
    getDoc: () => {
      const view = activeView();
      const tab = activeMeta();
      const selection = view.editor.getSelection();
      return {
        path: tab?.path ?? null,
        text: tab ? view.editor.getText(tab.id) : "",
        selection: selection.text,
        windowId: getState().activeWindowId,
        tabId: tab?.id ?? "",
        from: selection.from,
        to: selection.to,
      };
    },
    lookupTabText: panelReview.lookupTabText,
    applyEditTo: panelReview.applyEditTo,
    beforeApply: panelReview.beforeApply,
    onInsert: (text) => {
      const editor = activeView().editor;
      const selection = editor.getSelection();
      editor.replaceRange(selection.from, selection.to, text);
    },
    onOpenChangedFile: (dir, rel) => void doOpenPath(joinPath(dir, rel)),
    onRunStarted: () => { if (!cliPaused()) cliRuns = 0; cliRuns++; cliRunStarted = Date.now(); },
    onRunChanged: (dir, paths) => {
      cliRuns = Math.max(0, cliRuns - 1);
      return review.expect(paths.map(rel => joinPath(dir, rel)), "cli").then(() => review.scan());
    },
    reviewQueued: () => review.snapshot()?.items.length ?? 0,
    onReviewChanges: () => { settingsScreen.close(); setReviewActive(true); },
    onClose: () => setAIVisible(false),
    getSendAccelerator: () => resolvedAccel("ai.send"),
    getWorkingDir: () => getState().folder,
    getFileList: () => {
      const folder = getState().folder;
      if (!folder) return [];
      return fileList.map((rel) => ({
        path: joinPath(folder, rel),
        name: basename(rel),
      }));
    },
    getWorkspaceContext: () => ({
      k: appSettings.current.workspaceContextK,
    }),
    isSuperseded: (path: string) => statusByPath.get(path) === "superseded",
    getActions: availableActions,
    runAction: runQuickActionById,
    windowLabel: nativeWindowLabel,
    historyKey: `bugtext.ai.history.${nativeWindowLabel}`,
    legacyHistoryKey: `bugtext.ai.history.${nativeWindowLabel}`,
  });
}

/** Shows or hides the AI panel as `ui` says, creating it the first time it shows. */
function applyAIVisibility(): void {
  if (ui.aiVisible && !aiPanel) buildAIPanel();
  document.body.classList.toggle("ai-hidden", !ui.aiVisible);
  const button = document.getElementById("ab-ai")!;
  button.hidden = !aiSettings.current.enabled.chat;
  button.classList.toggle("active", ui.aiVisible);
  button.setAttribute("aria-pressed", String(ui.aiVisible));
}

function setAIVisible(aiVisible: boolean): void {
  ui = { ...ui, aiVisible };
  applyAIVisibility();
  persistUiState();
  requestWindowMeasure();
  requestAnimationFrame(() => aiPanel?.resize());
}

function newAIChat(): void {
  if (!aiSettings.current.enabled.chat) return;
  setAIVisible(true);
  aiPanel?.newChat();
}

function toggleAI(): void {
  if (!aiSettings.current.enabled.chat) return;
  setAIVisible(!ui.aiVisible);
}

function quickActionDeps(actionLabel: string): QuickActionDeps {
  const review = editReviewDeps(actionLabel);
  return {
    notify: showToast,
    getSettings: () => aiSettings.current,
    getClis: () => cliInfos,
    getDoc: () => {
      const view = activeView();
      const tab = activeMeta();
      const selection = view.editor.getSelection();
      return {
        path: tab?.path ?? null,
        text: tab ? view.editor.getText(tab.id) : "",
        selection: selection.text,
        windowId: getState().activeWindowId,
        tabId: tab?.id ?? "",
        from: selection.from,
        to: selection.to,
      };
    },
    reviewEdit: (base, reply, binding) => {
      setAIVisible(true);
      const messages =
        aiPanelElement.querySelector<HTMLElement>(".ai-messages");
      const anchor = messages?.lastElementChild as HTMLElement | null;
      if (!anchor) return;
      showDiff(anchor, base, reply, binding, review);
    },
    appendBubble: (role, text) => {
      setAIVisible(true);
      return aiPanel!.appendBubble(role, text);
    },
    getWorkingDir: () => getState().folder,
    makeAbort: () => new AbortController(),
  };
}

function canFixMermaid(): boolean {
  const action = fixMermaidAction("");
  return aiSettings.current.enabled.rewrite
    && actionEngine(action, aiSettings.current, cliInfos).engine.kind !== "none";
}

function fixMermaid(windowId: string, tabId: string, line: number, code: string, error: string): void {
  const tab = tabIn(windowId, tabId);
  const editor = views.get(windowId)?.editor;
  if (!tab || !editor) { showToast(DIAGRAM_CHANGED); return; }
  const text = editor.getText(tabId);
  const range = fixTarget(text, line, code);
  if (!range.ok) { showToast(range.message); return; }
  setAIVisible(true);
  const shared = quickActionDeps("Fix diagram");
  void aiPanel!.runAction(fixMermaidAction(error), {
    ...shared,
    getDoc: () => ({ path: tab.path, text, selection: range.body, windowId, tabId, from: range.from, to: range.to }),
    reviewEdit: (base, reply, binding) => {
      const diagram = stripCodeFence(reply);
      if (!diagram.trim()) { showToast("The AI returned no diagram."); return; }
      shared.reviewEdit(base, matchEdges(base, diagram), binding);
    },
  });
}

/** `shown` is what the place it was started from displayed; without one, the note and selection of this moment. */
function runQuickActionById(id: string, shown?: ShownScope): void {
  const action = availableActions().find((a) => a.id === id);
  if (!action) return;
  const deps = quickActionDeps(action.name);
  const scope = shown ?? shownScope(deps.getDoc());
  setAIVisible(true);
  void aiPanel!.runAction(action, { ...deps, shown: scope });
}

async function openInSub(path: string): Promise<void> {
  ensureSubWindow();
  const found = findTabByPath(getState().windows, path);
  if (found && found.windowId === "main") {
    await moveTabToWindow("main", found.tab.id, "sub");
    return;
  }
  if (found) {
    activateTab(found.windowId, found.tab.id);
    return;
  }
  if (isPdfFile(path)) { openPdf("sub", path); return; }
  const contents = await invoke<string>("read_file", { path });
  openInWindow("sub", { path, name: basename(path), text: contents });
}
(window as any).bugtextOpenInSub = (p: string) => void openInSub(p);

async function compareFiles(
  selectedPath: string,
  path: string,
): Promise<void> {
  try {
    const [selectedText, text] = await Promise.all([
      invoke<string>("read_file", { path: selectedPath }),
      invoke<string>("read_file", { path }),
    ]);
    showComparison(
      document.getElementById("editorarea")!,
      {
        name: basename(selectedPath),
        path: selectedPath,
        text: selectedText,
      },
      {
        name: basename(path),
        path,
        text,
      },
    );
  } catch (error) {
    await message(
      error instanceof Error ? error.message : String(error),
      { title: "Compare files", kind: "error" },
    );
  }
}



setState({
  folder: null,
  explorerVisible: ui.explorerVisible,
  explorerWidth: ui.explorerWidth,
});
applySidebarWidth(ui.explorerWidth);
document.body.classList.toggle("explorer-hidden", !ui.explorerVisible);
function agentPanelWidth(width = ui.aiWidth): number {
  return clampAgentPanelWidth(width, {
    windowWidth: window.innerWidth,
    explorerVisible: getState().explorerVisible,
    explorerWidth: getState().explorerWidth,
  });
}

function applyAgentPanelWidth(width = ui.aiWidth): void {
  const clamped = agentPanelWidth(width);
  ui = { ...ui, aiWidth: clamped };
  document.documentElement.style.setProperty("--ai-w", `${clamped}px`);
}

applyAgentPanelWidth();
applyAIVisibility();

const isMac = /Mac/.test(navigator.userAgent);
let mcpStatus = { enabled: false, connected: 0, roots: [] as { folder: string; window: string }[] };
async function refreshMcpStatus(): Promise<void> {
  mcpStatus = await invoke<typeof mcpStatus>("mcp_status").catch(() => mcpStatus);
  settingsScreen.refresh();
}
const mcpPageDeps: McpPageDeps = {
  getSettings: () => appSettings.current,
  onSettingsChange: appSettings.save,
  getStatus: () => mcpStatus,
  getClientStatus: (client) => invoke("mcp_client_status", { client }),
  register: async (client) => { await invoke("mcp_register", { client }); await refreshMcpStatus(); },
  unregister: async (client) => { await invoke("mcp_unregister", { client }); await refreshMcpStatus(); },
  copy: copyText,
};

const settingsScreen = createSettingsScreen(
  {
    getSettings: () => appSettings.current,
    getAISettings: () => aiSettings.current,
    getClis: () => cliInfos,
    rescan: rescanClis,
    getModelsCache: () => modelsCache,
    mcp: mcpPageDeps,
    exportTools: { diagnostics: refresh => invoke("export_diagnostics", { refresh }), copy: copyText },
    actions: {
      getFile: () => currentActions,
      hasError: () => actionsError,
      save: async file => {
        try { await saveActions(actionsIO(nativeWindowLabel), file, currentActions); }
        catch (error) { if (error instanceof ActionsChanged) await reloadActions(); throw error; }
        currentActions = file; actionsError = false; aiPanel?.render();
      },
      run: action => { settingsScreen.close(); setAIVisible(true); void aiPanel!.runAction(action, quickActionDeps(action.name)); },
      openFile: () => { if (actionsPath) void doOpenPath(actionsPath); settingsScreen.close(); },
      recipeHost,
    },
    onSettingsChange: appSettings.save,
    onAISettingsChange: saveAISettingsFromPanel,
    onManageWorkspaces: () => { settingsScreen.close(); void showSwitcher(); },
    onOpenSettingsFile: openSettings,
    onOpenAISettingsFile: openAISettings,
    templates: {
      resolveFolder: templatesFolder,
      chooseFolder: pickFolder,
      openFolder: () => templateActions.openTemplatesFolder(),
      newTemplate: () => templateActions.newTemplate(),
    },
    onOpenGuide: (slug) => void openOnlineGuide(slug),
    // Font and size changes land while the screen hides the editors, so they measured
    // hidden; measure again now they show, or line numbers drift from their lines.
    onClosed: () => { for (const view of views.values()) view.refreshTextMetrics(); },
    updates: { check: updateCheck, openRelease: (url) => void openReleasePage(url) },
    getActiveTabName: () => activeMeta()?.name ?? null,
    getAppVersion: async () => {
      const [version, build] = await Promise.all([
        getVersion(),
        invoke<string | null>("app_build").catch(() => null),
      ]);
      return build ? `${version} (${build})` : version;
    },
    setDockIcon: (id) => invoke<void>("set_dock_icon", { id }),
    isMac,
  },
  [{ id: "general", async render(host, deps) { const { generalPage } = await import("./settings-screen/page-general"); await generalPage.render(host, deps); } }, { id: "editing", async render(host, deps) { const { editingPage } = await import("./settings-screen/page-editing"); await editingPage.render(host, deps); } }, { id: "export", async render(host, deps) { const { exportPage } = await import("./settings-screen/page-export"); await exportPage.render(host, deps); } }, { id: "git", async render(host, deps) { const { gitPage } = await import("./settings-screen/page-git"); await gitPage.render(host, deps); } }, { id: "theme", async render(host, deps) { const { themePage } = await import("./settings-screen/page-theme"); await themePage.render(host, deps); } }, shortcutsPage, aiPage],
);
firstRunHint = createFirstRunHint(document.getElementById("first-run-hint")!, {
  openFolder: openFolderDialog, newNote: newDoc, showShortcuts: () => settingsScreen.open("shortcuts"), dismiss: markOnboarded, keymap: () => appSettings.current.keymap,
});
new MutationObserver(() => refreshFirstRunHint()).observe(document.body, { attributes: true, attributeFilter: ["class"] });
new MutationObserver(records => {
  if (records.some(record => [...record.addedNodes, ...record.removedNodes].some(node => node instanceof HTMLElement && (node.matches(".recovery-scrim") || !!node.querySelector(".recovery-scrim"))))) refreshFirstRunHint();
}).observe(document.getElementById("app")!, { childList: true, subtree: true });
refreshFirstRunHint();
onSettingsSynced = () => settingsScreen.refresh();
void listenScoped<typeof mcpStatus>("bugtext://mcp-status", ({ payload }) => {
  mcpStatus = payload;
  settingsScreen.refresh();
});
void listenScoped<{ time: number; client: string; text: string }>("bugtext://mcp-activity", ({ payload }) => {
  appendMcpActivity(payload);
  settingsScreen.refresh();
});

async function setAsDefault(role: "markdown" | "pdf"): Promise<void> {
  const label = role === "pdf" ? "PDF" : "Markdown";
  try {
    await invoke("set_default_handler", { role });
    await message(`BugText is now your default ${label} app.`, {
      title: "Set as Default",
      kind: "info",
    });
  } catch (error) {
    await invoke("open_default_apps_settings").catch(() => {});
    await message(
      `macOS did not allow changing the default automatically. Choose BugText in System Settings ▸ Apps ▸ Default Apps, or use Finder ▸ Get Info ▸ Open with ▸ Change All.\n\n${errorText(error)}`,
      { title: "Set as Default", kind: "info" },
    );
  }
}

const getReplaceFlow = lazyLoad(() => Promise.all([import("./replace/flow"), import("./replace/review-sheet"), import("./replace/result-sheet")]).then(([{ createReplaceFlow }, { showReplaceReview }, { showReplaceResult, showUndoResult }]) => createReplaceFlow({
  folder: () => getState().folder,
  tabs: () => getState().windows.flatMap(window => window.tabs.filter(tab => tab.path && !isPdfFile(tab.path)).map(tab => ({ path: tab.path!, text: editorForTab(tab.id).getText(tab.id), dirty: tab.dirty }))),
  invoke: (command, args) => invoke(command, args),
  writer: folder => ({
    findOpen: path => {
      const found = findTabByPath(getState().windows, path);
      if (!found) return null;
      const editor = editorForTab(found.tab.id);
      return { text: editor.getText(found.tab.id), apply: changes => {
        editor.applyChanges(found.tab.id, changes);
        const text = editor.getText(found.tab.id); workspaceIndex.onFileChanged(path, text); linkIndex.onFileChanged(path, text, false);
      } };
    },
    read: path => invoke<string>("read_file", { path }),
    snapshot: (path, text, label) => manualSnapshot(path, text, label, true),
    write: async (path, contents, expected) => {
      if (getState().folder !== folder) throw new Error("Folder changed");
      await invoke("write_file_atomic", { path, contents, folder, expected });
      workspaceIndex.onFileChanged(path, contents); linkIndex.onFileChanged(path, contents);
    },
    folderStillOpen: () => getState().folder === folder,
  }),
  review: showReplaceReview,
  result: showReplaceResult,
  undoResult: showUndoResult,
  refresh: () => searchPanel.refresh(),
})));
/** Opens a folder-search hit at its line (or PDF page) with the match selected. */
function openSearchHit(path: string, line: number, page?: number, match?: string): void {
  openPathAt(path, windowView => {
    const tab = activeMeta();
    const name = tab?.path ?? tab?.name ?? "";
    if (tab && isPdfFile(name) && page) {
      windowView.openPdfPage(page);
      return;
    }
    if (tab && !isPdfFile(name)) {
      const view = windowView.editor;
      view.gotoLine(line);
      const range = match ? lineMatchRange(view.getText(tab.id), line, match) : null;
      if (range) view.selectRange(range.from, range.to);
    }
  });
}

const searchPanel = createSearchPanel(document.getElementById("search-panel")!, {
  savedSearches: createSavedSearchStore(),
  getFolder: () => getState().folder,
  getFiles: () => fileList,
  index: linkIndex,
  previewReplace: async (query, replacement, options, files) => (await getReplaceFlow()).preview(query, replacement, options, files),
  onReplacePreview: (preview, query, replacement, options) => { void getReplaceFlow().then(flow => flow.show(preview, query, replacement, options)); },
  onOpenHit: openSearchHit,
  onOpenFile: relative => {
    const folder = getState().folder;
    if (!folder) return;
    // Confined to the folder, so a pasted path the scan left out still opens only when it is inside.
    void doOpenPath(joinPath(folder, relative), getState().activeWindowId, false, folder).then(() => {
      const tab = activeMeta();
      if (tab?.path && !isPdfFile(tab.path)) activeView().editor.focus();
    });
  },
  onShowAllFiles: query => palette.open(query),
  onResultMenu: (x, y, target) => {
    showContextMenu(x, y, [
      { label: "Open", action: target.open },
      { label: "Open to the Side", action: () => void openThenMove(() => openInSub(target.path), () => ({ tabId: getState().windows.find(w => w.id === "sub")?.activeTabId ?? undefined, view: views.get("sub")! }), sub => { if (target.line) sub.editor.gotoLine(target.line); }) },
      "separator",
      { label: "Reveal in Finder", action: () => void revealInFinder(target.path) },
      {
        label: "Reveal in Explorer View",
        action: () => {
          if (!getState().explorerVisible) document.getElementById("ab-explorer")?.click();
          void revealExplorerPath(target.path);
        },
      },
      "separator",
      { label: "Copy Path", action: () => void copyText(target.path) },
      { label: "Copy Relative Path", action: () => void copyText(target.relative) },
    ]);
  },
});

const gitButton = document.getElementById("ab-git")!;
const gitHost = document.getElementById("git-panel")!;
const sourceControl = createSourceControl({
  button: gitButton,
  host: gitHost,
  guard: gitGuard,
  enabled: () => appSettings.current.git.showSourceControl,
  isActive: () => sidebarPanel === "git",
  setActive: setGitActive,
  closeSettings: () => settingsScreen.close(),
  activateTab: (windowId, tabId) => activateTab(windowId, tabId, false),
  save: () => doSave(),
  openPath: doOpenPath,
});
function setGitActive(on: boolean): void {
  if (on) setSidebarPanel("git");
  else if (sidebarPanel === "git") setSidebarPanel("none");
}
function setSearchActive(on: boolean): void {
  if (on) setSidebarPanel("search");
  else if (sidebarPanel === "search") setSidebarPanel("none");
}

// Review sidebar: one sidebar panel is visible at a time, like Source Control.
const reviewHost = document.getElementById("review-panel")!;
let reviewPanel: { render(snapshot: ReviewSnapshot | null, error: string | null): void; focus(): void } | null = null;
let reviewLast: { snapshot: ReviewSnapshot | null; error: string | null } = { snapshot: null, error: null };
async function loadReviewPanel(): Promise<NonNullable<typeof reviewPanel>> {
  if (reviewPanel) return reviewPanel;
  const { createReviewPanel } = await import("./review/panel");
  reviewPanel ??= createReviewPanel(reviewHost, {
    open: relative => void openReviewed(relative),
    origin: () => reviewSession.status(),
    returnToWork: () => void returnToWork(),
    showFiles: () => { reviewSession.end(); setReviewActive(false); showExplorerColumn(); },
    mark: (action, paths) => review.mark(action, paths),
    confirm: text => confirm(text, { title: "Review", kind: "warning" }),
    reset: () => review.reset(),
    now: () => Date.now(),
    reason: () => !appSettings.current.review.track ? "off" : getState().folder ? null : "no-folder",
  });
  return reviewPanel;
}
/** Opens a queued note in Reading view; false when another document is in front afterwards. */
async function openReviewed(relative: string): Promise<boolean> {
  const folder = getState().folder;
  if (!folder) return false;
  const path = joinPath(folder, relative);
  await reviewSession.jump(path, () => doOpenPath(path));
  if (getState().folder !== folder || activeMeta()?.path !== path) return false;
  if (activeWindow().mode !== "preview") setMode(getState().activeWindowId, "preview");
  return true;
}
// The panel and sidebar as they were when Review was last opened.
let beforeReview: { panel: SidebarPanel; sidebar: boolean } = { panel: "none", sidebar: true };
const paneOf = (tabId: string) => getState().windows.find(w => w.tabs.some(tab => tab.id === tabId));
const reviewSession = createReviewSession<SidebarPanel>({
  folder: () => getState().folder,
  isOpen: tabId => !!paneOf(tabId),
  changed: () => { reviewPanel?.render(reviewLast.snapshot, reviewLast.error); reviewBars.refreshIfNeeded(); },
  capture: () => {
    const pane = activeWindow();
    const tab = pane.tabs.find(t => t.id === pane.activeTabId);
    if (!tab) return null;
    const view = views.get(pane.id)!;
    view.captureReadingPosition();
    const text = isPdfFile(tab.path ?? tab.name) ? null : view.editor.getText(tab.id);
    const selection = view.editor.getSelection();
    return {
      tabId: tab.id, mode: pane.mode, ...(sidebarPanel === "review" ? beforeReview : { panel: sidebarPanel, sidebar: getState().explorerVisible }),
      place: text === null ? null : { text, from: selection.from, to: selection.to, topLine: readingPositions.get(tab.id)?.topLine ?? 1 },
    };
  },
  restore: async origin => {
    settingsScreen.close();
    // A panel the owner chose since then stays.
    if (sidebarPanel === "review") {
      setSidebarPanel(origin.panel);
      if (!origin.sidebar) { setState({ explorerVisible: false }); document.body.classList.add("explorer-hidden"); applySidebarView(); requestWindowMeasure(); }
    }
    const pane = paneOf(origin.tabId)!;
    const { editor } = views.get(pane.id)!;
    const place = origin.place && placeIn(origin.place, editor.getText(origin.tabId), editor.cursorOffset(origin.tabId));
    if (place) readingPositions.remember(origin.tabId, { cursor: place.to, topLine: place.topLine });
    patchWindow(pane.id, { mode: origin.mode });
    activateTab(pane.id, origin.tabId);
    await views.get(pane.id)!.restoreReadingPosition();
    if (!place || place.from === place.to || activeMeta()?.id !== origin.tabId || origin.mode === "preview") return;
    editor.selectRange(place.from, place.to);
    editor.scrollLineToTop(place.topLine, false);
  },
});
async function returnToWork(): Promise<void> {
  const status = reviewSession.status();
  if (status === "none") { showToast("No review to return from."); return; }
  if (!(await reviewSession.back())) showToast("The original tab is closed. Your review notes are still open.");
}
function setReviewActive(on: boolean): void {
  if (on) setSidebarPanel("review");
  else if (sidebarPanel === "review") setSidebarPanel("none");
}
// The panel beside the explorer: Source Control, Search or Review, at most one.
// Changed only here; the set*Active functions above are shorthands for it.
type SidebarPanel = "none" | "git" | "search" | "review";
let sidebarPanel: SidebarPanel = "none";
function setSidebarPanel(next: SidebarPanel): void {
  // Source Control opens only for a repository with the setting on.
  if (next === "git" && !sourceControl.offered()) next = sidebarPanel === "git" ? "none" : sidebarPanel;
  const previous = sidebarPanel;
  sidebarPanel = next;
  if (next === "review" && previous !== "review") beforeReview = { panel: previous, sidebar: getState().explorerVisible };
  const show = (panel: Exclude<SidebarPanel, "none">, button: HTMLElement, host?: HTMLElement): void => {
    const on = next === panel;
    document.body.classList.toggle(`${panel}-active`, on);
    if (host) host.hidden = !on;
    button.classList.toggle("active", on); button.setAttribute("aria-pressed", String(on));
  };
  show("git", gitButton, gitHost);
  show("search", document.getElementById("ab-find")!);
  show("review", document.getElementById("ab-review")!, reviewHost);
  if (previous === "search" && next !== "search") searchPanel.cancel();
  if (next !== "none") showExplorerColumn();
  if (next === "git") sourceControl.refreshPanel();
  if (next === "search") { searchPanel.focus(); searchPanel.refresh(); }
  if (next === "review") {
    void loadReviewPanel().then(panel => {
      panel.render(reviewLast.snapshot, reviewLast.error);
      if (sidebarPanel === "review") panel.focus();
    });
  }
  requestWindowMeasure();
}
function toggleReview(): void {
  if (settingsScreen.isOpen()) { settingsScreen.close(); setReviewActive(true); return; }
  setReviewActive(!document.body.classList.contains("review-active"));
}
reviewListeners.push((snapshot, error) => {
  reviewLast = { snapshot, error };
  const queued = snapshot?.items.filter(i => i.state !== "later") ?? [];
  setReviewBadge(queued.length);
  const folder = getState().folder;
  setExplorerReviewPaths(new Set(folder && snapshot ? snapshot.items.map(i => joinPath(folder, i.path)) : []));
  reviewPanel?.render(snapshot, error);
  reviewBars.refresh();
});

const lifecycleBars = createLifecycleBars({
  views, editorForTab,
  includeSuperseded: () => aiSettings.current.context.includeSuperseded,
  activePath: () => activeMeta()?.path,
  files: () => fileList,
  noteWriter: noteLinkWriter,
  written: (path, contents) => workspaceIndex.onFileChanged(path, contents),
  openPath: doOpenPath,
});

const reviewBars = createReviewBars({
  views, review,
  markOutline: lines => outlineView.setChangedLines(lines),
  aiSettings: () => aiSettings.current,
  clis: () => cliInfos,
  summarizeAction: () => availableActions().find(a => a.id === "ai.quick.summarize"),
  runAction: (action, getDoc) => {
    const deps = quickActionDeps(action.name);
    setAIVisible(true);
    void aiPanel!.runAction(action, { ...deps, getDoc });
  },
  open: openReviewed,
  origin: () => reviewSession.status(),
  returnToWork: () => void returnToWork(),
  showFiles: () => { reviewSession.end(); if (sidebarPanel !== "none") setSidebarPanel("none"); showExplorerColumn(); },
});

function showExplorerColumn(): void {
  if (getState().explorerVisible) return;
  setState({ explorerVisible: true });
  document.body.classList.remove("explorer-hidden");
  const explorer = document.getElementById("ab-explorer")!;
  explorer.classList.add("active");
  explorer.setAttribute("aria-pressed", "true");
  requestWindowMeasure();
}

function toggleSearch(): void {
  setSearchActive(!document.body.classList.contains("search-active"));
}

initActivityBar(
  () => {
    if (document.body.classList.contains("git-active")) setGitActive(false);
    if (document.body.classList.contains("review-active")) setReviewActive(false);
    requestWindowMeasure();
  },
  // Sidebar Search opens the same palette as the title-bar search and ⌘K.
  () => palette.open(),
  () => settingsScreen.toggle(),
  () => {
    if (!settingsScreen.isOpen()) return toggleAI();
    settingsScreen.close();
    setAIVisible(true);
  },
  documentExport.openMenu,
  sourceControl.toggle,
  toggleReview,
  () => {
    // Leaving settings through a panel button shows that panel, never hides it.
    if (!settingsScreen.isOpen()) return toggleSearch();
    settingsScreen.close();
    setSearchActive(true);
  },
);

void sourceControl.refreshAvailability();

function applySidebarView(): void {
  const outline = ui.sidebarView === "outline";
  document.getElementById("outline-panel")!.hidden = !outline;
  document.getElementById("explorer")!.hidden = outline;
  document.getElementById("ab-outline")!.classList.toggle("active", outline && getState().explorerVisible);
  document.getElementById("ab-outline")!.setAttribute("aria-pressed", String(outline && getState().explorerVisible));
  document.getElementById("ab-explorer")!.classList.toggle("active", !outline && getState().explorerVisible);
  document.getElementById("ab-explorer")!.setAttribute("aria-pressed", String(!outline && getState().explorerVisible));
}
document.getElementById("ab-outline")!.addEventListener("click", () => {
  if (document.body.classList.contains("git-active")) setGitActive(false);
  if (document.body.classList.contains("review-active")) setReviewActive(false);
  if (settingsScreen.isOpen()) settingsScreen.close();
  if (document.body.classList.contains("search-active")) setSearchActive(false);
  const hide = ui.sidebarView === "outline" && getState().explorerVisible;
  ui = { ...ui, sidebarView: "outline" };
  setState({ explorerVisible: !hide });
  document.body.classList.toggle("explorer-hidden", hide);
  applySidebarView(); persistUiState(); requestWindowMeasure();
  if (!hide) updateOutline(true);
});
document.getElementById("ab-explorer")!.addEventListener("click", (event) => {
  if (ui.sidebarView !== "outline") return;
  event.stopImmediatePropagation();
  ui = { ...ui, sidebarView: "explorer" };
  setState({ explorerVisible: true });
  document.body.classList.remove("explorer-hidden");
  applySidebarView(); persistUiState(); requestWindowMeasure();
}, true);
applySidebarView();

// Title-bar Files button: shows or hides the whole sidebar column (navigation and panel).
document.getElementById("sidebar-toggle")!.addEventListener("click", () => {
  if (settingsScreen.isOpen()) settingsScreen.close();
  if (getState().explorerVisible) {
    if (sidebarPanel !== "none") setSidebarPanel("none");
    setState({ explorerVisible: false });
    document.body.classList.add("explorer-hidden");
  } else {
    showExplorerColumn();
  }
  applySidebarView(); persistUiState(); requestWindowMeasure();
});
new MutationObserver(() => syncSidebarToggle(!document.body.classList.contains("explorer-hidden")))
  .observe(document.body, { attributes: true, attributeFilter: ["class"] });
syncSidebarToggle(!document.body.classList.contains("explorer-hidden"));

// Clicking Explorer while settings is open leaves settings and shows the tree.
document.getElementById("ab-explorer")!.addEventListener(
  "click",
  (event) => {
    if (!settingsScreen.isOpen()) return;
    event.stopImmediatePropagation();
    settingsScreen.close();
    if (document.body.classList.contains("search-active")) setSearchActive(false);
    if (document.body.classList.contains("review-active")) setReviewActive(false);
    showExplorerColumn();
  },
  true,
);

// Clicking Explorer while search or Source Control is open should just return to the tree.
document.getElementById("ab-explorer")!.addEventListener(
  "click",
  (event) => {
    if (document.body.classList.contains("search-active")) {
      event.stopImmediatePropagation();
      setSearchActive(false);
    } else if (document.body.classList.contains("git-active")) {
      event.stopImmediatePropagation();
      setGitActive(false);
    } else if (document.body.classList.contains("review-active")) {
      event.stopImmediatePropagation();
      setReviewActive(false);
    }
  },
  true,
);
initResize((explorerWidth) => setState({ explorerWidth }));
const aiResize = document.getElementById("ai-resize")!;
aiResize.addEventListener("mousedown", (event) => {
  event.preventDefault();
  const startX = event.clientX;
  const startWidth = ui.aiWidth;
  document.body.classList.add("resizing-ai");
  const onMove = (moveEvent: MouseEvent): void => {
    const width = agentPanelWidth(startWidth + startX - moveEvent.clientX);
    ui = { ...ui, aiWidth: width };
    document.documentElement.style.setProperty("--ai-w", `${width}px`);
    requestWindowMeasure();
    aiPanel?.resize();
  };
  const onUp = (): void => {
    document.body.classList.remove("resizing-ai");
    document.removeEventListener("mousemove", onMove);
    document.removeEventListener("mouseup", onUp);
    persistUiState();
    requestWindowMeasure();
    aiPanel?.resize();
  };
  document.addEventListener("mousemove", onMove);
  document.addEventListener("mouseup", onUp);
});
window.addEventListener("resize", () => {
  const previous = ui.aiWidth;
  applyAgentPanelWidth();
  if (ui.aiWidth !== previous) persistUiState();
  requestWindowMeasure();
  aiPanel?.resize();
});
initExplorer(
  (path) => void doOpenPath(path),
  handleExplorerPathChange,
  {
    onOpenFile: () => void doOpen(),
    onNewNote: newDoc,
    onNewFromTemplateRoot: () => templateActions.newFromTemplate(),
    onDailyNote: () => void openDailyNote(),
    keyHint: id => keyHint(id, appSettings.current.keymap),
    onBeforePathChange: async () => {
      const folder = getState().folder;
      renameNotes = [];
      if (!folder || appSettings.current.links.onRename === "never") return;
      await linkIndex.ensure(folder);
      await linkIndex.refresh();
      renameNotes = linkIndex.notes().map((note) => {
        const found = findTabByPath(getState().windows, note.path);
        return found ? parseNote(note.path, editorForTab(found.tab.id).getText(found.tab.id)) : note;
      });
    },
    onOpenPreview: (path) => {
      void doOpenPath(path).then(() => {
        const windowId = getState().activeWindowId;
        setMode(windowId, "preview");
      });
    },
    onOpenSide: (path) => void openInSub(path),
    onCompare: (selectedPath, path) =>
      void compareFiles(selectedPath, path),
    onMarkSuperseded: (path) => void lifecycleBars.markNote(path),
    onOverview: (folder) => showOverview(folder),
    onCombine: (folder) => void combineNotes(folder),
    onAddToChat: (path) => {
      void doOpenPath(path).then(() => setAIVisible(true));
    },
    onNewFromTemplate: (directory) => templateActions.newFromTemplate(directory),
    onHideExplorer: () => {
      if (getState().explorerVisible) document.getElementById("ab-explorer")!.click();
    },
    onToggleLineNumbers: () => toggleLineNumbers(),
    onRefresh: () => void refreshRunner.request("full", "manual"),
    isShowingHidden: () => appSettings.current.showHiddenFiles,
    onToggleHidden: () =>
      appSettings.save({ ...appSettings.current, showHiddenFiles: !appSettings.current.showHiddenFiles }),
  },
);

configureCitationCompletion({
  enabled: () => appSettings.current.links.complete,
  load: async (id, text) => {
    const tab = getState().windows.flatMap(w => w.tabs).find(t => t.id === id);
    return loadCitationLibrary(tab?.path ?? null, text);
  },
});
configureLinkCompletion({
  index: linkIndex,
  context: (id) => {
    const tab = getState().windows.flatMap((w) => w.tabs).find((t) => t.id === id);
    return tab ? { path: tab.path ?? `${getState().folder}/untitled.md`, untitled: !tab.path } : null;
  },
  enabled: () => appSettings.current.links.complete,
});
function linkContext(id: string) {
  const found = getState().windows.flatMap((w) => w.tabs).find((t) => t.id === id);
  return found && isMarkdownFile(found.path ?? found.name) ? { path: found.path ?? `${getState().folder}/untitled.md`, text: editorForTab(id).getText(id), folder: getState().folder } : null;
}
configureLinks({
  index: linkIndex,
  hoverCard, hoverPreview: () => appSettings.current.links.hoverPreview,
  context: linkContext,
  open: async (path, other) => {
    if (other && getState().windows.some((w) => w.id === "sub")) { await openInSub(path); return "sub"; }
    await doOpenPath(path);
  },
  jump: (line, windowId) => ((windowId && views.get(windowId)) || activeView()).jumpToLine(line),
  highlight: (quote, fromLine, windowId) => highlightQuote(quote, fromLine, windowId ?? getState().activeWindowId),
  openPdfAt: (page, annotation) => activeView().openPdfPage(page, annotation),
  read: async (path) => {
    const found = findTabByPath(getState().windows, path);
    return found ? editorForTab(found.tab.id).getText(found.tab.id) : invoke<string>("read_file", { path });
  },
  create: async (folder, path) => { await invoke("create_link_note", { folder, path }); linkIndex.onFileChanged(path, ""); },
  toast: (text, action) => showToast(text, 6000, action),
});

/** Shows a captured quote in the window that opened its note: the preview when it is
 *  visible, otherwise the editor selection. Waits briefly for the preview to render. */
async function highlightQuote(quote: string, fromLine: number, windowId: string): Promise<boolean> {
  const view = views.get(windowId);
  const win = getState().windows.find((w) => w.id === windowId);
  if (!view || !win?.activeTabId) return false;
  const { findQuote, findQuoteInSource, lineOffset, showQuote } = await import("./capture/follow");
  if (win.mode === "editor") {
    const text = view.editor.getText(win.activeTabId);
    const found = findQuoteInSource(text, quote, lineOffset(text, fromLine));
    if (found) view.editor.selectRange(found[0], found[1]);
    return Boolean(found);
  }
  for (let tries = 0; tries < 20; tries++) {
    const range = findQuote(view.previewElement, quote, fromLine);
    if (range) { showQuote(view.previewElement, range); return true; }
    await new Promise((done) => window.setTimeout(done, 30));
  }
  return false;
}

// Capture while reading. The menu, sheet and writer load on first use.
let capture: Capture | null = null;
const captureWriter = (folder: string): import("./capture/write").CaptureWriteDeps => ({
  folder,
  findOpen: (path) => {
    const found = findTabByPath(getState().windows, path);
    return found ? { tabId: found.tab.id, text: editorForTab(found.tab.id).getText(found.tab.id) } : null;
  },
  appendToTab: (tabId, text) => editorForTab(tabId).appendText(tabId, text),
  exists: async (path) => { try { await invoke("file_stat", { path }); return true; } catch { return false; } },
  // Confined to the folder: a symlink out of it must not put that file's text in Recovery.
  read: (path) => invoke<string>("read_file", { path, folder }),
  snapshot: (path, text, label) => manualSnapshot(path, text, label, true),
  append: (root, relative, text) => invoke<string>("append_note", { folder: root, relative, text }),
  create: (args) => invoke<string>("create_from_template", args),
  recordStat,
  afterWrite: (path) => {
    void invoke<string>("read_file", { path }).then((text) => {
      workspaceIndex.onFileChanged(path, text);
      linkIndex.onFileChanged(path, text);
    }).catch(() => {});
  },
  refreshExplorer: async () => { await refreshExpandedDirs(); await refreshFileList(); },
});
async function withCapture(run: (c: Capture) => Promise<void>): Promise<void> {
  if (!capture) {
    const [{ createCapture }, selection] = await Promise.all([import("./capture/controller"), import("./capture/selection")]);
    capture = createCapture({
      doc: document,
      active: () => activeCaptureNote(selection),
      writer: captureWriter,
      settings: () => appSettings.current,
      saveSettings: (next) => { appSettings.set(next); void appSettings.write(next).catch(() => {}); },
      noteFiles: () => fileList.filter((file) => isMarkdownFile(file)),
      openInSub: (path) => openInSub(path),
      copy: (text) => writeClipboardText(text),
      ask: (passage) => void askAboutPassage(passage),
      toast: (text, action) => showToast(text, 6000, action),
      written: () => staleAllNotesCounts(),
      now: () => new Date(),
    });
  }
  await run(capture);
}
/** Quick Note entries of the inbox, a daily note or the note in front, one at a time. */
async function processQuickNotes(): Promise<void> {
  const folder = getState().folder;
  if (!folder) { showToast("Open a folder to process its Quick Note entries."); return; }
  const [{ showQuickEntries }, { entrySources }] = await Promise.all([import("./quick-entries/sheet"), import("./quick-entries/sources")]);
  if (getState().folder !== folder) return;
  const writer = noteLinkWriter(folder, "Before processing a Quick Note entry"), findOpen = writer.findOpen;
  writer.read = path => invoke<string>("read_file", { path, folder });
  writer.findOpen = path => {
    const open = findOpen(path);
    return open && { ...open, apply: changes => { open.apply(changes); const found = findTabByPath(getState().windows, path); if (found) linkIndex.onFileChanged(path, editorForTab(found.tab.id).getText(found.tab.id), false); } };
  };
  showQuickEntries(document.getElementById("app")!, {
    folder, capture: captureWriter(folder), source: writer,
    sources: entrySources(fileList, appSettings.current.templates.inboxFile, activeMeta()?.path ?? null, folder),
    notes: () => fileList.filter(isMarkdownFile),
    onDisk: path => invoke<string>("read_file", { path, folder }),
    save: async path => {
      const found = findTabByPath(getState().windows, path), back = getState().activeWindowId, backTab = getWindow(back)?.activeTabId;
      if (!found) return true;
      activateTab(found.windowId, found.tab.id);
      const saved = await doSave(false);
      if (backTab && tabIn(back, backTab)) activateTab(back, backTab);
      return saved;
    },
    open: (path, line) => openPathAt(path, view => view.jumpToLine(line)),
    current: () => getState().folder === folder,
  });
}
async function checkSavedExcerpts(): Promise<void> {
  if (!getState().folder) { showToast("Open a folder to check its saved excerpts."); return; }
  const [{ showExcerptReport }, { renderMarkdown }] = await Promise.all([import("./capture/excerpts-view"), import("./preview")]);
  if (!getState().folder) return;
  showExcerptReport(document.getElementById("app")!, {
    index: linkIndex, notes: liveNotes, text: liveText, onDisk,
    render: markdown => new DOMParser().parseFromString(renderMarkdown(markdown), "text/html").body,
    open: (path, line) => openPathAt(path, view => view.jumpToLine(line)),
  });
}
function runCapture(action: CaptureAction): void { void withCapture((c) => c.run(action)); }

function activeCaptureNote({ editorPassage, previewPassage }: typeof import("./capture/selection")): { folder: string | null; path: string | null; text: string; passage: Passage | null } | null {
  const win = getState().windows.find((w) => w.id === getState().activeWindowId);
  const tab = win?.tabs.find((t) => t.id === win.activeTabId);
  const view = win && views.get(win.id);
  if (!win || !tab || !view) return null;
  const text = view.editor.getText(tab.id);
  const fromPreview = win.mode !== "editor" ? previewPassage(view.previewElement, document.getSelection()) : null;
  const fromEditor = win.mode !== "preview" ? editorPassage(view.editor.getSelection().text, view.editor.selectionLines()) : null;
  return { folder: getState().folder, path: tab.path, text, passage: fromPreview ?? fromEditor };
}

/** Ask AI about a passage: select it in the source so the panel's Selection chip carries it. */
async function askAboutPassage(passage: Passage): Promise<void> {
  const win = getState().windows.find((w) => w.id === getState().activeWindowId);
  const view = win && views.get(win.id);
  if (!win?.activeTabId || !view) return;
  if (passage.source === "preview") {
    const { askRange } = await import("./capture/ask");
    const [from, to] = askRange(view.editor.getText(win.activeTabId), passage);
    view.editor.selectRange(from, to);
  }
  setAIVisible(true);
  requestAnimationFrame(() => aiPanel?.focusInput());
}

// The Notes button: entries in each document's companion note, read when it becomes active.
const notesCounts = new Map<string, number>();
// Counts to read again when next shown: a note changed, maybe a companion edited by hand.
const staleNotesCounts = new Set<string>();
function staleAllNotesCounts(): void {
  for (const path of notesCounts.keys()) staleNotesCounts.add(path);
  views.forEach((view) => view.refreshNotes());
}
linkIndex.subscribe(staleAllNotesCounts);
/** The open document's path in the folder when it can have a companion note. */
function notesSource(path: string): { folder: string; relative: string } | null {
  const folder = getState().folder?.replace(/\/+$/, "");
  if (!folder || !path.startsWith(`${folder}/`) || !(isMarkdownFile(path) || isHtmlFile(path))) return null;
  const relative = path.slice(folder.length + 1);
  return companionPath(relative) ? { folder, relative } : null;
}
function notesButtonLabel(path: string): string | null {
  if (!notesSource(path)) return null;
  if (!notesCounts.has(path) || staleNotesCounts.delete(path)) void loadNotesCount(path);
  return notesLabel(notesCounts.get(path) ?? 0);
}
async function noteText(path: string): Promise<string | null> {
  const open = findTabByPath(getState().windows, path);
  if (open) return editorForTab(open.tab.id).getText(open.tab.id);
  try { await invoke("file_stat", { path }); return await invoke<string>("read_file", { path }); }
  catch { return null; }
}
async function loadNotesCount(path: string): Promise<void> {
  const source = notesSource(path);
  if (!source) return;
  notesCounts.set(path, notesCounts.get(path) ?? 0);
  const absolute = (relative: string) => `${source.folder}/${relative}`;
  const companion = await findCompanion(source.relative, (relative) => noteText(absolute(relative)));
  const count = countEntries((companion && await noteText(absolute(companion))) || "");
  if (notesCounts.get(path) === count) return;
  notesCounts.set(path, count);
  views.forEach((view) => view.refreshNotes());
}

let captureMenu: CaptureMenu | null = null;
watchSelections(document, () => {
  const win = getState().windows.find((w) => w.id === getState().activeWindowId);
  const tab = win?.tabs.find((t) => t.id === win.activeTabId);
  const view = win && views.get(win.id);
  if (!win || !tab || !view || isVirtualTab(tab)) return null;
  return { pane: win.mode !== "editor" ? view.previewElement : null, editorDom: view.editorElement, markdown: isMarkdownFile(tab.path ?? tab.name) };
}, (rect) => {
  if (captureMenu) { captureMenu.show(rect); return; }
  void import("./capture/menu").then(({ createCaptureMenu }) => {
    captureMenu ??= createCaptureMenu(document, runCapture, id => keyHint(id, appSettings.current.keymap));
    captureMenu.show(rect);
  });
}, () => captureMenu?.hide());

makeView("main", true);
patchWindow("main", { mode: ui.viewMode });
for (const v of views.values()) {
  v.editor.setSoftWrapMode(appSettings.current.softWrapMode, appSettings.current.wrapColumn);
  v.editor.setLineNumbers(ui.lineNumbers);
}
renderAll();
outlineView.selectTab(ui.outlineTab === "links" || ui.outlineTab === "filter" ? ui.outlineTab : "outline");

let reportTimer: number | undefined;
function reportWindow(): void {
  if (activity.current().kind === "receiving") return;
  const state = getState();
  void invoke("window_report_paths", { paths: state.windows.flatMap(pane => pane.tabs.flatMap(tab => tab.path ? [tab.path] : [])) }).catch(() => {});
  void invoke<void>("mcp_report_window", {
    folder: state.folder,
    openTabs: state.windows.flatMap((windowState) => windowState.tabs.flatMap((tab) => tab.path ? [{
      path: tab.path,
      dirty: tab.dirty,
      active: tab.id === windowState.activeTabId,
    }] : [])),
  }).catch(() => {});
}

function scheduleWindowReport(): void {
  if (["receiving", "moving"].includes(activity.current().kind)) return;
  if (reportTimer !== undefined) window.clearTimeout(reportTimer);
  reportTimer = window.setTimeout(() => { reportTimer = undefined; reportWindow(); }, 200);
}

subscribe(() => {
  refreshStatusBar();
  refreshWindowTitle();
  const s = getState();
  if (s.folder !== indexedFolder) {
    if (!indexedFolder && s.folder) markOnboarded();
    indexedFolder = s.folder;
    sourceControl.folderChanged();
    largeFolder = false;
    setExplorerNotice(null);
    bookmarkActions.refresh();
    linkIndex.setFolder(s.folder);
    aiPanel?.resetWorkspaceContext();
    searchPanel.cancel();
    // Load the review index first, so saves made before the first scan count as the owner's.
    void review.open().then(refreshFileList).then(() => {
      if (getState().folder === s.folder && document.body.classList.contains("search-active")) searchPanel.refresh();
      if (getState().folder === s.folder) void review.scan();
    });
  }
  ui = {
    ...ui,
    folder: s.folder,
    explorerVisible: s.explorerVisible,
    explorerWidth: s.explorerWidth,
    windows: s.windows.map((w) => ({
      files: w.tabs.filter(t => t.path !== null).map(t => ({ path: t.path!, ...readingPositions.get(t.id) })),
      activePath: w.tabs.find((t) => t.id === w.activeTabId)?.path ?? null,
      mode: w.mode,
    })),
    activeWindowIndex: s.windows.findIndex((w) => w.id === s.activeWindowId),
  };
  persistUiState();
  scheduleWindowReport();
  reviewBars.refreshIfNeeded();
  lifecycleBars.refresh();
});

const refreshOnFocus = createFocusDeduper(() => {
  nativeFocused = true;
  sourceControl.windowFocused();
  if (windowKind === "workspace") void refreshRunner.request("full", "focus");
  void checkActiveForExternalChange(getState().activeWindowId);
});

window.addEventListener("focus", refreshOnFocus);
// The webview does not always get a DOM focus event when the app regains
// focus, so listen on the native window too.
void currentNativeWindow?.onFocusChanged(({ payload: focused }) => {
  nativeFocused = focused;
  if (focused) { windowSession.focused(); persistUiState(); syncViewMenu(); refreshOnFocus(); }
});

window.setInterval(() => {
  largeFolder = decideLarge(largeFolder, linkIndex, appSettings.current.performance.largeFolders);
  void refreshRunner.request(tickKind({ large: largeFolder, focused: nativeFocused, now: Date.now(), lastFullAt }), "timer");
}, BASE_MS);

function openFolderDialog(): void {
  void pickFolder().then(directory => directory ? routePaths([directory]) : undefined).catch(showOpenError);
}

listenScoped<string>("menu", (event) => {
  const wid = getState().activeWindowId;
  const id = event.payload;
  if (!activity.idle()) return;
  if (presentController?.active() && id !== "view.present" && id !== "view.present_here") return;
  if (id.startsWith("workspace.open:")) {
    const workspaceId = id.slice("workspace.open:".length);
    void loadWorkspaces(workspacesIO(nativeWindowLabel)).then(result => {
      const workspace = result.file?.workspaces.find(item => item.id === workspaceId);
      if (workspace) void switchWorkspace(workspace);
    });
    return;
  }
  if (id.startsWith("view.wrap.")) {
    return setWrapMode(id.slice("view.wrap.".length) as SoftWrapMode);
  }
  const tableCommand = tableCommandFromId(id);
  if (tableCommand) return runTableCommand(tableCommand);
  if (id.startsWith("view.font.")) {
    return setMenuFont(id.slice("view.font.".length));
  }
  if (id.startsWith("view.explorer_size.")) {
    return setMenuExplorerSize(Number(id.slice("view.explorer_size.".length)));
  }
  if (id.startsWith("view.size.")) {
    return setMenuSize(Number(id.slice("view.size.".length)));
  }
  if (id.startsWith("view.theme.")) {
    return setMenuTheme(id.slice("view.theme.".length));
  }
  switch (id) {
    case "view.present": return void present(false);
    case "view.present_here": return void present(true);
    case "view.focus_mode": return focusMode.toggle();
    case "edit.spell_check": appSettings.change({ editor: { ...appSettings.current.editor, spellCheck: !appSettings.current.editor.spellCheck } }); return;
    case "view.typewriter": appSettings.change({ editor: { ...appSettings.current.editor, typewriterScrolling: !appSettings.current.editor.typewriterScrolling } }); return;
    case "file.add_bookmark": return void bookmarkActions.add();
    case "file.show_bookmarks": return bookmarkActions.show();
    case "go.back": return travelHistory("back");
    case "go.forward": return travelHistory("forward");
    case "file.new":
    case "file.new_tab":
      return newDoc();
    case "file.new_from_template":
      return templateActions.newFromTemplate();
    case "file.quick_note":
      return templateActions.quickNote();
    case "file.daily_note":
      return void openDailyNote();
    case "file.import_web":
      return startImport("web");
    case "file.import_word":
      return startImport("word");
    case "file.import_csv":
      return startImport("csv");
    case "file.new_typed_note":
      return withOrganize((actions) => void actions.newTypedNote());
    case "file.apply_note_type":
      return withOrganize((actions) => void actions.applyNoteType());
    case "file.mark_superseded":
      return void lifecycleBars.markActive();
    case "file.open":
      return void doOpen();
    case "file.open_folder":
      return openFolderDialog();
    case "file.save":
      return void doSave(false);
    case "file.save_as":
      return void doSave(true);
    case "file.switch_workspace":
      return void showSwitcher();
    case "file.save_workspace":
      return saveWorkspace();
    case "file.close_workspace":
      return void workspaceController.close();
    case "file.recover":
      return openRecoveryReview();
    case "pdf.organize_pages":
      if (!activeView().organizePdfPages()) showToast("Open a PDF to organize its pages.");
      return;
    case "file.close": {
      if (activeView().closeGraph()) return;
      const w = activeWindow();
      return w.activeTabId ? void closeTab(w.id, w.activeTabId) : undefined;
    }
    case "export.document.pdf":
      return void documentExport.runFromMenu("doc-pdf");
    case "export.document.docx":
      return void documentExport.runFromMenu("doc-docx");
    case "export.image.png":
      return void documentExport.runFromMenu("img-png");
    case "export.image.svg":
      return void documentExport.runFromMenu("img-svg");
    case "export.combine":
      return void combineNotes();
    case "view.filter_panel":
      settingsScreen.close();
      if (document.body.classList.contains("search-active")) setSearchActive(false);
      if (document.body.classList.contains("review-active")) setReviewActive(false);
      ui = { ...ui, sidebarView: "outline", outlineTab: "filter" };
      showExplorerColumn(); applySidebarView(); outlineView.selectTab("filter"); updateOutline(true);
      return;
    case "view.links_panel": return showLinksPanel();
    case "view.source_control":
      sourceControl.toggle(); return;
    case "review.show":
      settingsScreen.close(); setReviewActive(true); return;
    case "view.project_overview": return showOverview();
    case "review.mark_reviewed": return void reviewBars.mark(getState().activeWindowId, "reviewed");
    case "review.next_note": return void reviewBars.next(getState().activeWindowId);
    case "review.return": return void returnToWork();
    case "review.next_change": return void reviewBars.step(getState().activeWindowId, 1);
    case "review.previous_change": return void reviewBars.step(getState().activeWindowId, -1);
    case "view.outline":
      return void document.getElementById("ab-outline")?.click();
    case "edit.insert_note_link": return insertNoteLink();
    case "edit.insert_citation": return insertCitation();
    case "edit.open_link": {
      const tab = activeMeta();
      if (tab) followEditorLink(tab.id, activeView().editor.getText(tab.id), activeView().editor.getSelection().from);
      return;
    }
    case "edit.toggle_task":
      return void activeView().editor.toggleTasks();
    case "edit.capture_excerpt": return void runCapture("excerpt");
    case "edit.capture_task": return void runCapture("task");
    case "view.companion_note": return void withCapture((c) => c.openNotes());
    case "edit.extract_note":
      return withOrganize((actions) => actions.extractSelection());
    case "edit.show_tasks":
      return withOrganize((actions) => actions.showTasks());
    case "edit.writing_goal": return void openGoals(goalAnchor());
    case "view.live_preview":
      return toggleLivePreview();
    case "edit.paste_plain":
      return void pastePlainText();
    case "view.status_bar":
      return appSettings.change({ showStatusBar: !appSettings.current.showStatusBar });
    case "view.sync_scroll":
      return appSettings.change({ syncScroll: !appSettings.current.syncScroll });
    case "view.toggle_explorer":
      return void document.getElementById("ab-explorer")?.click();
    case "view.toggle_preview":
      return setMode(wid, activeWindow().mode === "split" ? "editor" : "split");
    case "view.reading":
      // A PDF has no source to hide, so the shortcut toggles Edit PDF instead.
      if (activeView().togglePdfEdit()) return;
      return setMode(wid, activeWindow().mode === "preview" ? "split" : "preview");
    case "view.toggle_lines":
      return toggleLineNumbers();
    case "app.settings":
      return settingsScreen.toggle();
    case "view.keymap":
      return settingsScreen.open("shortcuts");
    case "view.zoom_in":
      return activeView().adjustFocusedZoom(0.1);
    case "view.zoom_out":
      return activeView().adjustFocusedZoom(-0.1);
    case "view.zoom_reset":
      return activeView().resetFocusedZoom();
    case "window.fullscreen":
      return void invoke("window_fullscreen_toggle");
    case "window.left_half":
      return void invoke("window_tile", { side: "left" });
    case "window.right_half":
      return void invoke("window_tile", { side: "right" });
    case "default.markdown":
      return void setAsDefault("markdown");
    case "default.pdf":
      return void setAsDefault("pdf");
    case "help.guide":
      return openHelp();
    case "help.online_guide":
      return void openOnlineGuide();
    case "help.check_updates":
      return checkForUpdatesNow();
    case "help.automatic_updates":
      return toggleAutomaticUpdates();
  }
});

function runTableCommand(command: TableCommand): void {
  activeView().editor.runTableCommand(command);
}

/** Edit ▸ Paste as Plain Text: the clipboard text, never turned into a table. */
async function pastePlainText(): Promise<void> {
  const tab = activeMeta();
  if (!tab) return;
  try {
    const text = await readText();
    if (text) activeView().editor.insertText(tab.id, text);
  } catch {
    // An empty or non-text clipboard pastes nothing.
  }
}

// App-level shortcut fallbacks. Menu-scoped commands are handled by the native
// menu's accelerator (which consumes the keystroke first on macOS); these are the
// JS-only / fallback handlers, all keyed off the resolved keymap so rebinding works.
const appKeyActions: Record<string, () => void> = {
  "edit.clear_writing_goals": () => void clearWritingGoals(),
  "file.add_bookmark": () => void bookmarkActions.add(),
  "file.show_bookmarks": () => bookmarkActions.show(),
  "go.back": () => travelHistory("back"),
  "go.forward": () => travelHistory("forward"),
  "palette.open": () => palette.open(),
  "view.source_control": () => sourceControl.toggle(),
  "search.find_in_files": () => toggleSearch(),
  "search.replace_in_folder": () => { setSearchActive(true); searchPanel.focusReplace(); },
  "file.daily_note": () => void openDailyNote(),
  "history.show": showActiveHistory,
  "history.snapshot": snapshotActiveDocument,
  "ai.new_chat": newAIChat,
  "ai.recipes": () => openActionsList(),
  "ai.quick.proofread": () => runQuickActionById("ai.quick.proofread"),
  "ai.quick.rewrite": () => runQuickActionById("ai.quick.rewrite"),
  "ai.quick.summarize": () => runQuickActionById("ai.quick.summarize"),
  "ai.quick.outline": () => runQuickActionById("ai.quick.outline"),
  "file.recover": () => openRecoveryReview(),
  "pdf.organize_pages": () => { if (!activeView().organizePdfPages()) showToast("Open a PDF to organize its pages."); },
  "file.close": () => {
    if (activeView().closeGraph()) return;
    const w = activeWindow();
    if (w.activeTabId) void closeTab(w.id, w.activeTabId);
  },
  "view.zoom_in": () => activeView().adjustFocusedZoom(0.1),
  "view.zoom_out": () => activeView().adjustFocusedZoom(-0.1),
  "view.zoom_reset": () => activeView().resetFocusedZoom(),
};

window.addEventListener("keydown", (e) => {
  if (focusMode.active() && escapeExitsFocus(e, focusOverlayOpen())) { focusMode.exit(); e.preventDefault(); return; }
  const target = e.target as HTMLElement | null;
  if (!target?.closest("input, textarea, select, [contenteditable=true]")) {
    for (const [id, command] of [["pdf.copy_quote", "copy"], ["pdf.annotations", "panel"]] as const) {
      const accel = resolvedAccel(id);
      if (accel && matchAccelerator(e, accel) && activeView().annotationCommand(command)) {
        e.preventDefault(); e.stopImmediatePropagation(); return;
      }
    }
  }
  if (
    e.key.toLowerCase() === "f" &&
    (e.metaKey || e.ctrlKey) &&
    !e.altKey &&
    !e.shiftKey &&
    activeView().openFind()
  ) {
    e.preventDefault();
    e.stopImmediatePropagation();
    return;
  }
  for (const id of Object.keys(appKeyActions)) {
    const accel = resolvedAccel(id);
    if (accel && matchAccelerator(e, accel)) {
      e.preventDefault();
      appKeyActions[id]();
      return;
    }
  }
});

function applyZoom(zoom: number): void {
  document.getElementById("app")?.style.setProperty("--zoom", String(zoom));
}
applyZoom(ui.zoom);

/** The normal open paths that restoreLayout drives, shared by the last-session restore and workspaces. */
function layoutRestoreDeps(layout: WorkspaceLayout): Parameters<typeof restoreLayout>[2] {
  return {
    async exists(path, kind) {
      await invoke(kind === "folder" ? "list_dir" : "file_stat", { path });
      return true;
    },
    async prepare(layout, folder) {
      if (folder) {
        try { await openFolder(folder); } catch { setState({ folder: null, tree: null }); }
      } else if (getState().folder) setState({ folder: null, tree: null });
      await refreshFileList();
      if (layout.panes[1]) {
        setState({ windows: [...getState().windows, { id: "sub", tabs: [], activeTabId: null, mode: layout.panes[1].mode }] });
        addSplitter();
        makeView("sub", false);
        applySettings(appSettings.current);
        syncReviewTracking();
        refreshStatusBar();
        setTableFormatting(appSettings.current.tables.formatOnEdit);
        const main = windowsHost.querySelector<HTMLElement>('.window[data-window-id="main"]')!;
        const sub = windowsHost.querySelector<HTMLElement>('.window[data-window-id="sub"]')!;
        main.style.flex = `${layout.splitRatio} 1 0`;
        sub.style.flex = `${1 - layout.splitRatio} 1 0`;
      }
      layout.panes.forEach((pane, index) => patchWindow(index === 0 ? "main" : "sub", { mode: pane.mode }));
    },
    async open(index, file) {
      const windowId = index === 0 ? "main" : "sub";
      const claim = await invoke<{ path: string; local: boolean; owned: boolean }>("window_claim_document", { path: file.path, redirect: false }).catch(() => null);
      if (!claim?.local || claim.owned) return;
      try {
        if (isPdfFile(file.path)) openPdf(windowId, file.path);
        else {
          const contents = await invoke<string>("read_file", { path: file.path });
          openInWindow(windowId, { path: file.path, name: basename(file.path), text: contents });
        }
      } finally {
        await invoke("window_finish_document", { path: file.path, opened: !!findTabByPath(getState().windows, file.path) }).catch(() => {});
      }
      const found = findTabByPath(getState().windows, file.path);
      if (found) {
        if (windowKind === "simple") {
          const mode = file.mode === "editor" || file.mode === "split" || file.mode === "preview" ? file.mode : layout.panes[index].mode;
          simpleModes.set(found.tab.id, mode);
        }
        readingPositions.remember(found.tab.id, file);
        await views.get(found.windowId)!.restoreReadingPosition();
      }
    },
    async activate(index, path) {
      const found = path ? findTabByPath(getState().windows, path) : null;
      if (found && found.windowId === (index === 0 ? "main" : "sub")) {
        patchWindow(found.windowId, { mode: layout.panes[index].mode });
        activateTab(found.windowId, found.tab.id);
        await views.get(found.windowId)!.restoreReadingPosition();
      }
    },
    focus(index) { setState({ activeWindowId: index === 0 ? "main" : "sub" }); },
  };
}

/** Saves every dirty tab through the normal save flow; false when one is cancelled or cannot be saved here. */
async function saveAllForSwitch(): Promise<boolean> {
  for (const w of getState().windows) {
    for (const tab of w.tabs.filter(t => t.dirty)) {
      if (isPdfFile(tab.path ?? tab.name)) return false; // PDF edits save asynchronously; the user saves them first.
      activateTab(w.id, tab.id);
      if (!(await doSave(false))) return false;
    }
  }
  return !getState().windows.some(w => w.tabs.some(t => t.dirty));
}

async function switchWorkspace(workspace: Workspace): Promise<void> {
  if (windowKind === "simple") return openWorkspaceWindow(workspace);
  if (workspace.id === workspaceController.activeId()) return;
  if (workspace.folder) {
    const folderOwner = await invoke<string | null>("workspace_folder_owner", { folder: workspace.folder }).catch(() => null);
    if (folderOwner && folderOwner !== nativeWindowLabel) return openWorkspaceWindow(workspace);
  }
  const owner = await invoke<string | null>("workspace_owner", { id: workspace.id }).catch(() => null);
  if (owner && owner !== nativeWindowLabel) { await invoke("workspace_focus", { label: owner }).catch(() => {}); return; }
  const dirty = getState().windows.flatMap(w => w.tabs).filter(t => t.dirty);
  if (dirty.length) {
    const choice = await showUnsavedWorkspaceSheet(dirty.map(t => t.name));
    if (choice === "window") return openWorkspaceWindow(workspace);
    if (choice !== "save") return;
    if (!(await saveAllForSwitch())) return;
  }
  await workspaceController.flush().catch(() => {});
  workspaceController.pause(true);
  try {
    if (getState().windows.length > 1) await toggleSub();
    const main = mainWindow();
    if (main.tabs.length) await closeTabs("main", main.tabs.map(t => t.id));
    if (getState().windows.some(w => w.tabs.length)) return; // a close was refused; leave everything open
    const held = await workspaceController.adopt(workspace.id);
    if (held) { await invoke("workspace_focus", { label: held }).catch(() => {}); return; }
    document.querySelector(".workspace-missing-strip")?.remove();
    missingLayout = null;
    const { sidebar } = workspace.layout;
    ui = { ...ui, sidebarView: sidebar.view === "outline" ? "outline" : "explorer", outlineTab: sidebar.outlineTab === "links" || sidebar.outlineTab === "filter" ? sidebar.outlineTab : "outline" };
    setState({ explorerVisible: sidebar.visible, explorerWidth: sidebar.width });
    document.body.classList.toggle("explorer-hidden", !sidebar.visible);
    applySidebarWidth(sidebar.width);
    applySidebarView();
    outlineView.selectTab(ui.outlineTab ?? "outline");
    setAIVisible(workspace.layout.aiVisible);
    const plan = await restoreLayout(workspace.layout, workspace.folder, layoutRestoreDeps(workspace.layout));
    showMissingLayout(workspace.id, workspace.layout, plan);
    requestWindowMeasure();
  } finally {
    workspaceController.pause(false);
    workspaceController.changed();
  }
}

/** Opens the workspace in a new native window, or focuses the window that already has it. */
async function openWorkspaceWindow(workspace: Workspace): Promise<void> {
  await invoke("workspace_open_window", { id: workspace.id }).catch(() => {});
}

/** A window created by workspace_open_window opens the workspace it was made for. */
// The Dock menu lists recent folders; every window sends the shared list when it changes or gains focus.
const syncDockFolders = (folders = loadRecent().folders): void => { void invoke("set_recent_folders", { folders }).catch(() => {}); };
onRecentSaved(items => syncDockFolders(items.folders));
window.addEventListener("focus", () => syncDockFolders());
syncDockFolders();

let workspacesPath = "";
async function showSwitcher(): Promise<void> {
  if (!workspacesPath) workspacesPath = await join(await appConfigDir(), "workspaces.json");
  await showWorkspaceSwitcher({
    io: workspacesIO(nativeWindowLabel),
    recent: loadRecent().folders,
    home: await homeDir().catch(() => null),
    open: workspace => void switchWorkspace(workspace),
    openInNewWindow: workspace => void openWorkspaceWindow(workspace),
    openFolder: folder => void routePaths([folder]).catch(showOpenError),
    // Nothing changes until Save: opening the folder first would auto-save it into this window's current workspace.
    saveFolder: folder => {
      if (windowKind === "simple") { void routePaths([folder]).catch(showOpenError); return; }
      showSaveWorkspaceSheet(folder, async (name, pinned) => {
      await workspaceController.close();
      await openFolder(folder); await refreshFileList();
      await workspaceController.save(name, pinned);
      });
    },
    openFile: () => void doOpenPath(workspacesPath),
    changed: () => void workspaceController.reload().then(refreshPinnedMenu),
  });
}

function applySessionUi(snapshot: UIState): void {
  ui = startingUi(windowKind, snapshot);
  applyZoom(ui.zoom);
  setState({ explorerVisible: ui.explorerVisible, explorerWidth: ui.explorerWidth });
  document.body.classList.toggle("explorer-hidden", !ui.explorerVisible);
  applySidebarWidth(ui.explorerWidth);
  applySidebarView();
}

async function restoreWindows(snapshot: UIState, file: Awaited<ReturnType<typeof loadWorkspaces>>["file"]): Promise<void> {
  const workspace = startupWorkspace(file?.workspaces ?? [], snapshot.activeWorkspaceId ?? null);
  if (workspace) await switchWorkspace(workspace);
  else {
    ui.activeWorkspaceId = null;
    const layout = sessionLayout(snapshot);
    const plan = await restoreLayout(layout, snapshot.folder, layoutRestoreDeps(layout));
    showMissingLayout(null, layout, plan);
  }
}

async function openRoutedDocument(path: string): Promise<boolean> {
  const windowId = getState().activeWindowId;
  const existing = findTabByPath(getState().windows, path);
  const view = views.get(existing?.windowId ?? windowId);
  if (view?.hasPdfOrganizer() && !(await view.requestPdfOrganizerClose())) return false;
  if (existing) {
    activateTab(existing.windowId, existing.tab.id, false, true);
  } else {
    await doOpenPath(path, windowId);
  }
  const opened = Boolean(findTabByPath(getState().windows, path));
  if (opened && currentNativeWindow) {
    await invoke("workspace_focus", { label: nativeWindowLabel }).catch(() => {});
    reportWindow();
  }
  return opened;
}

async function boot(): Promise<void> {
  if (isPrimaryNativeWindow) await invoke("path_grants_seed", { paths: knownPaths() }).catch(() => {});
  await appSettings.load();
  const drain = await connectWindowOpening(listenScoped, openRoutedDocument, error => { void showOpenError(error); })
    .catch(() => async () => {});
  const plan = await planStartup({
    primary: isPrimaryNativeWindow,
    settings: () => appSettings.current,
    launch: seal => invoke<Launch>("window_launch", { seal }),
    takeFolder: () => invoke<string | null>("take_window_folder"),
    takeWorkspace: () => invoke<string | null>("take_window_workspace"),
    takeSession: () => invoke<SessionHandoff | null>("take_window_session"),
    async migrateLegacy() {
      if (legacySession) await migrateWindowSession(legacySession);
      else if (firstCorruptLegacyWarning()) showToast("The previous window layout could not be read. Its original data was kept.");
    },
    readSessions: readWindowSessions,
    readWorkspaces: async () => (await loadWorkspaces(workspacesIO(nativeWindowLabel))).file,
    warn: showToast,
  });
  if (plan.sessionId) windowSession.resume(plan.sessionId);
  windowKind = plan.kind;
  document.body.dataset.windowKind = windowKind;
  if (plan.reload === "repeated") await invoke("workspace_release").catch(() => {});
  await invoke("window_start", { kind: windowKind, session: windowSession.id() }).catch(() => {});
  if (windowKind === "simple") {
    simpleShell = mountSimpleWindow({
      newNote: newDoc, openFile: () => void doOpen(), openFolder: openFolderDialog,
      openRecent: path => void doOpenPath(path),
      closeTab: () => { const pane = activeWindow(); if (pane.activeTabId) void closeTab(pane.id, pane.activeTabId); },
      save: () => void doSave(false), saveAs: () => void doSave(true), find: () => activeView().openFind(),
      wrap: cycleSoftWrap,
      compare: () => { const tab = activeMeta(); if (tab) void transferTab(activeWindow().id, tab.id, "workspace", true); },
      moveToWorkspace: () => { const tab = activeMeta(); if (tab) void transferTab(activeWindow().id, tab.id, "workspace"); },
      tabActions: () => {
        const pane = activeWindow();
        if (pane.activeTabId) showTabContextMenu(pane.id, pane.activeTabId, window.innerWidth - 220, 48);
      },
    });
    refreshWindowTitle();
  }
  const { start, workspaceFile } = plan;
  if (start.kind === "layout") {
    applySessionUi(start.ui);
    await restoreWindows(start.ui, windowKind === "simple" ? null : workspaceFile);
  } else if (start.kind === "workspace") {
    const workspace = startupWorkspace(workspaceFile?.workspaces ?? [], start.id);
    if (workspace) await switchWorkspace(workspace);
    else await invoke("workspace_release").catch(() => {});
  } else if (start.kind === "folder") {
    try {
      if (start.workspace) await switchWorkspace(start.workspace);
      else if (start.ui) {
        applySessionUi(start.ui);
        await restoreWindows(start.ui, workspaceFile);
      } else {
        await openFolder(start.path);
        await refreshFileList();
      }
      const items = loadRecent();
      saveRecent({ ...items, folders: addRecent(items.folders, start.path) });
    } finally { await invoke("finish_window_folder").catch(() => {}); }
  }
  for (const path of plan.files) await openRoutedDocument(path);
  if (plan.otherFolders.length) await routePaths(plan.otherFolders);
  if (plan.errors.length) void showOpenError(plan.errors.join("\n"));
  for (const id of plan.otherWorkspaces) {
    const workspace = startupWorkspace(workspaceFile?.workspaces ?? [], id);
    if (workspace && workspace.id !== workspaceController.activeId()) await openWorkspaceWindow(workspace);
  }

  await listenScoped<string>("bugtext://switch-workspace", async ({ payload: id }) => {
    if (!activity.idle() || workspaceController.activeId() === id) return;
    const workspace = (await loadWorkspaces(workspacesIO(nativeWindowLabel))).file?.workspaces.find(item => item.id === id);
    if (workspace && await confirm(`Switch this window to “${workspace.name}”?`, { title: "Switch Workspace" })) {
      await switchWorkspace(workspace);
    }
  }).catch(() => {});
  await connectTabTransfer(listenScoped, offer =>
    activity.idle() &&
    !(offer.path && findTabByPath(getState().windows, offer.path)) &&
    !views.get(receivingPane(offer.compare))?.hasPdfOrganizer(),
    (offer, doc) => stageTransferredTab(offer.compare, doc)).catch(() => {});
  await listenScoped("bugtext://present-recovery", () => void presentRecovery()).catch(() => {});
  windowSession.ready();
  persistUiState();
  const presentsRecovery = await invoke<boolean>("window_ready", { kind: windowKind, active: appSettings.current.fileOpenTarget === "active" }).catch(() => false);
  reportWindow();
  await drain();
  for (const session of plan.otherSessions) {
    try {
      const label = await invoke<string>("open_session_window", { id: session.id });
      const deadline = performance.now() + 8000;
      while (performance.now() < deadline && !(await invoke<boolean>("transfer_destination_ready", { label }))) {
        await new Promise(resolve => setTimeout(resolve, 60));
      }
    } catch (error) { void showOpenError(error); }
  }
  if (plan.focusAfterRestore) void invoke("workspace_focus", { label: nativeWindowLabel }).catch(() => {});
  renderAll();
  if (isMac && appSettings.current.appIcon !== DEFAULT_APP_ICON && isPrimaryNativeWindow) {
    void invoke("set_dock_icon", { id: appSettings.current.appIcon }).catch(() => {});
  }
  if (isPrimaryNativeWindow) {
    startDailyUpdateChecks(() => appSettings.current.updateMode === "auto", updateSource, (update) => {
      const text = `BugText ${displayVersion(update.version)} is available.`;
      const url = update.releaseUrl;
      showToast(text, 15000, url ? { label: "Download", run: () => void openReleasePage(url) } : undefined);
    });
  }
  if (plan.reload === "repeated") showToast("This window stopped twice in a row, so its documents were left closed. Open them again from your recent files.", 15000);
  else if (plan.reload) showToast("This window stopped working and was reloaded.", 9000);
  if (presentsRecovery || plan.reload) await presentRecovery(plan.reload !== null);
  if (windowKind === "workspace") {
    await refreshPinnedMenu();
    await sourceControl.refreshAvailability();
    await loadAIState();
  } else {
    // Simple windows skip project work, but Settings → AI and selection actions
    // still need the saved AI state; load it once the document is on screen.
    window.setTimeout(() => void loadAIState().catch(() => {}), 1500);
  }
}

async function loadAIState(): Promise<void> {
  await refreshMcpStatus();
  await aiSettings.load();
  await reloadActions();
  applyAIVisibility();
  await rescanClis();
  modelsCache = await loadModelsCache();
}

void initNativeFileDrop().catch((error) => {
  console.warn("Native file drag and drop unavailable:", error);
});
void boot().finally(() => { openingDocuments--; refreshFirstRunHint(); });

window.matchMedia("(prefers-color-scheme: light)").addEventListener("change", () => {
  if (appSettings.current.theme === "system") { applySettings(appSettings.current); renderAll(); }
});
