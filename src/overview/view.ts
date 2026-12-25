// The Project Overview tab (spec 4.4, mockup screen 6). Read-only except task checkboxes.
// Every name, title, summary and task text is set with textContent.
import "./overview.css";
import { counts } from "../review/format";
import { shortDate } from "../lifecycle/model";
import { dueGroup } from "../task-inbox/dates";
import { taskLabel } from "../task-inbox/label";
import { overviewMarkdown, type OverviewTask, type ProjectOverview } from "./model";

export type OverviewDeps = {
  open: (path: string, line?: number) => void;
  toggle: (task: OverviewTask) => Promise<void>;
  copy: (markdown: string) => Promise<void>;
  openReview: () => void;
  /** Reads the folder again, after a task changed under the list. */
  refresh: () => Promise<void>;
  today: string;
};

function el<K extends keyof HTMLElementTagNameMap>(tag: K, text?: string, className?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  return node;
}

export function renderOverview(host: HTMLElement, overview: ProjectOverview, deps: OverviewDeps): void {
  host.replaceChildren();
  let busy = false;
  const error = el("p", "", "overview-error");
  error.setAttribute("role", "alert");
  const boxes: HTMLInputElement[] = [];
  const link = (label: string, path: string, line?: number): HTMLButtonElement => {
    const button = el("button", label, "overview-link");
    button.type = "button";
    button.addEventListener("click", () => deps.open(path, line));
    return button;
  };
  const relative = (path: string): string => (path.startsWith(`${overview.folder}/`) ? path.slice(overview.folder.length + 1) : path);

  const header = el("header", undefined, "overview-header");
  const copy = el("button", "Copy as Markdown");
  copy.type = "button";
  copy.addEventListener("click", () => void deps.copy(overviewMarkdown(overview)));
  header.append(el("h1", overview.folder.split("/").pop() ?? overview.folder), copy);
  host.append(header, error);

  const showError = (text: string): void => {
    const retry = el("button", "Refresh");
    retry.type = "button";
    retry.addEventListener("click", () => { error.replaceChildren(); void deps.refresh().catch(() => showError("Could not read the folder.")); });
    error.replaceChildren(el("span", text), retry);
  };
  const section = (title: string, count: number | string, rows: HTMLElement[]): HTMLElement => {
    const box = el("section", undefined, "overview-section");
    const heading = el("h2", `${title} `);
    heading.tabIndex = -1;
    heading.append(el("span", String(count), "overview-count"));
    box.append(heading, ...(rows.length ? rows : [el("p", "None.", "overview-empty")]));
    return box;
  };
  const dueText = (due: string | null): string => {
    if (!due) return "";
    const group = dueGroup(due, deps.today), date = shortDate(due, deps.today);
    return group === "overdue" ? `Overdue · ${date}` : group === "today" ? `Today · ${date}` : date;
  };
  const taskRow = (task: OverviewTask): HTMLElement => {
    const label = taskLabel(task.text);
    const row = el("div", undefined, "overview-row overview-task");
    const check = el("input");
    check.type = "checkbox";
    check.checked = task.checked;
    check.setAttribute("aria-label", `Tick ${label}`);
    check.addEventListener("click", (event) => {
      event.preventDefault();
      if (busy) return;
      busy = true; error.replaceChildren();
      boxes.forEach((b) => { b.disabled = true; });
      deps.toggle(task)
        .catch((e: unknown) => { showError(e instanceof Error ? e.message : "Could not change this task."); })
        .finally(() => { busy = false; boxes.forEach((b) => { b.disabled = false; }); });
    });
    boxes.push(check);
    const where = relative(task.path) + (task.heading ? ` › ${task.heading}` : "");
    const open = link(label, task.path, task.line);
    if (label !== task.text) open.title = task.text;
    const due = el("span", dueText(task.due), "overview-date");
    if (task.due && task.due < deps.today) due.classList.add("is-overdue");
    row.append(check, open, el("small", where), due);
    return row;
  };

  const keyRows = overview.keyDocs.map((doc) => {
    const row = el("div", undefined, "overview-row");
    row.append(link(doc.name, doc.path), el("span", doc.badge, `lifecycle-chip is-${doc.badge}`), el("small", doc.review));
    return row;
  });
  const decisionRows = overview.decisions.map((d) => {
    const row = el("div", undefined, "overview-row");
    row.append(link(d.title, d.path), el("span", d.date ? shortDate(d.date, deps.today) : "", "overview-date"), el("small", d.summaryText));
    return row;
  });
  const changedRows = overview.changed.map((item) => {
    const row = el("div", undefined, "overview-row");
    const absolute = overview.reviewRoot ? `${overview.reviewRoot}/${item.path}` : item.path;
    row.append(link(relative(absolute), absolute), el("small", item.state === "new" ? "(new)" : counts(item)));
    return row;
  });
  const review = el("button", "Open Review");
  review.type = "button";
  review.addEventListener("click", () => deps.openReview());
  const changed = section("Changed since review", overview.changed.length, changedRows);
  changed.append(review);

  const questions = section("Open questions and blockers", overview.questions.length, overview.questions.map(taskRow));
  const shown = overview.next.length, total = overview.counts.open;
  const next = section("Next actions", shown < total ? `${shown} of ${total}` : shown, overview.next.map(taskRow));
  const summary = el("nav", undefined, "overview-summary");
  summary.setAttribute("aria-label", "Needs attention");
  const { blockers, overdue, review: awaiting } = overview.counts;
  for (const [count, label, target] of [
    [blockers, blockers === 1 ? "blocker" : "blockers", questions], [overdue, "overdue", next], [awaiting, "awaiting review", changed],
  ] as const) {
    if (!count) continue;
    const jump = el("button", `${count} ${label}`);
    jump.type = "button";
    jump.addEventListener("click", () => {
      const heading = target.querySelector<HTMLElement>("h2")!;
      heading.scrollIntoView({ block: "start" }); heading.focus({ preventScroll: true });
    });
    summary.append(jump);
  }
  if (summary.childElementCount) header.after(summary);

  host.append(
    section("Key documents", overview.keyDocs.length, keyRows),
    section("Decisions", overview.decisions.length, decisionRows),
    questions,
    next,
    changed,
  );
}
