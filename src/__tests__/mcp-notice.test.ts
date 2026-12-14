import { beforeEach, describe, expect, it, vi } from "vitest";
import { installTestDom } from "./setup";
import { refreshAgentNotices, showAgentNotice } from "../mcp/notice";

describe("agent edit notice", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    installTestDom();
  });

  it("renders client and note names as literal text", () => {
    const host = document.createElement("div");
    showAgentNotice(host, { client: "<img>", path: "/n/<b>note.md</b>", name: "<b>note.md</b>", onUndo: vi.fn(), undoAvailable: () => true });
    expect(host.textContent).toContain("<img> updated <b>note.md</b> · saved");
    expect(host.querySelector("img")).toBeNull();
  });

  it("merges by client and note, keeping the first Undo action", () => {
    const host = document.createElement("div");
    const firstUndo = vi.fn();
    const secondUndo = vi.fn();
    showAgentNotice(host, { client: "Agent", path: "/n/a.md", name: "a.md", onUndo: firstUndo, undoAvailable: () => true });
    showAgentNotice(host, { client: "Agent", path: "/n/a.md", name: "a.md", onUndo: secondUndo, undoAvailable: () => true });
    expect(host.querySelectorAll(".agent-notice")).toHaveLength(1);
    host.querySelector<HTMLButtonElement>(".agent-notice-undo")!.click();
    expect(firstUndo).toHaveBeenCalledTimes(1);
    expect(secondUndo).not.toHaveBeenCalled();
  });

  it("refreshes Undo availability from the latest merged edit", () => {
    const host = document.createElement("div");
    showAgentNotice(host, { client: "Agent", path: "/n/b.md", name: "b.md", onUndo: vi.fn(), undoAvailable: () => true });
    showAgentNotice(host, { client: "Agent", path: "/n/b.md", name: "b.md", onUndo: vi.fn(), undoAvailable: () => false });
    expect(host.querySelector<HTMLButtonElement>(".agent-notice-undo")!.hidden).toBe(true);
  });

  it("hides Undo after owner changes and auto-hides after 6000 ms", () => {
    const host = document.createElement("div");
    let available = true;
    showAgentNotice(host, { client: "Agent owner", path: "/n/a.md", name: "a.md", onUndo: vi.fn(), undoAvailable: () => available });
    available = false;
    refreshAgentNotices();
    expect(host.querySelector<HTMLButtonElement>(".agent-notice-undo")!.hidden).toBe(true);
    vi.advanceTimersByTime(5999);
    expect(host.querySelector(".agent-notice")).not.toBeNull();
    vi.advanceTimersByTime(1);
    expect(host.querySelector(".agent-notice")).toBeNull();
    vi.useRealTimers();
  });

  it("keeps two notes with the same name apart, each with its own Undo and folder", () => {
    const host = document.createElement("div");
    const workUndo = vi.fn();
    const homeUndo = vi.fn();
    showAgentNotice(host, { client: "Agent", path: "/notes/work/Plan.md", name: "Plan.md", onUndo: workUndo, undoAvailable: () => true });
    showAgentNotice(host, { client: "Agent", path: "/notes/home/Plan.md", name: "Plan.md", onUndo: homeUndo, undoAvailable: () => false });
    const notices = host.querySelectorAll(".agent-notice");
    expect(notices).toHaveLength(2);
    expect(notices[0].textContent).toContain("work/Plan.md");
    expect(notices[1].textContent).toContain("home/Plan.md");
    expect(notices[0].querySelector<HTMLButtonElement>(".agent-notice-undo")!.hidden).toBe(false);
    notices[0].querySelector<HTMLButtonElement>(".agent-notice-undo")!.click();
    expect(workUndo).toHaveBeenCalledTimes(1);
    expect(homeUndo).not.toHaveBeenCalled();
  });
});
