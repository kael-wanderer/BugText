const WINDOW_MS = 10 * 60 * 1000;

/**
 * Limits "Before <agent> edit" snapshots of a clean note to one per client and
 * path every ten minutes. A dirty tab is always due. `record` runs only after a
 * snapshot is saved, so a failed one leaves the next edit due.
 */
export function createSnapshotThrottle(now: () => number): {
  due(path: string, client: string, dirty: boolean): boolean;
  record(path: string, client: string): void;
} {
  const snapshots = new Map<string, number>();
  const keyFor = (path: string, client: string) => `${client}\u0000${path}`;
  return {
    due(path, client, dirty) {
      const previous = snapshots.get(keyFor(path, client));
      return dirty || previous === undefined || now() - previous >= WINDOW_MS;
    },
    record(path, client) {
      snapshots.set(keyFor(path, client), now());
    },
  };
}
