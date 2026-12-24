import { beforeEach, expect, it, vi } from "vitest";
import { createLinkIndex, parseNote } from "../links/index";
import { loadProperties } from "../properties/loader";
import { noteBacklinks } from "../mcp/backlinks";

const files: Record<string, string> = {
  "/notes/plan.md": "# Plan\n[self](#plan)",
  "/notes/b.md": "intro\n\nsee [the plan](plan.md#plan) today",
  "/notes/sub/a.md": "[up](../plan.md) and [again](../plan.md)",
  "/notes/private/c.md": "[secret](../plan.md)",
  "/notes/other.md": "[b](b.md)",
};
let extra: { skipped?: string[]; capped?: boolean } = {};
const scan = vi.fn(async () => ({ notes: Object.entries(files).map(([path, source]) => parseNote(path, source)), skipped: [], stamps: {}, ...extra }));
beforeEach(async () => { extra = {}; await loadProperties(); });
const none = () => false;

it("lists links from other notes by path and line, with the line they are on", async () => {
  expect(await noteBacklinks(createLinkIndex(scan), "/notes", "plan.md", none)).toEqual({ incomplete: false, links: [
    { path: "/notes/b.md", line: 3, text: "the plan", context: "see [the plan](plan.md#plan) today" },
    { path: "/notes/private/c.md", line: 1, text: "secret", context: "[secret](../plan.md)" },
    { path: "/notes/sub/a.md", line: 1, text: "up", context: "[up](../plan.md) and [again](../plan.md)" },
    { path: "/notes/sub/a.md", line: 1, text: "again", context: "[up](../plan.md) and [again](../plan.md)" },
  ] });
});

it("leaves out notes that are never sent to AI", async () => {
  const { links } = await noteBacklinks(createLinkIndex(scan), "/notes", "plan.md", path => path.startsWith("/notes/private/"));
  expect(links.map(l => l.path)).not.toContain("/notes/private/c.md");
  expect(links).toHaveLength(3);
});

it("cuts a long line", async () => {
  files["/notes/long.md"] = `[x](plan.md) ${"word ".repeat(100)}`;
  const { links } = await noteBacklinks(createLinkIndex(scan), "/notes", "plan.md", none);
  delete files["/notes/long.md"];
  expect(links.find(l => l.path === "/notes/long.md")!.context.length).toBe(240);
});

it.each([["capped", { capped: true }], ["skipped", { skipped: ["/notes/huge.md"] }]])("says the list may be incomplete when notes were %s", async (_name, part) => {
  extra = part;
  expect((await noteBacklinks(createLinkIndex(scan), "/notes", "plan.md", none)).incomplete).toBe(true);
});

it("refuses to answer from another folder opened meanwhile", async () => {
  const index = createLinkIndex(async () => { index.setFolder("/elsewhere"); return { notes: [], skipped: [] }; });
  await expect(noteBacklinks(index, "/notes", "plan.md", none)).rejects.toThrow("folder changed");
});
