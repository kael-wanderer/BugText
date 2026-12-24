/** The folder link report in the Links panel. It reads notes and never changes one. */
import { checkLinks, isComplete, type IssueKind, type LinkIssue, type LinkReport } from "./check";
import type { IndexedNote, LinkIndex } from "./index";
import { node } from "./insert-picker";
import { resolveHitLine } from "../search-preview";

export type LinkCheckDeps = {
  index: LinkIndex;
  /** Notes as they are now, unsaved text of open tabs included. */
  notes(): IndexedNote[];
  text(path: string): Promise<string>;
  onDisk(path: string): Promise<"exists" | "missing" | "unknown">;
  open(path: string, line: number): void;
  back(): void;
};

type State =
  | { phase: "running"; done: number; total: number }
  | { phase: "done"; report: LinkReport; outdated: boolean; message: string }
  | { phase: "stopped" }
  | { phase: "failed" };

const FILTERS: [IssueKind | "all", string][] = [["all", "All"], ["note", "Missing notes"], ["heading", "Missing headings"], ["unverified", "Not verified"]];
const plural = (n: number, word: string): string => `${n} ${word}${n === 1 ? "" : "s"}`;

export function createLinkCheck(host: HTMLElement, deps: LinkCheckDeps) {
  const { index } = deps;
  const folder = index.folder!;
  let state: State = { phase: "running", done: 0, total: 0 };
  let filter: IssueKind | "all" = "all";
  let run = 0, closed = false, reading = false;
  const relative = (path: string): string => path.slice(folder.replace(/\/$/, "").length + 1);
  const unsubscribe = index.subscribe(() => {
    if (index.folder !== folder) { close(); deps.back(); return; }
    if (state.phase === "done" && !reading && !state.outdated) { state.outdated = true; render(); }
  });

  async function start(): Promise<void> {
    const mine = ++run;
    const current = (): boolean => !closed && mine === run && index.folder === folder;
    filter = "all"; state = { phase: "running", done: 0, total: 0 }; render();
    reading = true;
    try {
      await index.ensure(folder);
      if (current()) await index.refresh();
      if (!current()) return;
      const report = await checkLinks({ folder, notes: deps.notes(), skipped: index.skipped, capped: index.capped, onDisk: deps.onDisk }, current,
        (done, total) => { state = { phase: "running", done, total }; showProgress(); });
      if (!report || !current()) return;
      state = { phase: "done", report, outdated: false, message: "" };
    } catch { if (!current()) return; state = { phase: "failed" }; }
    finally { if (mine === run) reading = false; }
    render();
  }
  function stop(): void { run++; reading = false; state = { phase: "stopped" }; render(); }
  function close(): void { closed = true; run++; unsubscribe(); }

  async function jump(issue: LinkIssue): Promise<void> {
    const mine = run;
    const line = await deps.text(issue.path).then(text => resolveHitLine(text, { line: issue.line, snippet: issue.context }), () => null);
    if (closed || mine !== run || state.phase !== "done") return;
    if (line !== null) { deps.open(issue.path, line); return; }
    state.message = `${relative(issue.path)} changed since the check. Refresh to check it again.`;
    render();
  }

  function button(label: string, act: () => void, className = "link-check-action"): HTMLButtonElement {
    const el = node("button", label, className); el.type = "button"; el.onclick = act; return el;
  }
  function showProgress(): void {
    const status = host.querySelector(".link-check-status");
    if (status && state.phase === "running") status.textContent = progressText(state);
  }
  const progressText = (s: { done: number; total: number }): string => s.total ? `Checking links… ${s.done} of ${s.total} notes` : "Checking links…";
  function summary(report: LinkReport): string {
    const found = report.issues.filter(i => i.kind !== "unverified").length;
    if (isComplete(report)) return found ? plural(found, "issue") : "All local links resolve";
    return found ? `${plural(found, "issue")} · Some references remain unverified` : "No broken links found · Some references remain unverified";
  }

  function render(): void {
    if (closed) return;
    const focused = host.contains(document.activeElement) ? (document.activeElement as HTMLElement).textContent : null;
    const top = host.scrollTop;
    const head = node("div", undefined, "link-check-head");
    head.append(button("‹ Links", () => { close(); deps.back(); }), node("h4", "Folder links"));
    const status = node("p", undefined, "link-panel-note link-check-status"); status.setAttribute("role", "status");
    host.replaceChildren(head, status);
    if (state.phase === "running") { status.textContent = progressText(state); host.append(button("Stop", stop)); }
    else if (state.phase === "stopped" || state.phase === "failed") {
      status.textContent = state.phase === "stopped" ? "Stopped. Nothing is known about the links not checked." : "Could not check the links.";
      host.append(button("Retry", () => void start()));
    } else renderReport(state, status);
    host.scrollTop = top;
    if (focused !== null) ([...host.querySelectorAll("button")].find(b => b.textContent === focused) ?? host.querySelector("button"))?.focus();
  }
  function renderReport(done: Extract<State, { phase: "done" }>, status: HTMLElement): void {
    const { report } = done;
    status.textContent = summary(report);
    host.append(node("p", `${plural(report.checked, "note")} checked · ${report.skipped.length} skipped · ${plural(report.links, "note link")}`, "link-panel-note"));
    if (done.outdated) host.append(node("p", "Notes changed since this check.", "link-panel-note"));
    if (done.message) { const message = node("p", done.message, "link-panel-note link-check-stale"); message.setAttribute("role", "alert"); host.append(message); }
    host.append(button(isComplete(report) ? "Refresh" : "Retry", () => void start()));
    if (report.issues.length) {
      const filters = node("div", undefined, "link-check-filters"); filters.setAttribute("role", "group"); filters.setAttribute("aria-label", "Show");
      for (const [kind, label] of FILTERS) {
        const count = kind === "all" ? report.issues.length : report.issues.filter(i => i.kind === kind).length;
        if (!count) continue;
        const chip = button(`${label} · ${count}`, () => { filter = kind; render(); }); chip.setAttribute("aria-pressed", String(filter === kind));
        filters.append(chip);
      }
      host.append(filters);
    }
    const shown = report.issues.filter(i => filter === "all" || i.kind === filter);
    for (const path of new Set(shown.map(i => i.path))) {
      host.append(node("h4", relative(path), "link-check-path"));
      for (const issue of shown.filter(i => i.path === path)) {
        const row = button("", () => void jump(issue), "link-panel-row"); row.classList.toggle("broken", issue.kind !== "unverified");
        row.append(node("strong", `${issue.reason} · line ${issue.line}`), node("small", decode(issue.target)));
        row.setAttribute("aria-label", `${issue.reason}: ${decode(issue.target)}, ${relative(path)} line ${issue.line}`);
        host.append(row);
      }
    }
    if (report.skipped.length) {
      const details = node("details", undefined, "link-panel-note"); details.append(node("summary", `${plural(report.skipped.length, "note")} not checked: unreadable or over 2 MB`));
      const list = node("ul"); for (const path of report.skipped.slice(0, 100)) list.append(node("li", relative(path)));
      if (report.skipped.length > 100) list.append(node("li", `and ${report.skipped.length - 100} more`));
      details.append(list); host.append(details);
    }
    if (report.capped) host.append(node("p", "Only the first 5,000 files of this folder are indexed.", "link-panel-note"));
  }
  void start();
  return { close, render };
}
function decode(target: string): string { try { return decodeURIComponent(target); } catch { return target; } }
