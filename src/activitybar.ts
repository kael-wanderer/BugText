import { getState, setState } from "./store";
import { glyphs } from "./glyphs";

/** Icon plus a visible label; the label stays in the DOM so the narrow layout can hide it. */
function labelButton(button: HTMLElement, icon: string, label: string, kbd?: string): void {
  button.innerHTML = icon;
  const text = document.createElement("span");
  text.className = "ab-label";
  text.textContent = label;
  button.append(text);
  if (kbd !== undefined) {
    const hint = document.createElement("kbd");
    hint.className = "ab-kbd";
    hint.textContent = kbd;
    button.append(hint);
  }
}

/** Shows the current palette binding next to every Search entry point, and Find in Folder's. */
export function setSearchKeyHint(hint: string, findHint = ""): void {
  for (const node of document.querySelectorAll<HTMLElement>("#ab-search .ab-kbd, #goto-file kbd")) {
    node.textContent = hint;
    node.hidden = !hint;
  }
  const find = document.querySelector<HTMLElement>("#ab-find .ab-kbd");
  if (find) { find.textContent = findHint; find.hidden = !findHint; }
}

export function initActivityBar(
  onLayoutChange: () => void = () => {},
  onSearch: () => void = () => {},
  onSettings: () => void = () => {},
  onAI: () => void = () => {},
  onExport: (x: number, y: number) => void = () => {},
  onGit: () => void = () => {},
  onReview: () => void = () => {},
  onFindInFolder: () => void = () => {},
): void {
  const explorerButton = document.getElementById("ab-explorer")!;
  labelButton(explorerButton, glyphs.explorer, "Files");
  labelButton(document.getElementById("ab-outline")!, glyphs.outline, "Outline");

  const searchButton = document.getElementById("ab-search")!;
  labelButton(searchButton, glyphs.search, "Search", "⌘K");
  searchButton.addEventListener("click", onSearch);

  // The Search panel (Find in Folder, Replace) keeps its own entry, so the panel's
  // active state never sits on the palette trigger.
  const findButton = document.getElementById("ab-find");
  if (findButton) {
    labelButton(findButton, glyphs.findInFolder, "Find in Folder", "⇧⌘F");
    findButton.addEventListener("click", onFindInFolder);
  }

  const gitButton = document.getElementById("ab-git");
  if (gitButton) { labelButton(gitButton, glyphs.git, "Source Control"); gitButton.addEventListener("click", onGit); }

  const reviewButton = document.getElementById("ab-review");
  if (reviewButton) {
    labelButton(reviewButton, glyphs.review, "Review");
    const badge = document.createElement("span");
    badge.className = "ab-badge";
    badge.hidden = true;
    reviewButton.append(badge);
    reviewButton.addEventListener("click", onReview);
  }

  const aiButton = document.getElementById("ab-ai")!;
  labelButton(aiButton, glyphs.ai, "AI assistant");
  aiButton.addEventListener("click", onAI);

  const exportButton = document.getElementById("ab-export")!;
  labelButton(exportButton, glyphs.export, "Export");
  exportButton.addEventListener("click", () => {
    const rect = exportButton.getBoundingClientRect();
    onExport(rect.right + 4, rect.top);
  });

  const settingsButton = document.getElementById("ab-settings")!;
  const settingsIcon = settingsButton.querySelector<HTMLElement>(".tb-icon");
  if (settingsIcon) settingsIcon.innerHTML = glyphs.gear; else settingsButton.innerHTML = glyphs.gear;
  settingsButton.addEventListener("click", () => onSettings());

  const applyVisibility = (visible: boolean): void => {
    document.body.classList.toggle("explorer-hidden", !visible);
    explorerButton.classList.toggle("active", visible);
    explorerButton.setAttribute("aria-pressed", String(visible));
    syncSidebarToggle(visible);
  };

  applyVisibility(getState().explorerVisible);

  explorerButton.addEventListener("click", () => {
    const explorerVisible = !getState().explorerVisible;
    setState({ explorerVisible });
    applyVisibility(explorerVisible);
    onLayoutChange();
  });
}

/** Count of notes to review on the Review button; Later items are not counted. */
export function setReviewBadge(count: number): void {
  const button = document.getElementById("ab-review");
  const badge = button?.querySelector<HTMLElement>(".ab-badge");
  if (!button || !badge) return;
  badge.hidden = count === 0;
  badge.textContent = count > 99 ? "99+" : String(count);
  button.setAttribute("aria-label", count ? `Review, ${count} to review` : "Review");
}

/** The title-bar Files button mirrors whether the sidebar column is shown. */
export function syncSidebarToggle(visible: boolean): void {
  const toggle = document.getElementById("sidebar-toggle");
  if (!toggle) return;
  toggle.setAttribute("aria-pressed", String(visible));
  toggle.setAttribute("aria-label", visible ? "Hide sidebar" : "Show sidebar");
  toggle.classList.toggle("active", visible);
}
