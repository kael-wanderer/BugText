import { describe, expect, it } from "vitest";
import { SearchRun } from "../search-run";

describe("search run", () => {
  it("reports limits and stopped progress", () => {
    const run = new SearchRun();
    run.phase = "stopped"; run.pdfTotal = 9; run.pdfDone = 3;
    run.walkLimit = true; run.hitLimit = true;
    expect(run.status).toBe("Stopped · No results · 6 PDFs not searched");
    expect(run.notes).toContain("Searched the first 5,000 files of this folder.");
    expect(run.notes).toContain("Showing the first 500 results. Refine the search to see the rest.");
  });
  it("says no results and uses singular counts", () => {
    const run = new SearchRun();
    run.phase = "done";
    expect(run.status).toBe("No results");
    run.add([{ path: "/a", relative: "a", line: 1, snippet: "x", match_start: 0, match_end: 1 }]);
    expect(run.status).toBe("1 result in 1 file");
    run.phase = "stopped"; run.pdfTotal = 2; run.pdfDone = 1;
    expect(run.status).toBe("Stopped · 1 result in 1 file · 1 PDF not searched");
  });
  it("caps accumulated text and PDF hits at 500", () => {
    const run = new SearchRun();
    const hit = { path: "/a", relative: "a", line: 1, snippet: "x", match_start: 0, match_end: 1 };
    run.add(Array.from({ length: 499 }, () => hit));
    run.add([hit, hit]);
    expect(run.hits).toHaveLength(500);
    expect(run.hitLimit).toBe(true);
  });
});

describe("announcementFor", () => {
  const hit = (relative: string) => ({ path: "/a/" + relative, relative, line: 1, snippet: "x", match_start: 0, match_end: 1 });
  it("is silent while running and summarises the final state once", () => {
    const run = new SearchRun(); run.phase = "text"; expect(run.announcementFor([])).toBe("");
    run.phase = "done"; expect(run.announcementFor([hit("a.md"), hit("a.md"), hit("b.md")])).toBe("3 matches in 2 files");
    expect(run.announcementFor([hit("a.md")])).toBe("1 match in 1 file");
    expect(run.announcementFor([])).toBe("No matches");
  });
  it("reports the hit limit and incomplete PDF searches", () => {
    const run = new SearchRun(); run.phase = "done"; run.hitLimit = true; expect(run.announcementFor([hit("a.md")])).toBe("Stopped at 500 matches — refine the search");
    const pdf = new SearchRun(); pdf.phase = "done"; pdf.pdfTotal = 3; pdf.pdfDone = 3; pdf.pdfFailures = 2;
    expect(pdf.announcementFor([])).toBe("No matches. Incomplete: PDF search failed for 2 files");
    pdf.phase = "stopped"; pdf.pdfDone = 1; expect(pdf.announcementFor([hit("a.md")])).toContain("2 PDFs not searched");
  });
});
