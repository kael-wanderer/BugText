import { describe, expect, it, vi } from "vitest";
import { companionPath, findCompanion, sharedCompanionPath } from "../capture/paths";

const files = (all: Record<string, string>) => vi.fn(async (path: string) => all[path] ?? null);
const about = (name: string) => `---\nabout: ${JSON.stringify(name)}\n---\n\n# Notes on Page\n`;

describe("companion notes of an HTML page", () => {
  it("keep the page's extension, so page.md and page.html have their own", () => {
    expect(companionPath("site/page.html")).toBe("site/page.html.notes.md");
    expect(companionPath("site/Page.HTM")).toBe("site/Page.HTM.notes.md");
    expect(companionPath("site/page.md")).toBe("site/page.notes.md");
    expect(companionPath("site/page.html.notes.md")).toBeNull();
  });
  it("were shared with the Markdown file up to build 299", () => {
    expect(sharedCompanionPath("site/page.html")).toBe("site/page.notes.md");
    expect(sharedCompanionPath("site/page.md")).toBeNull();
  });
});

describe("findCompanion", () => {
  it("keeps using an older file that is about this page", async () => {
    expect(await findCompanion("s/page.html", files({ "s/page.notes.md": about("page.html") }))).toBe("s/page.notes.md");
  });
  it("reads the older file's about line with Windows line ends and without quotes", async () => {
    expect(await findCompanion("page.html", files({ "page.notes.md": "---\r\nabout: page.html\r\n---\r\n" }))).toBe("page.notes.md");
  });
  it("leaves an older file that is about the Markdown note, or says nothing", async () => {
    expect(await findCompanion("page.html", files({ "page.notes.md": about("page.md") }))).toBe("page.html.notes.md");
    expect(await findCompanion("page.html", files({ "page.notes.md": "# Mine\n\nabout: \"page.html\"\n" }))).toBe("page.html.notes.md");
  });
  it("prefers the page's own file when both exist", async () => {
    expect(await findCompanion("page.html", files({ "page.notes.md": about("page.html"), "page.html.notes.md": "" }))).toBe("page.html.notes.md");
  });
  it("starts the new file when there is none", async () => {
    expect(await findCompanion("page.html", files({}))).toBe("page.html.notes.md");
  });
  it("reads nothing for a Markdown note", async () => {
    const read = files({});
    expect(await findCompanion("page.md", read)).toBe("page.notes.md");
    expect(read).not.toHaveBeenCalled();
  });
});
