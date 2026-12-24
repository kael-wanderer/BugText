/** `settings.json`: loading it, the settings in use, and what the window refreshes when they change. */
import { invoke } from "@tauri-apps/api/core";
import { writeSettingsFile } from "./files";
import { getSettingsFile } from "./filesys";
import { runSerialized } from "./save-binding";
import { applySettings, FRESH_SETTINGS_JSON, parseSettings, tryParseSettings, type Settings } from "./settings";
import { refreshOnCitationStyleChange } from "./settings-screen/citation-refresh";
import { setTableFormatting } from "./table-keys";

type SettingsStoreDeps = {
  /** The session saved by a version without window kinds was a Simple one. */
  simpleBefore: boolean;
  /** Cheap parts that show settings: soft wrap, status bar, View menu, review tracking, first-run hint. */
  view(): void;
  /** Menu shortcuts and the search key hints. */
  keymap(): void;
  /** The MCP server switch and the Quick Note global shortcut. */
  native(): void;
  measure(): void;
  /** Draws every pane again. */
  redraw(): void;
  hoverPreview(on: boolean): void;
  previewLinks(): void;
  citations(): void;
  sourceControl(): void;
  dockIcon(id: Settings["appIcon"]): void;
  refreshScreen(): void;
  /** `settings.json` was written; other windows need to read it again. */
  saved(): void;
};

export function createSettingsStore(deps: SettingsStoreDeps) {
  let path = "";
  let current: Settings = parseSettings("{}");

  /** Until the file has its own choice, a former Simple session keeps the one it had. */
  function withSimpleRestore(raw: string, parsed: Settings): Settings {
    if (!deps.simpleBefore) return parsed;
    if (!tryParseSettings(raw) || Object.prototype.hasOwnProperty.call(JSON.parse(raw), "restoreSimpleWindows")) return parsed;
    return { ...parsed, restoreSimpleWindows: parsed.restoreSession };
  }

  function sendOpenPreference(): void {
    void invoke("window_open_preference", { active: current.fileOpenTarget === "active" }).catch(() => {});
  }

  function applyAll(): void {
    applySettings(current);
    setTableFormatting(current.tables.formatOnEdit);
    deps.native();
    deps.keymap();
    deps.view();
  }

  const themeChanged = (previous: Settings): boolean =>
    current.theme !== previous.theme || current.darkTheme !== previous.darkTheme || current.lightTheme !== previous.lightTheme;

  /** Uses new settings from the settings screen, another window or an editor tab. */
  function use(next: Settings): void {
    const previous = current;
    current = next;
    sendOpenPreference();
    if (current.git.showSourceControl !== previous.git.showSourceControl) deps.sourceControl();
    if (current.links.hoverPreview !== previous.links.hoverPreview) {
      deps.hoverPreview(current.links.hoverPreview);
      deps.previewLinks();
      deps.redraw();
    }
    applyAll();
    deps.measure();
    if (themeChanged(previous)) deps.redraw();
    refreshOnCitationStyleChange(previous, current, deps.citations);
  }

  async function write(next: Settings): Promise<void> {
    if (!path) throw new Error("Settings unavailable");
    await runSerialized("settings-write", async () => {
      const { contents } = await getSettingsFile(FRESH_SETTINGS_JSON);
      const previous = JSON.parse(contents);
      if (!previous || typeof previous !== "object" || Array.isArray(previous)) throw new Error("Settings must be a JSON object.");
      await writeSettingsFile("settings", JSON.stringify({ ...previous, ...next }, null, 2));
    });
    deps.native();
    deps.saved();
  }

  return {
    get current() { return current; },
    /** Empty until `settings.json` was read. */
    get path() { return path; },
    write,
    /** Replaces the settings without applying or writing them. */
    set(next: Settings): void { current = next; },

    async load(): Promise<void> {
      try {
        const file = await getSettingsFile(FRESH_SETTINGS_JSON);
        path = file.path;
        current = withSimpleRestore(file.contents, parseSettings(file.contents));
      } catch {
        current = parseSettings("{}");
      }
      sendOpenPreference();
      deps.hoverPreview(current.links.hoverPreview);
      applyAll();
    },

    /** Reads the file again after another window changed it. Never writes. */
    async reread(): Promise<void> {
      const raw = await getSettingsFile(FRESH_SETTINGS_JSON).catch(() => null);
      const next = raw && tryParseSettings(raw.contents);
      if (!next) return;
      use(withSimpleRestore(raw.contents, next));
      deps.refreshScreen();
    },

    /** A change made on the settings screen, which already shows it. */
    save(next: Settings): void {
      use(next);
      void write(next).catch(() => {});
    },

    /** A change made from a menu, the palette or a toolbar. */
    change(patch: Partial<Settings>): void {
      const previous = current;
      current = { ...current, ...patch };
      applySettings(current);
      setTableFormatting(current.tables.formatOnEdit);
      deps.view();
      deps.measure();
      if (themeChanged(previous)) deps.redraw();
      void write(current).catch(() => {});
      deps.refreshScreen();
    },

    /** `settings.json` was edited and saved in a tab. */
    useText(text: string): void {
      const previous = current;
      const next = tryParseSettings(text);
      use(next ? withSimpleRestore(text, next) : current);
      if (current.appIcon !== previous.appIcon) deps.dockIcon(current.appIcon);
      deps.saved();
    },
  };
}
