export type SaveBinding = { windowId: string; tabId: string; path: string | null; revision: number };

const queues = new Map<string, Promise<unknown>>();

export function saveQueued(key: string): boolean { return queues.has(key); }

export function runSerialized<T>(key: string, task: (queued: boolean) => Promise<T>): Promise<T> {
  const queued = queues.has(key);
  const previous = queues.get(key) ?? Promise.resolve();
  const result = previous.catch(() => {}).then(() => task(queued));
  queues.set(key, result);
  void result.finally(() => { if (queues.get(key) === result) queues.delete(key); }).catch(() => {});
  return result;
}

export function completeSave(binding: SaveBinding, liveRevision: number): "clean" | "still-dirty" {
  return binding.revision === liveRevision ? "clean" : "still-dirty";
}

/**
 * A save that waited for its file's turn has nothing left to write when the tab is clean by then:
 * an earlier save took the text, or the person reloaded the file. Its captured text is out of date.
 */
export function alreadySettled(queued: boolean, tab: { dirty: boolean; path: string | null } | undefined, target: string): boolean {
  return queued && tab !== undefined && !tab.dirty && tab.path === target;
}
