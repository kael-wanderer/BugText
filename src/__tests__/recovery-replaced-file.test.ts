import { beforeEach, expect, it, vi } from "vitest";

const invoke = vi.fn();
vi.mock("@tauri-apps/api/core", () => ({ invoke: (...args: unknown[]) => invoke(...args) }));
vi.mock("@tauri-apps/plugin-dialog", () => ({ confirm: vi.fn() }));

import { keepReplacedFile, snapshotOnSave } from "../recovery";

let disk: string | Error | null;
let snapshotError: Error | null;
const copies = (): unknown[] => invoke.mock.calls.filter(([command]) => command === "recovery_save_snapshot_labeled")
  .map(([, args]) => [(args as { contents: string }).contents, (args as { label: string }).label]);

beforeEach(() => {
  invoke.mockReset();
  disk = "theirs";
  snapshotError = null;
  invoke.mockImplementation(async (command: string) => {
    if (command === "file_stat") return disk === null ? null : { mtimeMs: 1, size: 1 };
    if (command === "read_file") { if (disk instanceof Error) throw disk; return disk; }
    if (command === "recovery_list_snapshots") return [];
    if (command === "recovery_save_snapshot_labeled" && snapshotError) throw snapshotError;
  });
});

it("keeps the version on disk when the tab was loaded from another one", async () => {
  await keepReplacedFile("/a.md", "loaded", "mine");
  expect(copies()).toEqual([["theirs", "Before overwrite"]]);
});

it("keeps it for a restored draft, whose tab has no loaded text", async () => {
  await keepReplacedFile("/b.md", undefined, "draft");
  expect(copies()).toEqual([["theirs", "Before overwrite"]]);
});

it.each([
  ["the file is what the tab loaded", "theirs", "mine"],
  ["the file already has the new text", "loaded", "theirs"],
])("adds no copy when %s", async (_name, known, next) => {
  await keepReplacedFile("/c.md", known, next);
  expect(copies()).toEqual([]);
});

it("adds no copy when the file is gone", async () => {
  disk = null;
  await keepReplacedFile("/d.md", "loaded", "mine");
  expect(copies()).toEqual([]);
});

it("adds no copy of a version that the last save already put in the history", async () => {
  await snapshotOnSave("/e.md", "theirs");
  await keepReplacedFile("/e.md", "loaded", "mine");
  expect(copies()).toEqual([]);
});

it("stops the save when the copy cannot be stored", async () => {
  snapshotError = new Error("disk full");
  await expect(keepReplacedFile("/f.md", "loaded", "mine")).rejects.toThrow(/not saved.*Save As/s);
});

it("stops the save when the version on disk cannot be read", async () => {
  disk = new Error("stream did not contain valid UTF-8");
  await expect(keepReplacedFile("/g.md", "loaded", "mine")).rejects.toThrow(/not saved.*Save As/s);
});
