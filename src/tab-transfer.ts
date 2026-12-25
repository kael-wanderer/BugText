import { invoke } from "@tauri-apps/api/core";
import type { listen } from "@tauri-apps/api/event";
import type { TabMeta } from "./tabops";
import type { ViewMode } from "./state";
import type { DiskState } from "./recovery-policy";
import type { FilePosition } from "./workspaces/layout";
import type { WindowKind } from "./window-opening";
import { basename } from "./paths";
import { pickFolder } from "./pickers";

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

async function waitFor<T>(
  inspect: () => Promise<T | null | false>, stop: () => boolean = () => false,
  limit = 5000, late = "The destination did not accept the tab. The original stays open.",
): Promise<T> {
  const deadline = performance.now() + limit;
  while (performance.now() < deadline && !stop()) {
    const result = await inspect();
    if (result) return result;
    await new Promise(resolve => setTimeout(resolve, 45));
  }
  throw new Error(late);
}

/** Choosing where a tab goes. Each step replaces the one before it in the same dialog. */
type Step =
  | { phase: "choosing"; targets: Target[] }
  | { phase: "waiting"; folder: string }
  | { phase: "confirming"; target: Target };

type Moving = {
  kind: WindowKind; compare: boolean;
  /** The tab as its strip shows it. */
  name: string; path: string | null; dirty: boolean;
  /** This window, brought back to the front once the folder's window has opened. */
  source: string;
};

const REMAINS = "The document stays at its current path. Undo history resets.";

/** The window to move a tab to: one that is open, or for a Workspace the folder picked here. Null when cancelled. */
export async function chooseTransferWindow(moving: Moving): Promise<string | null> {
  const { kind, compare } = moving;
  const open = () => invoke<Target[]>("transfer_windows", { kind });
  const targets = await open();
  const dialog = document.createElement("dialog");
  dialog.className = "simple-more";
  dialog.setAttribute("aria-label", compare ? "Open beside a workspace document" : "Move tab to another window");
  let live = true;
  const selected = await new Promise<string | null>((resolve, reject) => {
    const finish = (label: string | null): void => { live = false; resolve(label); dialog.close(); };
    const paragraph = (text: string): HTMLElement => Object.assign(document.createElement("p"), { textContent: text });
    const button = (text: string, run: () => void): HTMLElement => {
      const node = Object.assign(document.createElement("button"), { type: "button", textContent: text });
      node.addEventListener("click", run);
      return node;
    };
    function show(step: Step): void {
      const heading = Object.assign(document.createElement("h2"), { textContent: compare ? "Open Beside…" : "Move Tab" });
      const subject = paragraph(`${moving.name}${moving.dirty ? " · Unsaved" : ""}`);
      subject.title = moving.path ?? "Untitled";
      const cancel = button("Cancel", () => finish(null));
      if (step.phase === "choosing") {
        dialog.replaceChildren(heading, subject,
          paragraph(kind === "workspace" && !step.targets.length ? "No Workspace is open. Choose the project folder to open it." : REMAINS),
          ...step.targets.map(target => button(target.title, () => finish(target.label))),
          kind === "simple" ? button("New Simple Window", () => finish("new")) : button("Choose Folder…", () => void choose()), cancel);
      } else if (step.phase === "waiting") {
        const status = paragraph(`Opening ${step.folder}…`);
        status.setAttribute("role", "status");
        dialog.replaceChildren(heading, subject, status, cancel);
      } else {
        const move = button("Move tab", () => finish(step.target.label));
        dialog.replaceChildren(heading, subject, paragraph(`To ${step.target.title} / ${compare ? "Sub, or Main if no document is open there" : "Main"}`), paragraph(REMAINS), move, cancel);
        move.focus();
      }
    }
    async function choose(): Promise<void> {
      try {
        const folder = await pickFolder();
        if (!live) return;
        if (!folder) { finish(null); return; }
        show({ phase: "waiting", folder: basename(folder) });
        await invoke("route_open_paths", { paths: [folder] });
        const target = await waitFor(async () => {
          const owner = await invoke<string | null>("workspace_folder_owner", { folder });
          return owner !== null && (await open()).find(item => item.label === owner) || null;
        }, () => !live, 15000, "The folder's window did not open in time. Your original is still open.");
        if (!live) return;
        await invoke("workspace_focus", { label: moving.source }).catch(() => {});
        if (live) show({ phase: "confirming", target });
      } catch (error) {
        if (!live) return;
        live = false; reject(error); dialog.close();
      }
    }
    dialog.addEventListener("close", () => { live = false; resolve(null); dialog.remove(); }, { once: true });
    show({ phase: "choosing", targets });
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
