// @vitest-environment jsdom
import { loadProperties } from "../properties/loader";
await loadProperties();
import { beforeEach, describe, expect, it, vi } from "vitest";
import { applyHeadingRename, editableHeading, planHeadingRename, type HeadingPlan } from "../links/heading-rename";
import { showHeadingRename } from "../links/heading-rename-sheet";
import { parseNote } from "../links/index";

const PLAN = "/r/Project plan.md";
const source = "# Plan\n[top](#booking) [enc](#caf%C3%A9)\n## Booking ##\r\ntext\n## Booking\n### Café\n[code]: #booking-1\n`[no](#booking)`\n";
const talk = "[a](Project%20plan.md#booking) [b](<Project plan.md#booking-1>) [c](Project%20plan.md) [d](other.md#booking)";
const notes = () => [parseNote(PLAN, "old copy on disk"), parseNote("/r/talk.md", talk)];
const plan = (line: number, text: string, from = source): HeadingPlan => {
  const result = planHeadingRename(notes(), PLAN, from, line, text, "/r");
  if ("error" in result) throw new Error(result.error);
  return result;
};
const shown = (p: HeadingPlan) => p.notes.flatMap(n => n.edits.map(e => `${n.path.slice(3)}:${e.line} ${e.before} > ${e.insert}`));
const changed = (text: string, edits: { from: number; to: number; insert: string }[]) => [...edits].sort((a, b) => b.from - a.from).reduce((t, e) => t.slice(0, e.from) + e.insert + t.slice(e.to), text);

describe("planning a heading rename", () => {
  it("updates links to it, and to the same-named heading whose number shifts", () => {
    expect(shown(plan(3, "Reservations"))).toEqual([
      "Project plan.md:2 #booking > reservations", "Project plan.md:7 #booking-1 > booking",
      "talk.md:1 Project%20plan.md#booking > reservations", "talk.md:1 Project plan.md#booking-1 > booking",
    ]);
  });
  it("keeps the depth, closing marks, line ending and an encoded link's style", () => {
    const p = plan(3, "  Reservations ");
    expect(changed(source, [{ from: p.heading.from, to: p.heading.to, insert: p.text }])).toContain("\n## Reservations ##\r\ntext");
    expect(shown(plan(6, "Quán cà phê"))).toEqual([`Project plan.md:2 #caf%C3%A9 > ${encodeURIComponent("quán-cà-phê")}`]);
  });
  it("plans no link edit when only case or punctuation changes", () => { expect(plan(3, "BOOKING!").notes).toEqual([]); });
  it("refuses what would not stay one heading", () => {
    const error = (text: string, line = 3, from = source) => { const r = planHeadingRename([], PLAN, from, line, text, "/r"); return "error" in r ? r.error : null; };
    for (const text of ["", "  ", "Booking", "a\nb", "Open <!-- x", "x".repeat(501)]) expect(error(text), text).not.toBeNull();
    expect(error("Trailing ##", 5)).not.toBeNull();
    expect(error("New", 1, "Title\n===\n")).toBe("This heading can only be changed in the editor.");
    expect(editableHeading("```\n# Code\n```", 2)).toBeNull(); expect(editableHeading("# A <!-- x -->", 1)).toBeNull(); expect(editableHeading("#", 1)).toBeNull();
  });
});

function setup(over: { texts?: Record<string, string>; scan?: () => Promise<{ notes: ReturnType<typeof notes>; skipped: number; capped: boolean }> } = {}) {
  let text = source;
  const disk: Record<string, string> = { "/r/talk.md": talk, ...over.texts };
  const order: string[] = [];
  const writer = { findOpen: () => null, read: async (path: string) => disk[path], snapshot: async (path: string) => { order.push(`snapshot ${path}`); }, write: async (path: string, next: string) => { order.push(`write ${path}`); disk[path] = next; } };
  const change = vi.fn((expected: string, edits: { from: number; to: number; insert: string }[]) => { if (expected !== text) return false; order.push("heading"); text = changed(text, edits); return true; });
  const deps = { host: document.body, path: PLAN, name: "Project plan.md", line: 3, folder: "/r", text: () => text, scan: over.scan ?? (async () => ({ notes: notes(), skipped: 0, capped: false })), writer, change, open: vi.fn(), checkLinks: vi.fn() };
  return { deps, writer, change, disk, order, get text() { return text; }, edit: (next: string) => { text = next; } };
}

describe("applying it", () => {
  it("changes the note once, then the others after a Recovery copy", async () => {
    const a = setup();
    expect(await applyHeadingRename(plan(3, "Reservations"), "/r", a.writer, a.change)).toEqual({ links: 4, skipped: [] });
    expect(a.order).toEqual(["heading", "snapshot /r/talk.md", "write /r/talk.md"]); expect(a.change).toHaveBeenCalledTimes(1);
    expect(a.text).toBe("# Plan\n[top](#reservations) [enc](#caf%C3%A9)\n## Reservations ##\r\ntext\n## Booking\n### Café\n[code]: #booking\n`[no](#booking)`\n");
    expect(a.disk["/r/talk.md"]).toBe("[a](Project%20plan.md#reservations) [b](<Project plan.md#booking>) [c](Project%20plan.md) [d](other.md#booking)");
  });
  it("touches nothing else when the note itself changed, and names a note that changed on disk", async () => {
    const stale = setup(); stale.edit("typed"); expect(await applyHeadingRename(plan(3, "New"), "/r", stale.writer, stale.change)).toBeNull(); expect(stale.order).toEqual([]);
    const partial = setup({ texts: { "/r/talk.md": "someone else's text" } });
    expect(await applyHeadingRename(plan(3, "New"), "/r", partial.writer, partial.change)).toEqual({ links: 2, skipped: [{ path: "/r/talk.md", reason: "changed" }] });
    expect(partial.disk["/r/talk.md"]).toBe("someone else's text");
  });
});

describe("rename sheet", () => {
  beforeEach(() => document.body.replaceChildren());
  const click = (label: string) => { const b = [...document.querySelectorAll("button")].find(b => b.textContent === label); expect(b, label).toBeTruthy(); b!.click(); };
  const says = (text: string) => vi.waitFor(() => expect(document.body.textContent).toContain(text));
  const type = (text: string) => { const input = document.querySelector<HTMLInputElement>('[aria-label="New heading"]')!; input.value = text; input.dispatchEvent(new Event("input")); };

  it("previews every change, lets one stay, and writes nothing on Cancel", async () => {
    const a = setup(); showHeadingRename(a.deps); type("Reservations"); click("Preview");
    await says("Links to update · 4"); await says("+ ## Reservations"); expect(a.order).toEqual([]);
    const boxes = document.querySelectorAll<HTMLInputElement>("input[type=checkbox]"); boxes[3].click(); await says("Apply heading and 3 links");
    click("Back"); click("Cancel"); expect(document.querySelector(".organize-scrim")).toBeNull(); expect(a.order).toEqual([]);
  });
  it("reports a partial update by path and offers the link check", async () => {
    const a = setup({ texts: { "/r/talk.md": "changed" } }); showHeadingRename(a.deps); type("Reservations"); click("Preview"); await says("Links to update"); click("Apply heading and 4 links");
    await says("Heading and 2 links updated."); await says("talk.md changed since the preview and was skipped.");
    click("Check folder links"); expect(a.deps.checkLinks).toHaveBeenCalledOnce();
  });
  it("says what was not checked, and starts over when the note changed meanwhile", async () => {
    const a = setup({ scan: async () => ({ notes: notes(), skipped: 2, capped: true }) }); showHeadingRename(a.deps); type("New"); click("Preview");
    await says("2 unreadable or large notes were not checked. Only the first 5,000 files"); expect(document.body.textContent).toContain("Retry");
    a.edit(`${source}more`); click("Apply heading and 4 links"); await says("The note changed. Preview the rename again."); expect(a.order).toEqual([]);
  });
  it("still renames alone when the folder cannot be read", async () => {
    const a = setup({ scan: async () => { throw new Error("/secret"); } }); showHeadingRename(a.deps); type("New"); click("Preview");
    await says("The folder could not be checked for links."); expect(document.body.textContent).not.toContain("/secret");
    for (const box of document.querySelectorAll<HTMLInputElement>("input[type=checkbox]")) box.click();
    click("Apply heading only"); await says("Heading updated."); expect(a.text).toContain("## New ##"); expect(a.text).toContain("[top](#booking)");
  });
});
