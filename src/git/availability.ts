import type { GitRepoInfo } from "./model";

// Whether Source Control is offered for the open folder. One value, changed in
// source-control.ts by setAvailability only.
export type GitAvailability =
  | { kind: "off" } // no folder, or Source Control turned off in Settings
  | { kind: "checking"; folder: string }
  | { kind: "none"; folder: string } // the folder is not in a repository
  | { kind: "error"; folder: string } // the check failed; retried on the next focus
  | { kind: "repo"; folder: string; info: GitRepoInfo };

/** Rechecking the folder already known as a repository keeps it offered meanwhile. */
export function gitCheckStarted(previous: GitAvailability, folder: string): GitAvailability {
  return previous.kind === "repo" && previous.folder === folder ? previous : { kind: "checking", folder };
}

export function gitCheckFinished(folder: string, info: GitRepoInfo): GitAvailability {
  return info.in_repo ? { kind: "repo", folder, info } : { kind: "none", folder };
}

/** One failed check of a known repository keeps it; otherwise wait for a retry. */
export function gitCheckFailed(previous: GitAvailability, folder: string): GitAvailability {
  return previous.kind === "repo" && previous.folder === folder ? previous : { kind: "error", folder };
}
