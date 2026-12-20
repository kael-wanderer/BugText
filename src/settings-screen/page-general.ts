import { mountAppIconPicker } from "./app-icon-picker";
import { button, caption, group, pageHeader, row, segmented, toggle, stepper } from "./controls";
import { fontPicker } from "./fonts";
import { defaultZoneSize } from "./page-editing";
import { DEFAULT_SETTINGS, type Settings } from "../settings";
import { updateButtonLabel, updateStatusText } from "../updater";
import type { ScreenDeps, SettingsPage } from "./screen";

/**
 * Check for updates, answered in the row itself: the button follows the check
 * (Check Now, Checking…, Retry, Download <version>) and the line under the label
 * says what was found. Opening the page checks when the last answer is stale.
 */
function updatesRow(deps: ScreenDeps, version: HTMLElement): HTMLElement {
  const updates = deps.updates;
  const action = button("Check Now", () => {
    const state = updates?.check.state();
    if (state?.kind === "update" && state.releaseUrl) updates?.openRelease(state.releaseUrl);
    else void updates?.check.check();
  });
  const node = row("check-updates", "Check for updates", null, group(version, action));
  const status = document.createElement("p");
  status.className = "st-note";
  status.setAttribute("role", "status");
  node.querySelector(".st-row-text")?.append(status);
  if (!updates) {
    action.disabled = true;
    return node;
  }
  const paint = (): void => {
    const state = updates.check.state();
    action.textContent = updateButtonLabel(state);
    action.disabled = state.kind === "checking";
    action.classList.toggle("primary", state.kind === "update" && Boolean(state.releaseUrl));
    status.textContent = updateStatusText(state) ?? "";
    status.hidden = !status.textContent;
    status.classList.toggle("st-note-error", state.kind === "failed");
  };
  updates.check.onChange(() => {
    if (node.isConnected) paint();
  });
  paint();
  updates.check.checkIfStale();
  return node;
}

export const generalPage: SettingsPage = {
  id: "general",
  render(host, deps) {
    pageHeader(host, "general");
    const settings = deps.getSettings();

    const zone = (key: "interface" | "explorer" | "main" | "sub", patch: Partial<Settings["main"]>): void =>
      deps.onSettingsChange({ ...deps.getSettings(), [key]: { ...deps.getSettings()[key], ...patch } });
    const sizeRow = (
      key: "interface" | "explorer" | "main" | "sub",
      id: string,
      label: string,
      note: string,
    ): HTMLElement =>
      row(id, label, note, stepper({
        ariaLabel: label.replace("Font Size", "font size"), value: settings[key].size, min: 10, max: 28, unit: "px",
        resetTo: key === "interface" ? DEFAULT_SETTINGS.interface.size : defaultZoneSize(key),
        onChange: (size) => zone(key, { size }),
      }));
    // One matrix for the four text surfaces: family and size side by side. Each cell
    // keeps its own setting id, so search, focus restore and reveal still find it.
    const fontMatrix = (): HTMLElement => {
      const matrix = document.createElement("div");
      matrix.className = "st-font-matrix";
      matrix.setAttribute("role", "group");
      matrix.setAttribute("aria-label", "Fonts");
      const head = document.createElement("div");
      head.className = "st-font-line st-font-head";
      head.setAttribute("aria-hidden", "true");
      for (const text of ["Part", "Font", "Size"]) {
        const cell = document.createElement("span");
        cell.textContent = text;
        head.append(cell);
      }
      matrix.append(head);
      const surfaces = [
        ["interface", "App", "Settings, toolbars, tabs, status bar, search, menus and the AI panel.", "interface-font", "App Font", "interface-size", "App Font Size"],
        ["explorer", "File Explorer", "Sidebar file and folder labels.", "explorer-font", "File Explorer Font", "explorer-size", "File Explorer Font Size"],
        ["main", "Editor", "Main editor and its reading view.", "main-font", "Editor Font", "main-text-size", "Editor Font Size"],
        ["sub", "Sub Editor", "Second panel editor and reading view when split is open.", "sub-font", "Sub Editor Font", "sub-text-size", "Sub Editor Font Size"],
      ] as const;
      for (const [key, part, note, fontId, fontLabel, sizeId, sizeLabel] of surfaces) {
        const line = document.createElement("div");
        line.className = "st-font-line";
        const name = document.createElement("div");
        name.className = "st-row-text";
        const strong = document.createElement("strong");
        strong.className = "st-row-label";
        strong.textContent = part;
        const small = document.createElement("p");
        small.className = "st-note";
        small.textContent = note;
        name.append(strong, small);
        const font = document.createElement("div");
        font.className = "st-font-cell";
        font.dataset.setting = fontId;
        font.append(fontPicker(fontLabel, settings[key].font, (value) => zone(key, { font: value })));
        const size = sizeRow(key, sizeId, sizeLabel, note);
        size.className = "st-font-cell";
        size.querySelector(".st-row-text")?.remove();
        line.append(name, font, size);
        matrix.append(line);
      }
      return matrix;
    };
    const scope = document.createElement("p");
    scope.className = "st-note st-scope";
    scope.textContent = "PDF pages use zoom. App Font Size changes PDF toolbars and panels, not the page contents.";

    const opening = document.createElement("fieldset");
    opening.setAttribute("aria-label", "Open files");
    for (const [value, text] of [
      ["separate", "Separate files and workspaces"],
      ["active", "Open files in the active window"],
    ] as const) {
      const label = document.createElement("label");
      const radio = document.createElement("input");
      radio.type = "radio";
      radio.name = "file-open-target";
      radio.checked = settings.fileOpenTarget === value;
      radio.addEventListener("change", () => {
        if (radio.checked) deps.onSettingsChange({ ...deps.getSettings(), fileOpenTarget: value });
      });
      label.append(radio, text);
      opening.append(label);
    }
    const reopen = toggle("Reopen other workspace windows", settings.reopenWorkspaceWindows,
      checked => deps.onSettingsChange({ ...deps.getSettings(), reopenWorkspaceWindows: checked }));
    reopen.disabled = !settings.restoreSession;

    host.append(
      caption("Typography"),
      scope,
      fontMatrix(),
      row(
        "explorer-hidden",
        "Show Hidden Files",
        "Names starting with a dot, such as .github or .env, in the File Explorer.",
        toggle("Show Hidden Files", settings.showHiddenFiles, (checked) =>
          deps.onSettingsChange({ ...deps.getSettings(), showHiddenFiles: checked }),
        ),
      ),
      caption("Performance"),
      row("large-folders", "Large folders", "In folders with 2,000 or more notes, check the folder every 10 seconds instead of 3. Open files are still checked every 3 seconds.", segmented("Large folders", [{ value: "auto", label: "Automatic" }, { value: "off", label: "Off" }], settings.performance.largeFolders, value => deps.onSettingsChange({ ...deps.getSettings(), performance: { largeFolders: value } }))),
      row("review-track", "Review queue", "List notes that an AI tool or another app changed, until you mark them reviewed. BugText keeps a copy of each reviewed version in its settings folder.",
        toggle("Review queue", settings.review.track, checked => deps.onSettingsChange({ ...deps.getSettings(), review: { track: checked } }))),
      caption("Windows and startup"),
      row("file-open-target", "Open files", null, opening),
      row("restore-simple-windows", "Restore Simple windows", "Reopen loose documents at startup.",
        toggle("Restore Simple windows", settings.restoreSimpleWindows,
          checked => deps.onSettingsChange({ ...deps.getSettings(), restoreSimpleWindows: checked }))),
      row(
        "restore-session",
        "Restore last workspace",
        "Reopen the folder, tabs and split from last time.",
        toggle("Restore last workspace", settings.restoreSession, (checked) =>
          deps.onSettingsChange({ ...deps.getSettings(), restoreSession: checked }),
        ),
      ),
      row("reopen-workspace-windows", "Reopen other workspace windows", "Opening a file or folder skips automatic restore. Unsaved drafts remain available.", reopen),
      row("manage-workspaces", "Manage workspaces", null, button("Manage workspaces…", () => deps.onManageWorkspaces?.())),
      caption("Updates"),
      row(
        "update-mode",
        "Update checks",
        "Automatic checks run at most once a day and announce a new version once.",
        segmented(
          "Update checks",
          [
            { value: "manual", label: "Manual" },
            { value: "auto", label: "Automatic" },
          ],
          settings.updateMode,
          (value) => deps.onSettingsChange({ ...deps.getSettings(), updateMode: value }),
        ),
      ),
    );

    const version = document.createElement("span");
    version.className = "st-unit";
    version.textContent = "";
    void deps
      .getAppVersion()
      .then((v) => {
        version.textContent = `Version ${v}`;
      })
      .catch(() => {});
    host.append(updatesRow(deps, version));
    host.append(
      caption("Settings files"),
      row(
        "settings-files",
        "Edit as JSON",
        "Opens the file as a tab and leaves settings.",
        group(
          button("Open settings.json", () => deps.onOpenSettingsFile()),
          button("Open agent.json", () => deps.onOpenAISettingsFile()),
        ),
      ),
    );

    const slot = document.createElement("div");
    slot.dataset.slot = "app-icon";
    host.append(slot);
    mountAppIconPicker(slot, deps);
  },
};
