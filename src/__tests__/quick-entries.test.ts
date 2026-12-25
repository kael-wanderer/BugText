// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { edited, entryText, entryTitle, findEntry, linkEdit, quickEntries, taskEdit } from "../quick-entries/model";
import { fileEntry, linkEntry, makeTask, type EntryDeps, type EntryJob } from "../quick-entries/run";
import { showQuickEntries } from "../quick-entries/sheet";
import { entrySources } from "../quick-entries/sources";
import { formatEntry } from "../templates/quick-note";

const at = new Date(2026, 11, 12, 9, 15);
const INBOX = `# Inbox\n\n${formatEntry(at, "Confirm opening hours\n\nAsk Lan about Sundays.")}\n${formatEntry(at, "Second in the same minute")}\n`;
const first = "- 09:15 Confirm opening hours\n\n  Ask Lan about Sundays.";

describe("reading entries", () => {
  it("round-trips Quick Note's own entries, also with Windows line endings", () => {
    const [a, b, ...rest] = quickEntries(INBOX);
    expect(rest).toEqual([]); expect(a).toMatchObject({ time: "09:15", raw: first, line: 3 }); expect(b.raw).toBe("- 09:15 Second in the same minute");
    expect(INBOX.slice(a.from, a.to)).toBe(first); expect(entryText(a)).toBe("Confirm opening hours\n\nAsk Lan about Sundays."); expect(entryTitle(a)).toBe("Confirm opening hours");
    const crlf = INBOX.replace(/\n/g, "\r\n"), [c] = quickEntries(crlf);
    expect(crlf.slice(c.from, c.to)).toBe(first.replace(/\n/g, "\r\n")); expect(entryText(c)).toBe(entryText(a));
  });
  it("lists entries that only look filed, and leaves out every link it writes itself", () => {
    const real = ["- 10:00 [Article](https://example.com)", "- 10:05 [Spec](spec.md) needs review (urgent)", "- 10:10 [A](a.md) and [B](b.md)", "- 10:15 [Scan](scan.pdf)", "- 10:20 [Mail](mailto:a@b.md)", "- 10:25 [CDN](//example.com/a.md)"];
    expect(quickEntries(`${real.join("\n")}\n`).map(e => e.raw)).toEqual(real);
    const [entry] = quickEntries("- 09:15 Something\n");
    for (const [title, target] of [["A [b]", "<a b.md>"], ["C:\\x", "../x.md"], ["Plan (1)", "<Plan (1).md>"], ["Old", "old.markdown"]]) {
      expect(quickEntries(`${edited(entry.raw, entry, linkEdit(entry, title, target))}\n`), title).toEqual([]);
    }
  });
  it("leaves code, tasks, odd times and filed entries alone", () => {
    expect(quickEntries("```\n- 09:15 code\n```\n- [ ] 09:15 task\n- 25:99 no\n- 9:15 no\n* 09:15 no\n- 09:15 [Hours](Hours.md)\n<!--\n- 09:15 hidden\n-->\n")).toEqual([]);
  });
  it("finds an entry again only when there is no doubt", () => {
    const [a, b] = quickEntries(INBOX);
    expect(findEntry(b, INBOX, `new line\n${INBOX}`)!.line).toBe(b.line + 1);
    expect(findEntry(b, INBOX, INBOX.replace("Second", "Edited"))).toBeNull();
    const twice = "- 09:15 same\n- 09:15 same\n", second = quickEntries(twice)[1];
    expect(findEntry(second, twice, twice)).toBe(second); expect(findEntry(second, twice, "x\n- 09:15 same\n")).toBeNull();
    expect(edited(a.raw, a, taskEdit(a))).toBe(first.replace("- ", "- [ ] ")); expect(edited(a.raw, a, linkEdit(a, "A [b]", "<a b.md>"))).toBe("- 09:15 [A \\[b\\]](<a b.md>)");
  });
  it("offers the inbox and daily notes, the one in front first", () => {
    const files = ["Plan.md", "Inbox.md", "Daily/2026-12-11.md", "Daily/2026-12-12.md", "Daily/list.md"];
    expect(entrySources(files, "Inbox", null, "/r")).toEqual(["Inbox.md", "Daily/2026-12-12.md", "Daily/2026-12-11.md"]);
    expect(entrySources(files, "Inbox.md", "/r/Daily/2026-12-11.md", "/r")[0]).toBe("Daily/2026-12-11.md"); expect(entrySources(files, "Inbox.md", "/r/Plan.md", "/r")[0]).toBe("Inbox.md");
  });
});

let disk: Map<string, string>; let tabs: Map<string, string>; let order: string[]; let deps: EntryDeps;
beforeEach(() => {
  document.body.replaceChildren();
  disk = new Map([["/r/Inbox.md", INBOX], ["/r/Plan.md", "# Plan\n"]]); tabs = new Map(); order = [];
  const read = async (path: string) => { const text = disk.get(path); if (text === undefined) throw new Error("ENOENT"); return text; };
  const snapshot = async (path: string) => { order.push(`snapshot ${path}`); };
  deps = {
    onDisk: read,
    source: { read, snapshot, findOpen: path => tabs.has(path) ? { text: tabs.get(path)!, apply: edits => { order.push(`edit ${path}`); let text = tabs.get(path)!; for (const e of [...edits].reverse()) text = text.slice(0, e.from) + e.insert + text.slice(e.to); tabs.set(path, text); } } : null,
      write: async (path, text, expected) => { if (disk.get(path) !== expected) throw new Error("changed"); order.push(`write ${path}`); disk.set(path, text); } },
    capture: { folder: "/r", read, snapshot, exists: async path => disk.has(path), findOpen: path => tabs.has(path) ? { tabId: path, text: tabs.get(path)! } : null, appendToTab: (id, text) => { tabs.set(id, tabs.get(id)! + text); },
      append: async (folder, relative, text) => { const path = `${folder}/${relative}`; order.push(`append ${path}`); disk.set(path, disk.get(path)! + text); return path; },
      create: async ({ folder, relativeDir, stem, contents }) => { let path = `${folder}/${relativeDir ? `${relativeDir}/` : ""}${stem}.md`; if (disk.has(path)) path = path.replace(".md", " 2.md"); order.push(`create ${path}`); disk.set(path, contents); return path; },
      recordStat: async () => {}, afterWrite: () => {}, refreshExplorer: async () => {} },
  };
});
const job = (n = 0): EntryJob => ({ path: "/r/Inbox.md", source: INBOX, entry: quickEntries(INBOX)[n] });
const plan = { relative: "Plan.md", dir: "", stem: "Plan", starter: "" };

describe("filing an entry", () => {
  it("makes a task with one edit that keeps every line", async () => {
    expect(await makeTask(job(), deps)).toBeNull(); expect(disk.get("/r/Inbox.md")).toBe(INBOX.replace("- 09:15 Confirm", "- [ ] 09:15 Confirm")); expect(order).toEqual(["snapshot /r/Inbox.md", "write /r/Inbox.md"]);
    tabs.set("/r/Inbox.md", INBOX); order = []; await makeTask(job(1), deps); expect(order).toEqual(["edit /r/Inbox.md"]);
  });
  it("saves the destination before the entry becomes a link", async () => {
    const result = await fileEntry(job(), plan, "Plan", false, deps); if ("error" in result) throw new Error(result.error);
    expect(result.unsaved).toBe(false); expect(disk.get("/r/Plan.md")).toBe(`# Plan\n\n${first}\n`); expect(disk.get("/r/Inbox.md")).toBe(INBOX);
    expect(await linkEntry(job(), result.filed, deps)).toBeNull(); expect(disk.get("/r/Inbox.md")).toBe(INBOX.replace(first, "- 09:15 [Plan](Plan.md)"));
    expect(order).toEqual(["snapshot /r/Plan.md", "append /r/Plan.md", "snapshot /r/Inbox.md", "write /r/Inbox.md"]);
  });
  it("waits for an open destination to be saved", async () => {
    tabs.set("/r/Plan.md", "# Plan\ntyped"); const result = await fileEntry(job(), plan, "Plan", false, deps); if ("error" in result) throw new Error(result.error);
    expect(result.unsaved).toBe(true); expect(await linkEntry(job(), result.filed, deps)).toBe("destination"); expect(disk.get("/r/Inbox.md")).toBe(INBOX);
    disk.set("/r/Plan.md", tabs.get("/r/Plan.md")!); expect(await linkEntry(job(), result.filed, deps)).toBeNull();
  });
  it("keeps the entry when the source changed, and a retry adds nothing twice", async () => {
    const result = await fileEntry(job(1), plan, "Plan", false, deps); if ("error" in result) throw new Error(result.error);
    disk.set("/r/Inbox.md", INBOX.replace("Second", "Edited")); expect(await linkEntry(job(1), result.filed, deps)).toBe("changed");
    disk.set("/r/Inbox.md", `# Moved\n${INBOX}`); expect(await linkEntry(job(1), result.filed, deps)).toBeNull();
    expect(disk.get("/r/Plan.md")!.match(/Second in/g)).toHaveLength(1); expect(disk.get("/r/Inbox.md")).toContain("- 09:15 [Plan](Plan.md)");
  });
  it("refuses the source as destination and writes nothing for an entry that is gone", async () => {
    expect(await fileEntry(job(), { ...plan, relative: "inbox.md", stem: "inbox" }, "x", false, deps)).toEqual({ error: "destination" });
    disk.set("/r/Inbox.md", "# Empty\n"); expect(await fileEntry(job(), plan, "Plan", false, deps)).toEqual({ error: "changed" }); expect(order).toEqual([]);
    deps.source.snapshot = async () => { throw new Error("disk full"); }; disk.set("/r/Inbox.md", INBOX); expect(await makeTask(job(), deps)).toBe("failed"); expect(disk.get("/r/Inbox.md")).toBe(INBOX);
  });
});

describe("the sheet", () => {
  const save = vi.fn(), open = vi.fn();
  const show = () => showQuickEntries(document.body, { ...deps, folder: "/r", sources: ["Inbox.md"], notes: () => ["Inbox.md", "Plan.md"], save, open, current: () => true });
  const says = (text: string) => vi.waitFor(() => expect(document.body.textContent).toContain(text));
  const click = (label: string, n = 0) => { const b = [...document.querySelectorAll("button")].filter(b => b.textContent === label)[n]; expect(b, label).toBeTruthy(); b.click(); };
  beforeEach(() => { save.mockReset(); open.mockReset(); });

  it("previews before writing, and Skip leaves the text alone", async () => {
    show(); await says("2 entries"); click("Make task"); await says("+ - [ ] 09:15 Confirm"); click("Skip"); await says("+ - [ ] 09:15 Second"); expect(order).toEqual([]);
    [...document.querySelectorAll("button")].filter(b => b.textContent === "Make task").pop()!.click(); await says("Made a task."); await says("1 entry"); expect(disk.get("/r/Inbox.md")).toContain("- [ ] 09:15 Second");
  });
  it("creates a note under a free name and links the real one", async () => {
    disk.set("/r/Hours.md", "mine"); show(); await says("2 entries"); click("New note…");
    const input = document.querySelector<HTMLInputElement>('input[type="text"]')!; input.value = "Hours"; input.dispatchEvent(new Event("input")); click("Create and link");
    await says("Filed in Hours 2.md."); expect(disk.get("/r/Hours.md")).toBe("mine"); expect(disk.get("/r/Hours 2.md")).toBe(`# Hours\n\n${first}\n`); expect(disk.get("/r/Inbox.md")).toContain("- 09:15 [Hours](<Hours 2.md>)");
  });
  it("asks for the save, reports a partial result and retries only the link", async () => {
    tabs.set("/r/Plan.md", "# Plan\n"); show(); await says("2 entries"); click("Append to note…");
    const row = [...document.querySelectorAll<HTMLElement>("[role=option]")]; expect(row.map(r => r.textContent)).toEqual(["Plan.md"]); row[0].click(); await says("Then in Inbox.md"); click("Append and link");
    save.mockResolvedValueOnce(false); await says("not saved yet"); click("Save Plan.md"); await says("Plan.md was not saved.");
    save.mockImplementation(async () => { disk.set("/r/Plan.md", tabs.get("/r/Plan.md")!); disk.set("/r/Inbox.md", INBOX.replace("Confirm", "Check")); return true; });
    click("Save Plan.md"); await says("Saved to Plan.md. Inbox.md changed, so the original entry remains.");
    disk.set("/r/Inbox.md", INBOX); click("Retry link only"); await says("Filed in Plan.md."); expect(tabs.get("/r/Plan.md")!.match(/Confirm/g)).toHaveLength(1);
  });
});
