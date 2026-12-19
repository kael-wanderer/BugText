import type { SearchHit } from "./filesys";
import { resolveHitLine } from "./search-preview";

export type PaletteHitSource = {
  /** The text of the tab showing this file, unsaved edits included, or null when it is not open. */
  openText: (path: string) => string | null;
  /** The file as saved on disk. */
  readDisk: (path: string) => Promise<string>;
};

/**
 * The line a palette text hit is on now, or null when it has changed since the search.
 * The search reads files from disk, so an open tab's text (which may hold unsaved edits)
 * is checked instead of the disk copy: that is the text the hit will open in.
 */
export async function resolvePaletteHit(
  hit: Pick<SearchHit, "path" | "line" | "snippet">,
  source: PaletteHitSource,
): Promise<number | null> {
  try {
    const text = source.openText(hit.path) ?? (await source.readDisk(hit.path));
    return resolveHitLine(text, hit);
  } catch {
    return null;
  }
}
