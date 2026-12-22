/** Text of a fetched page. Rust sends UTF-8 pages as text and any other encoding as bytes. */
export type FetchedText = { html: string; bytes: number[] | null; contentType: string | null };

const FALLBACK = "windows-1252"; // what browsers assume when a page names no encoding
const CHARSET = /charset\s*=\s*["']?\s*([\w.:-]+)/i;

function decoderFor(label: string | undefined): TextDecoder {
  try { return new TextDecoder(label ?? FALLBACK); } catch { return new TextDecoder(FALLBACK); }
}

export function pageHtml({ html, bytes, contentType }: FetchedText): string {
  if (!bytes) return html;
  const data = Uint8Array.from(bytes);
  if (data[0] === 0xff && data[1] === 0xfe) return decoderFor("utf-16le").decode(data);
  if (data[0] === 0xfe && data[1] === 0xff) return decoderFor("utf-16be").decode(data);
  // Browsers look for a meta charset in the first 1,024 bytes; tag text is ASCII there.
  const head = new TextDecoder(FALLBACK).decode(data.subarray(0, 1024));
  const meta = /<meta\b[^>]*>/gi;
  let named = CHARSET.exec(contentType ?? "")?.[1];
  for (let tag = meta.exec(head); !named && tag; tag = meta.exec(head)) named = CHARSET.exec(tag[0])?.[1];
  return decoderFor(named).decode(data);
}
