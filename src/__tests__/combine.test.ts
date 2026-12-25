// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
vi.mock("../render-extras", () => ({ enhancePreview: vi.fn(async () => {}) }));
import { chapterTitle, combineChapters } from "../export/combine";
import { explorerOrder, readNote, summarize, type NoteDeps } from "../export/combine-check";
import { missingImages } from "../export/checks";
import { renderExportArticle } from "../export-render";

const chapter = async (path: string, text: string) => ({ path, text, root: await renderExportArticle(text, { rasterizeSvg: false, calloutFallback: true }) });
async function combined(notes: Record<string, string>): Promise<HTMLElement> {
  const chapters = [];
  for (const [path, text] of Object.entries(notes)) chapters.push(await chapter(`/r/${path}`, text));
  return new DOMParser().parseFromString(combineChapters(chapters, "/r"), "text/html").body;
}
const headings = (body: HTMLElement) => [...body.querySelectorAll("h1,h2,h3,h4,h5,h6")].map(h => `${h.tagName[1]} ${h.textContent}`);
const target = (body: HTMLElement, label: string) => {
  const link = [...body.querySelectorAll("a")].find(a => a.textContent === label);
  const id = link?.getAttribute("href")?.slice(1);
  return id ? body.querySelector(`[id="${id}"]`) : null;
};

describe("chapter titles", () => {
  const title = async (path: string, text: string) => { const c = await chapter(path, text); return chapterTitle(c.root, c.path, c.text); };
  it("takes the first heading, then the title property, then the file name", async () => {
    expect(await title("/r/a.md", "---\ntitle: Property\n---\n# Kế hoạch\n\ntext")).toEqual({ title: "Kế hoạch", heading: true, unreadable: false });
    expect(await title("/r/a.md", "---\ntitle: Property\n---\ntext\n\n# Later")).toEqual({ title: "Property", heading: false, unreadable: false });
    expect(await title("/r/x/v1.2 plan.md", "## Only a section")).toEqual({ title: "v1.2 plan", heading: false, unreadable: false });
  });
  it("says when the properties could not be read", async () => {
    expect(await title("/r/a.md", "---\ntitle: T\nsummary: one: two\n---\ntext")).toEqual({ title: "a", heading: false, unreadable: true });
  });
});

describe("joining notes", () => {
  it("makes each note a chapter and keeps the title out of its text", async () => {
    const body = await combined({ "a.md": "# One\n\n## Part\n\nx", "b.md": "---\ntitle: Two\n---\n## Part\n\ny" });
    expect(headings(body)).toEqual(["1 One", "2 Part", "1 Two", "2 Part"]);
  });
  it("moves headings down when a note has more top headings", async () => {
    const body = await combined({ "a.md": "# One\n\n# Again\n\n## Below\n\n###### Six" });
    expect(headings(body)).toEqual(["1 One", "2 Again", "3 Below", "6 Six"]);
  });
  it("gives every id once and points links at the right chapter and heading", async () => {
    const body = await combined({
      "a/one.md": "# Một\n\n## Tổng quan\n\n[two](../b/two.md) [second](../b/two.md#overview-1) [own](#tổng-quan) [title](../b/two.md#two) [no heading](../b/two.md#gone)",
      "b/two.md": "# Two\n\n## Overview\n\n## Overview\n\nlast [back](<../a/one.md#tổng-quan>)",
    });
    const ids = [...body.querySelectorAll("[id]")].map(e => e.id);
    expect(new Set(ids).size).toBe(ids.length);
    const second = [...body.querySelectorAll("h2")].filter(h => h.textContent === "Overview")[1];
    const two = [...body.querySelectorAll("h1")][1];
    expect(target(body, "second")).toBe(second);
    for (const label of ["two", "title", "no heading"]) expect(target(body, label), label).toBe(two);
    expect(target(body, "own")?.textContent).toBe("Tổng quan"); expect(target(body, "back")).toBe(target(body, "own"));
  });
  it("turns links to other notes and files into text and keeps web links", async () => {
    const body = await combined({ "a.md": "[gone](b.md) [file](x.pdf) [web](https://example.com) [mail](mailto:a@b.c) [bad](javascript:alert(1))" });
    expect([...body.querySelectorAll("a")].map(a => a.getAttribute("href"))).toEqual(["https://example.com", "mailto:a@b.c"]);
    expect(body.textContent).toContain("gone file web mail");
  });
  it("names pictures from the open folder, so equal names stay apart", async () => {
    const body = await combined({ "a/one.md": "![p](image.png) ![q](<../shared/my pic.png>)", "b/two.md": "![r](./image.png)" });
    expect([...body.querySelectorAll("img")].map(i => i.getAttribute("src"))).toEqual(["a/image.png", "shared/my%20pic.png", "b/image.png"]);
  });
  it("leaves out pictures outside the folder and keeps web and embedded ones", async () => {
    const body = await combined({ "a.md": "![secret](../../etc/x.png) ![abs](/etc/y.png) ![w](https://e.com/w.png) ![d](data:image/png;base64,AA)" });
    expect([...body.querySelectorAll("img")].map(i => i.getAttribute("src"))).toEqual(["https://e.com/w.png", "data:image/png;base64,AA"]);
    expect(body.textContent).toContain("secret"); expect(body.innerHTML).not.toContain("etc/");
  });
  it("keeps the footnotes of each chapter", async () => {
    const body = await combined({ "a.md": "x[^1]\n\n[^1]: First foot", "b.md": "y[^1]\n\n[^1]: Second foot" });
    const text = body.textContent!;
    expect(text.indexOf("First foot")).toBeLessThan(text.indexOf("y")); expect(text).toContain("Second foot");
  });
  it("shows note titles as text", async () => {
    const body = await combined({ "a.md": "---\ntitle: '<img src=x onerror=1>'\n---\nx" });
    expect(body.querySelector("img")).toBeNull(); expect(body.querySelector("h1")!.textContent).toBe("<img src=x onerror=1>");
  });
});

describe("checking notes", () => {
  const deps = (files: Record<string, string>, over: Partial<NoteDeps> = {}): NoteDeps => ({
    folder: "/r", read: async path => { if (!(path in files)) throw new Error("gone"); return { text: files[path], dirty: path === "/r/dirty.md" }; },
    stat: async path => { if (!path.endsWith("here.png")) throw new Error("no"); return {}; },
    library: async () => ({ status: "none" }), ...over,
  });
  it("lists links in order, once, and knows a note that is only a list", async () => {
    const list = await readNote("/r/order.md", deps({ "/r/order.md": "# Order\n\n1. [B](b.md)\n2. [A](x/a.md#part)\n3. [B again](b.md)\n\n[web](https://e.com)" }));
    expect(list).toMatchObject({ links: ["/r/b.md", "/r/x/a.md"], onlyLinks: true });
    expect(await readNote("/r/n.md", deps({ "/r/n.md": "See [B](b.md) first." }))).toMatchObject({ links: ["/r/b.md"], onlyLinks: false });
    expect(await readNote("/r/e.md", deps({ "/r/e.md": "# Empty" }))).toMatchObject({ onlyLinks: false });
  });
  it("reports unreadable notes, missing pictures, unsaved text and left-out links", async () => {
    const d = deps({ "/r/dirty.md": "![a](here.png) ![b](../out.png) ![c](sub/no.png) [x](x.md) [y](y.md)", "/r/x.md": "[y](y.md)" });
    const infos = await Promise.all(["/r/dirty.md", "/r/x.md", "/r/nope.md"].map(p => readNote(p, d)));
    expect(summarize(infos)).toEqual({ unread: ["/r/nope.md"], missing: ["../out.png", "sub/no.png"], leftOut: 1, dirty: 1, libraries: [], cites: false, badLibrary: false });
  });
  it("finds different reference files, only for notes that cite", async () => {
    const d = deps({ "/r/a.md": "[@x]", "/r/b.md": "[@y]", "/r/c.md": "plain" }, { library: async path => ({ status: "ok", library: { path: path.replace(".md", ".bib"), entries: new Map() } }) });
    const infos = await Promise.all(["/r/a.md", "/r/b.md", "/r/c.md"].map(p => readNote(p, d)));
    expect(summarize(infos).libraries).toEqual(["/r/a.bib", "/r/b.bib"]);
  });
  it("orders notes like the Explorer: folders first, then names without case", () => {
    expect(explorerOrder(["b.md", "A.md", "z/2.md", "z/a/1.md", "c/x.md"])).toEqual(["c/x.md", "z/a/1.md", "z/2.md", "A.md", "b.md"]);
  });
});

it("one-note export also reports a missing picture above the note's folder", async () => {
  const stat = vi.fn(async (path: string) => { if (path === "/r/images/ok.png") return {}; throw new Error("no"); });
  expect(await missingImages("![a](../images/ok.png) ![b](../images/no.png)", "/r/notes/a.md", stat)).toEqual(["../images/no.png"]);
});
