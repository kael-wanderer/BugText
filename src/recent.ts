export type RecentItems = {
  files: string[];
  folders: string[];
};

export function addRecent(list: string[], path: string, limit = 12): string[] {
  return [path, ...list.filter((item) => item !== path)].slice(0, limit);
}

const DEFAULT_RECENT_KEY = "bugtext.recent";
const LEGACY_RECENT_KEY = "bugtext.recent";

export function loadRecent(key = DEFAULT_RECENT_KEY): RecentItems {
  try {
    const raw =
      localStorage.getItem(key) ??
      (key === DEFAULT_RECENT_KEY ? localStorage.getItem(LEGACY_RECENT_KEY) : null);
    const value = JSON.parse(raw ?? "{}");
    return {
      files: Array.isArray(value.files) ? value.files : [],
      folders: Array.isArray(value.folders) ? value.folders : [],
    };
  } catch {
    return { files: [], folders: [] };
  }
}

let onSaved: ((items: RecentItems) => void) | null = null;

/** Called after every save of the default list (the Dock menu mirrors recent folders). */
export function onRecentSaved(listener: (items: RecentItems) => void): void {
  onSaved = listener;
}

export function saveRecent(items: RecentItems, key = DEFAULT_RECENT_KEY): void {
  const previous = key === DEFAULT_RECENT_KEY ? loadRecent().files : [];
  localStorage.setItem(key, JSON.stringify(items));
  if (key === DEFAULT_RECENT_KEY) {
    for (const path of previous) if (!items.files.includes(path)) localStorage.removeItem(locationPrefix + path);
    onSaved?.(items);
  }
}

type Location = import("./workspaces/layout").FilePosition & { mode?: import("./state").ViewMode };
const locationPrefix = "bugtext.recent-location.";

export function recentLocation(path: string): Location | undefined {
  try {
    if (!loadRecent().files.includes(path)) return undefined;
    const value: Location | null = JSON.parse(localStorage.getItem(locationPrefix + path) ?? "null");
    if (!value || typeof value !== "object") return undefined;
    return {
      ...(Number.isSafeInteger(value.cursor) && value.cursor! >= 0 ? { cursor: value.cursor } : {}),
      ...(Number.isSafeInteger(value.topLine) && value.topLine! >= 1 ? { topLine: value.topLine } : {}),
      ...(Number.isSafeInteger(value.page) && value.page! >= 1 ? { page: value.page } : {}),
      ...(value.mode === "preview" || value.mode === "split" || value.mode === "editor" ? { mode: value.mode } : {}),
    };
  } catch { return undefined; }
}

export function rememberRecentLocation(path: string, location: Location): void {
  try {
    if (loadRecent().files.includes(path)) localStorage.setItem(locationPrefix + path, JSON.stringify(location));
  } catch { /* History is optional. */ }
}
