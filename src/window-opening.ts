import { invoke } from "@tauri-apps/api/core";
import type { listen } from "@tauri-apps/api/event";

export type WindowKind = "simple" | "workspace";
export type LaunchItem = { path: string; folder: boolean };
export type Launch = { items: LaunchItem[]; errors: string[] };
type OpenRequest = { id: number; path: string };

export const routePaths = (paths: string[]): Promise<void> => invoke("route_open_paths", { paths });

export async function connectWindowOpening(
  scopedListen: typeof listen,
  open: (path: string) => Promise<boolean>,
  error: (error: unknown) => void,
): Promise<() => Promise<void>> {
  let running: Promise<void> | undefined;
  let signalled = false;
  function drain(): Promise<void> {
    signalled = true;
    return running ??= consume().finally(() => {
      running = undefined;
      if (signalled) void drain();
    });
  }
  async function consume(): Promise<void> {
    try {
      do {
        signalled = false;
        for (let request = await next(); request; request = await next()) {
          let opened = false;
          try { opened = await open(request.path); } catch (failure) { error(failure); }
          await invoke("window_ack_open", { id: request.id, opened });
        }
      } while (signalled);
    } catch (failure) {
      signalled = false;
      error(failure);
    }
  }
  const next = (): Promise<OpenRequest | null> => invoke("window_next_open");
  await scopedListen("bugtext://open-queued", () => { void drain(); });
  await scopedListen<string[]>("bugtext://open-failed", event => error(event.payload.join("\n")));
  return drain;
}
