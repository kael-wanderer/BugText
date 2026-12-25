// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { renderOverview } from "../overview/view";
import { overviewMarkdown, type ProjectOverview, type OverviewTask } from "../overview/model";
import { isVirtualTab } from "../tabops";

const task = (text: string, line: number, over: Partial<OverviewTask> = {}): OverviewTask => ({ path: "/r/p/plan.md", source: "", line, offset: 0, checked: false, text, heading: "Milestones", due: "2026-11-10", ...over });
const overview = (): ProjectOverview => ({
  folder: "/r/p", reviewRoot: "/r",
  keyDocs: [{ path: "/r/p/plan.md", name: "plan.md", badge: "current", review: "Changed 2 h ago · not reviewed" }, { path: "/r/p/<b>x</b>.md", name: "<b>x</b>.md", badge: "pinned", review: "" }],
  decisions: [{ path: "/r/p/d1.md", title: "Use one writer", date: "2026-11-08", summary: "**Simpler** recovery.", summaryText: "Simpler recovery." }],
  questions: [task("Verify #question", 4, { due: null })],
  next: [task("Send list due:2026-11-10", 3), task("Draft", 5, { due: null })],
  counts: { blockers: 0, overdue: 1, review: 1, open: 2 },
  changed: [{ path: "p/plan.md", state: "changed", digest: "d", changedAt: 0, route: "outside", reviewedAt: null, baseline: false, hasText: true, added: 42, removed: 7 }],
});
function setup(over: Partial<Parameters<typeof renderOverview>[2]> = {}, data: ProjectOverview = overview()) {
  const host = document.createElement("div"); document.body.append(host);
  const deps = { refresh: vi.fn(async () => {}), open: vi.fn(), toggle: vi.fn(async () => {}), copy: vi.fn(async () => {}), openReview: vi.fn(), today: "2026-11-12", ...over };
  renderOverview(host, data, deps);
  return { host, deps };
}

describe("renderOverview", () => {
  it("shows five sections with counts", () => {
    const { host } = setup();
    expect([...host.querySelectorAll("h2")].map(h => h.textContent)).toEqual(["Key documents 2", "Decisions 1", "Open questions and blockers 1", "Next actions 2", "Changed since review 1"]);
    expect(host.textContent).toContain("Changed 2 h ago · not reviewed");
    expect(host.textContent).toContain("Simpler recovery.");
    expect(host.textContent).not.toContain("**");
    expect(host.textContent).toContain("10 Nov");
    expect(host.textContent).toContain("+42 −7");
  });
  it("opens each row's source, tasks at their line", () => {
    const { host, deps } = setup();
    const link = (label: string) => [...host.querySelectorAll<HTMLButtonElement>("button.overview-link")].find(b => b.textContent === label)!;
    link("plan.md").click();
    expect(deps.open).toHaveBeenCalledWith("/r/p/plan.md", undefined);
    link("Send list").click();
    expect(deps.open).toHaveBeenCalledWith("/r/p/plan.md", 3);
    link("Use one writer").click();
    expect(deps.open).toHaveBeenCalledWith("/r/p/d1.md", undefined);
  });
  it("ticks tasks one at a time and shows a failure", async () => {
    let finish!: () => void;
    const toggle = vi.fn(() => new Promise<void>((resolve) => { finish = resolve; }));
    const { host } = setup({ toggle });
    const boxes = () => [...host.querySelectorAll<HTMLInputElement>("input[type=checkbox]")];
    expect(boxes()).toHaveLength(3);
    boxes()[1].click();
    expect(toggle).toHaveBeenCalledTimes(1);
    expect(boxes().every(b => b.disabled)).toBe(true);
    finish(); await Promise.resolve(); await Promise.resolve();
    expect(boxes().every(b => !b.disabled)).toBe(true);
    const failing = setup({ toggle: vi.fn(async () => { throw new Error("This task changed. Refresh the list and try again."); }) });
    failing.host.querySelector<HTMLInputElement>("input[type=checkbox]")!.click();
    await vi.waitFor(() => expect(failing.host.querySelector(".overview-error span")!.textContent).toBe("This task changed. Refresh the list and try again."));
  });
  it("copies Markdown and opens Review", () => {
    const { host, deps } = setup();
    [...host.querySelectorAll("button")].find(b => b.textContent === "Copy as Markdown")!.click();
    expect(deps.copy).toHaveBeenCalledWith(overviewMarkdown(overview()));
    [...host.querySelectorAll("button")].find(b => b.textContent === "Open Review")!.click();
    expect(deps.openReview).toHaveBeenCalled();
  });
  it("shows one date per task and says in words when it is due", () => {
    const data = overview();
    data.next = [task("Send [list](a.md) due:2026-11-10", 3), task("Call 📅 2026-11-12", 4, { due: "2026-11-12" }), task("Later due:2026-11-20", 6, { due: "2026-11-20" })];
    const { host } = setup({}, data);
    const rows = [...host.querySelectorAll<HTMLElement>(".overview-task")].slice(-3);
    expect(rows.map(r => r.querySelector(".overview-link")!.textContent)).toEqual(["Send list", "Call", "Later"]);
    expect(rows.map(r => r.querySelector(".overview-date")!.textContent)).toEqual(["Overdue · 10 Nov", "Today · 12 Nov", "20 Nov"]);
    expect(rows[0].querySelector("input")!.getAttribute("aria-label")).toBe("Tick Send list");
  });
  it("sums up what needs attention and jumps there", () => {
    const data = overview();
    data.counts = { blockers: 1, overdue: 12, review: 2, open: 30 };
    const { host } = setup({}, data);
    const buttons = [...host.querySelectorAll<HTMLButtonElement>(".overview-summary button")];
    expect(buttons.map(b => b.textContent)).toEqual(["1 blocker", "12 overdue", "2 awaiting review"]);
    const scrolled: string[] = [];
    Element.prototype.scrollIntoView = function () { scrolled.push(this.textContent!); };
    buttons[0].click();
    expect(scrolled).toEqual(["Open questions and blockers 1"]);
    expect(document.activeElement!.textContent).toBe("Open questions and blockers 1");
    buttons[2].click();
    expect(document.activeElement!.textContent).toBe("Changed since review 1");
    expect(host.textContent).toContain("Next actions 2 of 30");
  });
  it("shows no summary when nothing needs attention", () => {
    const { host } = setup({}, { ...overview(), counts: { blockers: 0, overdue: 0, review: 0, open: 2 } });
    expect(host.querySelector(".overview-summary")).toBeNull();
  });
  it("offers Refresh when a task changed under the list", async () => {
    const { host, deps } = setup({ toggle: vi.fn(async () => { throw new Error("This task changed."); }) });
    host.querySelector<HTMLInputElement>("input[type=checkbox]")!.click();
    await vi.waitFor(() => expect(host.querySelector(".overview-error button")!.textContent).toBe("Refresh"));
    host.querySelector<HTMLButtonElement>(".overview-error button")!.click();
    expect(deps.refresh).toHaveBeenCalledOnce();
  });
  it("shows names as text", () => {
    const { host } = setup();
    expect(host.querySelector("b")).toBeNull();
    expect(host.textContent).toContain("<b>x</b>.md");
  });
});

describe("isVirtualTab", () => {
  it("is true for table and overview tabs only", () => {
    expect(isVirtualTab({ id: "1", path: null, name: "O", dirty: false, overview: "/r" })).toBe(true);
    expect(isVirtualTab({ id: "1", path: null, name: "T", dirty: false, tableView: true })).toBe(true);
    expect(isVirtualTab({ id: "1", path: "/r/a.md", name: "a.md", dirty: false })).toBe(false);
  });
});
