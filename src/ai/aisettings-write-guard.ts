/**
 * Where loading `agent.json` got to. Saving is allowed only when `ready`: writing
 * over an unreadable file would destroy it, and writing before API keys moved to
 * the keychain would drop the keys still stored in the file.
 */
export type AISettingsLoad = "loading" | "unreadable" | "keys-not-moved" | "ready";

/** Why a save was refused, in words for the person. */
export function aiSettingsBlockedMessage(load: Exclude<AISettingsLoad, "ready">): string {
  switch (load) {
    case "loading": return "AI settings are still loading — settings not saved. Try again in a moment.";
    case "unreadable": return "The AI settings file could not be read — settings not saved. Fix or remove agent.json, then try again.";
    case "keys-not-moved": return "Couldn't move API keys to the keychain — settings not saved";
  }
}

export function permitAISettingsSave(
  load: AISettingsLoad,
  save: () => void,
  blocked: (message: string) => void,
): boolean {
  if (load !== "ready") {
    blocked(aiSettingsBlockedMessage(load));
    return false;
  }
  save();
  return true;
}
