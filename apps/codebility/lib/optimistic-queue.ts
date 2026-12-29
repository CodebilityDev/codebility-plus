import type {
  MutationQueue,
  MutationQueueContext,
  MutationQueueEnqueueOptions,
  MutationQueueOptions,
  MutationQueueSnapshot,
} from "@/types/global/optimistic-sync";

export type {
  MutationQueue,
  MutationQueueContext,
  MutationQueueEnqueueOptions,
  MutationQueueOptions,
  MutationQueueSnapshot,
} from "@/types/global/optimistic-sync";

type EntryState = "debouncing" | "ready" | "running" | "done";

interface EntryWaiter<TResult> {
  resolve: (value: TResult) => void;
  reject: (error: unknown) => void;
}

interface QueueEntry<TPayload, TResult> {
  scopeKey: string;
  entityKey: string;
  mutationId: string;
  payload: TPayload;
  sequence: number;
  state: EntryState;
  settled: boolean;
  timer: ReturnType<typeof setTimeout> | null;
  waiters: EntryWaiter<TResult>[];
}

interface ScopeState<TPayload, TResult> {
  key: string;
  running: boolean;
  entries: Set<QueueEntry<TPayload, TResult>>;
  pendingByEntity: Map<string, QueueEntry<TPayload, TResult>>;
  readyQueue: QueueEntry<TPayload, TResult>[];
  idleWaiters: (() => void)[];
}

type EntryOutcome<TResult> =
  | { ok: true; result: TResult }
  | { ok: false; error: unknown };

let fallbackMutationCounter = 0;

function defaultCreateMutationId(): string {
  const cryptoApi = globalThis.crypto as Partial<Crypto> | undefined;
  if (cryptoApi && typeof cryptoApi.randomUUID === "function") {
    return cryptoApi.randomUUID();
  }
  fallbackMutationCounter += 1;
  return `mutation-${Date.now().toString(36)}-${fallbackMutationCounter}`;
}

function sameKeys(left: readonly string[], right: readonly string[]): boolean {
  if (left.length !== right.length) return false;
  for (let index = 0; index < left.length; index += 1) {
    if (left[index] !== right[index]) return false;
  }
  return true;
}

function createWaiter<TResult>(): {
  promise: Promise<TResult>;
  waiter: EntryWaiter<TResult>;
} {
  const waiter: EntryWaiter<TResult> = {
    resolve: () => undefined,
    reject: () => undefined,
  };
  const promise = new Promise<TResult>((resolve, reject) => {
    waiter.resolve = resolve;
    waiter.reject = reject;
  });
  return { promise, waiter };
}

function invokeSafely(callback: () => void): void {
  try {
    callback();
  } catch {
    return;
  }
}

export function createMutationQueue<TPayload, TResult>(
  options: MutationQueueOptions<TPayload, TResult>,
): MutationQueue<TPayload, TResult> {
  const debounceMs = options.debounceMs ?? 250;
  const createMutationId = options.createMutationId ?? defaultCreateMutationId;
  const scopes = new Map<string, ScopeState<TPayload, TResult>>();
  const listeners = new Set<() => void>();
  let sequence = 0;
  let disposed = false;
  let snapshot: MutationQueueSnapshot = {
    pendingCount: 0,
    pendingEntityKeys: [],
    activeScopeKeys: [],
    isIdle: true,
  };

  function getOrCreateScope(scopeKey: string): ScopeState<TPayload, TResult> {
    const existing = scopes.get(scopeKey);
    if (existing) return existing;
    const scope: ScopeState<TPayload, TResult> = {
      key: scopeKey,
      running: false,
      entries: new Set(),
      pendingByEntity: new Map(),
      readyQueue: [],
      idleWaiters: [],
    };
    scopes.set(scopeKey, scope);
    return scope;
  }

  function buildSnapshot(): MutationQueueSnapshot {
    const pendingEntityKeys: string[] = [];
    const seenEntities = new Set<string>();
    const activeScopeKeys: string[] = [];
    let pendingCount = 0;
    for (const scope of scopes.values()) {
      if (scope.entries.size === 0) continue;
      activeScopeKeys.push(scope.key);
      for (const entry of scope.entries) {
        pendingCount += 1;
        if (!seenEntities.has(entry.entityKey)) {
          seenEntities.add(entry.entityKey);
          pendingEntityKeys.push(entry.entityKey);
        }
      }
    }
    return {
      pendingCount,
      pendingEntityKeys,
      activeScopeKeys,
      isIdle: pendingCount === 0,
    };
  }

  function notify(): void {
    const next = buildSnapshot();
    if (
      next.pendingCount === snapshot.pendingCount &&
      next.isIdle === snapshot.isIdle &&
      sameKeys(next.pendingEntityKeys, snapshot.pendingEntityKeys) &&
      sameKeys(next.activeScopeKeys, snapshot.activeScopeKeys)
    ) {
      return;
    }
    const wasIdle = snapshot.isIdle;
    snapshot = next;
    for (const listener of Array.from(listeners)) {
      invokeSafely(listener);
    }
    invokeSafely(() => options.onQueueChange?.(snapshot));
    if (!wasIdle && snapshot.isIdle && !disposed) {
      invokeSafely(() => options.onIdle?.());
    }
  }

  function pumpScope(scope: ScopeState<TPayload, TResult>): void {
    if (disposed || scope.running) return;
    while (scope.readyQueue.length > 0) {
      const next = scope.readyQueue.shift();
      if (!next) return;
      if (next.settled || next.state !== "ready") continue;
      startEntry(scope, next);
      return;
    }
  }

  function scheduleEntry(
    scope: ScopeState<TPayload, TResult>,
    entry: QueueEntry<TPayload, TResult>,
  ): void {
    entry.timer = setTimeout(() => {
      entry.timer = null;
      if (disposed || entry.settled || entry.state !== "debouncing") return;
      entry.state = "ready";
      scope.readyQueue.push(entry);
      pumpScope(scope);
    }, debounceMs);
  }

  function startEntry(
    scope: ScopeState<TPayload, TResult>,
    entry: QueueEntry<TPayload, TResult>,
  ): void {
    scope.running = true;
    entry.state = "running";
    if (entry.timer !== null) {
      clearTimeout(entry.timer);
      entry.timer = null;
    }
    scope.pendingByEntity.delete(entry.entityKey);
    const context: MutationQueueContext & { payload: TPayload } = {
      mutationId: entry.mutationId,
      scopeKey: entry.scopeKey,
      entityKey: entry.entityKey,
      payload: entry.payload,
    };
    try {
      const execution = Promise.resolve(options.execute(context));
      void execution.then(
        (result) => {
          settleEntry(scope, entry, context, { ok: true, result });
        },
        (error: unknown) => {
          settleEntry(scope, entry, context, { ok: false, error });
        },
      );
    } catch (error) {
      void Promise.resolve().then(() => {
        settleEntry(scope, entry, context, { ok: false, error });
      });
    }
  }

  function settleEntry(
    scope: ScopeState<TPayload, TResult>,
    entry: QueueEntry<TPayload, TResult>,
    context: MutationQueueContext & { payload: TPayload },
    outcome: EntryOutcome<TResult>,
  ): void {
    if (entry.settled || disposed) return;
    entry.settled = true;
    entry.state = "done";
    const waiters = entry.waiters.splice(0);
    scope.entries.delete(entry);
    scope.running = false;
    if (scope.entries.size === 0) {
      scopes.delete(scope.key);
      for (const resolve of scope.idleWaiters.splice(0)) {
        resolve();
      }
    }
    if (outcome.ok) {
      for (const waiter of waiters) {
        waiter.resolve(outcome.result);
      }
    } else {
      for (const waiter of waiters) {
        waiter.reject(outcome.error);
      }
      invokeSafely(() => options.onError?.(outcome.error, context));
    }
    notify();
    pumpScope(scope);
  }

  function enqueue(
    payload: TPayload,
    enqueueOptions: MutationQueueEnqueueOptions,
  ): Promise<TResult> {
    if (disposed) {
      return Promise.reject(new Error("Mutation queue disposed"));
    }
    const { scopeKey, entityKey } = enqueueOptions;
    const mutationId = enqueueOptions.mutationId ?? createMutationId();
    const scope = getOrCreateScope(scopeKey);
    const { promise, waiter } = createWaiter<TResult>();
    const existing = scope.pendingByEntity.get(entityKey);
    if (existing) {
      if (existing.state === "ready") {
        const readyIndex = scope.readyQueue.indexOf(existing);
        if (readyIndex !== -1) scope.readyQueue.splice(readyIndex, 1);
      }
      if (existing.timer !== null) {
        clearTimeout(existing.timer);
        existing.timer = null;
      }
      existing.payload = payload;
      existing.mutationId = mutationId;
      existing.state = "debouncing";
      existing.waiters.push(waiter);
      scheduleEntry(scope, existing);
      return promise;
    }
    const entry: QueueEntry<TPayload, TResult> = {
      scopeKey,
      entityKey,
      mutationId,
      payload,
      sequence,
      state: "debouncing",
      settled: false,
      timer: null,
      waiters: [waiter],
    };
    sequence += 1;
    scope.entries.add(entry);
    scope.pendingByEntity.set(entityKey, entry);
    scheduleEntry(scope, entry);
    notify();
    return promise;
  }

  function flushScope(scope: ScopeState<TPayload, TResult>): void {
    const pending = Array.from(scope.entries).filter(
      (entry) => entry.state === "debouncing" || entry.state === "ready",
    );
    if (pending.length === 0) return;
    pending.sort((left, right) => left.sequence - right.sequence);
    for (const entry of pending) {
      if (entry.timer !== null) {
        clearTimeout(entry.timer);
        entry.timer = null;
      }
      entry.state = "ready";
    }
    scope.readyQueue = pending;
    pumpScope(scope);
  }

  async function flush(scopeKey?: string): Promise<void> {
    if (disposed) return;
    const targets: ScopeState<TPayload, TResult>[] = [];
    if (scopeKey === undefined) {
      for (const scope of scopes.values()) targets.push(scope);
    } else {
      const scope = scopes.get(scopeKey);
      if (scope) targets.push(scope);
    }
    const idlePromises: Promise<void>[] = [];
    for (const scope of targets) {
      flushScope(scope);
      if (scope.entries.size > 0) {
        idlePromises.push(
          new Promise<void>((resolve) => {
            scope.idleWaiters.push(resolve);
          }),
        );
      }
    }
    if (idlePromises.length === 0) return;
    await Promise.all(idlePromises);
  }

  function getPendingCount(scopeKey?: string): number {
    if (scopeKey === undefined) return snapshot.pendingCount;
    return scopes.get(scopeKey)?.entries.size ?? 0;
  }

  function getSnapshot(): MutationQueueSnapshot {
    return snapshot;
  }

  function isIdle(scopeKey?: string): boolean {
    if (scopeKey === undefined) return snapshot.isIdle;
    return (scopes.get(scopeKey)?.entries.size ?? 0) === 0;
  }

  function subscribe(listener: () => void): () => void {
    if (disposed) return () => undefined;
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }

  function dispose(): void {
    if (disposed) return;
    disposed = true;
    for (const scope of scopes.values()) {
      for (const entry of scope.entries) {
        if (entry.timer !== null) {
          clearTimeout(entry.timer);
          entry.timer = null;
        }
        entry.settled = true;
        entry.state = "done";
        const waiters = entry.waiters.splice(0);
        for (const waiter of waiters) {
          waiter.reject(new Error("Mutation queue disposed"));
        }
      }
      scope.entries.clear();
      scope.pendingByEntity.clear();
      scope.readyQueue = [];
      scope.running = false;
      for (const resolve of scope.idleWaiters.splice(0)) {
        resolve();
      }
    }
    scopes.clear();
    listeners.clear();
    snapshot = {
      pendingCount: 0,
      pendingEntityKeys: [],
      activeScopeKeys: [],
      isIdle: true,
    };
  }

  return {
    enqueue,
    flush,
    getPendingCount,
    getSnapshot,
    isIdle,
    subscribe,
    dispose,
  };
}
