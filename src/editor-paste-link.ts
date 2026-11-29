// Pasting a web address over selected words turns them into a Markdown link:
// "the report" + https://example.com -> [the report](https://example.com).

const URL_ONLY = /^https?:\/\/[^\s<>]+$/i;

/**
 * The link to insert for `selected` words and pasted `text`, or null to paste as
 * usual: no selection, more than one line selected, a selection that is itself an
 * address, or pasted text that is not one address.
 */
export function linkForPaste(selected: string, text: string): string | null {
  const url = text.trim();
  if (!URL_ONLY.test(url)) return null;
  const label = selected.trim();
  if (!label || /[\r\n]/.test(selected) || URL_ONLY.test(label)) return null;
  const escaped = label.replace(/([[\]])/g, "\\$1");
  const target = /[()]/.test(url) ? `<${url}>` : url;
  const lead = selected.match(/^\s*/)![0];
  const trail = selected.match(/\s*$/)![0];
  return `${lead}[${escaped}](${target})${trail}`;
}

/** True when `column` sits inside an inline `code` span on its line. */
export function insideInlineCode(lineText: string, column: number): boolean {
  let open = false;
  for (let i = 0; i < column && i < lineText.length; i++) {
    if (lineText[i] === "\\") { i++; continue; }
    if (lineText[i] === "`") open = !open;
  }
  return open;
}
