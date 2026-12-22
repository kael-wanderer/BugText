import { loadRecent } from "./recent";
import { loadState } from "./state";

/** Files and folders this Mac already used with BugText, for the first fill of the list
 *  of chosen paths (path_grants.rs). Rust takes it once and never again. */
export function knownPaths(): string[] {
  const recent = loadRecent();
  const ui = loadState();
  const paths: unknown[] = [...recent.files, ...recent.folders, ui.folder, ...ui.windows.flatMap((pane) => pane.files.map((file) => file.path))];
  return [...new Set(paths.filter((path): path is string => typeof path === "string" && path !== ""))];
}
