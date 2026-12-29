import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createMutationQueue } from "@/lib/optimistic-queue";
import type { MutationQueueContext } from "@/types/global/optimistic-sync";

type ExecuteInput<TPayload> = MutationQueueContext & { payload: TPayload };

interface Deferred<TResult> {
  promise: Promise<TResult>;
  resolve: (value: TResult) => void;
  reject: (error: unknown) => void;
}

function deferred<TResult>(): Deferred<TResult> {
  const state: {
    resolve: (value: TResult) => void;
    reject: (error: unknown) => void;
  } = {
    resolve: () => undefined,
    reject: () => undefined,
  };
  const promise = new Promise<TResult>((resolve, reject) => {
    state.resolve = resolve;
    state.reject = reject;
  });
  return {
    promise,
    resolve: (value: TResult) => state.resolve(value),
    reject: (error: unknown) => state.reject(error),
  };
}

function createRecordingExecutor<TPayload, TResult>() {
  const calls: RecordedCall<TPayload, TResult>[] = [];
  const execute = vi.fn((input: ExecuteInput<TPayload>) => {
    const pending = deferred<TResult>();
    calls.push({ input, pending });
    return pending.promise;
  });
  return { calls, execute };
}

interface RecordedCall<TPayload, TResult> {
  input: ExecuteInput<TPayload>;
  pending: Deferred<TResult>;
}

function callAt<TPayload, TResult>(
  calls: RecordedCall<TPayload, TResult>[],
  index: number,
): RecordedCall<TPayload, TResult> {
  const call = calls[index];
  if (!call) throw new Error(`Expected call at index ${index}`);
  return call;
}

function itemAt<T>(items: T[], index: number): T {
  const item = items[index];
  if (!item) throw new Error(`Expected item at index ${index}`);
  return item;
}

function rejectionMessage<T>(result: PromiseSettledResult<T>): string | undefined {
  if (result.status === "rejected" && result.reason instanceof Error) {
    return result.reason.message;
  }
  return undefined;
}

describe("createMutationQueue", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.clearAllTimers();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("is idle initially and uses a 250ms debounce with generated mutation ids", async () => {
    const calls: ExecuteInput<string>[] = [];
    const execute = vi.fn((input: ExecuteInput<string>) => {
      calls.push(input);
      return Promise.resolve("done");
    });
    const queue = createMutationQueue<string, string>({ execute });
    const initialSnapshot = queue.getSnapshot();
    expect(initialSnapshot).toEqual({
      pendingCount: 0,
      pendingEntityKeys: [],
      activeScopeKeys: [],
      isIdle: true,
    });
    expect(queue.getSnapshot()).toBe(initialSnapshot);
    expect(queue.getPendingCount()).toBe(0);
    expect(queue.isIdle()).toBe(true);
    await expect(queue.flush()).resolves.toBeUndefined();
    const resultPromise = queue.enqueue("payload", {
      scopeKey: "scope-1",
      entityKey: "entity-1",
    });
    expect(queue.getSnapshot()).toEqual({
      pendingCount: 1,
      pendingEntityKeys: ["entity-1"],
      activeScopeKeys: ["scope-1"],
      isIdle: false,
    });
    expect(queue.getPendingCount("scope-1")).toBe(1);
    expect(queue.getPendingCount("missing")).toBe(0);
    expect(queue.isIdle("scope-1")).toBe(false);
    expect(queue.isIdle("missing")).toBe(true);
    await vi.advanceTimersByTimeAsync(249);
    expect(execute).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(execute).toHaveBeenCalledTimes(1);
    expect(calls).toHaveLength(1);
    expect(itemAt(calls, 0)).toMatchObject({
      scopeKey: "scope-1",
      entityKey: "entity-1",
      payload: "payload",
    });
    expect(typeof itemAt(calls, 0).mutationId).toBe("string");
    expect(itemAt(calls, 0).mutationId.length).toBeGreaterThan(0);
    await expect(resultPromise).resolves.toBe("done");
    expect(queue.getSnapshot()).toEqual({
      pendingCount: 0,
      pendingEntityKeys: [],
      activeScopeKeys: [],
      isIdle: true,
    });
  });

  it("uses createMutationId when mutationId is omitted and honors explicit mutationIds", async () => {
    const calls: ExecuteInput<string>[] = [];
    const execute = vi.fn((input: ExecuteInput<string>) => {
      calls.push(input);
      return Promise.resolve("ok");
    });
    let generated = 0;
    const createMutationId = vi.fn(() => {
      generated += 1;
      return `generated-${generated}`;
    });
    const queue = createMutationQueue<string, string>({
      execute,
      createMutationId,
      debounceMs: 10,
    });
    const first = queue.enqueue("one", {
      scopeKey: "scope",
      entityKey: "e1",
    });
    await vi.advanceTimersByTimeAsync(10);
    await first;
    expect(itemAt(calls, 0).mutationId).toBe("generated-1");
    const second = queue.enqueue("two", {
      scopeKey: "scope",
      entityKey: "e2",
      mutationId: "explicit",
    });
    await vi.advanceTimersByTimeAsync(10);
    await second;
    expect(itemAt(calls, 1).mutationId).toBe("explicit");
    expect(createMutationId).toHaveBeenCalledTimes(1);
  });

  it("falls back to a generated mutation id when crypto.randomUUID is unavailable", async () => {
    vi.stubGlobal("crypto", undefined);
    const calls: ExecuteInput<string>[] = [];
    const execute = vi.fn((input: ExecuteInput<string>) => {
      calls.push(input);
      return Promise.resolve("ok");
    });
    const queue = createMutationQueue<string, string>({
      execute,
      debounceMs: 0,
    });
    const result = queue.enqueue("payload", {
      scopeKey: "scope",
      entityKey: "entity",
    });
    await vi.advanceTimersByTimeAsync(0);
    await result;
    expect(itemAt(calls, 0).mutationId).toMatch(/^mutation-/);
  });

  it("executes entries within a scope sequentially in FIFO order", async () => {
    const { calls, execute } = createRecordingExecutor<string, string>();
    const queue = createMutationQueue<string, string>({ execute });
    const first = queue.enqueue("one", {
      scopeKey: "scope",
      entityKey: "e1",
    });
    const second = queue.enqueue("two", {
      scopeKey: "scope",
      entityKey: "e2",
    });
    const third = queue.enqueue("three", {
      scopeKey: "scope",
      entityKey: "e3",
    });
    await vi.advanceTimersByTimeAsync(250);
    expect(calls).toHaveLength(1);
    expect(callAt(calls, 0).input.entityKey).toBe("e1");
    callAt(calls, 0).pending.resolve("r1");
    await expect(first).resolves.toBe("r1");
    expect(calls).toHaveLength(2);
    expect(callAt(calls, 1).input.entityKey).toBe("e2");
    callAt(calls, 1).pending.resolve("r2");
    await expect(second).resolves.toBe("r2");
    expect(calls).toHaveLength(3);
    expect(callAt(calls, 2).input.entityKey).toBe("e3");
    callAt(calls, 2).pending.resolve("r3");
    await expect(third).resolves.toBe("r3");
    expect(queue.isIdle()).toBe(true);
  });

  it("runs different scopes independently and in parallel", async () => {
    const { calls, execute } = createRecordingExecutor<string, string>();
    const queue = createMutationQueue<string, string>({ execute });
    let firstSettled = false;
    const first = queue.enqueue("A", {
      scopeKey: "scope-1",
      entityKey: "e1",
    });
    void first.then(() => {
      firstSettled = true;
    });
    const second = queue.enqueue("B", {
      scopeKey: "scope-2",
      entityKey: "e2",
    });
    await vi.advanceTimersByTimeAsync(250);
    expect(calls).toHaveLength(2);
    expect(calls.map((call) => call.input.scopeKey)).toEqual([
      "scope-1",
      "scope-2",
    ]);
    expect(queue.getPendingCount("scope-1")).toBe(1);
    expect(queue.getPendingCount("scope-2")).toBe(1);
    callAt(calls, 1).pending.resolve("rb");
    await expect(second).resolves.toBe("rb");
    expect(firstSettled).toBe(false);
    expect(queue.getPendingCount("scope-1")).toBe(1);
    expect(queue.getPendingCount("scope-2")).toBe(0);
    callAt(calls, 0).pending.resolve("ra");
    await expect(first).resolves.toBe("ra");
  });

  it("coalesces rapid enqueues for the same entity and resolves all waiters with the final result", async () => {
    const { calls, execute } = createRecordingExecutor<string, string>();
    const queue = createMutationQueue<string, string>({ execute });
    const first = queue.enqueue("first", {
      scopeKey: "scope",
      entityKey: "entity",
      mutationId: "m1",
    });
    await vi.advanceTimersByTimeAsync(100);
    const second = queue.enqueue("second", {
      scopeKey: "scope",
      entityKey: "entity",
      mutationId: "m2",
    });
    await vi.advanceTimersByTimeAsync(100);
    const third = queue.enqueue("third", {
      scopeKey: "scope",
      entityKey: "entity",
      mutationId: "m3",
    });
    expect(queue.getPendingCount()).toBe(1);
    expect(queue.getSnapshot().pendingEntityKeys).toEqual(["entity"]);
    await vi.advanceTimersByTimeAsync(249);
    expect(execute).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(calls).toHaveLength(1);
    expect(callAt(calls, 0).input).toMatchObject({
      mutationId: "m3",
      payload: "third",
      scopeKey: "scope",
      entityKey: "entity",
    });
    callAt(calls, 0).pending.resolve("final");
    await expect(Promise.all([first, second, third])).resolves.toEqual([
      "final",
      "final",
      "final",
    ]);
    expect(execute).toHaveBeenCalledTimes(1);
    expect(queue.isIdle()).toBe(true);
  });

  it("rejects every coalesced waiter and calls onError once with the latest context", async () => {
    const error = new Error("boom");
    const onError = vi.fn();
    const { calls, execute } = createRecordingExecutor<string, string>();
    const queue = createMutationQueue<string, string>({ execute, onError });
    const first = queue.enqueue("first", {
      scopeKey: "scope",
      entityKey: "entity",
      mutationId: "m1",
    });
    const second = queue.enqueue("second", {
      scopeKey: "scope",
      entityKey: "entity",
      mutationId: "m2",
    });
    const settled = Promise.allSettled([first, second]);
    await vi.advanceTimersByTimeAsync(250);
    expect(calls).toHaveLength(1);
    expect(callAt(calls, 0).input).toMatchObject({
      mutationId: "m2",
      payload: "second",
    });
    callAt(calls, 0).pending.reject(error);
    const results = await settled;
    expect(results).toEqual([
      { status: "rejected", reason: error },
      { status: "rejected", reason: error },
    ]);
    expect(onError).toHaveBeenCalledTimes(1);
    expect(onError).toHaveBeenCalledWith(
      error,
      expect.objectContaining({
        mutationId: "m2",
        payload: "second",
        scopeKey: "scope",
        entityKey: "entity",
      }),
    );
    expect(queue.isIdle()).toBe(true);
  });

  it("does not coalesce into an in-flight entry and runs the newer intent afterwards", async () => {
    const { calls, execute } = createRecordingExecutor<string, string>();
    const queue = createMutationQueue<string, string>({ execute });
    const first = queue.enqueue("first", {
      scopeKey: "scope",
      entityKey: "entity",
      mutationId: "m1",
    });
    await vi.advanceTimersByTimeAsync(250);
    expect(calls).toHaveLength(1);
    expect(callAt(calls, 0).input).toMatchObject({
      mutationId: "m1",
      payload: "first",
    });
    const second = queue.enqueue("second", {
      scopeKey: "scope",
      entityKey: "entity",
      mutationId: "m2",
    });
    expect(queue.getSnapshot()).toEqual({
      pendingCount: 2,
      pendingEntityKeys: ["entity"],
      activeScopeKeys: ["scope"],
      isIdle: false,
    });
    expect(queue.getPendingCount("scope")).toBe(2);
    await vi.advanceTimersByTimeAsync(250);
    expect(calls).toHaveLength(1);
    callAt(calls, 0).pending.resolve("r1");
    await expect(first).resolves.toBe("r1");
    expect(calls).toHaveLength(2);
    expect(callAt(calls, 1).input).toMatchObject({
      mutationId: "m2",
      payload: "second",
    });
    callAt(calls, 1).pending.resolve("r2");
    await expect(second).resolves.toBe("r2");
    expect(execute).toHaveBeenCalledTimes(2);
    expect(queue.isIdle()).toBe(true);
  });

  it("keeps per-entity debounce timers independent when one entity is coalesced", async () => {
    const { calls, execute } = createRecordingExecutor<string, string>();
    const queue = createMutationQueue<string, string>({ execute });
    const firstA = queue.enqueue("a1", {
      scopeKey: "scope",
      entityKey: "A",
      mutationId: "ma1",
    });
    await vi.advanceTimersByTimeAsync(100);
    const b = queue.enqueue("b", {
      scopeKey: "scope",
      entityKey: "B",
      mutationId: "mb",
    });
    await vi.advanceTimersByTimeAsync(100);
    const secondA = queue.enqueue("a2", {
      scopeKey: "scope",
      entityKey: "A",
      mutationId: "ma2",
    });
    await vi.advanceTimersByTimeAsync(150);
    expect(calls).toHaveLength(1);
    expect(callAt(calls, 0).input).toMatchObject({
      entityKey: "B",
      payload: "b",
      mutationId: "mb",
    });
    callAt(calls, 0).pending.resolve("rb");
    await expect(b).resolves.toBe("rb");
    expect(queue.getPendingCount()).toBe(1);
    await vi.advanceTimersByTimeAsync(99);
    expect(calls).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(calls).toHaveLength(2);
    expect(callAt(calls, 1).input).toMatchObject({
      entityKey: "A",
      payload: "a2",
      mutationId: "ma2",
    });
    callAt(calls, 1).pending.resolve("ra");
    await expect(Promise.all([firstA, secondA])).resolves.toEqual([
      "ra",
      "ra",
    ]);
  });

  it("does not reorder other ready entries when coalescing a ready entity", async () => {
    const { calls, execute } = createRecordingExecutor<string, string>();
    const queue = createMutationQueue<string, string>({ execute });
    const blocker = queue.enqueue("blocker", {
      scopeKey: "scope",
      entityKey: "blocker",
    });
    await vi.advanceTimersByTimeAsync(250);
    expect(calls).toHaveLength(1);
    const firstA = queue.enqueue("a1", {
      scopeKey: "scope",
      entityKey: "A",
    });
    const b = queue.enqueue("b", {
      scopeKey: "scope",
      entityKey: "B",
    });
    await vi.advanceTimersByTimeAsync(250);
    const secondA = queue.enqueue("a2", {
      scopeKey: "scope",
      entityKey: "A",
    });
    expect(calls).toHaveLength(1);
    callAt(calls, 0).pending.resolve("rblocker");
    await expect(blocker).resolves.toBe("rblocker");
    expect(calls).toHaveLength(2);
    expect(callAt(calls, 1).input).toMatchObject({ entityKey: "B", payload: "b" });
    callAt(calls, 1).pending.resolve("rb");
    await expect(b).resolves.toBe("rb");
    expect(calls).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(250);
    expect(calls).toHaveLength(3);
    expect(callAt(calls, 2).input).toMatchObject({ entityKey: "A", payload: "a2" });
    callAt(calls, 2).pending.resolve("ra");
    await expect(Promise.all([firstA, secondA])).resolves.toEqual([
      "ra",
      "ra",
    ]);
  });

  it("flush forces debounced entries ready in enqueue order and waits for the scope to go idle", async () => {
    const { calls, execute } = createRecordingExecutor<string, string>();
    const queue = createMutationQueue<string, string>({
      execute,
      debounceMs: 10000,
    });
    const firstA = queue.enqueue("a1", {
      scopeKey: "scope",
      entityKey: "A",
      mutationId: "ma1",
    });
    const b = queue.enqueue("b", {
      scopeKey: "scope",
      entityKey: "B",
      mutationId: "mb",
    });
    const c = queue.enqueue("c", {
      scopeKey: "scope",
      entityKey: "C",
      mutationId: "mc",
    });
    const secondA = queue.enqueue("a2", {
      scopeKey: "scope",
      entityKey: "A",
      mutationId: "ma2",
    });
    let flushed = false;
    const flushPromise = queue.flush("scope").then(() => {
      flushed = true;
    });
    expect(calls).toHaveLength(1);
    expect(callAt(calls, 0).input).toMatchObject({
      entityKey: "A",
      payload: "a2",
      mutationId: "ma2",
    });
    expect(flushed).toBe(false);
    callAt(calls, 0).pending.resolve("ra");
    await expect(Promise.all([firstA, secondA])).resolves.toEqual([
      "ra",
      "ra",
    ]);
    expect(calls).toHaveLength(2);
    expect(callAt(calls, 1).input).toMatchObject({ entityKey: "B", payload: "b" });
    expect(flushed).toBe(false);
    callAt(calls, 1).pending.resolve("rb");
    await expect(b).resolves.toBe("rb");
    expect(calls).toHaveLength(3);
    expect(callAt(calls, 2).input).toMatchObject({ entityKey: "C", payload: "c" });
    callAt(calls, 2).pending.resolve("rc");
    await expect(c).resolves.toBe("rc");
    await flushPromise;
    expect(flushed).toBe(true);
    await vi.advanceTimersByTimeAsync(20000);
    expect(execute).toHaveBeenCalledTimes(3);
  });

  it("orders ready and debounced entries by original enqueue sequence on flush", async () => {
    const { calls, execute } = createRecordingExecutor<string, string>();
    const queue = createMutationQueue<string, string>({ execute });
    const blocker = queue.enqueue("blocker", {
      scopeKey: "scope",
      entityKey: "blocker",
    });
    await vi.advanceTimersByTimeAsync(250);
    expect(calls).toHaveLength(1);
    const firstA = queue.enqueue("a1", {
      scopeKey: "scope",
      entityKey: "A",
    });
    const b = queue.enqueue("b", {
      scopeKey: "scope",
      entityKey: "B",
    });
    await vi.advanceTimersByTimeAsync(100);
    const secondA = queue.enqueue("a2", {
      scopeKey: "scope",
      entityKey: "A",
    });
    await vi.advanceTimersByTimeAsync(150);
    expect(calls).toHaveLength(1);
    const flushPromise = queue.flush("scope");
    callAt(calls, 0).pending.resolve("rblocker");
    await expect(blocker).resolves.toBe("rblocker");
    expect(calls).toHaveLength(2);
    expect(callAt(calls, 1).input).toMatchObject({ entityKey: "A", payload: "a2" });
    callAt(calls, 1).pending.resolve("ra");
    await expect(Promise.all([firstA, secondA])).resolves.toEqual([
      "ra",
      "ra",
    ]);
    expect(calls).toHaveLength(3);
    expect(callAt(calls, 2).input).toMatchObject({ entityKey: "B", payload: "b" });
    callAt(calls, 2).pending.resolve("rb");
    await expect(b).resolves.toBe("rb");
    await flushPromise;
  });

  it("flushes only the requested scope and leaves other scopes debouncing", async () => {
    const { calls, execute } = createRecordingExecutor<string, string>();
    const queue = createMutationQueue<string, string>({
      execute,
      debounceMs: 10000,
    });
    const first = queue.enqueue("s1", {
      scopeKey: "scope-1",
      entityKey: "e1",
    });
    const second = queue.enqueue("s2", {
      scopeKey: "scope-2",
      entityKey: "e2",
    });
    const flushPromise = queue.flush("scope-1");
    expect(calls).toHaveLength(1);
    expect(callAt(calls, 0).input.scopeKey).toBe("scope-1");
    expect(queue.isIdle("scope-1")).toBe(false);
    expect(queue.isIdle("scope-2")).toBe(false);
    callAt(calls, 0).pending.resolve("r1");
    await expect(first).resolves.toBe("r1");
    await flushPromise;
    expect(queue.isIdle("scope-1")).toBe(true);
    expect(queue.isIdle("scope-2")).toBe(false);
    expect(calls).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(10000);
    expect(calls).toHaveLength(2);
    expect(callAt(calls, 1).input.scopeKey).toBe("scope-2");
    callAt(calls, 1).pending.resolve("r2");
    await expect(second).resolves.toBe("r2");
    expect(queue.isIdle()).toBe(true);
  });

  it("flushes all scopes when no scope is given and awaits all of them", async () => {
    const { calls, execute } = createRecordingExecutor<string, string>();
    const queue = createMutationQueue<string, string>({
      execute,
      debounceMs: 10000,
    });
    const first = queue.enqueue("s1", {
      scopeKey: "scope-1",
      entityKey: "e1",
    });
    const second = queue.enqueue("s2", {
      scopeKey: "scope-2",
      entityKey: "e2",
    });
    let flushed = false;
    const flushPromise = queue.flush().then(() => {
      flushed = true;
    });
    expect(calls).toHaveLength(2);
    expect(calls.map((call) => call.input.scopeKey)).toEqual([
      "scope-1",
      "scope-2",
    ]);
    expect(flushed).toBe(false);
    calls.forEach((call, index) => {
      call.pending.resolve(`r${index + 1}`);
    });
    await expect(Promise.all([first, second])).resolves.toEqual(["r1", "r2"]);
    await flushPromise;
    expect(flushed).toBe(true);
    expect(queue.isIdle()).toBe(true);
  });

  it("resolves flush immediately when the queue or scope is idle", async () => {
    const execute = vi.fn(() => Promise.resolve("ok"));
    const queue = createMutationQueue<string, string>({ execute });
    await expect(queue.flush()).resolves.toBeUndefined();
    await expect(queue.flush("missing")).resolves.toBeUndefined();
    expect(execute).not.toHaveBeenCalled();
  });

  it("rejects a failed entry, calls onError, and continues with later entries in the scope", async () => {
    const error = new Error("failed");
    const onError = vi.fn();
    const { calls, execute } = createRecordingExecutor<string, string>();
    const queue = createMutationQueue<string, string>({ execute, onError });
    const first = queue.enqueue("a", {
      scopeKey: "scope",
      entityKey: "A",
      mutationId: "ma",
    });
    const second = queue.enqueue("b", {
      scopeKey: "scope",
      entityKey: "B",
      mutationId: "mb",
    });
    const settled = Promise.allSettled([first, second]);
    await vi.advanceTimersByTimeAsync(250);
    expect(calls).toHaveLength(1);
    expect(callAt(calls, 0).input).toMatchObject({
      entityKey: "A",
      payload: "a",
      mutationId: "ma",
    });
    callAt(calls, 0).pending.reject(error);
    await Promise.resolve();
    expect(onError).toHaveBeenCalledTimes(1);
    expect(onError).toHaveBeenCalledWith(
      error,
      expect.objectContaining({
        entityKey: "A",
        payload: "a",
        mutationId: "ma",
        scopeKey: "scope",
      }),
    );
    expect(calls).toHaveLength(2);
    expect(callAt(calls, 1).input).toMatchObject({ entityKey: "B", payload: "b" });
    callAt(calls, 1).pending.resolve("rb");
    const results = await settled;
    expect(results).toEqual([
      { status: "rejected", reason: error },
      { status: "fulfilled", value: "rb" },
    ]);
    expect(queue.isIdle()).toBe(true);
  });

  it("handles synchronous execute throws without poisoning the scope", async () => {
    const error = new Error("sync failure");
    const onError = vi.fn();
    const execute = vi.fn((input: ExecuteInput<string>) => {
      if (input.entityKey === "A") throw error;
      return Promise.resolve("ok-b");
    });
    const queue = createMutationQueue<string, string>({
      execute,
      onError,
      debounceMs: 10,
    });
    const first = queue.enqueue("a", {
      scopeKey: "scope",
      entityKey: "A",
    });
    const second = queue.enqueue("b", {
      scopeKey: "scope",
      entityKey: "B",
    });
    const settled = Promise.allSettled([first, second]);
    await vi.advanceTimersByTimeAsync(10);
    const results = await settled;
    expect(results).toEqual([
      { status: "rejected", reason: error },
      { status: "fulfilled", value: "ok-b" },
    ]);
    expect(onError).toHaveBeenCalledTimes(1);
    expect(execute).toHaveBeenCalledTimes(2);
    expect(queue.isIdle()).toBe(true);
  });

  it("keeps the scope usable when onError throws", async () => {
    const execute = vi.fn((input: ExecuteInput<string>) => {
      if (input.entityKey === "A") return Promise.reject(new Error("fail"));
      return Promise.resolve("ok");
    });
    const onError = vi.fn(() => {
      throw new Error("callback failure");
    });
    const queue = createMutationQueue<string, string>({
      execute,
      onError,
      debounceMs: 0,
    });
    const first = queue.enqueue("a", {
      scopeKey: "scope",
      entityKey: "A",
    });
    const second = queue.enqueue("b", {
      scopeKey: "scope",
      entityKey: "B",
    });
    const settled = Promise.allSettled([first, second]);
    await vi.advanceTimersByTimeAsync(0);
    const results = await settled;
    expect(results.map((result) => result.status)).toEqual([
      "rejected",
      "fulfilled",
    ]);
    expect(queue.isIdle()).toBe(true);
  });

  it("publishes stable snapshots and fires subscribe, onQueueChange, and onIdle on transitions", async () => {
    const onQueueChange = vi.fn();
    const onIdle = vi.fn();
    const listener = vi.fn();
    const { calls, execute } = createRecordingExecutor<string, string>();
    const queue = createMutationQueue<string, string>({
      execute,
      onQueueChange,
      onIdle,
    });
    const unsubscribe = queue.subscribe(listener);
    const initial = queue.getSnapshot();
    expect(queue.getSnapshot()).toBe(initial);
    expect(listener).not.toHaveBeenCalled();
    expect(onQueueChange).not.toHaveBeenCalled();
    expect(onIdle).not.toHaveBeenCalled();
    const first = queue.enqueue("first", {
      scopeKey: "scope-1",
      entityKey: "shared",
    });
    const afterEnqueue = queue.getSnapshot();
    expect(afterEnqueue).not.toBe(initial);
    expect(afterEnqueue).toEqual({
      pendingCount: 1,
      pendingEntityKeys: ["shared"],
      activeScopeKeys: ["scope-1"],
      isIdle: false,
    });
    expect(listener).toHaveBeenCalledTimes(1);
    expect(onQueueChange).toHaveBeenCalledTimes(1);
    expect(onQueueChange).toHaveBeenLastCalledWith(afterEnqueue);
    const coalesced = queue.enqueue("first-updated", {
      scopeKey: "scope-1",
      entityKey: "shared",
    });
    expect(queue.getSnapshot()).toBe(afterEnqueue);
    expect(listener).toHaveBeenCalledTimes(1);
    expect(onQueueChange).toHaveBeenCalledTimes(1);
    const second = queue.enqueue("second", {
      scopeKey: "scope-2",
      entityKey: "shared",
    });
    const afterSecondEnqueue = queue.getSnapshot();
    expect(afterSecondEnqueue).toEqual({
      pendingCount: 2,
      pendingEntityKeys: ["shared"],
      activeScopeKeys: ["scope-1", "scope-2"],
      isIdle: false,
    });
    expect(listener).toHaveBeenCalledTimes(2);
    expect(onQueueChange).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(250);
    expect(calls).toHaveLength(2);
    expect(queue.getSnapshot()).toBe(afterSecondEnqueue);
    expect(queue.getPendingCount("scope-1")).toBe(1);
    expect(queue.isIdle("scope-1")).toBe(false);
    expect(queue.isIdle("scope-2")).toBe(false);
    expect(listener).toHaveBeenCalledTimes(2);
    expect(onQueueChange).toHaveBeenCalledTimes(2);
    expect(onIdle).not.toHaveBeenCalled();
    callAt(calls, 0).pending.resolve("r1");
    await expect(first).resolves.toBe("r1");
    await expect(coalesced).resolves.toBe("r1");
    expect(queue.getSnapshot()).toEqual({
      pendingCount: 1,
      pendingEntityKeys: ["shared"],
      activeScopeKeys: ["scope-2"],
      isIdle: false,
    });
    expect(listener).toHaveBeenCalledTimes(3);
    expect(onQueueChange).toHaveBeenCalledTimes(3);
    expect(onIdle).not.toHaveBeenCalled();
    callAt(calls, 1).pending.resolve("r2");
    await expect(second).resolves.toBe("r2");
    expect(queue.getSnapshot()).toEqual({
      pendingCount: 0,
      pendingEntityKeys: [],
      activeScopeKeys: [],
      isIdle: true,
    });
    expect(listener).toHaveBeenCalledTimes(4);
    expect(onQueueChange).toHaveBeenCalledTimes(4);
    expect(onIdle).toHaveBeenCalledTimes(1);
    unsubscribe();
    const third = queue.enqueue("third", {
      scopeKey: "scope-1",
      entityKey: "shared",
    });
    expect(listener).toHaveBeenCalledTimes(4);
    expect(onQueueChange).toHaveBeenCalledTimes(5);
    await vi.advanceTimersByTimeAsync(250);
    callAt(calls, 2).pending.resolve("r3");
    await expect(third).resolves.toBe("r3");
    expect(onIdle).toHaveBeenCalledTimes(2);
  });

  it("dispose clears timers, rejects pending work, resolves flush waiters, and ignores late results", async () => {
    const onError = vi.fn();
    const onIdle = vi.fn();
    const onQueueChange = vi.fn();
    const listener = vi.fn();
    const { calls, execute } = createRecordingExecutor<string, string>();
    const queue = createMutationQueue<string, string>({
      execute,
      onError,
      onIdle,
      onQueueChange,
      debounceMs: 1000,
    });
    queue.subscribe(listener);
    const active = queue.enqueue("active", {
      scopeKey: "scope",
      entityKey: "active",
    });
    await vi.advanceTimersByTimeAsync(1000);
    expect(calls).toHaveLength(1);
    const pendingBehind = queue.enqueue("behind", {
      scopeKey: "scope",
      entityKey: "behind",
    });
    const debounced = queue.enqueue("debounced", {
      scopeKey: "other",
      entityKey: "debounced",
    });
    const settledActive = Promise.allSettled([active]);
    const settledPending = Promise.allSettled([pendingBehind, debounced]);
    const flushPromise = queue.flush("scope");
    const listenerCallsBeforeDispose = listener.mock.calls.length;
    const queueChangeCallsBeforeDispose = onQueueChange.mock.calls.length;
    queue.dispose();
    expect(queue.getSnapshot()).toEqual({
      pendingCount: 0,
      pendingEntityKeys: [],
      activeScopeKeys: [],
      isIdle: true,
    });
    expect(queue.getPendingCount()).toBe(0);
    expect(queue.getPendingCount("scope")).toBe(0);
    expect(queue.isIdle()).toBe(true);
    expect(queue.isIdle("scope")).toBe(true);
    expect(listener).toHaveBeenCalledTimes(listenerCallsBeforeDispose);
    expect(onQueueChange).toHaveBeenCalledTimes(queueChangeCallsBeforeDispose);
    expect(onIdle).not.toHaveBeenCalled();
    const activeResults = await settledActive;
    const pendingResults = await settledPending;
    expect(activeResults.map(rejectionMessage)).toEqual([
      "Mutation queue disposed",
    ]);
    expect(pendingResults.map(rejectionMessage)).toEqual([
      "Mutation queue disposed",
      "Mutation queue disposed",
    ]);
    await expect(flushPromise).resolves.toBeUndefined();
    await vi.advanceTimersByTimeAsync(10000);
    expect(execute).toHaveBeenCalledTimes(1);
    callAt(calls, 0).pending.resolve("late");
    await Promise.resolve();
    await Promise.resolve();
    expect(onError).not.toHaveBeenCalled();
    expect(execute).toHaveBeenCalledTimes(1);
    expect(queue.getSnapshot().isIdle).toBe(true);
    await expect(
      queue.enqueue("after", { scopeKey: "scope", entityKey: "after" }),
    ).rejects.toThrow("Mutation queue disposed");
    expect(queue.subscribe(listener)).toBeTypeOf("function");
    expect(listener).toHaveBeenCalledTimes(listenerCallsBeforeDispose);
    queue.dispose();
  });
});
