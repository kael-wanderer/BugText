import { beforeEach, expect, it, vi } from "vitest";
const fail = vi.hoisted(() => ({ save: false, list: false, remove: false }));
const invoke = vi.hoisted(() => vi.fn(async (command: string) => {
  if (command.startsWith("recovery_save_snapshot") && fail.save) throw new Error("disk full");
  if (command === "recovery_list_snapshots") {
    if (fail.list) throw new Error("list failed");
    return [];
  }
  if (command === "recovery_delete_snapshots" && fail.remove) throw new Error("delete failed");
  return undefined;
}));
vi.mock("@tauri-apps/api/core", () => ({ invoke }));
vi.mock("@tauri-apps/plugin-dialog", () => ({ confirm: vi.fn() }));
vi.mock("../compareview", () => ({ showComparison: vi.fn() }));
import { manualSnapshot } from "../recovery";

beforeEach(() => { fail.save = false; fail.list = false; fail.remove = false; invoke.mockClear(); });

it("rejects a required snapshot when the copy cannot be saved", async () => {
  fail.save = true;
  await expect(manualSnapshot("/notes/a.md", "text", "Before edit", true)).rejects.toThrow("disk full");
});

it("resolves a required snapshot once saved, even if pruning old copies fails", async () => {
  fail.list = true;
  await expect(manualSnapshot("/notes/a.md", "text", "Before edit", true)).resolves.toBeUndefined();
  fail.list = false;
  fail.remove = true;
  await expect(manualSnapshot("/notes/b.md", "text", "Before edit", true)).resolves.toBeUndefined();
});

it("keeps optional snapshots best-effort", async () => {
  fail.save = true;
  await expect(manualSnapshot("/notes/a.md", "text")).resolves.toBeUndefined();
});
