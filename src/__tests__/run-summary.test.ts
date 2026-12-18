import { describe, it, expect } from "vitest";
import { diffFolderState, diffScans, type FolderScan, type FolderState } from "../ai/run-summary";

function state(entries: Record<string, [number, number]>): FolderState {
  return new Map(
    Object.entries(entries).map(([path, [mtimeMs, size]]) => [
      path,
      { mtimeMs, size },
    ]),
  );
}

describe("diffFolderState", () => {
  it("detects added, modified, and deleted files", () => {
    const before = state({ "a.md": [1, 10], "b.md": [1, 20], "c.md": [1, 30] });
    const after = state({ "a.md": [1, 10], "b.md": [2, 20], "d.md": [1, 5] });
    expect(diffFolderState(before, after)).toEqual({
      added: ["d.md"],
      modified: ["b.md"],
      deleted: ["c.md"],
    });
  });
  it("treats a size-only change as modified", () => {
    const before = state({ "a.md": [1, 10] });
    const after = state({ "a.md": [1, 11] });
    expect(diffFolderState(before, after).modified).toEqual(["a.md"]);
  });
  it("returns empty arrays when nothing changed", () => {
    const s = state({ "a.md": [1, 10] });
    expect(diffFolderState(s, new Map(s))).toEqual({
      added: [],
      modified: [],
      deleted: [],
    });
  });
});

function scan(entries: Record<string, [number, number]>, over: Partial<FolderScan> = {}): FolderScan {
  return { state: state(entries), failed: new Set(), listed: true, complete: true, ...over };
}

describe("diffScans", () => {
  it("is complete when both scans are", () => {
    const d = diffScans(scan({ "a.md": [1, 1] }), scan({ "a.md": [2, 1], "b.md": [1, 1] }));
    expect(d).toEqual({ added: ["b.md"], modified: ["a.md"], deleted: [], complete: true });
  });
  it("a failed listing reports nothing and is incomplete, not all deleted or added", () => {
    const before = scan({ "a.md": [1, 1] });
    const failed = scan({}, { listed: false, complete: false });
    expect(diffScans(before, failed)).toEqual({ added: [], modified: [], deleted: [], complete: false });
    expect(diffScans(failed, before)).toEqual({ added: [], modified: [], deleted: [], complete: false });
  });
  it("leaves out files that could not be checked and marks the result incomplete", () => {
    const before = scan({ "a.md": [1, 1] });
    const after = scan({}, { failed: new Set(["a.md"]), complete: false });
    expect(diffScans(before, after)).toEqual({ added: [], modified: [], deleted: [], complete: false });
  });
});
