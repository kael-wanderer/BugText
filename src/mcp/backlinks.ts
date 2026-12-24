/** Links to a note for `get_backlinks`, from the window's link index. */
import type { createLinkIndex } from "../links/index";
import { joinPath } from "../paths";

export type Backlink = { path: string; line: number; text: string; context: string };
export type Backlinks = { links: Backlink[]; incomplete: boolean };

const CONTEXT_CHARS = 240;

/** `relative` is the note's path inside `folder`. Notes `excluded` from AI are left out, as in search. */
export async function noteBacklinks(
  index: ReturnType<typeof createLinkIndex>, folder: string, relative: string, excluded: (path: string) => boolean,
): Promise<Backlinks> {
  if (index.folder === folder && index.ready) await index.refresh();
  else await index.ensure(folder);
  if (index.folder !== folder || !index.ready) throw new Error("The open folder changed. Try again.");
  const path = joinPath(folder, relative);
  const links = index.backlinks(path)
    .filter(link => link.path !== path && !excluded(link.path))
    .sort((a, b) => a.path < b.path ? -1 : a.path > b.path ? 1 : a.start - b.start)
    .map(link => ({ path: link.path, line: link.line, text: link.text, context: link.context.trim().slice(0, CONTEXT_CHARS) }));
  return { links, incomplete: index.capped || index.skipped.length > 0 };
}
