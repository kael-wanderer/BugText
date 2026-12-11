import { expect, it } from "vitest";
import { createFileListLoader } from "../file-list";

function deferred<T>() {
  let resolve!: (value: T) => void, reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

it("keeps the last good list when a listing of the same folder fails", async () => {
  let fail = false;
  const loader = createFileListLoader({ list: async () => { if (fail) throw new Error("busy"); return ["a.md"]; }, currentFolder: () => "/notes" });
  await loader.refresh();
  fail = true;
  await loader.refresh();
  expect(loader.current()).toEqual({ folder: "/notes", files: ["a.md"] });
});

it("drops another folder's list when the new folder cannot be listed", async () => {
  let folder = "/one";
  const loader = createFileListLoader({ list: async (f) => { if (f === "/two") throw new Error("gone"); return ["a.md"]; }, currentFolder: () => folder });
  await loader.refresh();
  folder = "/two";
  await loader.refresh();
  expect(loader.current()).toEqual({ folder: null, files: [] });
});

it("lets a newer listing win over an older one that finishes later", async () => {
  const calls = [deferred<string[]>(), deferred<string[]>()];
  let n = 0;
  const loader = createFileListLoader({ list: () => calls[n++].promise, currentFolder: () => "/notes" });
  const older = loader.refresh(), newer = loader.refresh();
  calls[1].resolve(["new.md"]); await newer;
  calls[0].resolve(["old.md"]); await older;
  expect(loader.current().files).toEqual(["new.md"]);
});
