import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useKanbanInfiniteList } from "@/hooks/home/kanban/use-kanban-infinite-list";
import type { KanbanListPage } from "@/types/home/kanban/kanban";

interface Item {
  id: string;
  label: string;
}

function page(ids: string[], nextOffset: number | null): KanbanListPage<Item> {
  return {
    items: ids.map((id) => ({ id, label: `Item ${id}` })),
    nextOffset,
  };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });

  return { promise, resolve, reject };
}

async function settle() {
  await act(async () => {
    await Promise.resolve();
  });
}

function setup(options?: {
  queryKey?: string;
  refreshKey?: string;
  scope?: string;
  fetchPage?: (offset: number) => Promise<KanbanListPage<Item>>;
}) {
  const fetchPage =
    options?.fetchPage ??
    vi.fn((offset: number) =>
      Promise.resolve(
        offset === 0 ? page(["a", "b"], 2) : page(["c"], null),
      ),
    );

  return {
    fetchPage,
    ...renderHook(
      ({ queryKey, refreshKey }: { queryKey: string; refreshKey: string }) =>
        useKanbanInfiniteList<Item>({
          scope: options?.scope ?? "test-list",
          refreshKey,
          queryKey,
          fetchPage,
        }),
      {
        initialProps: {
          queryKey: options?.queryKey ?? "",
          refreshKey: options?.refreshKey ?? "v1",
        },
      },
    ),
  };
}

describe("useKanbanInfiniteList", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("loads the first page once and appends the next page with deduped ids", async () => {
    const secondPage = deferred<KanbanListPage<Item>>();
    const fetchPage = vi
      .fn<(offset: number) => Promise<KanbanListPage<Item>>>()
      .mockResolvedValueOnce(page(["a", "b"], 2))
      .mockReturnValueOnce(secondPage.promise);
    const { result, rerender } = setup({
      scope: "append",
      refreshKey: "v1",
      fetchPage,
    });

    expect(result.current.isLoading).toBe(true);

    await settle();

    expect(fetchPage).toHaveBeenCalledTimes(1);
    expect(fetchPage).toHaveBeenCalledWith(0);
    expect(result.current.items.map((item) => item.id)).toEqual(["a", "b"]);
    expect(result.current.hasNextPage).toBe(true);

    await act(async () => {
      void result.current.fetchNextPage();
      void result.current.fetchNextPage();
      await Promise.resolve();
    });

    expect(fetchPage).toHaveBeenCalledTimes(2);
    expect(fetchPage).toHaveBeenLastCalledWith(2);
    expect(result.current.isFetchingNextPage).toBe(true);

    await act(async () => {
      secondPage.resolve(page(["b", "c"], null));
      await Promise.resolve();
    });

    expect(result.current.items.map((item) => item.id)).toEqual(["a", "b", "c"]);
    expect(result.current.isFetchingNextPage).toBe(false);
    expect(result.current.hasNextPage).toBe(false);

    rerender({ queryKey: "", refreshKey: "v1" });
    await settle();

    expect(fetchPage).toHaveBeenCalledTimes(2);
  });

  it("debounces filter changes and reuses cached pages for a previous filter", async () => {
    const fetchPage = vi.fn((query: string, offset: number) =>
      Promise.resolve(
        query === ""
          ? page(offset === 0 ? ["all-1", "all-2"] : ["all-3"], offset === 0 ? 2 : null)
          : page([`${query}-1`, `${query}-2`], null),
      ),
    );
    const { result, rerender } = renderHook(
      ({ queryKey }: { queryKey: string }) =>
        useKanbanInfiniteList<Item>({
          scope: "debounce",
          refreshKey: "v1",
          queryKey,
          fetchPage: (offset) => fetchPage(queryKey, offset),
        }),
      { initialProps: { queryKey: "" } },
    );

    await settle();
    expect(fetchPage).toHaveBeenCalledTimes(1);

    rerender({ queryKey: "a" });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(150);
    });
    rerender({ queryKey: "ab" });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(299);
    });

    expect(fetchPage).toHaveBeenCalledTimes(1);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(1);
    });
    await settle();

    expect(fetchPage).toHaveBeenCalledTimes(2);
    expect(fetchPage).toHaveBeenLastCalledWith("ab", 0);
    expect(result.current.items.map((item) => item.id)).toEqual(["ab-1", "ab-2"]);

    rerender({ queryKey: "" });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(300);
    });
    await settle();

    expect(fetchPage).toHaveBeenCalledTimes(2);
    expect(result.current.items.map((item) => item.id)).toEqual(["all-1", "all-2"]);
    expect(result.current.isLoading).toBe(false);
  });

  it("reloads immediately when the refresh key changes", async () => {
    const fetchPage = vi
      .fn<(offset: number) => Promise<KanbanListPage<Item>>>()
      .mockResolvedValueOnce(page(["first"], null))
      .mockResolvedValueOnce(page(["second"], null));
    const { result, rerender } = setup({
      scope: "refresh",
      refreshKey: "v1",
      fetchPage,
    });

    await settle();
    expect(result.current.items.map((item) => item.id)).toEqual(["first"]);

    rerender({ queryKey: "", refreshKey: "v2" });
    await settle();

    expect(fetchPage).toHaveBeenCalledTimes(2);
    expect(result.current.items.map((item) => item.id)).toEqual(["second"]);
  });

  it("does not share cached pages between separate hook instances", async () => {
    const firstFetch = vi
      .fn<(offset: number) => Promise<KanbanListPage<Item>>>()
      .mockResolvedValue(page(["first-user"], null));
    const secondFetch = vi
      .fn<(offset: number) => Promise<KanbanListPage<Item>>>()
      .mockResolvedValue(page(["second-user"], null));
    const first = setup({
      scope: "isolated",
      refreshKey: "shared:v1",
      fetchPage: firstFetch,
    });

    await settle();

    expect(first.result.current.items.map((item) => item.id)).toEqual([
      "first-user",
    ]);

    const second = setup({
      scope: "isolated",
      refreshKey: "shared:v1",
      fetchPage: secondFetch,
    });

    await settle();

    expect(secondFetch).toHaveBeenCalledTimes(1);
    expect(second.result.current.items.map((item) => item.id)).toEqual([
      "second-user",
    ]);
    expect(first.result.current.items.map((item) => item.id)).toEqual([
      "first-user",
    ]);
  });

  it("shows a first-page error and retries on demand", async () => {
    const fetchPage = vi
      .fn<(offset: number) => Promise<KanbanListPage<Item>>>()
      .mockRejectedValueOnce(new Error("Network down"))
      .mockResolvedValueOnce(page(["ok"], null));
    const { result } = setup({ scope: "error", fetchPage });

    await settle();

    expect(result.current.error).toBe("Network down");
    expect(result.current.items).toEqual([]);
    expect(result.current.isLoading).toBe(false);

    act(() => {
      result.current.retry();
    });
    await settle();

    expect(fetchPage).toHaveBeenCalledTimes(2);
    expect(result.current.error).toBeNull();
    expect(result.current.items.map((item) => item.id)).toEqual(["ok"]);
  });
});
