/**
 * A module or panel loaded on first use and shared after that. Its states are
 * not-started, loading, loaded; a failed load returns to not-started, so the next
 * use tries again instead of failing until restart.
 */
export type LazyLoad<T> = { (): Promise<T>; started(): boolean };

export function lazyLoad<T>(load: () => Promise<T>): LazyLoad<T> {
  let pending: Promise<T> | null = null;
  const get = (() => {
    pending ??= load().catch((error: unknown) => {
      pending = null;
      throw error;
    });
    return pending;
  }) as LazyLoad<T>;
  get.started = () => pending !== null;
  return get;
}
