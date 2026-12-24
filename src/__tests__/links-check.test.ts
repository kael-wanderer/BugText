// @vitest-environment jsdom
import { loadProperties } from "../properties/loader";
await loadProperties();
import { beforeEach, describe, expect, it, vi } from "vitest";
import { checkLinks, isComplete, type CheckInput } from "../links/check";
import { createLinkCheck } from "../links/check-view";
import { createLinkIndex, parseNote, type LinkScan } from "../links/index";

const note = (name: string, text: string) => parseNote(`/r/${name}`, text);
const input = (over: Partial<CheckInput> = {}): CheckInput => ({ folder: "/r", notes: [], skipped: [], capped: false, onDisk: async () => "missing", ...over });
const always = () => true;
const found = async (over: Partial<CheckInput>) => (await checkLinks(input(over), always))!.issues.map(i => `${i.path.slice(3)}:${i.line} ${i.target} ${i.kind}`);

describe("folder link check", () => {
  it("finds missing notes and headings, and accepts everything that resolves", async () => {
    const notes = [
      note("plan.md", "# Café\n## Booking\n## Booking\n[here](#caf%C3%A9) [second](#booking-1) [gone](#old)\n[web](https://x.y/z.md) ![image](no.md)\n`[code](none.md)`\n```\n[fenced](none.md)\n```\n"),
      note("sub/talk.md", "[a](../plan.md#booking) [b](<../plan.md#prices>)\n[c](Options.md)\n[ref]: ../lost.md\n[file](data.csv)"),
    ];
    expect(await found({ notes })).toEqual(["plan.md:4 #old heading", "sub/talk.md:1 ../plan.md#prices heading", "sub/talk.md:2 Options.md note", "sub/talk.md:3 ../lost.md note"]);
  });

  it("calls nothing missing that it could not check", async () => {
    const notes = [note("a.md", "[big](big.md) [hidden](.x/h.md) [head](.x/h.md#t) [denied](no.md) [gone](gone.md)")];
    const onDisk = vi.fn(async (path: string) => path.includes(".x") ? "exists" as const : path.includes("no.md") ? "unknown" as const : "missing" as const);
    expect(await found({ notes, skipped: ["/r/big.md"], onDisk })).toEqual(["a.md:1 big.md unverified", "a.md:1 .x/h.md#t unverified", "a.md:1 no.md unverified", "a.md:1 gone.md note"]);
    expect(onDisk).toHaveBeenCalledTimes(3);
  });

  it("is complete only when every note and link was checked", async () => {
    const clean = [note("a.md", "[b](b.md)"), note("b.md", "")];
    const run = async (over: Partial<CheckInput>) => isComplete((await checkLinks(input({ notes: clean, ...over }), always))!);
    expect(await run({})).toBe(true);
    expect(await run({ skipped: ["/r/x.md"] })).toBe(false); expect(await run({ capped: true })).toBe(false);
    expect(await run({ notes: [note("a.md", "[b](b.md)")], onDisk: async () => { throw new Error("EACCES"); } })).toBe(false);
  });

  it("stops between batches, and goes through 2,000 notes", async () => {
    const notes = Array.from({ length: 2000 }, (_, i) => note(`n${i}.md`, `# T\n[next](n${(i + 1) % 2000}.md#t)`));
    let live = true; const progress = vi.fn(() => { live = false; });
    expect(await checkLinks(input({ notes }), () => live, progress)).toBeNull(); expect(progress).toHaveBeenCalledTimes(1);
    expect((await checkLinks(input({ notes }), always))).toMatchObject({ checked: 2000, links: 2000, issues: [] });
  });
});

describe("link report", () => {
  let host: HTMLElement; let texts: Map<string, string>; let index: ReturnType<typeof createLinkIndex>; let skipped: string[];
  const open = vi.fn(), back = vi.fn();
  beforeEach(async () => {
    host = document.createElement("div"); document.body.replaceChildren(host); open.mockReset(); back.mockReset(); skipped = [];
    texts = new Map([["/r/a.md", "# A\n[gone](%3Cimg%20src=x%3E.md)\n[x](b.md#old)"], ["/r/b.md", "# B"]]);
    index = createLinkIndex(async () => ({ notes: [...texts].map(([path, text]) => parseNote(path, text)), stamps: {}, skipped } as LinkScan));
    await index.ensure("/r");
  });
  const show = () => createLinkCheck(host, { index, notes: () => index.notes(), text: async path => texts.get(path)!, onDisk: async () => "missing", open, back });
  const says = (text: string) => vi.waitFor(() => expect(host.textContent).toContain(text));
  const click = (label: string) => { const b = [...host.querySelectorAll("button")].find(b => b.textContent === label || b.textContent!.startsWith(label)); expect(b, label).toBeTruthy(); b!.click(); };

  it("groups by note, filters, and opens the line", async () => {
    show(); await says("2 issues"); expect(host.textContent).toContain("2 notes checked · 0 skipped");
    expect(host.querySelector("img")).toBeNull(); expect(host.textContent).toContain("<img src=x>.md");
    click("Missing headings · 1"); expect(host.querySelectorAll(".link-panel-row")).toHaveLength(1);
    click("Missing heading · line 3"); await vi.waitFor(() => expect(open).toHaveBeenCalledWith("/r/a.md", 3));
  });

  it("asks for a refresh when the line changed, and follows one that moved", async () => {
    show(); await says("2 issues");
    texts.set("/r/a.md", "# A\n\n[gone](%3Cimg%20src=x%3E.md)\nrewritten");
    click("Missing heading · line"); await says("a.md changed since the check. Refresh to check it again."); expect(open).not.toHaveBeenCalled();
    click("Missing note · line 2"); await vi.waitFor(() => expect(open).toHaveBeenCalledWith("/r/a.md", 3));
  });

  it("marks itself out of date, and says all clear only for a complete check", async () => {
    texts = new Map([["/r/a.md", "[b](b.md)"], ["/r/b.md", "# B"]]); await index.refresh(); skipped = ["/r/big.md"];
    show(); await says("No broken links found · Some references remain unverified"); expect(host.textContent).toContain("1 skipped");
    skipped = []; click("Retry"); await says("All local links resolve");
    index.onFileChanged("/r/b.md", "# New"); await says("Notes changed since this check.");
  });

  it("goes back when the folder changes", async () => {
    show(); await says("2 issues"); index.setFolder("/other"); expect(back).toHaveBeenCalledOnce();
  });
});
