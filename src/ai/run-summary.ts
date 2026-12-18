import { invoke } from "@tauri-apps/api/core";

export type FileStat = { mtimeMs: number; size: number };
export type FolderState = Map<string, FileStat>;

export type FolderDiff = {
  added: string[];
  modified: string[];
  deleted: string[];
};

export function diffFolderState(
  before: FolderState,
  after: FolderState,
): FolderDiff {
  const added: string[] = [];
  const modified: string[] = [];
  const deleted: string[] = [];
  for (const [path, stat] of after) {
    const prev = before.get(path);
    if (!prev) added.push(path);
    else if (prev.mtimeMs !== stat.mtimeMs || prev.size !== stat.size) {
      modified.push(path);
    }
  }
  for (const path of before.keys()) {
    if (!after.has(path)) deleted.push(path);
  }
  return {
    added: added.sort(),
    modified: modified.sort(),
    deleted: deleted.sort(),
  };
}

export type FolderScan = {
  state: FolderState;
  /** Files that were listed but could not be checked. */
  failed: Set<string>;
  /** False when the folder listing itself failed (nothing is known). */
  listed: boolean;
  /** False when the listing failed or any file could not be checked. */
  complete: boolean;
};

/**
 * Compare two scans. Files that could not be checked in either scan are left
 * out (they would look added or deleted), and `complete` says whether the
 * list can be trusted to cover every file.
 */
export function diffScans(
  before: FolderScan,
  after: FolderScan,
): FolderDiff & { complete: boolean } {
  const skip = new Set([...before.failed, ...after.failed]);
  const keep = (state: FolderState): FolderState =>
    new Map([...state].filter(([path]) => !skip.has(path)));
  const complete = before.complete && after.complete;
  if (!before.listed || !after.listed)
    return { added: [], modified: [], deleted: [], complete };
  return {
    ...diffFolderState(keep(before.state), keep(after.state)),
    complete,
  };
}

/** Snapshot the file mtimes/sizes under `dir` so a later scan can be diffed. */
export async function captureFolderState(dir: string): Promise<FolderScan> {
  const state: FolderState = new Map();
  const failed = new Set<string>();
  let listed = true;
  try {
    const files = await invoke<string[]>("list_files_recursive", {
      folder: dir,
    });
    await Promise.all(
      files.map(async (rel) => {
        try {
          const stat = await invoke<FileStat | null>("file_stat", {
            path: `${dir}/${rel}`,
          });
          if (stat) state.set(rel, stat);
          else failed.add(rel);
        } catch {
          failed.add(rel);
        }
      }),
    );
  } catch {
    listed = false;
  }
  return { state, failed, listed, complete: listed && failed.size === 0 };
}
