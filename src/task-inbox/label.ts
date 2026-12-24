// What a task line says, without its Markdown: for lists that already show the date and open
// the source line. Display only; the source text is never changed from this.
import { noteLinks } from "../links/parse";
import { plainHeadingText } from "../outline";
import { DUE_MARK, validDue } from "./dates";

/** Anything this cannot read for certain stays as written. */
export function taskLabel(text: string): string {
  let label = text;
  for (const link of noteLinks(text).reverse()) {
    const open = `[${link.text}](`;
    const from = text.lastIndexOf(open, link.start), to = text.indexOf(")", link.end);
    if (from >= 0 && to >= 0) label = label.slice(0, from) + link.text + label.slice(to + 1);
  }
  const due = [...label.matchAll(DUE_MARK)].find(validDue);
  if (due) label = label.slice(0, due.index) + label.slice(due.index + due[0].length);
  if (!/[\\`]/.test(label)) label = plainHeadingText(label);
  return label.replace(/\s+/g, " ").trim() || text;
}
