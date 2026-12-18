export type LineSlice =
  | { ok: true; text: string; totalLines: number; lineCount: number; next: number | null }
  | { ok: false; reason: "invalid" | "out_of_range" };

/**
 * Lines `from` (1-based) to `from + count - 1` of `text`, split on "\n".
 * `count` undefined means to the end. `next` is the line to continue from.
 */
export function sliceLines(text: string, from: number, count: number | undefined): LineSlice {
  if (!Number.isInteger(from) || from < 1) return { ok: false, reason: "invalid" };
  if (count !== undefined && (!Number.isInteger(count) || count < 1)) return { ok: false, reason: "invalid" };
  const lines = text.split("\n");
  if (from > lines.length) return { ok: false, reason: "out_of_range" };
  const end = count === undefined ? lines.length : Math.min(lines.length, from - 1 + count);
  const slice = lines.slice(from - 1, end);
  return {
    ok: true,
    text: slice.join("\n"),
    totalLines: lines.length,
    lineCount: slice.length,
    next: end < lines.length ? end + 1 : null,
  };
}
