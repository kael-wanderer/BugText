import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";

const invoke = vi.hoisted(() => vi.fn(async () => undefined));
vi.mock("@tauri-apps/api/core", () => ({ invoke }));

import { NOT_ALLOWED, saveDocument, saveFailure } from "../files";
import { ERROR_TEXT } from "../git/model";

const OWN = new Map([["/c/settings.json", "settings"], ["/c/ai-actions.json", "actions"]] as const);

describe("saving a document", () => {
  beforeEach(() => invoke.mockClear());

  it("saves BugText's own files by name, never by path", async () => {
    await saveDocument("/c/ai-actions.json", "{}", OWN);
    expect(invoke).toHaveBeenCalledWith("write_settings_file", { file: "actions", contents: "{}" });
    expect(invoke).toHaveBeenCalledTimes(1);
  });

  it("saves any other file by path", async () => {
    await saveDocument("/n/a.md", "x", OWN);
    expect(invoke.mock.calls).toEqual([["save_file", { path: "/n/a.md", contents: "x" }]]);
  });
});

describe("a save the owner did not allow", () => {
  it("is told as unsaved changes; any other failure keeps its own text", () => {
    expect(saveFailure(NOT_ALLOWED, "budget.md")).toBe("Not saved. budget.md still has unsaved changes.");
    expect(saveFailure(new Error(NOT_ALLOWED), "budget.md")).toBe("Not saved. budget.md still has unsaved changes.");
    expect(saveFailure("disk full", "budget.md")).toBeNull();
  });

  it("uses the same text as Rust", () => {
    const rust = readFileSync("src-tauri/src/path_grants.rs", "utf8");
    expect(rust).toContain(`NOT_ALLOWED: &str = ${JSON.stringify(NOT_ALLOWED)};`);
  });

  it("has a text for Git", () => {
    expect(ERROR_TEXT.not_allowed).toBe("You didn't allow Git to change this folder.");
  });
});
