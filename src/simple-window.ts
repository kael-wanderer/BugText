import { loadRecent, saveRecent } from "./recent";

type Actions = {
  newNote(): void;
  openFile(): void;
  openFolder(): void;
  openRecent(path: string): void;
  closeTab(): void;
  save(): void;
  saveAs(): void;
  find(): void;
  wrap(): void;
  tabActions(): void;
  compare(): void;
  moveToWorkspace(): void;
};

function button(label: string, action: () => void): HTMLButtonElement {
  const element = document.createElement("button");
  element.type = "button";
  element.textContent = label;
  element.addEventListener("click", action);
  return element;
}

export function mountSimpleWindow(actions: Actions): { render(name: string, dirty: boolean, count: number, textDocument?: boolean): void } {
  const titlebar = document.getElementById("titlebar")!;
  const title = document.createElement("span");
  title.className = "simple-title";
  title.setAttribute("data-tauri-drag-region", "");
  const more = document.createElement("dialog");
  more.className = "simple-more";
  more.setAttribute("aria-label", "Document actions");
  const continuePanel = document.createElement("dialog");
  continuePanel.className = "simple-continue";
  continuePanel.setAttribute("aria-label", "Continue reading");
  const home = document.createElement("section");
  home.className = "simple-home";
  const heading = document.createElement("h1");
  heading.textContent = "Continue";
  const recent = document.createElement("div");

  function fill(container: HTMLElement, dismiss: () => void): void {
    container.replaceChildren();
    const items = loadRecent();
    for (const path of items.files.slice(0, 3)) {
      const row = document.createElement("div");
      row.className = "simple-recent";
      const open = button(path.split(/[\\/]/).pop() || path, () => { dismiss(); actions.openRecent(path); });
      open.title = path;
      const remove = button("Remove", () => {
        const current = loadRecent();
        saveRecent({ ...current, files: current.files.filter(file => file !== path) });
        refreshRecent();
      });
      remove.setAttribute("aria-label", `Remove ${open.textContent} from recent files`);
      row.append(open, remove);
      container.append(row);
    }
    if (items.files.length) container.append(button("Clear recent files", () => {
      saveRecent({ ...loadRecent(), files: [] });
      refreshRecent();
    }));
  }

  function refreshRecent(): void {
    fill(recent, () => {});
    fill(continuePanel, () => continuePanel.close());
    continuePanel.append(button("Close", () => continuePanel.close()));
  }

  const continueButton = button("Continue", () => { refreshRecent(); continuePanel.showModal(); });
  const moreButton = button("•••", () => more.showModal());
  moreButton.setAttribute("aria-label", "Document actions");
  moreButton.setAttribute("aria-haspopup", "dialog");
  const actionButton = (label: string, action: () => void) => button(label, () => { more.close(); action(); });
  const wrap = actionButton("Toggle Wrap", actions.wrap);
  more.append(
    actionButton("Open Beside…", actions.compare),
    actionButton("Move to Workspace…", actions.moveToWorkspace),
    actionButton("Save", actions.save),
    actionButton("Save As…", actions.saveAs),
    actionButton("Find…", actions.find),
    wrap,
    actionButton("Tab Actions…", actions.tabActions),
    actionButton("Close Tab", actions.closeTab),
    button("Done", () => more.close()),
  );
  const homeActions = document.createElement("div");
  homeActions.className = "simple-home-actions";
  homeActions.append(button("New Note", actions.newNote), button("Open File…", actions.openFile), button("Open Folder…", actions.openFolder));
  home.append(heading, recent, homeActions);
  titlebar.prepend(continueButton);
  titlebar.insertBefore(title, document.getElementById("titlebar-recovery"));
  titlebar.insertBefore(moreButton, document.getElementById("ab-settings"));
  document.getElementById("app")!.append(continuePanel, more, home);
  return {
    render(name, dirty, count, textDocument) {
      wrap.hidden = !textDocument;
      title.textContent = name ? dirty ? `${name} •` : name : "BugText";
      title.title = name;
      moreButton.hidden = count === 0;
      home.hidden = count !== 0;
      document.body.classList.toggle("simple-empty", count === 0);
      if (!count) refreshRecent();
    },
  };
}
