import { describe, expect, it, vi } from "vitest";
import { resolvePaletteHit } from "../palette-hit";

const hit = { path: "/notes/plan.md", line: 2, snippet: "before the holiday menu" };
const saved = "# Plan\nThe site goes live before the holiday menu.\n";

describe("resolvePaletteHit", () => {
  it("checks a closed file against the disk", async () => {
    const readDisk = vi.fn(async () => saved);
    expect(await resolvePaletteHit(hit, { openText: () => null, readDisk })).toBe(2);
    expect(readDisk).toHaveBeenCalledWith("/notes/plan.md");
  });

  it("refuses a hit whose line was changed in an open tab but not saved", async () => {
    const readDisk = vi.fn(async () => saved);
    const edited = "# Plan\nThe site goes live before the festive menu.\n";
    expect(await resolvePaletteHit(hit, { openText: () => edited, readDisk })).toBeNull();
    // The disk still has the old line; it must not be used for an open tab.
    expect(readDisk).not.toHaveBeenCalled();
  });

  it("follows a line that unsaved edits moved, when it is the only match", async () => {
    const moved = "# Plan\n\nIntro added.\nThe site goes live before the holiday menu.\n";
    expect(await resolvePaletteHit(hit, { openText: () => moved, readDisk: async () => saved })).toBe(4);
  });

  it("refuses a hit that now matches more than one line in the tab", async () => {
    const twice = "before the holiday menu\nx\nalso before the holiday menu\n";
    expect(await resolvePaletteHit({ ...hit, line: 2 }, { openText: () => twice, readDisk: async () => saved })).toBeNull();
  });

  it("refuses a hit when the file can no longer be read", async () => {
    const readDisk = vi.fn(async () => { throw new Error("No such file"); });
    expect(await resolvePaletteHit(hit, { openText: () => null, readDisk })).toBeNull();
  });

  it("only uses the tab for the file the hit is in", async () => {
    const openText = vi.fn((path: string) => (path === "/notes/other.md" ? "unrelated" : null));
    expect(await resolvePaletteHit(hit, { openText, readDisk: async () => saved })).toBe(2);
    expect(openText).toHaveBeenCalledWith("/notes/plan.md");
  });
});
