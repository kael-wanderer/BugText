// Entry for the Quick Note panel window (quick-note.html).
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { createPanel } from "./panel";
import "./panel.css";

const host = document.getElementById("quick-note")!;
const today = (): string => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

const panel = createPanel(host, {
  target: () => invoke("quick_note_target"),
  relay: (kind, requestId, text) => invoke("quick_note_relay", { kind, requestId, text: text ?? null }),
  close: (restore) => invoke("quick_note_close", { restore }),
  openBugText: () => invoke("quick_note_open_bugtext"),
  newId: () => crypto.randomUUID(),
  today,
});

void listen("bugtext://quick-note-opened", () => { void panel.opened(); });
void panel.opened();
