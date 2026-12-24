import type { ReviewItem } from "./types";

/** The notes Review & next visits, in the order the panel shows them: Changed, then New. Later is left alone. */
export function queueOrder(items: readonly ReviewItem[]): ReviewItem[] {
  return [...items.filter(i => i.state === "changed"), ...items.filter(i => i.state === "new")];
}

/** The first note still waiting in `after` that follows `path` in `before`, wrapping once. */
export function nextQueued(before: readonly ReviewItem[], path: string, after: readonly ReviewItem[]): string | null {
  const waiting = new Set(queueOrder(after).map(i => i.path));
  waiting.delete(path);
  const order = queueOrder(before).map(i => i.path);
  const at = order.indexOf(path);
  const following = [...order.slice(at + 1), ...order.slice(0, Math.max(0, at))];
  return following.find(p => waiting.has(p)) ?? queueOrder(after).find(i => waiting.has(i.path))?.path ?? null;
}
