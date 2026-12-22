// @vitest-environment jsdom
import { beforeEach, expect, it, vi } from "vitest";

const invoke = vi.hoisted(() => vi.fn());
vi.mock("@tauri-apps/api/core", () => ({ invoke }));
import { pickExportPath, pickImagePath, pickOpenPath, pickSavePath, writeSettingsFile } from "../files";
import { pickFiles, pickFolder } from "../pickers";
import { knownPaths } from "../known-paths";

beforeEach(() => { invoke.mockReset(); localStorage.clear(); });

it("opens a document to edit, and an image only to read", async () => {
  invoke.mockResolvedValueOnce(["/n/a.md"]).mockResolvedValueOnce(["/n/a.png"]);
  expect(await pickOpenPath()).toBe("/n/a.md");
  expect(await pickImagePath()).toBe("/n/a.png");
  expect(invoke.mock.calls.map(([name, args]) => [name, args.purpose, args.multiple])).toEqual([["pick_open", "document", false], ["pick_open", "read", false]]);
});
it("gives null or nothing when a panel is cancelled", async () => {
  invoke.mockResolvedValueOnce([]).mockResolvedValueOnce([]).mockResolvedValueOnce(null).mockResolvedValueOnce(null);
  expect(await pickOpenPath()).toBeNull();
  expect(await pickFiles()).toEqual([]);
  expect(await pickFolder()).toBeNull();
  expect(await pickSavePath()).toBeNull();
});
it("suggests an export's name and marks it as an export", async () => {
  invoke.mockResolvedValue("/n/Plan.pdf");
  await pickExportPath("pdf", "/n/Plan.md");
  expect(invoke).toHaveBeenCalledWith("pick_save", { filters: [{ name: "PDF", extensions: ["pdf"] }], purpose: "export", defaultPath: "/n/Plan.pdf" });
  await pickExportPath("pdf");
  expect(invoke).toHaveBeenLastCalledWith("pick_save", expect.objectContaining({ defaultPath: null }));
});
it("saves settings by name, without a path", async () => {
  await writeSettingsFile("agent", "{}");
  expect(invoke).toHaveBeenCalledWith("write_settings_file", { file: "agent", contents: "{}" });
});
it("collects what earlier versions remember: Recents and the open tabs", () => {
  expect(knownPaths()).toEqual([]);
  localStorage.setItem("bugtext.recent", JSON.stringify({ files: ["/n/a.md", 3], folders: ["/n"] }));
  localStorage.setItem("bugtext.ui", JSON.stringify({ folder: "/work", windows: [{ files: [{ path: "/n/a.md" }, { path: "/x/b.md" }] }, { files: [] }] }));
  expect(knownPaths()).toEqual(["/n/a.md", "/n", "/work", "/x/b.md"]);
});
