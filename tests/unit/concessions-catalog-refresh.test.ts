import { afterEach, expect, it, vi } from "vitest";
import { createCatalogRefresh } from "@/components/admin/concessions/catalog-refresh";

afterEach(() => vi.useRealTimers());

it("loads the catalog once after a burst of subscription events", async () => {
  vi.useFakeTimers();
  const load = vi.fn(async () => "latest");
  const apply = vi.fn();
  const refresh = createCatalogRefresh(load, apply, vi.fn());

  refresh.schedule();
  refresh.schedule();
  refresh.schedule();
  expect(load).not.toHaveBeenCalled();

  await vi.runAllTimersAsync();
  expect(load).toHaveBeenCalledTimes(1);
  expect(apply).toHaveBeenCalledExactlyOnceWith("latest");
});

it("waits for a fresh snapshot when a save requests a refresh during an older load", async () => {
  vi.useFakeTimers();
  const older = Promise.withResolvers<string>();
  const newer = Promise.withResolvers<string>();
  const load = vi.fn<() => Promise<string>>()
    .mockReturnValueOnce(older.promise)
    .mockReturnValueOnce(newer.promise);
  const apply = vi.fn();
  const refresh = createCatalogRefresh(load, apply, vi.fn());

  refresh.schedule();
  await vi.runAllTimersAsync();
  expect(load).toHaveBeenCalledTimes(1);

  refresh.schedule();
  refresh.schedule();
  const saved = refresh.refresh();
  expect(load).toHaveBeenCalledTimes(1);

  older.resolve("stale");
  await vi.runAllTimersAsync();
  expect(load).toHaveBeenCalledTimes(2);
  expect(apply).not.toHaveBeenCalled();

  newer.resolve("latest");
  await saved;
  expect(apply).toHaveBeenCalledExactlyOnceWith("latest");
});

it("cancels a scheduled reload and ignores an in-flight result on disposal", async () => {
  vi.useFakeTimers();
  const pending = Promise.withResolvers<string>();
  const load = vi.fn(() => pending.promise);
  const apply = vi.fn();
  const onError = vi.fn();
  const refresh = createCatalogRefresh(load, apply, onError);
  const active = refresh.refresh();
  await Promise.resolve();

  refresh.schedule();
  refresh.dispose();
  pending.resolve("unmounted");
  await active;
  await vi.runAllTimersAsync();

  expect(load).toHaveBeenCalledTimes(1);
  expect(apply).not.toHaveBeenCalled();
  expect(onError).not.toHaveBeenCalled();
});
