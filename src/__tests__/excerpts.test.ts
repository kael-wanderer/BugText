// @vitest-environment jsdom
import { loadProperties } from "../properties/loader";
await loadProperties();
import { beforeEach, describe, expect, it, vi } from "vitest";
import { checkExcerpts, savedExcerpts, type ExcerptInput } from "../capture/excerpts";
import { showExcerptReport } from "../capture/excerpts-view";
import { closeFence, escapeMarkdown, excerptBlock, linkLabel, linkTarget, noteEntry, sourceRef, taskLine } from "../capture/format";
import { createLinkIndex, parseNote, type LinkScan } from "../links/index";
import { renderMarkdown } from "../preview";

const render = (markdown: string) => new DOMParser().parseFromString(renderMarkdown(markdown), "text/html").body;
const PLAN = "# Plan\nIntro words.\n## Opening\nWe open on **Thursday**\nmorning.\n## Booking\nBook a table online.\n";
const NOTES = "/r/Plan.notes.md";
const save = (quote: string, line: number, source = PLAN, comment = "") => { const ref = sourceRef("/r/Plan.md", source, line); return excerptBlock(quote, linkLabel(ref), linkTarget(NOTES, "/r/Plan.md", ref), "2026-12-12", comment); };
const run = async (excerpts: string, source: string | null = PLAN, over: Partial<ExcerptInput> = {}) => {
  const notes = [parseNote(NOTES, excerpts), ...(source === null ? [] : [parseNote("/r/Plan.md", source)])];
  const report = await checkExcerpts({ folder: "/r", notes, skipped: [], capped: false, onDisk: async () => "missing", render, ...over }, () => true);
  return report!.results.map(r => [r.state, r.reason, r.found.map(f => f.line)]);
};

describe("finding saved excerpts", () => {
  it("reads what Capture writes, and leaves tasks, notes and look-alikes out", () => {
    const text = [save("Two\nlines", 4, PLAN, "My own words"), taskLine("Book a table", "Plan.md#booking"), noteEntry("Plan", "Plan.md", "2026-12-12", ""),
      "> By hand\n> — [Plan](Plan.md)\n", "> More after\n> — [Plan](Plan.md) · 2026-12-12\n> tail\n", "> — [Plan](Plan.md) · 2026-12-12\n", "```\n> Code\n> — [Plan](Plan.md) · 2026-12-12\n```\n"].join("\n");
    expect(savedExcerpts(parseNote(NOTES, text))).toEqual([{ path: NOTES, line: 3, context: "> — [Plan › Opening](Plan.md#opening) · 2026-12-12", quote: "Two\nlines", target: "Plan.md#opening" }]);
    expect(savedExcerpts(parseNote(NOTES, text.replace(/\n/g, "\r\n")))[0].quote).toBe("Two\nlines");
  });
});

describe("checking them", () => {
  it("matches in the section through wrapping, styling, escapes and code", async () => {
    expect(await run(save("We open on **Thursday** morning.", 4))).toEqual([["matches", "Same text in its section", [4]]]);
    expect(await run(save(escapeMarkdown("We open on Thursday\nmorning."), 4))).toEqual([["matches", "Same text in its section", [4]]]);
    const code = "# Plan\n```js\nconst a = 1;\nb();\n```\n1. First *step*\n2. Next\n";
    expect((await run(save(closeFence("```js\nconst a = 1;"), 2, code), code))[0][0]).toBe("matches");
    expect((await run(save(escapeMarkdown("First step"), 6, code), code))[0]).toEqual(["matches", "Same text in its section", [6]]);
  });
  it("tells moved, changed and repeated passages apart", async () => {
    const moved = PLAN.replace("## Booking\nBook a table online.", "## Booking\n## Reservations\nBook a table online.");
    expect(await run(save("Book a table online.", 7), moved)).toEqual([["elsewhere", "Now under Reservations", [8]]]);
    expect(await run(save("Book a table online.", 7), PLAN.replace("## Booking", "## Reservations"))).toEqual([["elsewhere", "Now under Reservations", [7]]]);
    expect(await run(save("Book a table online.", 7), PLAN.replace("online", "by phone"))).toEqual([["review", "The passage is not in the source as saved", []]]);
    expect(await run(save("Book a table online.", 7), `${PLAN}\nBook a table online.\n`)).toEqual([["review", "2 passages match", [7, 9]]]);
    expect(await run(save("Intro words.", 2), "Intro words.\n# Plan\n## Opening\nIntro words.\n")).toEqual([["review", "2 passages match, none in the linked section", [1, 4]]]);
  });
  it("calls a source missing only when it is", async () => {
    const excerpt = save("Book a table online.", 7);
    expect((await run(excerpt, null))[0][0]).toBe("missing");
    expect((await run(excerpt, null, { skipped: ["/r/Plan.md"] }))[0][0]).toBe("unchecked");
    expect((await run(excerpt, null, { onDisk: async () => { throw new Error("EACCES"); } }))[0][0]).toBe("unchecked");
    const onDisk = vi.fn(async () => "missing" as const);
    for (const target of ["https://x.y/a.md", "../../etc/hosts", "/etc/hosts"]) expect((await run(excerpt.replace("Plan.md#booking", target), null, { onDisk }))[0][0], target).toBe("unchecked");
    expect(onDisk).not.toHaveBeenCalled();
    expect((await run(excerpt.replace("Plan.md#booking", "page.html"), null, { onDisk: async () => "exists" }))[0]).toEqual(["unchecked", "Only Markdown sources can be checked", []]);
  });
});

describe("the report", () => {
  let texts: Map<string, string>; let index: ReturnType<typeof createLinkIndex>; const open = vi.fn();
  beforeEach(async () => {
    document.body.replaceChildren(); open.mockReset();
    texts = new Map([[NOTES, save("Book a table online.", 7) + "\n" + save("<img src=x onerror=1> Thursday", 4)], ["/r/Plan.md", PLAN]]);
    index = createLinkIndex(async () => ({ notes: [...texts].map(([path, text]) => parseNote(path, text)), stamps: {}, skipped: [] } as LinkScan)); await index.ensure("/r");
    showExcerptReport(document.body, { index, notes: () => index.notes(), text: async path => texts.get(path)!, onDisk: async () => "missing", render, open });
  });
  const says = (text: string) => vi.waitFor(() => expect(document.body.textContent).toContain(text));
  const click = (label: string) => { const b = [...document.querySelectorAll("button")].find(b => b.textContent!.includes(label)); expect(b, label).toBeTruthy(); b!.click(); };

  it("shows both passages as text and opens the source at the match", async () => {
    await says("Needs review · 1"); await says("Matches · 1");
    click("<img src=x"); await says("Linked section now"); expect(document.querySelector("img")).toBeNull(); expect(document.body.textContent).toContain("We open on **Thursday**");
    click("Book a table"); click("Open source · line 7"); await vi.waitFor(() => expect(open).toHaveBeenCalledWith("/r/Plan.md", 7)); expect(document.querySelector(".organize-scrim")).toBeNull();
  });
  it("does not jump to a line that changed, marks itself outdated, and closes with the folder", async () => {
    await says("Matches · 1"); click("Book a table");
    texts.set("/r/Plan.md", `new\n${PLAN}`); click("Open source · line 7"); await says("Plan.md changed since the check."); expect(open).not.toHaveBeenCalled();
    index.onFileChanged("/r/Plan.md", texts.get("/r/Plan.md")!); await says("Notes changed since this check.");
    click("Refresh"); await says("Same text in its section");
    index.setFolder("/other"); expect(document.querySelector(".organize-scrim")).toBeNull();
  });
});

it("closes with Escape after a mouse click on a control that then goes away", async () => {
  document.body.replaceChildren();
  const index = createLinkIndex(async () => ({ notes: [], stamps: {}, skipped: [] } as LinkScan)); await index.ensure("/r");
  showExcerptReport(document.body, { index, notes: () => [], text: async () => "", onDisk: async () => "missing", render, open: vi.fn() });
  await vi.waitFor(() => expect(document.body.textContent).toContain("No saved excerpts"));
  const refresh = [...document.querySelectorAll("button")].find(b => b.textContent === "Refresh")!; refresh.focus(); refresh.click();
  await vi.waitFor(() => expect(document.activeElement).not.toBe(document.body));
  document.activeElement!.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  expect(document.querySelector(".organize-scrim")).toBeNull();
});
