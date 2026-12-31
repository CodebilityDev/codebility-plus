import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { AssigneeOption } from "@/types/home/kanban/kanban";

const { getProjectMembersPageMock } = vi.hoisted(() => ({
  getProjectMembersPageMock: vi.fn(),
}));

vi.mock("@/actions/home/kanban/assignees", () => ({
  getProjectMembersPage: getProjectMembersPageMock,
}));

import { useProjectMembersInfinite } from "@/hooks/home/kanban/use-project-members-infinite";

interface MembersPage {
  members: AssigneeOption[];
  nextOffset: number | null;
}

function member(id: string): AssigneeOption {
  return {
    id,
    firstName: `First-${id}`,
    lastName: `Last-${id}`,
    imageUrl: null,
    displayPosition: null,
  };
}

function page(ids: string[], nextOffset: number | null): MembersPage {
  return { members: ids.map(member), nextOffset };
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

describe("useProjectMembersInfinite", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    getProjectMembersPageMock.mockReset();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("loads the first page once and does not refetch on rerender", async () => {
    getProjectMembersPageMock.mockResolvedValue(page(["a", "b"], 10));

    const { result, rerender } = renderHook(
      ({ query }: { query: string }) =>
        useProjectMembersInfinite(query, "project-1", true),
      { initialProps: { query: "" } },
    );

    expect(result.current.isLoading).toBe(true);
    expect(result.current.members).toEqual([]);

    await settle();

    expect(getProjectMembersPageMock).toHaveBeenCalledTimes(1);
    expect(getProjectMembersPageMock).toHaveBeenCalledWith({
      projectId: "project-1",
      query: "",
      offset: 0,
    });
    expect(result.current.members.map((entry) => entry.id)).toEqual(["a", "b"]);
    expect(result.current.members[0]).not.toHaveProperty("username");
    expect(result.current.hasNextPage).toBe(true);
    expect(result.current.isLoading).toBe(false);
    expect(result.current.isFetchingNextPage).toBe(false);
    expect(result.current.error).toBeNull();

    rerender({ query: "" });
    await settle();

    expect(getProjectMembersPageMock).toHaveBeenCalledTimes(1);
  });

  it("loads the next page once and appends members until the last page", async () => {
    const secondPage = deferred<MembersPage>();
    getProjectMembersPageMock
      .mockResolvedValueOnce(page(["a", "b"], 2))
      .mockReturnValueOnce(secondPage.promise);

    const { result } = renderHook(() =>
      useProjectMembersInfinite("", "project-1", true),
    );
    await settle();

    await act(async () => {
      void result.current.fetchNextPage();
      void result.current.fetchNextPage();
      await Promise.resolve();
    });

    expect(getProjectMembersPageMock).toHaveBeenCalledTimes(2);
    expect(getProjectMembersPageMock).toHaveBeenLastCalledWith({
      projectId: "project-1",
      query: "",
      offset: 2,
    });
    expect(result.current.isFetchingNextPage).toBe(true);
    expect(result.current.hasNextPage).toBe(true);

    await act(async () => {
      secondPage.resolve(page(["c", "d"], null));
      await Promise.resolve();
    });

    expect(result.current.members.map((entry) => entry.id)).toEqual([
      "a",
      "b",
      "c",
      "d",
    ]);
    expect(result.current.isFetchingNextPage).toBe(false);
    expect(result.current.hasNextPage).toBe(false);

    await act(async () => {
      await result.current.fetchNextPage();
    });

    expect(getProjectMembersPageMock).toHaveBeenCalledTimes(2);
  });

  it("reports no next page when the first page is already the last", async () => {
    getProjectMembersPageMock.mockResolvedValue(page(["a"], null));

    const { result } = renderHook(() =>
      useProjectMembersInfinite("", "project-1", true),
    );
    await settle();

    expect(result.current.hasNextPage).toBe(false);

    await act(async () => {
      await result.current.fetchNextPage();
    });

    expect(getProjectMembersPageMock).toHaveBeenCalledTimes(1);
  });

  it("debounces search, resets pagination and requests page zero for the new term", async () => {
    getProjectMembersPageMock.mockImplementation(
      ({ query, offset }: { query: string; offset: number }) =>
        Promise.resolve(
          query === ""
            ? page(offset === 0 ? ["all-1"] : ["all-2"], offset === 0 ? 1 : null)
            : page([`${query}-1`], null),
        ),
    );

    const { result, rerender } = renderHook(
      ({ query }: { query: string }) =>
        useProjectMembersInfinite(query, "project-1", true),
      { initialProps: { query: "" } },
    );
    await settle();

    await act(async () => {
      await result.current.fetchNextPage();
    });
    expect(result.current.members.map((entry) => entry.id)).toEqual([
      "all-1",
      "all-2",
    ]);

    rerender({ query: "a" });
    expect(result.current.isLoading).toBe(true);
    expect(result.current.members).toEqual([]);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(150);
    });
    rerender({ query: "ada" });

    await act(async () => {
      await vi.advanceTimersByTimeAsync(299);
    });
    expect(getProjectMembersPageMock).toHaveBeenCalledTimes(2);
    expect(result.current.isLoading).toBe(true);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(1);
    });
    await settle();

    expect(getProjectMembersPageMock).toHaveBeenCalledTimes(3);
    expect(getProjectMembersPageMock).toHaveBeenLastCalledWith({
      projectId: "project-1",
      query: "ada",
      offset: 0,
    });
    expect(result.current.members.map((entry) => entry.id)).toEqual(["ada-1"]);
    expect(result.current.hasNextPage).toBe(false);
    expect(result.current.isLoading).toBe(false);
  });

  it("drops the search filter immediately when the query is cleared", async () => {
    getProjectMembersPageMock.mockImplementation(
      ({ query }: { query: string }) =>
        Promise.resolve(page([query === "" ? "all-1" : "ada-1"], null)),
    );

    const { result, rerender } = renderHook(
      ({ query }: { query: string }) =>
        useProjectMembersInfinite(query, "project-1", true),
      { initialProps: { query: "ada" } },
    );
    await settle();

    expect(getProjectMembersPageMock).toHaveBeenCalledWith({
      projectId: "project-1",
      query: "ada",
      offset: 0,
    });
    expect(result.current.members.map((entry) => entry.id)).toEqual(["ada-1"]);

    rerender({ query: "" });
    await settle();

    expect(getProjectMembersPageMock).toHaveBeenCalledTimes(2);
    expect(getProjectMembersPageMock).toHaveBeenLastCalledWith({
      projectId: "project-1",
      query: "",
      offset: 0,
    });
    expect(result.current.members.map((entry) => entry.id)).toEqual(["all-1"]);
  });

  it("ignores a stale response that resolves after the query changes", async () => {
    const firstPage = deferred<MembersPage>();
    const searchPage = deferred<MembersPage>();
    getProjectMembersPageMock
      .mockReturnValueOnce(firstPage.promise)
      .mockReturnValueOnce(searchPage.promise);

    const { result, rerender } = renderHook(
      ({ query }: { query: string }) =>
        useProjectMembersInfinite(query, "project-1", true),
      { initialProps: { query: "" } },
    );
    expect(getProjectMembersPageMock).toHaveBeenCalledTimes(1);

    rerender({ query: "ada" });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(300);
    });
    expect(getProjectMembersPageMock).toHaveBeenCalledTimes(2);
    expect(getProjectMembersPageMock).toHaveBeenLastCalledWith({
      projectId: "project-1",
      query: "ada",
      offset: 0,
    });

    await act(async () => {
      searchPage.resolve(page(["ada-1"], 10));
      await Promise.resolve();
    });
    expect(result.current.members.map((entry) => entry.id)).toEqual(["ada-1"]);
    expect(result.current.isLoading).toBe(false);

    await act(async () => {
      firstPage.resolve(page(["stale-1"], 10));
      await Promise.resolve();
    });

    expect(result.current.members.map((entry) => entry.id)).toEqual(["ada-1"]);
    expect(result.current.hasNextPage).toBe(true);
  });

  it("resets the list and refetches when the project changes", async () => {
    getProjectMembersPageMock.mockImplementation(
      ({ projectId }: { projectId: string }) =>
        Promise.resolve(page([`${projectId}-1`], null)),
    );

    const { result, rerender } = renderHook(
      ({ projectId }: { projectId: string }) =>
        useProjectMembersInfinite("", projectId, true),
      { initialProps: { projectId: "project-1" } },
    );
    await settle();
    expect(result.current.members.map((entry) => entry.id)).toEqual([
      "project-1-1",
    ]);

    rerender({ projectId: "project-2" });
    expect(result.current.isLoading).toBe(true);
    expect(result.current.members).toEqual([]);
    await settle();

    expect(getProjectMembersPageMock).toHaveBeenCalledTimes(2);
    expect(getProjectMembersPageMock).toHaveBeenLastCalledWith({
      projectId: "project-2",
      query: "",
      offset: 0,
    });
    expect(result.current.members.map((entry) => entry.id)).toEqual([
      "project-2-1",
    ]);
  });

  it("waits until enabled before loading the first page", async () => {
    getProjectMembersPageMock.mockResolvedValue(page(["a"], null));

    const { result, rerender } = renderHook(
      ({ enabled }: { enabled: boolean }) =>
        useProjectMembersInfinite("", "project-1", enabled),
      { initialProps: { enabled: false } },
    );
    await settle();

    expect(getProjectMembersPageMock).not.toHaveBeenCalled();
    expect(result.current.isLoading).toBe(false);
    expect(result.current.members).toEqual([]);
    expect(result.current.hasNextPage).toBe(false);

    rerender({ enabled: true });
    expect(result.current.isLoading).toBe(true);
    await settle();

    expect(getProjectMembersPageMock).toHaveBeenCalledTimes(1);
    expect(result.current.members.map((entry) => entry.id)).toEqual(["a"]);
    expect(result.current.hasNextPage).toBe(false);
  });

  it("exposes the initial error and reloads the first page on retry", async () => {
    const retryPage = deferred<MembersPage>();
    getProjectMembersPageMock
      .mockRejectedValueOnce(new Error("Network down"))
      .mockReturnValueOnce(retryPage.promise);

    const { result } = renderHook(() =>
      useProjectMembersInfinite("", "project-1", true),
    );
    await settle();

    expect(result.current.error).toBe("Network down");
    expect(result.current.isLoading).toBe(false);
    expect(result.current.members).toEqual([]);
    expect(result.current.hasNextPage).toBe(false);

    await act(async () => {
      result.current.retry();
      await Promise.resolve();
    });
    expect(result.current.isLoading).toBe(true);

    await act(async () => {
      retryPage.resolve(page(["a"], null));
      await Promise.resolve();
    });

    expect(getProjectMembersPageMock).toHaveBeenCalledTimes(2);
    expect(getProjectMembersPageMock).toHaveBeenLastCalledWith({
      projectId: "project-1",
      query: "",
      offset: 0,
    });
    expect(result.current.error).toBeNull();
    expect(result.current.members.map((entry) => entry.id)).toEqual(["a"]);
  });

  it("uses a generic message for non-Error failures", async () => {
    getProjectMembersPageMock.mockRejectedValueOnce("nope");

    const { result } = renderHook(() =>
      useProjectMembersInfinite("", "project-1", true),
    );
    await settle();

    expect(result.current.error).toBe("Could not load members.");
  });

  it("keeps loaded members when the next page fails and retries that page", async () => {
    getProjectMembersPageMock
      .mockResolvedValueOnce(page(["a", "b"], 2))
      .mockRejectedValueOnce(new Error("Next page failed"))
      .mockResolvedValueOnce(page(["c"], null));

    const { result } = renderHook(() =>
      useProjectMembersInfinite("", "project-1", true),
    );
    await settle();

    await act(async () => {
      await result.current.fetchNextPage();
    });

    expect(result.current.error).toBe("Next page failed");
    expect(result.current.members.map((entry) => entry.id)).toEqual(["a", "b"]);
    expect(result.current.hasNextPage).toBe(false);
    expect(result.current.isFetchingNextPage).toBe(false);

    await act(async () => {
      result.current.retry();
      await Promise.resolve();
    });
    await settle();

    expect(getProjectMembersPageMock).toHaveBeenCalledTimes(3);
    expect(getProjectMembersPageMock).toHaveBeenLastCalledWith({
      projectId: "project-1",
      query: "",
      offset: 2,
    });
    expect(result.current.error).toBeNull();
    expect(result.current.members.map((entry) => entry.id)).toEqual([
      "a",
      "b",
      "c",
    ]);
    expect(result.current.hasNextPage).toBe(false);
  });

  it("drops duplicate member ids when a later page repeats someone", async () => {
    getProjectMembersPageMock
      .mockResolvedValueOnce(page(["a", "b"], 2))
      .mockResolvedValueOnce(page(["b", "c"], null));

    const { result } = renderHook(() =>
      useProjectMembersInfinite("", "project-1", true),
    );
    await settle();

    await act(async () => {
      await result.current.fetchNextPage();
    });

    expect(getProjectMembersPageMock).toHaveBeenCalledTimes(2);
    expect(result.current.members.map((entry) => entry.id)).toEqual([
      "a",
      "b",
      "c",
    ]);
    expect(result.current.hasNextPage).toBe(false);
  });

  it("ignores a stale next-page response that resolves after the query changes", async () => {
    const nextPage = deferred<MembersPage>();
    const searchPage = deferred<MembersPage>();
    getProjectMembersPageMock
      .mockResolvedValueOnce(page(["a", "b"], 2))
      .mockReturnValueOnce(nextPage.promise)
      .mockReturnValueOnce(searchPage.promise);

    const { result, rerender } = renderHook(
      ({ query }: { query: string }) =>
        useProjectMembersInfinite(query, "project-1", true),
      { initialProps: { query: "" } },
    );
    await settle();

    await act(async () => {
      void result.current.fetchNextPage();
      await Promise.resolve();
    });
    expect(getProjectMembersPageMock).toHaveBeenCalledTimes(2);
    expect(getProjectMembersPageMock).toHaveBeenLastCalledWith({
      projectId: "project-1",
      query: "",
      offset: 2,
    });
    expect(result.current.isFetchingNextPage).toBe(true);

    rerender({ query: "ada" });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(300);
    });
    expect(getProjectMembersPageMock).toHaveBeenCalledTimes(3);
    expect(getProjectMembersPageMock).toHaveBeenLastCalledWith({
      projectId: "project-1",
      query: "ada",
      offset: 0,
    });

    await act(async () => {
      searchPage.resolve(page(["ada-1"], 10));
      await Promise.resolve();
    });
    expect(result.current.members.map((entry) => entry.id)).toEqual(["ada-1"]);
    expect(result.current.isLoading).toBe(false);

    await act(async () => {
      nextPage.resolve(page(["stale-1", "stale-2"], null));
      await Promise.resolve();
    });

    expect(result.current.members.map((entry) => entry.id)).toEqual(["ada-1"]);
    expect(result.current.hasNextPage).toBe(true);
    expect(result.current.isFetchingNextPage).toBe(false);
  });
});
