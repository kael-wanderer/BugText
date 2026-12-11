// The open folder's file list, used by the palette, links and AI. A newer
// listing always wins over an older one still running, and a failed listing
// keeps the last good list of the same folder instead of emptying it.
export type FileListing = { folder: string | null; files: string[] };

export function createFileListLoader(deps: {
  list: (folder: string) => Promise<string[]>;
  currentFolder: () => string | null;
}) {
  let listing: FileListing = { folder: null, files: [] };
  let generation = 0;
  return {
    current: (): FileListing => listing,
    async refresh(): Promise<void> {
      const folder = deps.currentFolder(), request = ++generation;
      if (!folder) { listing = { folder: null, files: [] }; return; }
      let files: string[];
      try {
        files = await deps.list(folder);
      } catch {
        // Another folder's list is no list for this one.
        if (request === generation && deps.currentFolder() === folder && listing.folder !== folder) listing = { folder: null, files: [] };
        return;
      }
      if (request !== generation || deps.currentFolder() !== folder) return;
      listing = { folder, files };
    },
  };
}
