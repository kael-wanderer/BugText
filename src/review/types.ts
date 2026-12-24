// Shapes of the review snapshot Rust returns. Rust alone decides state.
export type ReviewRoute = "cli" | "mcp" | "outside";
export type ReviewState = "changed" | "new" | "later";
export type ReviewAction = "reviewed" | "later" | "dismiss" | "restore";
export type ReviewItem = {
  path: string; state: ReviewState; digest: string; changedAt: number; route: ReviewRoute;
  reviewedAt: number | null; baseline: boolean; hasText: boolean; added: number | null; removed: number | null;
};
export type ReviewSnapshot = { folder: string; /** Rises with every snapshot Rust takes. */ seq: number; tracked: number; startedAt: number; items: ReviewItem[] };

/** What a mark did. `items` is the queue Rust confirmed; `stale` lists notes that changed again and were not marked. */
export type MarkOutcome = { done: true; stale: string[]; items: ReviewItem[] } | { done: false };

export const REVIEW_ERROR = "Review data could not be read";
export const REVIEW_EVENT = "bugtext://review-changed";
