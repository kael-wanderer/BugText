import { lifecycleOf, type LifecycleStatus } from "./model";

type Read = (source: string) => { ok: true; props: Record<string, unknown> } | { ok: false } | null;

/**
 * Status chip for an open tab. The folder index follows saves only, so an unsaved tab
 * reads its status from its own text. While the properties are mid-edit and invalid,
 * the last status the text gave stays, so the chip does not flicker.
 */
export function createLiveStatus(reader: () => Read | null) {
  const cache = new Map<string, { key: string; status: LifecycleStatus | null }>();
  return {
    /** `fallback` (the index's status) is used until the properties parser has loaded. */
    status(tabId: string, text: string, fallback: LifecycleStatus | null): LifecycleStatus | null {
      const read = reader();
      if (!read) return fallback;
      // Only the front matter matters; a body edit reuses the last answer.
      const end = text.startsWith("---") ? text.indexOf("\n---", 3) : 0;
      const key = end < 0 ? text : text.slice(0, end + 4);
      const cached = cache.get(tabId);
      if (cached?.key === key) return cached.status;
      const result = read(text);
      const status = result === null ? null : result.ok ? lifecycleOf(result.props).status : (cached?.status ?? fallback);
      cache.set(tabId, { key, status });
      return status;
    },
    /** The status last computed for a tab, if any. */
    peek(tabId: string): LifecycleStatus | null | undefined { return cache.get(tabId)?.status; },
    forget(tabId: string): void { cache.delete(tabId); },
  };
}
