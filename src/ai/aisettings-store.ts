/** `agent.json`: loading it (with the one-time key move to the keychain), saving it, and the settings in use. */
import { invoke } from "@tauri-apps/api/core";
import { message } from "@tauri-apps/plugin-dialog";
import { writeSettingsFile } from "../files";
import { getAISettingsFile } from "../filesys";
import { BUILTIN_V1_IDS, DEFAULT_AI_SETTINGS_JSON, extractLegacyKeys, parseAISettings, tryParseAISettings, type AISettings } from "./aisettings";
import { moveLegacySecret } from "./aisettings-secrets";
import { permitAISettingsSave, type AISettingsLoad } from "./aisettings-write-guard";

type AISettingsStoreDeps = {
  /** A load finished with settings, or a reason, the AI panel should show. */
  changed(): void;
  /** `agent.json` was written; other windows need to read it again. */
  saved(): void;
};

export function createAISettingsStore(deps: AISettingsStoreDeps) {
  let path = "";
  let phase: AISettingsLoad = "loading";
  let current: AISettings = parseAISettings("{}");

  function write(next: AISettings): void {
    permitAISettingsSave(
      phase,
      () => {
        if (!path) return;
        void writeSettingsFile("agent", JSON.stringify(next, null, 2))
          .then(() => deps.saved())
          .catch(() => {});
      },
      (text) => {
        void message(text, {
          title: "AI settings",
          kind: "error",
        });
      },
    );
  }

  async function load(): Promise<void> {
    phase = "loading";
    try {
      const file = await getAISettingsFile(DEFAULT_AI_SETTINGS_JSON);
      path = file.path;
      const savedKeyIds = await savedKeyIdsInKeychain();
      // Keep the current state and source file intact when the JSON is malformed
      // or declares an unsupported version, matching the live reload path.
      if (!tryParseAISettings(file.contents, savedKeyIds)) {
        phase = "unreadable";
        deps.changed();
        return;
      }
      const { cleaned, keys } = extractLegacyKeys(file.contents);
      let canPersistMigration = true;
      if (keys.length) {
        const stored: boolean[] = [];
        for (const { id, secret } of keys) {
          try {
            const normalizedId = id.trim().toLowerCase();
            if (normalizedId !== id) {
              await moveLegacySecret(id, normalizedId, secret, {
                get: (secretId) => invoke<string | null>("get_secret", { id: secretId }),
                set: (secretId, value) => invoke("set_secret", { id: secretId, secret: value }),
                delete: (secretId) => invoke("delete_secret", { id: secretId }),
              });
            } else {
              await invoke("set_secret", { id, secret });
            }
            stored.push(true);
          } catch {
            /* Leave the plaintext key for a later migration attempt. */
            stored.push(false);
          }
        }
        if (stored.every(Boolean)) {
          await writeSettingsFile("agent", cleaned);
          deps.saved();
          current = parseAISettings(cleaned, savedKeyIds);
        } else {
          canPersistMigration = false;
          current = parseAISettings(file.contents, savedKeyIds);
        }
      } else {
        if (cleaned !== file.contents) {
          await writeSettingsFile("agent", cleaned);
          deps.saved();
        }
        current = parseAISettings(cleaned, savedKeyIds);
      }
      // Rust already saved agent.v1.json. Persist a completed migration once,
      // while preserving malformed files and keys that could not be migrated.
      const parsed = tryParseAISettings(cleaned, savedKeyIds);
      if (parsed && canPersistMigration) {
        const source = JSON.parse(cleaned) as { version?: unknown };
        if (source.version !== 2) {
          await writeSettingsFile("agent", JSON.stringify(current, null, 2));
          deps.saved();
        }
      }
      phase = canPersistMigration ? "ready" : "keys-not-moved";
      deps.changed();
    } catch {
      phase = "unreadable";
      path = "";
      current = parseAISettings("{}");
    }
  }

  async function savedKeyIdsInKeychain(): Promise<ReadonlySet<string>> {
    const ids = new Set<string>();
    for (const id of BUILTIN_V1_IDS) {
      try {
        if (await invoke<boolean>("has_secret", { id })) ids.add(id);
      } catch {
        // A locked keychain leaves the saved-key state unknown until the next load.
      }
    }
    return ids;
  }

  return {
    get current(): AISettings { return current; },
    /** Empty until the file was found. */
    get path(): string { return path; },
    /** Uses these settings in this window without writing them. */
    use(next: AISettings): void { current = next; },
    load,
    write,
    ready: (): boolean => phase === "ready",
    /** Not loaded cleanly at launch: unreadable, or with keys still in the file. */
    needsLoad: (): boolean => phase === "unreadable" || phase === "keys-not-moved",
    /** Reads the file again after another window wrote it; false when it cannot be used. */
    async reread(): Promise<boolean> {
      const raw = await getAISettingsFile(DEFAULT_AI_SETTINGS_JSON);
      const next = tryParseAISettings(raw.contents);
      if (!next) return false;
      current = next;
      return true;
    },
    /** The file was saved as text in an editor tab. */
    useText(text: string): void { current = tryParseAISettings(text) ?? current; },
  };
}
