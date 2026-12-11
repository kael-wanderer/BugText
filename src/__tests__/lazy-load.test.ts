import { expect, it, vi } from "vitest";
import { lazyLoad } from "../lazy-load";

it("loads once and shares the result between callers", async () => {
  const load = vi.fn(async () => ({ id: 1 }));
  const get = lazyLoad(load);
  expect(get.started()).toBe(false);
  const [a, b] = await Promise.all([get(), get()]);
  expect(a).toBe(b);
  expect(load).toHaveBeenCalledOnce();
  expect(get.started()).toBe(true);
});

it("tries again after a failed load instead of keeping the failure", async () => {
  const load = vi.fn().mockRejectedValueOnce(new Error("chunk failed")).mockResolvedValueOnce("panel");
  const get = lazyLoad(load as () => Promise<string>);
  await expect(get()).rejects.toThrow("chunk failed");
  expect(get.started()).toBe(false);
  await expect(get()).resolves.toBe("panel");
  expect(load).toHaveBeenCalledTimes(2);
});
