"use client";

import {
  startTransition,
  useCallback,
  useEffect,
  useOptimistic,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";

import { createMutationQueue } from "@/lib/optimistic-queue";
import type {
  MutationQueue,
  MutationQueueSnapshot,
  OptimisticActionResult,
  PendingMutation,
  PendingMutations,
  UseOptimisticSyncConfig,
  UseOptimisticSyncResult,
} from "@/types/global/optimistic-sync";

const SERVER_QUEUE_SNAPSHOT: MutationQueueSnapshot = {
  pendingCount: 0,
  pendingEntityKeys: [],
  activeScopeKeys: [],
  isIdle: true,
};

const QUEUE_DISPOSE_GRACE_MS = 1000;

function getServerQueueSnapshot(): MutationQueueSnapshot {
  return SERVER_QUEUE_SNAPSHOT;
}

function toErrorMessage(error: unknown): string {
  const message =
    error instanceof Error
      ? error.message
      : typeof error === "string"
        ? error
        : "";
  const trimmed = message.trim();
  return trimmed.length > 0 ? trimmed : "Mutation failed";
}

function callSafely(callback: () => void): void {
  try {
    callback();
  } catch {
    return;
  }
}

interface OptimisticAction<TPayload> {
  payload: TPayload;
  mutationId: string;
}

export function useOptimisticSync<
  TState,
  TPayload,
  TData,
  TConflict = TData,
  TRemoteEvent = unknown,
>(
  config: UseOptimisticSyncConfig<
    TState,
    TPayload,
    TData,
    TConflict,
    TRemoteEvent
  >,
): UseOptimisticSyncResult<TState, TPayload, TData, TConflict, TRemoteEvent> {
  const [authoritativeState, setAuthoritativeStateState] = useState<TState>(
    () => config.state,
  );
  const authoritativeRef = useRef<TState>(config.state);
  const configRef = useRef(config);
  configRef.current = config;
  const propStateRef = useRef(config.state);
  const lastErrorRef = useRef<{ key: string; at: number } | null>(null);

  const [pendingMutations, setPendingMutations] = useState<
    PendingMutations<TPayload, TState>
  >({});
  const pendingMutationsRef = useRef<PendingMutations<TPayload, TState>>({});
  const mutationEpochRef = useRef(0);
  const revalidateTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const disposeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const activeRef = useRef(true);

  const commitAuthoritative = useCallback((next: TState) => {
    mutationEpochRef.current += 1;
    authoritativeRef.current = next;
    setAuthoritativeStateState(next);
  }, []);

  const setAuthoritativeState = useCallback(
    (state: TState | ((previous: TState) => TState)) => {
      const next =
        typeof state === "function"
          ? (state as (previous: TState) => TState)(authoritativeRef.current)
          : state;
      commitAuthoritative(next);
    },
    [commitAuthoritative],
  );

  const removePending = useCallback((mutationId: string) => {
    if (!(mutationId in pendingMutationsRef.current)) return;
    const next: Record<string, PendingMutation<TPayload, TState>> = {};
    for (const [id, record] of Object.entries(pendingMutationsRef.current)) {
      if (id !== mutationId) next[id] = record;
    }
    pendingMutationsRef.current = next;
    setPendingMutations(next);
  }, []);

  const notifyError = useCallback(
    (message: string, record: PendingMutation<TPayload, TState>) => {
      if (!activeRef.current) return;
      const now = Date.now();
      const key = `${record.entityKey}:${message}`;
      const last = lastErrorRef.current;
      if (last?.key === key && now - last.at < 500) return;
      lastErrorRef.current = { key, at: now };
      callSafely(() => configRef.current.onError?.(message, record));
    },
    [],
  );

  const queueRef = useRef<MutationQueue<
    TPayload,
    OptimisticActionResult<TData, TConflict>
  > | null>(null);

  const runRevalidate = useCallback(() => {
    if (!activeRef.current) return;
    const revalidate = configRef.current.revalidate;
    if (!revalidate) return;
    const queue = queueRef.current;
    if (!queue?.isIdle()) return;
    if (Object.keys(pendingMutationsRef.current).length > 0) return;
    const epoch = mutationEpochRef.current;
    void revalidate()
      .then((next) => {
        if (!activeRef.current || next === null) return;
        if (mutationEpochRef.current !== epoch) return;
        const latestQueue = queueRef.current;
        if (!latestQueue?.isIdle()) return;
        if (Object.keys(pendingMutationsRef.current).length > 0) return;
        if (next === authoritativeRef.current) return;
        commitAuthoritative(next);
      })
      .catch(() => undefined);
  }, [commitAuthoritative]);

  queueRef.current ??= createMutationQueue<
    TPayload,
    OptimisticActionResult<TData, TConflict>
  >({
    execute: ({ mutationId, payload }) => {
      const latestConfig = configRef.current;
      const currentState = authoritativeRef.current;
      const baseVersion =
        latestConfig.getBaseVersion?.(currentState, payload) ?? null;
      return latestConfig
        .execute({ mutationId, baseVersion, payload })
        .then((result) => {
          if (result.ok) {
            if (result.data !== undefined) {
              const mergeSuccess = latestConfig.mergeSuccess;
              if (mergeSuccess) {
                commitAuthoritative(
                  mergeSuccess(authoritativeRef.current, result.data),
                );
              }
            }
          } else if (result.conflictData !== undefined) {
            const mergeConflict = latestConfig.mergeConflict;
            if (mergeConflict) {
              commitAuthoritative(
                mergeConflict(authoritativeRef.current, result.conflictData),
              );
            }
          }
          return result;
        });
    },
    debounceMs: config.debounceMs,
    onQueueChange: (snapshot) => {
      if (!activeRef.current) return;
      configRef.current.onQueueChange?.(snapshot);
    },
    onIdle: () => {
      if (!activeRef.current) return;
      const latestConfig = configRef.current;
      callSafely(() => latestConfig.onIdle?.());
      if (!latestConfig.revalidate) return;
      if (revalidateTimerRef.current !== null) {
        clearTimeout(revalidateTimerRef.current);
      }
      revalidateTimerRef.current = setTimeout(() => {
        revalidateTimerRef.current = null;
        runRevalidate();
      }, 0);
    },
  });

  const queue = queueRef.current;

  const optimisticReducer = useCallback(
    (current: TState, action: OptimisticAction<TPayload>): TState =>
      configRef.current.optimisticUpdate(
        current,
        action.payload,
        action.mutationId,
      ),
    [],
  );

  const [state, addOptimistic] = useOptimistic<
    TState,
    OptimisticAction<TPayload>
  >(authoritativeState, optimisticReducer);

  const subscribe = useCallback(
    (listener: () => void) => queue.subscribe(listener),
    [queue],
  );
  const getSnapshot = useCallback(() => queue.getSnapshot(), [queue]);
  const queueSnapshot = useSyncExternalStore(
    subscribe,
    getSnapshot,
    getServerQueueSnapshot,
  );

  useEffect(() => {
    activeRef.current = true;
    if (disposeTimerRef.current !== null) {
      clearTimeout(disposeTimerRef.current);
      disposeTimerRef.current = null;
    }
    return () => {
      activeRef.current = false;
      if (revalidateTimerRef.current !== null) {
        clearTimeout(revalidateTimerRef.current);
        revalidateTimerRef.current = null;
      }
      disposeTimerRef.current = setTimeout(() => {
        disposeTimerRef.current = null;
        if (!activeRef.current) queue.dispose();
      }, QUEUE_DISPOSE_GRACE_MS);
    };
  }, [queue]);

  useEffect(() => {
    if (propStateRef.current === config.state) return;
    propStateRef.current = config.state;
    if (authoritativeRef.current === config.state) return;
    commitAuthoritative(config.state);
  }, [commitAuthoritative, config.state]);

  const enqueue = useCallback(
    async (
      payload: TPayload,
      options?: { mutationId?: string },
    ): Promise<OptimisticActionResult<TData, TConflict>> => {
      const latestConfig = configRef.current;
      const mutationId =
        options?.mutationId ??
        (latestConfig.createMutationId
          ? latestConfig.createMutationId()
          : crypto.randomUUID());
      const rollbackSnapshot = authoritativeRef.current;
      const entityKey = latestConfig.getEntityKey(payload);
      const scopeKey =
        latestConfig.getScopeKey?.(rollbackSnapshot, payload) ?? "default";
      const record: PendingMutation<TPayload, TState> = {
        mutationId,
        entityKey,
        scopeKey,
        payload,
        rollbackSnapshot,
        startedAt: Date.now(),
      };
      mutationEpochRef.current += 1;
      const nextPending: PendingMutations<TPayload, TState> = {
        ...pendingMutationsRef.current,
        [mutationId]: record,
      };
      pendingMutationsRef.current = nextPending;
      setPendingMutations(nextPending);

      let result: OptimisticActionResult<TData, TConflict>;
      try {
        result = await new Promise<OptimisticActionResult<TData, TConflict>>(
          (resolve, reject) => {
            startTransition(async () => {
              try {
                addOptimistic({ payload, mutationId });
                resolve(
                  await queue.enqueue(payload, {
                    scopeKey,
                    entityKey,
                    mutationId,
                  }),
                );
              } catch (error) {
                reject(new Error(toErrorMessage(error)));
              }
            });
          },
        );
      } catch (error) {
        const message = toErrorMessage(error);
        notifyError(message, record);
        removePending(mutationId);
        return { ok: false, error: message };
      }

      try {
        if (result.ok) {
          return result;
        }
        const errorMessage = result.error?.trim() ?? "";
        if (errorMessage.length > 0) {
          notifyError(errorMessage, record);
        }
        return result;
      } catch (error) {
        const message = toErrorMessage(error);
        notifyError(message, record);
        return { ok: false, error: message };
      } finally {
        removePending(mutationId);
      }
    },
    [addOptimistic, notifyError, queue, removePending],
  );

  const flush = useCallback(() => queue.flush(), [queue]);

  const applyRemoteEvent = useCallback(
    (event: TRemoteEvent) => {
      const reconcile = configRef.current.reconcileRemoteEvent;
      if (!reconcile) return;
      const current = authoritativeRef.current;
      const next = reconcile(current, event, pendingMutationsRef.current);
      if (next === null || next === current) return;
      commitAuthoritative(next);
    },
    [commitAuthoritative],
  );

  const pendingMutationIds = Object.keys(pendingMutations);
  const pendingCount = pendingMutationIds.length;
  const pendingEntityKeys = Array.from(
    new Set(
      Object.values(pendingMutations).map((record) => record.entityKey),
    ),
  );
  const isIdle = queueSnapshot.isIdle && pendingCount === 0;

  return {
    state,
    authoritativeState,
    enqueue,
    flush,
    applyRemoteEvent,
    setAuthoritativeState,
    pendingMutations,
    pendingMutationIds,
    pendingCount,
    pendingEntityKeys,
    isIdle,
    queueSnapshot,
  };
}
