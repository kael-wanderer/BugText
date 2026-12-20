import { invoke } from "@tauri-apps/api/core";
import type { listen } from "@tauri-apps/api/event";
import type { TabMeta } from "./tabops";
import type { ViewMode } from "./state";
import type { DiskState } from "./recovery-policy";
import type { FilePosition } from "./workspaces/layout";
import type { WindowKind } from "./window-opening";

type Status = "offered" | "prepared" | "committed" | "delivering" | "installed";
type Offer = { id: number; compare: boolean; path: string | null };
type Target = { label: string; title: string };
export type TransferDocument = {
  tab: TabMeta;
  text: string;
  clean?: string;
  disk: DiskState;
  recoveredId?: string;
  position?: FilePosition;
  mode: ViewMode;
};

async function waitFor<T>(inspect: () => Promise<T | null | false>, stop: () => boolean = () => false): Promise<T> {
  const deadline = performance.now() + 5000;
  while (performance.now() < deadline && !stop()) {
    const result = await inspect();
    if (result) return result;
    await new Promise(resolve => setTimeout(resolve, 45));
  }
  throw new Error("The destination did not accept the tab. The original stays open.");
}

export async function chooseTransferWindow(kind: WindowKind, compare: boolean): Promise<string | null> {
  const targets = await invoke<Target[]>("transfer_windows", { kind });
  if (!targets.length && kind === "workspace") throw new Error("Open a workspace folder first.");
  const dialog = document.createElement("dialog");
  dialog.className = "simple-more";
  dialog.setAttribute("aria-label", compare ? "Open beside a workspace document" : "Move tab to another window");
  const heading = document.createElement("h2");
  heading.textContent = compare ? "Open Beside…" : "Move Tab";
  const warning = document.createElement("p");
  warning.textContent = "The document stays at its current path. Undo history resets.";
  dialog.append(heading, warning);
  const selected = await new Promise<string | null>(resolve => {
    const add = (text: string, label: string | null): void => {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = text;
      button.addEventListener("click", () => { resolve(label); dialog.close(); });
      dialog.append(button);
    };
    for (const target of targets) add(target.title, target.label);
    if (kind === "simple") add("New Simple Window", "new");
    add("Cancel", null);
    dialog.addEventListener("close", () => { resolve(null); dialog.remove(); }, { once: true });
    document.body.append(dialog);
    dialog.showModal();
  });
  if (selected !== "new") return selected;
  const label = await invoke<string>("transfer_new_simple");
  await waitFor(() => invoke<boolean>("transfer_destination_ready", { label }));
  return label;
}

export async function handOffTab(
  target: string, compare: boolean, path: string | null,
  capture: () => Promise<TransferDocument>, current: () => boolean,
): Promise<void> {
  const id = await invoke<number>("transfer_offer", { target, compare, path });
  const status = (finish = false) => invoke<Status | null>("transfer_state", { id, finish });
  let failure: unknown;
  const expect = async (wanted: Status): Promise<boolean> => {
    const state = await status();
    if (!state) throw new Error("The destination declined the tab or closed.");
    return state === wanted;
  };
  try {
    await waitFor(() => expect("prepared"), () => !current());
    const payload = await capture();
    if (!current()) throw new Error("The tab changed before it could move.");
    if (!(await invoke<boolean>("transfer_commit", { id, payload }))) throw new Error("Could not commit the tab move.");
    await waitFor(() => expect("installed"));
  } catch (error) {
    failure = error;
  }
  if (await status(true) !== "installed") throw failure ?? new Error("The destination could not take the tab.");
}

export async function connectTabTransfer(
  scopedListen: typeof listen,
  canReceive: (offer: Offer) => boolean,
  stage: (offer: Offer, payload: TransferDocument) => (keep: boolean) => void,
): Promise<void> {
  const prepared = new Map<number, Offer>();
  await scopedListen<number>("bugtext://transfer-offer", async ({ payload: id }) => {
    const offer = await invoke<Offer | null>("transfer_inspect", { id });
    const accepted = !!offer && canReceive(offer);
    if (accepted) {
      prepared.set(id, offer);
      setTimeout(() => prepared.delete(id), 12000);
    }
    await invoke("transfer_prepare", { id, accepted });
  });
  await scopedListen<number>("bugtext://transfer-commit", async ({ payload: id }) => {
    const offer = prepared.get(id);
    prepared.delete(id);
    const accepted = !!offer && canReceive(offer);
    const payload = await invoke<TransferDocument | null>("transfer_take", { id, accepted });
    if (!offer || !payload) return;
    let finalize: ((keep: boolean) => void) | undefined;
    try {
      if (canReceive(offer)) finalize = stage(offer, payload);
    } catch (error) {
      console.error("Could not install the transferred tab.", error);
    }
    let keep = false;
    try {
      keep = await invoke<boolean>("transfer_installed", { id, installed: !!finalize });
    } finally { finalize?.(keep); }
  });
}
