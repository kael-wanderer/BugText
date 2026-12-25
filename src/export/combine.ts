/** Joins rendered notes into one document: chapter titles, heading ids, links and pictures. No file access. */
import { resolveLink } from "../links/resolve";
import { basename } from "../paths";
import { readProperties } from "../properties/parse";
import { isRelativeImageSrc } from "../image-insert";
import { picturePath } from "./checks";

export type Chapter = { path: string; text: string; root: HTMLElement };
export type ChapterTitle = { title: string; /** The note starts with it. */ heading: boolean; /** Its properties could not be read. */ unreadable: boolean };

const HEADINGS = "h1, h2, h3, h4, h5, h6";
/** macOS can store a name in another Unicode form than the link that names it. */
export const samePath = (path: string): string => path.normalize("NFC");

/** A `# heading` the note starts with, else its `title` property, else its file name. */
export function chapterTitle(root: ParentNode, path: string, text: string): ChapterTitle {
  const props = readProperties(text), unreadable = props !== null && !props.ok;
  const first = root.firstElementChild, heading = first?.tagName === "H1" ? first.textContent!.trim() : "";
  if (heading) return { title: heading, heading: true, unreadable };
  const property = props?.ok && typeof props.props.title === "string" ? props.props.title.trim() : "";
  return { title: property || basename(path).replace(/\.(md|markdown)$/i, ""), heading: false, unreadable };
}

function lowerHeadings(root: HTMLElement): void {
  for (const heading of Array.from(root.querySelectorAll("h1, h2, h3, h4, h5"))) {
    const lower = document.createElement(`h${Number(heading.tagName[1]) + 1}`);
    lower.id = heading.id; lower.append(...Array.from(heading.childNodes));
    heading.replaceWith(lower);
  }
}

/** Changes the chapters' `root` in place and returns the document's content. */
export function combineChapters(chapters: Chapter[], folder: string): string {
  const base = folder.replace(/\/$/, "");
  const ids = new Map<string, Map<string, string>>();
  chapters.forEach(({ path, text, root }, i) => {
    // Only ids made here stay: two notes can both have an "overview". A drawing refers to its own.
    for (const el of Array.from(root.querySelectorAll("[id], [name]"))) if (!el.closest("svg")) { el.removeAttribute("id"); el.removeAttribute("name"); }
    const { title, heading } = chapterTitle(root, path, text);
    const anchors = new Map<string, string>();
    Array.from(root.querySelectorAll<HTMLElement>(HEADINGS)).forEach((el, k) => {
      el.id = heading && k === 0 ? `chapter-${i + 1}` : `chapter-${i + 1}-${k}`;
      const anchor = el.getAttribute("data-anchor");
      if (anchor) anchors.set(samePath(anchor), el.id);
    });
    if (heading) root.firstElementChild!.remove();
    if (root.querySelector("h1")) lowerHeadings(root);
    const top = document.createElement("h1"); top.id = `chapter-${i + 1}`; top.textContent = title; root.prepend(top);
    ids.set(samePath(path), anchors.set("", top.id));
  });
  for (const { path, root } of chapters) {
    for (const link of Array.from(root.querySelectorAll("a[href]"))) {
      const to = resolveLink(link.getAttribute("href")!, path, folder);
      if (to.kind === "web") continue;
      const anchors = to.kind === "note" ? ids.get(samePath(to.path!)) : undefined;
      if (anchors) link.setAttribute("href", `#${anchors.get(samePath(to.anchor ?? "")) ?? anchors.get("")}`);
      else link.replaceWith(...Array.from(link.childNodes));
    }
    for (const image of Array.from(root.querySelectorAll("img"))) {
      const src = image.getAttribute("src") ?? "";
      if (/^(https?|data):/i.test(src)) continue;
      const file = isRelativeImageSrc(src) ? picturePath(src, path) : null;
      if (file?.startsWith(`${base}/`)) image.setAttribute("src", file.slice(base.length + 1).split("/").map(encodeURIComponent).join("/"));
      else image.replaceWith(document.createTextNode(image.getAttribute("alt") ?? ""));
    }
  }
  return chapters.map(chapter => chapter.root.innerHTML).join("\n");
}
