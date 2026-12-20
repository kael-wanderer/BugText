import { parsePresets, type ExportSettings } from "./export/presets";
import { validImageFolder } from "./image-insert";
import { DATE_FORMATS, type DateFormat } from "./templates/placeholders";
import { THEME_CATALOG, isLightTheme, type ConcreteThemeName, type DarkThemeName, type LightThemeName } from "./theme-catalog";

export type ThemeName = "system" | ConcreteThemeName;

export type ImageSettings = {
  /** Folder for pasted/dropped images, relative to the note. */
  folder: string;
  pasteName: "note" | "image";
  dropMode: "copy" | "open";
};

export type TableSettings = {
  /** Tab, Enter and table commands line up the pipes. */
  formatOnEdit: boolean;
  /** Spreadsheet cells on the clipboard paste as a Markdown table. */
  pasteAsTable: boolean;
};

export type TemplateSettings = {
  /** Folder holding the templates; empty means `<app config dir>/templates`. */
  folder: string;
  /** Folder for new notes whose template names none, relative to the open folder. */
  defaultFolder: string;
  dateFormat: DateFormat;
  quickTarget: "daily" | "inbox";
  /** Quick Note inbox, relative to the open folder. */
  inboxFile: string;
  /** Template name preselected in the picker. */
  lastUsed: string;
  /** Global shortcut that opens Quick Note over other apps while BugText runs. */
  anywhere: boolean;
  anywhereShortcut: string;
  /** Folder for Quick Note from another app; empty means the BugText window used last. */
  anywhereFolder: string;
};

export type ZoneSettings = {
  font: string;
  size: number;
};

export const APP_ICON_IDS = [
  "bt-lettermark",
  "page-bug",
  "cursor-ladybug",
  "hash-beetle",
  "line-bug",
  "markdown-bug",
  "b-wings",
  "nib-bug",
  "firefly-cursor",
  "pixel-bug",
] as const;
export type AppIconId = (typeof APP_ICON_IDS)[number];
export const DEFAULT_APP_ICON: AppIconId = "bt-lettermark";

/** Where an excerpt or a task is saved (capture while reading). */
export type CaptureTarget = { kind: "companion" } | { kind: "daily" } | { kind: "note"; relative: string };
export type CaptureTargets = { excerpt: CaptureTarget; task: CaptureTarget };
/** Folders whose remembered capture targets are kept; the oldest is dropped first. */
export const CAPTURE_FOLDER_LIMIT = 50;

export type Settings = {
  export: ExportSettings;
  git: { showSourceControl: boolean };
  mcp: { enabled: boolean };
  theme: ThemeName;
  darkTheme: DarkThemeName;
  lightTheme: LightThemeName;
  sidebarLook: "default" | "match" | "tinted";
  interface: ZoneSettings;
  fileOpenTarget: "separate" | "active";
  restoreSimpleWindows: boolean;
  restoreSession: boolean;
  reopenWorkspaceWindows: boolean;
  updateMode: "manual" | "auto";
  softWrapMode: "off" | "window" | "guide";
  wrapColumn: number;
  explorer: ZoneSettings;
  /** Dot-named files and folders in the Explorer tree; presentation only. */
  showHiddenFiles: boolean;
  syncScroll: boolean;
  showStatusBar: boolean;
  writingGoals: { readingTime: boolean };
  presentation: { notesSize: number; presenterWindow: { x: number; y: number; width: number; height: number } | null };
  main: ZoneSettings;
  sub: ZoneSettings;
  keymap: Record<string, string>;
  workspaceContext: boolean;
  workspaceContextK: number;
  appIcon: AppIconId;
  images: ImageSettings;
  links: { complete: boolean; onRename: "ask" | "never"; hoverPreview: boolean };
  tables: TableSettings;
  templates: TemplateSettings;
  performance: { largeFolders: "auto" | "off" };
  review: { track: boolean };
  /** Checking a task adds " ✅ <date>" (spec 4.3). */
  tasks: { stampCompletion: boolean };
  capture: { targets: Record<string, CaptureTargets> };
  onboarding: { hintDismissed: boolean };
  focus: { width: "narrow" | "standard" | "wide" };
  editor: { typewriterScrolling: boolean; spellCheck: boolean; livePreview: boolean };
};

export const THEME_OPTIONS: ReadonlyArray<{ id: ThemeName; label: string }> = [
  { id: "system", label: "System" }, ...THEME_CATALOG,
];
const THEMES = THEME_OPTIONS.map((theme) => theme.id);

export const FOCUS_WIDTHS = { narrow: 560, standard: 680, wide: 880 } as const;

export const DEFAULT_SETTINGS: Settings = {
  export: parsePresets(undefined),
  git: { showSourceControl: true },
  mcp: { enabled: false },
  theme: "dark",
  darkTheme: "dark",
  lightTheme: "light",
  sidebarLook: "default",
  interface: { font: "", size: 14 },
  fileOpenTarget: "separate",
  restoreSimpleWindows: false,
  restoreSession: true,
  reopenWorkspaceWindows: true,
  updateMode: "manual",
  softWrapMode: "window",
  wrapColumn: 80,
  explorer: { font: "", size: 13 },
  showHiddenFiles: true,
  syncScroll: false,
  showStatusBar: true,
  writingGoals: { readingTime: false },
  presentation: { notesSize: 20, presenterWindow: null },
  main: { font: "", size: 15 },
  sub: { font: "", size: 15 },
  keymap: {},
  workspaceContext: true,
  workspaceContextK: 5,
  appIcon: DEFAULT_APP_ICON,
  images: { folder: "assets", pasteName: "note", dropMode: "copy" },
  links: { complete: true, onRename: "ask", hoverPreview: true },
  tables: { formatOnEdit: true, pasteAsTable: true },
  performance: { largeFolders: "auto" },
  review: { track: true },
  tasks: { stampCompletion: true },
  capture: { targets: {} },
  onboarding: { hintDismissed: true },
  focus: { width: "standard" },
  editor: { typewriterScrolling: false, spellCheck: true, livePreview: false },
  templates: { folder: "", defaultFolder: "", dateFormat: "YYYY-MM-DD", quickTarget: "daily", inboxFile: "Inbox.md", lastUsed: "", anywhere: false, anywhereShortcut: "Ctrl+Alt+CmdOrCtrl+N", anywhereFolder: "" },
};

export const FRESH_SETTINGS_JSON = JSON.stringify({ ...DEFAULT_SETTINGS, onboarding: { hintDismissed: false } }, null, 2);

export function normalizeThemeName(value: unknown): ThemeName | null {
  if (typeof value !== "string") return null;
  const labelMatch = THEME_OPTIONS.find((option) => option.label.toLowerCase() === value.trim().toLowerCase());
  if (labelMatch) return labelMatch.id;
  const normalized = value
    .trim()
    .toLowerCase()
    .replace(/[_\s]+/g, "-");
  return THEMES.includes(normalized as ThemeName)
    ? (normalized as ThemeName)
    : null;
}

function clampSize(value: unknown, fallback: number): number {
  const size = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(size)) return fallback;
  return Math.min(28, Math.max(10, Math.round(size)));
}

function clampWrapColumn(value: unknown): number {
  const col = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(col)) return 80;
  return Math.min(200, Math.max(20, Math.round(col)));
}

function parseZone(raw: unknown, fallback: ZoneSettings): ZoneSettings {
  const value = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  return {
    font: typeof value.font === "string" ? value.font : fallback.font,
    size: clampSize(value.size, fallback.size),
  };
}

function defaults(): Settings {
  return {
    ...DEFAULT_SETTINGS,
    softWrapMode: "window",
    wrapColumn: 80,
    explorer: { ...DEFAULT_SETTINGS.explorer },
    main: { ...DEFAULT_SETTINGS.main },
    sub: { ...DEFAULT_SETTINGS.sub },
    keymap: {},
    workspaceContext: DEFAULT_SETTINGS.workspaceContext,
    workspaceContextK: DEFAULT_SETTINGS.workspaceContextK,
    images: { ...DEFAULT_SETTINGS.images },
    links: { ...DEFAULT_SETTINGS.links },
    tables: { ...DEFAULT_SETTINGS.tables },
    templates: { ...DEFAULT_SETTINGS.templates },
    performance: { ...DEFAULT_SETTINGS.performance },
    review: { ...DEFAULT_SETTINGS.review },
    tasks: { ...DEFAULT_SETTINGS.tasks },
    capture: { targets: {} },
    onboarding: { ...DEFAULT_SETTINGS.onboarding },
    focus: { ...DEFAULT_SETTINGS.focus },
    editor: { ...DEFAULT_SETTINGS.editor },
    export: parsePresets(undefined),
    git: { ...DEFAULT_SETTINGS.git },
  };
}

function parseImages(raw: unknown): ImageSettings {
  const value = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const fallback = DEFAULT_SETTINGS.images;
  return {
    folder: typeof value.folder === "string" && validImageFolder(value.folder) ? value.folder : fallback.folder,
    pasteName: value.pasteName === "image" ? "image" : fallback.pasteName,
    dropMode: value.dropMode === "open" ? "open" : fallback.dropMode,
  };
}

function parseTables(raw: unknown): TableSettings {
  const value = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  return {
    formatOnEdit: value.formatOnEdit !== false,
    pasteAsTable: value.pasteAsTable !== false,
  };
}

function parseTemplates(raw: unknown): TemplateSettings {
  const value = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const fallback = DEFAULT_SETTINGS.templates;
  const text = (field: unknown, def: string): string => (typeof field === "string" ? field.trim() : def);
  return {
    folder: text(value.folder, fallback.folder),
    defaultFolder: text(value.defaultFolder, fallback.defaultFolder),
    dateFormat: (DATE_FORMATS as readonly unknown[]).includes(value.dateFormat) ? (value.dateFormat as DateFormat) : fallback.dateFormat,
    quickTarget: value.quickTarget === "inbox" ? "inbox" : fallback.quickTarget,
    inboxFile: text(value.inboxFile, fallback.inboxFile) || fallback.inboxFile,
    lastUsed: text(value.lastUsed, fallback.lastUsed),
    anywhere: value.anywhere === true,
    anywhereShortcut: text(value.anywhereShortcut, fallback.anywhereShortcut) || fallback.anywhereShortcut,
    anywhereFolder: text(value.anywhereFolder, fallback.anywhereFolder),
  };
}

function parseCaptureTarget(raw: unknown, fallback: CaptureTarget): CaptureTarget {
  const value = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  if (value.kind === "companion" || value.kind === "daily") return { kind: value.kind };
  if (value.kind === "note" && typeof value.relative === "string" && value.relative.trim()) return { kind: "note", relative: value.relative.trim() };
  return fallback;
}

function parseCapture(raw: unknown): { targets: Record<string, CaptureTargets> } {
  const targets: Record<string, CaptureTargets> = {};
  const value = (raw && typeof raw === "object" ? raw : {}) as { targets?: unknown };
  const entries = Object.entries(value.targets && typeof value.targets === "object" ? value.targets as Record<string, unknown> : {})
    .filter(([folder, entry]) => folder && entry && typeof entry === "object")
    .slice(-CAPTURE_FOLDER_LIMIT);
  for (const [folder, entry] of entries) {
    const e = entry as Record<string, unknown>;
    targets[folder] = { excerpt: parseCaptureTarget(e.excerpt, { kind: "companion" }), task: parseCaptureTarget(e.task, { kind: "daily" }) };
  }
  return { targets };
}

function parseKeymap(raw: unknown): Record<string, string> {
  if (!raw || typeof raw !== "object") return {};
  const out: Record<string, string> = {};
  for (const [id, value] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof value === "string") out[id] = value;
  }
  return out;
}

export function tryParseSettings(raw: string): Settings | null {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
  } catch {
    return null;
  }
  return parseSettings(raw);
}

function parsePresentation(raw: unknown): Settings["presentation"] {
  const value = raw && typeof raw === "object" ? raw as Record<string, unknown> : {};
  const notesSize = typeof value.notesSize === "number" && Number.isFinite(value.notesSize) ? Math.max(14, Math.min(32, value.notesSize)) : 20;
  const rect = value.presenterWindow && typeof value.presenterWindow === "object" ? value.presenterWindow as Record<string, unknown> : null;
  const valid = rect && [rect.x, rect.y, rect.width, rect.height].every(n => typeof n === "number" && Number.isFinite(n)) && (rect.width as number) > 0 && (rect.height as number) > 0;
  return { notesSize, presenterWindow: valid ? { x: rect.x as number, y: rect.y as number, width: rect.width as number, height: rect.height as number } : null };
}

export function parseSettings(raw: string): Settings {
  let data: Record<string, unknown>;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return defaults();
    data = parsed as Record<string, unknown>;
  } catch {
    return defaults();
  }

  const theme = normalizeThemeName(data.theme) ?? DEFAULT_SETTINGS.theme;
  const updateMode =
    data.updateMode === "manual" || data.updateMode === "auto"
      ? data.updateMode
      : data.autoUpdate === true
        ? "auto"
        : "manual";

  let softWrapMode: "off" | "window" | "guide" = DEFAULT_SETTINGS.softWrapMode;
  if (data.softWrapMode === "off" || data.softWrapMode === "window" || data.softWrapMode === "guide") {
    softWrapMode = data.softWrapMode;
  } else if (typeof data.softWrap === "boolean") {
    // migrate legacy softWrap boolean
    softWrapMode = data.softWrap ? "window" : "off";
  }

  const wrapColumn = clampWrapColumn(data.wrapColumn);
  const rawWorkspaceContextK = Number(data.workspaceContextK);
  const workspaceContextK =
    Number.isFinite(rawWorkspaceContextK) && rawWorkspaceContextK > 0
      ? Math.floor(rawWorkspaceContextK)
      : DEFAULT_SETTINGS.workspaceContextK;

  return {
    export: parsePresets(data.export),
    git: { showSourceControl: (data.git as { showSourceControl?: unknown } | undefined)?.showSourceControl !== false },
    mcp: { enabled: (data.mcp as { enabled?: unknown } | undefined)?.enabled === true },
    theme,
    darkTheme: (() => {
      const name = normalizeThemeName(data.darkTheme);
      return name && name !== "system" && !isLightTheme(name) ? name
        : theme !== "system" && !isLightTheme(theme) ? theme : "dark";
    })(),
    lightTheme: (() => {
      const name = normalizeThemeName(data.lightTheme);
      return name && isLightTheme(name) ? name : isLightTheme(theme) ? theme : "light";
    })(),
    sidebarLook: data.sidebarLook === "match" || data.sidebarLook === "tinted" ? data.sidebarLook : "default",
    interface: parseZone(data.interface, DEFAULT_SETTINGS.interface),
    fileOpenTarget: data.fileOpenTarget === "active" ? "active" : "separate",
    restoreSimpleWindows: data.restoreSimpleWindows === true,
    restoreSession:
      typeof data.restoreSession === "boolean"
        ? data.restoreSession
        : DEFAULT_SETTINGS.restoreSession,
    reopenWorkspaceWindows: typeof data.reopenWorkspaceWindows === "boolean" ? data.reopenWorkspaceWindows : DEFAULT_SETTINGS.reopenWorkspaceWindows,
    updateMode,
    softWrapMode,
    wrapColumn,
    syncScroll: data.syncScroll === true,
    showStatusBar: data.showStatusBar !== false,
    presentation: parsePresentation(data.presentation),
    writingGoals: { readingTime: (data.writingGoals as { readingTime?: unknown } | undefined)?.readingTime === true },
    explorer: parseZone(data.explorer, DEFAULT_SETTINGS.explorer),
    // Missing means an older file: keep showing everything, as before the setting.
    showHiddenFiles:
      typeof data.showHiddenFiles === "boolean"
        ? data.showHiddenFiles
        : DEFAULT_SETTINGS.showHiddenFiles,
    main: parseZone(data.main, DEFAULT_SETTINGS.main),
    sub: parseZone(data.sub, DEFAULT_SETTINGS.sub),
    keymap: parseKeymap(data.keymap),
    workspaceContext:
      typeof data.workspaceContext === "boolean"
        ? data.workspaceContext
        : DEFAULT_SETTINGS.workspaceContext,
    workspaceContextK,
    appIcon: (APP_ICON_IDS as readonly unknown[]).includes(data.appIcon)
      ? (data.appIcon as AppIconId)
      : DEFAULT_APP_ICON,
    images: parseImages(data.images),
    links: parseLinks(data.links),
    tables: parseTables(data.tables),
    templates: parseTemplates(data.templates),
    performance: { largeFolders: (data.performance as { largeFolders?: unknown } | undefined)?.largeFolders === "off" ? "off" : "auto" },
    review: { track: (data.review as { track?: unknown } | undefined)?.track !== false },
    tasks: { stampCompletion: (data.tasks as { stampCompletion?: unknown } | undefined)?.stampCompletion !== false },
    capture: parseCapture(data.capture),
    onboarding: { hintDismissed: (data.onboarding as { hintDismissed?: unknown } | undefined)?.hintDismissed !== false },
    focus: { width: (data.focus as { width?: unknown } | undefined)?.width === "narrow" ? "narrow" : (data.focus as { width?: unknown } | undefined)?.width === "wide" ? "wide" : "standard" },
    editor: { typewriterScrolling: (data.editor as { typewriterScrolling?: unknown } | undefined)?.typewriterScrolling === true, spellCheck: (data.editor as { spellCheck?: unknown } | undefined)?.spellCheck !== false, livePreview: (data.editor as { livePreview?: unknown } | undefined)?.livePreview === true },
  };
}

export function applySettings(settings: Settings): void {
  const root = document.documentElement;
  const theme =
    settings.theme === "system"
      ? window.matchMedia("(prefers-color-scheme: light)").matches
        ? settings.lightTheme
        : settings.darkTheme
      : settings.theme;
  root.dataset.theme = theme;
  root.dataset.sidebarLook = settings.sidebarLook;
  root.dataset.showHidden = String(settings.showHiddenFiles);
  root.style.setProperty("--ui-size", `${settings.interface.size}px`);
  root.style.setProperty("--font-ui", settings.interface.font || '-apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif');
  root.style.setProperty(
    "--explorer-font",
    settings.explorer.font || "var(--font-ui)",
  );
  root.style.setProperty("--explorer-size", `${settings.explorer.size}px`);

  for (const id of ["main", "sub"] as const) {
    const element = document.querySelector<HTMLElement>(
      `.window[data-window-id="${id}"]`,
    );
    if (!element) continue;
    element.style.setProperty("--win-font", settings[id].font || "var(--font-mono)");
    element.style.setProperty("--win-size", `${settings[id].size}px`);
  }
}

function parseLinks(value: unknown): Settings["links"] {
  const data = value && typeof value === "object" ? value as Record<string, unknown> : {};
  return { complete: typeof data.complete === "boolean" ? data.complete : true, onRename: data.onRename === "never" ? "never" : "ask", hoverPreview: data.hoverPreview !== false };
}
