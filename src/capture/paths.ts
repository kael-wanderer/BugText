// Always loaded: where a document's companion note lives (the Notes button needs it).

import { isHtmlFile } from "../document-kind";

const fileName = (path: string): string => path.replace(/\\/g, "/").split("/").pop() ?? path;
const stem = (path: string): string => fileName(path).replace(/\.[^.]+$/, "");
const besides = (sourcePath: string, name: string): string => {
  const path = sourcePath.replace(/\\/g, "/");
  return `${path.slice(0, path.lastIndexOf("/") + 1)}${name}.notes.md`;
};

/** "<dir>/<stem>.notes.md" beside the source. An HTML page keeps its extension
 *  ("page.html.notes.md"), so it does not share a file with page.md.
 *  Null for a path that already ends in ".notes.md". */
export function companionPath(sourcePath: string): string | null {
  if (/\.notes\.md$/i.test(sourcePath)) return null;
  return besides(sourcePath, isHtmlFile(sourcePath) ? fileName(sourcePath) : stem(sourcePath));
}

/** Where an HTML page's companion was up to build 299: the name page.md uses. Null for other files. */
export function sharedCompanionPath(sourcePath: string): string | null {
  return isHtmlFile(sourcePath) ? besides(sourcePath, stem(sourcePath)) : null;
}

/** Whether a companion's front matter says it is about this file. */
function isAbout(text: string, name: string): boolean {
  const front = /^\uFEFF?---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(text)?.[1] ?? "";
  const value = /^about:[ \t]*(.*?)[ \t]*$/m.exec(front.replace(/\r/g, ""))?.[1] ?? "";
  return value === name || value === JSON.stringify(name) || value === `'${name.replace(/'/g, "''")}'`;
}

/** The companion to use: an HTML page goes on in its older shared-name file when that file
 *  is about the page and the page has no file of its own. `read` gives null for a missing file. */
export async function findCompanion(sourcePath: string, read: (path: string) => Promise<string | null>): Promise<string | null> {
  const own = companionPath(sourcePath);
  const shared = sharedCompanionPath(sourcePath);
  if (!own || !shared || (await read(own)) !== null) return own;
  const older = await read(shared);
  return older !== null && isAbout(older, fileName(sourcePath)) ? shared : own;
}
