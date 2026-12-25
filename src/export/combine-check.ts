/** What the Combine Notes sheet knows about each note: its chapter title, links, pictures and references. */
import type { LibraryResult } from "../citations/csl-json";
import { resolveLink } from "../links/resolve";
import { renderMarkdown } from "../preview";
import { missingPictures } from "./checks";
import { chapterTitle, samePath } from "./combine";

export type NoteDeps = {
  folder: string;
  read(path: string): Promise<{ text: string; dirty: boolean }>;
  stat(path: string): Promise<unknown>;
  library(path: string, text: string): Promise<LibraryResult>;
};
export type NoteInfo = { path: string; error: true } | {
  path: string; error: false; title: string;
  /** Its properties could not be read and the title is the file name. */
  unreadable: boolean;
  /** Notes in the folder it links to, each once, in order. */
  links: string[];
  /** Nothing but headings and links: a saved order rather than a chapter. */
  onlyLinks: boolean;
  missing: string[]; dirty: boolean; cites: boolean;
  /** The reference file, for a note that cites. */
  library: string | null;
  badLibrary: boolean;
};

export async function readNote(path: string, deps: NoteDeps): Promise<NoteInfo> {
  let text: string, dirty: boolean;
  try { ({ text, dirty } = await deps.read(path)); } catch { return { path, error: true }; }
  const root = new DOMParser().parseFromString(renderMarkdown(text), "text/html").body;
  const { title, heading, unreadable } = chapterTitle(root, path, text);
  const links: string[] = [];
  for (const link of Array.from(root.querySelectorAll("a[href]"))) {
    const to = resolveLink(link.getAttribute("href")!, path, deps.folder);
    if (to.kind === "note" && samePath(to.path!) !== samePath(path) && !links.some(known => samePath(known) === samePath(to.path!))) links.push(to.path!);
  }
  const missing = await missingPictures(root, path, deps.stat, deps.folder.replace(/\/$/, ""));
  const cites = !!root.querySelector(".bugtext-cite");
  const found = cites ? await deps.library(path, text) : null;
  const pictures = !!root.querySelector("img, svg, table");
  root.querySelectorAll("h1, h2, h3, h4, h5, h6, a").forEach(el => el.remove());
  return {
    path, error: false, title, unreadable: unreadable && !heading, links, missing, dirty, cites,
    onlyLinks: links.length > 0 && !pictures && !/[\p{L}\p{N}]/u.test(root.textContent ?? ""),
    library: found?.status === "ok" ? found.library.path : null, badLibrary: found?.status === "error",
  };
}

export function summarize(infos: NoteInfo[]) {
  const read = infos.filter(info => !info.error), listed = new Set(infos.map(info => samePath(info.path)));
  const unique = (values: string[]) => [...new Set(values)];
  return {
    unread: infos.filter(info => info.error).map(info => info.path),
    missing: read.flatMap(info => info.missing),
    leftOut: unique(read.flatMap(info => info.links).map(samePath)).filter(path => !listed.has(path)).length,
    dirty: read.filter(info => info.dirty).length,
    libraries: unique(read.flatMap(info => info.library ?? [])),
    cites: read.some(info => info.cites), badLibrary: read.some(info => info.badLibrary),
  };
}

/** Folder-relative paths as the Explorer lists them: folders first, then names without case. */
export function explorerOrder(paths: string[]): string[] {
  return [...paths].sort((x, y) => {
    const a = x.split("/"), b = y.split("/");
    let i = 0; while (i < a.length - 1 && i < b.length - 1 && a[i] === b[i]) i++;
    const file = Number(i === a.length - 1) - Number(i === b.length - 1), p = a[i].toLowerCase(), q = b[i].toLowerCase();
    return file || (p < q ? -1 : p > q ? 1 : 0);
  });
}
