// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ gitRepo: vi.fn(), gitStatus: vi.fn(), gitDiff: vi.fn(), gitAction: vi.fn(), gitCancel: vi.fn() }));
vi.mock("../git/api", async original => ({ ...await original<typeof import("../git/api")>(), ...api }));
import type { GitEntry, GitRepoInfo, GitStatus } from "../git/model";
import { createSourceControl } from "../git/source-control";
import { getState, setState } from "../store";

const REPO: GitRepoInfo = { in_repo: true, repo_name: "notes", root: "/notes", subfolder: "" };
const NO_REPO: GitRepoInfo = { in_repo: false, repo_name: "", root: "", subfolder: "" };
const entry: GitEntry = { path: "a.md", orig_path: null, group: "changed", badge: "M" };
const status = (entries: GitEntry[] = []): GitStatus => ({ branch: "main", upstream: "origin/main", ahead: 0, behind: 0, merging: false, entries, total: entries.length });

function deferred<T>() {
  let resolve!: (value: T) => void, reject!: (error: unknown) => void;
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}
/** Lets the panel's one-second refresh delay pass. */
const settle = () => vi.advanceTimersByTimeAsync(1100);

function create({ dirty = false }: { dirty?: boolean } = {}) {
  const shown = { enabled: true, active: false, dirty };
  const calls: string[] = [];
  const button = document.createElement("button"), host = document.createElement("div");
  document.body.append(button, host);
  const deps = {
    button, host,
    guard: {
      tabsInFolder: () => [{ path: "/notes/a.md", dirty: shown.dirty, text: "text" }],
      snapshot: vi.fn(async () => {}), checkTab: vi.fn(async () => {}),
    },
    enabled: () => shown.enabled,
    isActive: () => shown.active,
    setActive: vi.fn((on: boolean) => { shown.active = on; calls.push(`active ${on}`); }),
    closeSettings: vi.fn(() => { calls.push("close settings"); }),
    activateTab: vi.fn((windowId: string, tabId: string) => {
      calls.push(`tab ${tabId}`);
      setState({ activeWindowId: windowId, windows: getState().windows.map(w => w.id === windowId ? { ...w, activeTabId: tabId } : w) });
    }),
    save: vi.fn(async () => { calls.push("save"); shown.dirty = false; return true; }),
    openPath: vi.fn(async () => {}),
  };
  return { control: createSourceControl(deps), deps, shown, calls, button, host };
}

beforeEach(() => {
  vi.useFakeTimers();
  document.body.replaceChildren();
  for (const mock of Object.values(api)) mock.mockReset();
  api.gitRepo.mockResolvedValue(REPO);
  api.gitStatus.mockResolvedValue(status());
  const window = getState().windows[0];
  setState({
    folder: "/notes", activeWindowId: window.id,
    windows: [{ ...window, activeTabId: "other", tabs: [{ id: "other", path: "/notes/b.md", name: "b.md", dirty: false }, { id: "a", path: "/notes/a.md", name: "a.md", dirty: true }] }],
  });
});
afterEach(() => vi.useRealTimers());

describe("availability", () => {
  it("offers Source Control for a repository", async () => {
    const { control, button } = create();
    expect(control.offered()).toBe(false);
    expect(control.paletteItems()).toEqual([]);
    await control.refreshAvailability();
    expect(button.hidden).toBe(false);
    expect(control.offered()).toBe(true);
    expect(control.paletteItems()).toHaveLength(5);
  });

  it.each([
    ["a plain folder", () => api.gitRepo.mockResolvedValue(NO_REPO)],
    ["a failed check", () => api.gitRepo.mockRejectedValue(new Error("no git"))],
    ["no folder", () => setState({ folder: null })],
  ])("hides the button and closes the panel for %s", async (_name, arrange) => {
    arrange();
    const { control, button, shown } = create();
    shown.active = true;
    await control.refreshAvailability();
    expect(button.hidden).toBe(true);
    expect(shown.active).toBe(false);
    expect(control.offered()).toBe(false);
  });

  it("goes away when turned off in Settings, without asking Git", async () => {
    const { control, button, shown } = create();
    await control.refreshAvailability();
    api.gitRepo.mockClear();
    shown.enabled = false;
    expect(control.offered()).toBe(false);
    await control.refreshAvailability();
    expect(button.hidden).toBe(true);
    expect(api.gitRepo).not.toHaveBeenCalled();
  });

  it("drops the answer for a folder that is no longer open", async () => {
    const slow = deferred<GitRepoInfo>();
    api.gitRepo.mockReturnValueOnce(slow.promise).mockResolvedValueOnce(NO_REPO);
    const { control, button } = create();
    const first = control.refreshAvailability();
    setState({ folder: "/plain" });
    await control.refreshAvailability();
    slow.resolve(REPO);
    await first;
    expect(button.hidden).toBe(true);
    expect(control.offered()).toBe(false);
  });

  it("drops the answer when the folder changed and its own check has not started yet", async () => {
    const slow = deferred<GitRepoInfo>();
    api.gitRepo.mockReturnValueOnce(slow.promise);
    const { control } = create();
    const check = control.refreshAvailability();
    setState({ folder: "/plain" });
    slow.resolve(REPO);
    await check;
    expect(control.offered()).toBe(false);
  });

  it("drops a slower check of the same folder", async () => {
    const slow = deferred<GitRepoInfo>();
    api.gitRepo.mockReturnValueOnce(slow.promise);
    const { control } = create();
    const first = control.refreshAvailability();
    await control.refreshAvailability();
    slow.resolve(NO_REPO);
    await first;
    expect(control.offered()).toBe(true);
  });
});

describe("refreshing", () => {
  it("retries a failed check when the window comes back, and only refreshes a known repository", async () => {
    api.gitRepo.mockRejectedValueOnce(new Error("busy"));
    const { control } = create();
    await control.refreshAvailability();
    control.windowFocused();
    await settle();
    expect(control.offered()).toBe(true);
    api.gitRepo.mockClear(); api.gitStatus.mockClear();
    control.windowFocused();
    await settle();
    expect(api.gitStatus).toHaveBeenCalledTimes(1);
  });

  it("leaves a plain folder alone when the window comes back", async () => {
    api.gitRepo.mockResolvedValue(NO_REPO);
    const { control } = create();
    await control.refreshAvailability();
    api.gitRepo.mockClear();
    control.windowFocused();
    await settle();
    expect(api.gitRepo).not.toHaveBeenCalled();
  });

  it("refreshes after a write inside the folder only", async () => {
    const { control } = create();
    await control.refreshAvailability();
    await settle();
    api.gitStatus.mockClear();
    control.fileWritten("/notes-old/a.md");
    await settle();
    expect(api.gitStatus).not.toHaveBeenCalled();
    control.fileWritten("/notes/sub/a.md");
    await settle();
    expect(api.gitStatus).toHaveBeenCalledTimes(1);
  });

  it("marks the button while there are changes", async () => {
    api.gitStatus.mockResolvedValueOnce(status([entry]));
    const { control, button } = create();
    await control.refreshAvailability();
    await settle();
    expect(button.classList.contains("has-changes")).toBe(true);
    control.refreshPanel();
    await settle();
    expect(button.classList.contains("has-changes")).toBe(false);
  });

  it("checks the new folder after a folder change", async () => {
    const { control } = create();
    await control.refreshAvailability();
    setState({ folder: "/other" });
    control.folderChanged();
    await settle();
    expect(api.gitRepo).toHaveBeenLastCalledWith("/other");
    expect(api.gitStatus).toHaveBeenLastCalledWith("/other");
  });
});

describe("opening the panel", () => {
  it("closes Settings before showing or hiding it", () => {
    const { control, calls } = create();
    control.toggle();
    control.toggle();
    expect(calls).toEqual(["close settings", "active true", "close settings", "active false"]);
  });

  it("opens from the palette on the chosen control", async () => {
    const { control, calls, host } = create();
    await control.refreshAvailability();
    calls.length = 0;
    control.paletteItems()[0].run();
    expect(calls).toEqual(["close settings", "active true"]);
    expect(host.contains(document.activeElement)).toBe(true);
  });

  it("ignores a palette entry kept from before the repository went away", async () => {
    const { control, shown } = create();
    await control.refreshAvailability();
    const stale = control.paletteItems()[0];
    setState({ folder: null });
    await control.refreshAvailability();
    stale.run();
    expect(shown.active).toBe(false);
  });
});

describe("committing with unsaved tabs", () => {
  async function commit(setup: ReturnType<typeof create>, answer: string) {
    api.gitStatus.mockResolvedValue(status([entry]));
    api.gitAction.mockResolvedValue({ outcome: "done", changed: [], log: [] });
    await setup.control.refreshAvailability();
    await settle();
    const message = setup.host.querySelector("textarea")!;
    message.value = "Update"; message.dispatchEvent(new Event("input", { bubbles: true }));
    // The question sits outside the panel, which has a Cancel button of its own.
    const press = (inPanel: boolean, text: string) => [...document.querySelectorAll<HTMLButtonElement>("button")]
      .find(b => b.textContent === text && setup.host.contains(b) === inPanel)!.click();
    press(true, "Commit 1 file");
    await vi.advanceTimersByTimeAsync(0);
    setup.calls.length = 0;
    press(false, answer);
    await vi.advanceTimersByTimeAsync(0);
  }

  it("saves the tab, returns to the one that was active, then commits", async () => {
    const setup = create({ dirty: true });
    await commit(setup, "Save and Commit");
    expect(setup.calls).toEqual(["tab a", "save", "tab other"]);
    expect(api.gitAction).toHaveBeenCalledWith(expect.objectContaining({ action: "commit", paths: ["a.md"], message: "Update" }));
  });

  it("commits nothing when the question is cancelled", async () => {
    const setup = create({ dirty: true });
    await commit(setup, "Cancel");
    expect(setup.deps.save).not.toHaveBeenCalled();
    expect(api.gitAction).not.toHaveBeenCalled();
  });

  it("commits nothing when the save fails, and still returns to the active tab", async () => {
    const setup = create({ dirty: true });
    // The tab looks clean afterwards, so only the save's own answer can stop the commit.
    setup.deps.save.mockImplementation(async () => { setup.calls.push("save"); setup.shown.dirty = false; return false; });
    await commit(setup, "Save and Commit");
    expect(setup.calls).toEqual(["tab a", "save", "tab other"]);
    expect(api.gitAction).not.toHaveBeenCalled();
  });
});
