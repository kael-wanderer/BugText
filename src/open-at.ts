/** What a window needs to move within a just-opened document. */
export type OpenedView = { restoreReadingPosition(): Promise<void> };

/**
 * Opening a tab schedules a restore of its saved reading position a frame later.
 * A move made before that restore (search hit, link, task row) is undone by it,
 * so wait for the restore, then move, unless the user changed tabs meanwhile.
 */
export async function openThenMove<V extends OpenedView>(
  open: () => Promise<void>,
  active: () => { tabId: string | undefined; view: V },
  move: (view: V) => void,
): Promise<void> {
  await open();
  const { tabId, view } = active();
  await view.restoreReadingPosition();
  if (tabId !== undefined && active().tabId === tabId) move(view);
}
