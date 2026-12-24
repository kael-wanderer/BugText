/** Saved excerpts beside what their sources say now. It opens notes and never edits one. */
import { action, node, organizeSheet } from "../notes/sheet";
import type { IndexedNote, LinkIndex } from "../links/index";
import { resolveHitLine } from "../search-preview";
import { checkExcerpts, placeNow, type ExcerptReport, type ExcerptResult, type ExcerptState } from "./excerpts";

export type ExcerptViewDeps = {
  index: LinkIndex; notes(): IndexedNote[]; text(path: string): Promise<string>;
  onDisk(path: string): Promise<"exists" | "missing" | "unknown">;
  render(markdown: string): HTMLElement;
  open(path: string, line: number): void;
};
type State = { phase: "running"; done: number; total: number } | { phase: "done"; report: ExcerptReport; outdated: boolean; message: string } | { phase: "failed" };

const GROUPS: [ExcerptState, string][] = [["review", "Needs review"], ["elsewhere", "Found elsewhere"], ["missing", "Missing source"], ["unchecked", "Unchecked"], ["matches", "Matches"]];

export function showExcerptReport(host: HTMLElement, deps: ExcerptViewDeps): void {
  const folder = deps.index.folder!;
  const sheet = organizeSheet(host, "Saved excerpts");
  const content = node("div"); content.className = "excerpt-report"; sheet.body.append(content);
  let state: State = { phase: "running", done: 0, total: 0 };
  let run = 0, reading = false;
  let selected: ExcerptResult | null = null;
  const relative = (path: string): string => path.slice(folder.replace(/\/$/, "").length + 1);
  sheet.cleanup(deps.index.subscribe(() => {
    if (deps.index.folder !== folder) sheet.close();
    else if (state.phase === "done" && !reading && !state.outdated) { state.outdated = true; draw(); }
  }));

  async function start(): Promise<void> {
    const mine = ++run;
    const current = (): boolean => !sheet.closed && mine === run && deps.index.folder === folder;
    selected = null; reading = true; state = { phase: "running", done: 0, total: 0 }; draw();
    try {
      await deps.index.ensure(folder);
      if (current()) await deps.index.refresh();
      if (!current()) return;
      const report = await checkExcerpts({ folder, notes: deps.notes(), skipped: deps.index.skipped, capped: deps.index.capped, onDisk: deps.onDisk, render: deps.render }, current, (done, total) => { state = { phase: "running", done, total }; draw(); });
      if (!report || !current()) return;
      state = { phase: "done", report, outdated: false, message: "" };
    } catch { if (!current()) return; state = { phase: "failed" }; }
    finally { if (mine === run) reading = false; }
    draw();
  }

  /** Opens the line only while it still holds what the report shows. */
  async function open(path: string, moved: (text: string) => number | null): Promise<void> {
    const mine = run;
    const now = await deps.text(path).then(moved, () => null);
    if (sheet.closed || mine !== run || state.phase !== "done") return;
    if (now === null) { state.message = `${relative(path)} changed since the check. Refresh to check it again.`; draw(); return; }
    sheet.close(); deps.open(path, now);
  }

  function draw(): void {
    if (sheet.closed) return;
    const focused = content.contains(document.activeElement) ? document.activeElement!.textContent : null;
    content.replaceChildren();
    queueMicrotask(sheet.keepFocus);
    const status = node("p"); status.setAttribute("role", "status"); content.append(status);
    if (state.phase === "running") { status.textContent = state.total ? `Checking… ${state.done} of ${state.total} excerpts` : "Checking saved excerpts…"; return; }
    if (state.phase === "failed") { status.textContent = "Could not check the excerpts."; content.append(action("Retry", () => void start())); return; }
    const { report } = state;
    const total = report.results.length;
    status.textContent = total ? `${total} saved excerpt${total === 1 ? "" : "s"} in this folder` : "No saved excerpts in this folder.";
    const missed = [report.skipped && `${report.skipped} unreadable or large ${report.skipped === 1 ? "note was" : "notes were"} not checked.`, report.capped && "Only the first 5,000 files were checked."].filter(Boolean).join(" ");
    if (missed) content.append(note(missed));
    if (state.outdated) content.append(note("Notes changed since this check."));
    if (state.message) { const message = note(state.message); message.setAttribute("role", "alert"); content.append(message); }
    content.append(action("Refresh", () => void start()));
    for (const [kind, label] of GROUPS) {
      const results = report.results.filter(r => r.state === kind);
      if (!results.length) continue;
      content.append(node("h3", `${label} · ${results.length}`));
      for (const result of results) {
        const row = action("", () => { selected = selected === result ? null : result; draw(); }); row.className = "excerpt-row"; row.setAttribute("aria-expanded", String(selected === result));
        row.append(node("strong", `${relative(result.path)} · line ${result.line}`), node("span", result.quote.split("\n")[0].slice(0, 160)), node("small", result.reason));
        content.append(row);
        if (selected === result) content.append(detail(result));
      }
    }
    if (focused) [...content.querySelectorAll("button")].find(b => b.textContent === focused)?.focus();
  }
  function note(text: string): HTMLElement { const p = node("p", text); p.className = "organize-note"; return p; }

  function detail(result: ExcerptResult): HTMLElement {
    const box = node("div"); box.className = "excerpt-detail";
    const pane = (title: string, text: string) => { const side = node("section"); side.append(node("h4", title), node("pre", text)); return side; };
    const columns = node("div"); columns.className = "excerpt-compare"; columns.append(pane("Saved excerpt", result.quote));
    if (result.current !== null) columns.append(pane("Linked section now", result.current || "This section is empty."));
    box.append(columns);
    const row = node("div"); row.className = "organize-actions";
    row.append(action("Open excerpt", () => void open(result.path, text => resolveHitLine(text, { line: result.line, snippet: result.context }))));
    if (result.source) for (const place of result.found.slice(0, 10)) {
      row.append(action(`${result.found.length > 1 ? "Open source at line" : "Open source · line"} ${place.line}`, () => void open(result.source!, text => placeNow(text, place))));
    }
    if (result.source && !result.found.length && result.current !== null) row.append(action("Open source", () => { sheet.close(); deps.open(result.source!, 1); }));
    box.append(row);
    return box;
  }
  void start();
}
