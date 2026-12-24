import { KEYMAP_COMMANDS, conflictingIds, resolveAccelerator, formatAccelerator } from "../keymap";
/** The shortcut to show beside a command: none when it is unbound, or when another command has the same keys. */
export function keyHint(id: string, keymap: Record<string, string>): string {
  const command = KEYMAP_COMMANDS.find(entry => entry.id === id);
  if (!command) return "";
  const accelerator = resolveAccelerator(command, keymap);
  return accelerator && !conflictingIds(keymap).has(id) ? formatAccelerator(accelerator) : "";
}
