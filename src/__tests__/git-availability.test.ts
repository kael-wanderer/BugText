import { expect, it } from "vitest";
import { gitCheckFailed, gitCheckFinished, gitCheckStarted, type GitAvailability } from "../git/availability";
import type { GitRepoInfo } from "../git/model";

const info = { in_repo: true } as GitRepoInfo;
const repo: GitAvailability = { kind: "repo", folder: "/a", info };

it("keeps a known repository offered while it is checked again", () => {
  expect(gitCheckStarted(repo, "/a")).toBe(repo);
  expect(gitCheckStarted(repo, "/b")).toEqual({ kind: "checking", folder: "/b" });
  expect(gitCheckStarted({ kind: "off" }, "/a")).toEqual({ kind: "checking", folder: "/a" });
});

it("keeps a known repository after one failed check, and marks others for a retry", () => {
  expect(gitCheckFailed(repo, "/a")).toBe(repo);
  expect(gitCheckFailed(repo, "/b")).toEqual({ kind: "error", folder: "/b" });
  expect(gitCheckFailed({ kind: "checking", folder: "/a" }, "/a")).toEqual({ kind: "error", folder: "/a" });
});

it("tells a repository from a plain folder", () => {
  expect(gitCheckFinished("/a", info)).toEqual(repo);
  expect(gitCheckFinished("/a", { in_repo: false } as GitRepoInfo)).toEqual({ kind: "none", folder: "/a" });
});
