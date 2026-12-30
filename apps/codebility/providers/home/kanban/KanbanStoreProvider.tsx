"use client";

import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { ReactNode } from "react";
import { toast } from "sonner";

import {
  getKanbanColumnPage,
  getKanbanSnapshot,
} from "@/actions/home/kanban/board";
import { getFilteredKanbanBoard } from "@/actions/home/kanban/filters";
import {
  createColumn as createColumnAction,
  deleteColumn as deleteColumnAction,
  updateColumn as updateColumnAction,
} from "@/actions/home/kanban/columns";
import {
  createTask as createTaskAction,
  deleteTask as deleteTaskAction,
  moveTask as moveTaskAction,
  updateTask as updateTaskAction,
} from "@/actions/home/kanban/tasks";
import { useKanbanPersistence } from "@/hooks/home/kanban/use-kanban-persistence";
import { useKanbanMobileUiStore } from "@/hooks/global/use-kanban-mobile-ui";
import { useOptimisticSync } from "@/hooks/use-optimistic-sync";
import type { OptimisticActionInput } from "@/types/global/optimistic-sync";
import type {
  KanbanBoardSnapshot,
  KanbanBoardState,
  KanbanColumnColor,
  KanbanConnection,
  KanbanFilterField,
  KanbanTaskFilters,
  KanbanState,
  NewTaskChecklistInput,
} from "@/types/home/kanban/kanban";
import type {
  KanbanBoardPatch,
  KanbanActionData,
  KanbanMoveBroadcast,
  KanbanMutationPayload,
  KanbanMutationResult,
  KanbanRemoteEvent,
  TaskFields,
} from "@/types/home/kanban/optimistic";
import {
  appendKanbanColumnPage,
  applyKanbanBoardPatch,
  applyKanbanOptimisticUpdate,
  getKanbanBaseVersion,
  getKanbanEntityKey,
  getKanbanScopeKey,
  getPendingTaskIds,
  isKanbanRemoteEventPending,
  normalizeKanbanSnapshot,
  reconcileKanbanRemoteEvent,
} from "@/utils/home/kanban/optimistic";
import {
  EMPTY_KANBAN_TASK_FILTERS,
  getKanbanTaskFilterKey,
  hasActiveKanbanTaskFilters,
} from "@/utils/home/kanban/filters";

const EMPTY_BOARD_STATE: KanbanBoardState = {
  boardId: "",
  boardName: "",
  projectId: "",
  projectName: "",
  sprintId: "",
  sprintName: null,
  columnsById: {},
  columnOrder: [],
  tasksById: {},
  taskIdsByColumn: {},
  taskTotalsByColumn: {},
  nextTaskCursorByColumn: {},
};

const DEBOUNCE_MS = 250;
const FILTER_DEBOUNCE_MS = 300;
const EMPTY_FILTERS_KEY = getKanbanTaskFilterKey(EMPTY_KANBAN_TASK_FILTERS);

function isBrowserOffline(): boolean {
  return typeof navigator !== "undefined" && navigator.onLine === false;
}

export interface KanbanMoveInput {
  taskId: string;
  toColumnId: string;
  targetIndex: number;
  beforeTaskId: string | null;
  afterTaskId: string | null;
}

export interface KanbanStoreApi {
  getState: () => KanbanState;
  moveTask: (input: KanbanMoveInput) => Promise<KanbanMutationResult>;
  createTask: (
    input: TaskFields & {
      columnId: string;
      title: string;
      checklistItems?: NewTaskChecklistInput[];
      attachmentIds?: string[];
    },
  ) => Promise<KanbanMutationResult>;
  updateTask: (
    taskId: string,
    fields: TaskFields,
  ) => Promise<KanbanMutationResult>;
  deleteTask: (taskId: string) => Promise<KanbanMutationResult>;
  createColumn: (
    name: string,
    color?: KanbanColumnColor,
  ) => Promise<KanbanMutationResult>;
  renameColumn: (
    columnId: string,
    name: string,
    color?: KanbanColumnColor,
  ) => Promise<KanbanMutationResult>;
  deleteColumn: (columnId: string) => Promise<KanbanMutationResult>;
  applyTaskPatch: (patch: KanbanBoardPatch) => void;
  applyChecklistProgress: (taskId: string, done: number, total: number) => void;
  loadMoreTasks: (columnId: string) => Promise<number>;
  setConnection: (connection: KanbanConnection) => void;
  applyRemoteEvent: (event: KanbanRemoteEvent) => void;
  setBroadcastMove: (
    broadcast: ((move: KanbanMoveBroadcast) => void) | null,
  ) => void;
  broadcastMove: (move: KanbanMoveBroadcast) => void;
  setFilter: (field: KanbanFilterField, value: string | null) => void;
  clearFilters: () => void;
  flush: () => Promise<void>;
}

interface KanbanStoreContextValue {
  state: KanbanState;
  api: KanbanStoreApi;
}

const KanbanStoreContext = createContext<KanbanStoreContextValue | null>(null);

async function executeKanbanMutation(
  input: OptimisticActionInput<KanbanMutationPayload>,
): Promise<KanbanMutationResult> {
  switch (input.payload.kind) {
    case "moveTask":
      return moveTaskAction({ ...input, payload: input.payload });
    case "createTask":
      return createTaskAction({ ...input, payload: input.payload });
    case "updateTask":
      return updateTaskAction({ ...input, payload: input.payload });
    case "deleteTask":
      return deleteTaskAction({ ...input, payload: input.payload });
    case "createColumn":
      return createColumnAction({ ...input, payload: input.payload });
    case "updateColumn":
      return updateColumnAction({ ...input, payload: input.payload });
    case "deleteColumn":
      return deleteColumnAction({ ...input, payload: input.payload });
  }
}

export function KanbanStoreProvider({
  snapshot,
  userId,
  children,
}: {
  snapshot: KanbanBoardSnapshot | null;
  userId: string | null;
  children: ReactNode;
}) {
  const boardState = useMemo(
    () => (snapshot ? normalizeKanbanSnapshot(snapshot) : EMPTY_BOARD_STATE),
    [snapshot],
  );
  const { sprintId } = boardState;
  const missedRemoteRef = useRef(false);
  const needsRevalidateRef = useRef(false);
  const hasConnectedOnceRef = useRef(false);
  const connectionRef = useRef<KanbanConnection>("connecting");
  const offlineWaitersRef = useRef<
    Map<() => void, (online: boolean) => void>
  >(new Map());

  function waitForOnline(): Promise<boolean> {
    if (!isBrowserOffline()) return Promise.resolve(true);

    return new Promise<boolean>((resolve) => {
      const onOnline = () => {
        offlineWaitersRef.current.delete(onOnline);
        window.removeEventListener("online", onOnline);
        resolve(true);
      };

      offlineWaitersRef.current.set(onOnline, resolve);
      window.addEventListener("online", onOnline, { once: true });
    });
  }

  const searchQuery = useKanbanMobileUiStore((state) => state.searchQuery);
  const [localFilters, setLocalFilters] = useState<
    Omit<KanbanTaskFilters, "search">
  >({
    assigneeId: null,
    priority: null,
    difficulty: null,
    type: null,
    skillCategoryId: null,
  });
  const [filtering, setFiltering] = useState(false);
  const [appliedFilterActive, setAppliedFilterActive] = useState(false);
  const filters = useMemo<KanbanTaskFilters>(
    () => ({ search: searchQuery, ...localFilters }),
    [localFilters, searchQuery],
  );
  const appliedFiltersRef = useRef<KanbanTaskFilters | null>(null);
  const appliedFilterActiveRef = useRef(false);
  const appliedFilterKeyRef = useRef(EMPTY_FILTERS_KEY);
  const filterRequestIdRef = useRef(0);

  const optimistic = useOptimisticSync<
    KanbanBoardState,
    KanbanMutationPayload,
    KanbanActionData,
    KanbanBoardSnapshot,
    KanbanRemoteEvent
  >({
    state: boardState,
    optimisticUpdate: applyKanbanOptimisticUpdate,
    execute: async (input) => {
      if (!(await waitForOnline())) {
        throw new Error("Connection closed");
      }

      let result: KanbanMutationResult;

      try {
        result = await executeKanbanMutation(input);
      } catch (error) {
        if (!isBrowserOffline()) throw error;
        if (!(await waitForOnline())) throw error;
        result = await executeKanbanMutation(input);
      }

      if (!result.ok && isBrowserOffline()) {
        if (!(await waitForOnline())) return result;
        result = await executeKanbanMutation(input);
      }

      if (result.ok) {
        if (result.data === undefined || appliedFilterActiveRef.current) {
          needsRevalidateRef.current = true;
        } else {
          missedRemoteRef.current = false;
        }
      } else if (result.conflictData !== undefined) {
        missedRemoteRef.current = false;
      }

      return result;
    },
    mergeSuccess: (state, next) => applyKanbanBoardPatch(state, next),
    mergeConflict: (_state, next) => normalizeKanbanSnapshot(next),
    getEntityKey: getKanbanEntityKey,
    getScopeKey: getKanbanScopeKey,
    getBaseVersion: getKanbanBaseVersion,
    debounceMs: DEBOUNCE_MS,
    reconcileRemoteEvent: (state, event, pending) => {
      if (isKanbanRemoteEventPending(pending, event)) {
        missedRemoteRef.current = true;
        return null;
      }

      return reconcileKanbanRemoteEvent(state, event, pending);
    },
    revalidate: async () => {
      if (!sprintId) return null;

      const shouldRevalidate =
        missedRemoteRef.current ||
        needsRevalidateRef.current ||
        connectionRef.current !== "live";

      if (!shouldRevalidate) return null;

      const appliedFilters = appliedFiltersRef.current;
      const next = appliedFilters
        ? await getFilteredKanbanBoard({ sprintId, filters: appliedFilters })
        : await getKanbanSnapshot(sprintId);

      if (!next) return null;

      missedRemoteRef.current = false;
      needsRevalidateRef.current = false;

      return normalizeKanbanSnapshot(next);
    },
    onError: (message) => {
      toast.error(message);
    },
  });

  const [cacheReady, setCacheReady] = useState(false);
  const persistence = useKanbanPersistence({
    userId,
    boardId: boardState.boardId,
    projectId: boardState.projectId,
    sprintId: boardState.sprintId,
    state: optimistic.authoritativeState,
    pendingMutations: optimistic.pendingMutations,
    writeEnabled: cacheReady && !appliedFilterActive && !filtering,
  });

  const [connection, setConnection] = useState<KanbanConnection>("connecting");
  const broadcastRef = useRef<((move: KanbanMoveBroadcast) => void) | null>(
    null,
  );

  const optimisticBoard = optimistic.state;

  const pending = useMemo(() => {
    const next: Record<string, boolean> = {};

    for (const taskId of getPendingTaskIds(optimistic.pendingMutations)) {
      next[taskId] = true;
    }

    return next;
  }, [optimistic.pendingMutations]);

  const state = useMemo<KanbanState>(
    () => ({
      ...optimisticBoard,
      pending,
      connection,
      syncing: optimistic.pendingCount > 0,
      filters,
      filtering,
    }),
    [
      optimisticBoard,
      pending,
      connection,
      optimistic.pendingCount,
      filters,
      filtering,
    ],
  );

  const stateRef = useRef(state);
  const optimisticRef = useRef(optimistic);
  const restoredCacheKeyRef = useRef<string | null>(null);
  const loadingColumnPagesRef = useRef<Set<string>>(new Set());
  const remoteRefreshTimerRef = useRef<ReturnType<typeof setTimeout> | null>(
    null,
  );
  const remoteRefreshInFlightRef = useRef(false);
  const scheduleRemoteRefreshRef = useRef<() => void>(() => undefined);

  function refreshFromServer() {
    if (remoteRefreshInFlightRef.current) return;

    const currentSprintId = stateRef.current.sprintId;
    if (!currentSprintId) return;

    remoteRefreshInFlightRef.current = true;
    const requestId = filterRequestIdRef.current;
    const appliedFilters = appliedFiltersRef.current;

    void (appliedFilters
      ? getFilteredKanbanBoard({
          sprintId: currentSprintId,
          filters: appliedFilters,
        })
      : getKanbanSnapshot(currentSprintId))
      .then((next) => {
        if (!next) return;
        if (filterRequestIdRef.current !== requestId) return;
        if (Object.keys(optimisticRef.current.pendingMutations).length > 0) {
          return;
        }
        optimisticRef.current.setAuthoritativeState(normalizeKanbanSnapshot(next));
        missedRemoteRef.current = false;
        needsRevalidateRef.current = false;
      })
      .catch(() => undefined)
      .finally(() => {
        remoteRefreshInFlightRef.current = false;
      });
  }

  function scheduleRemoteRefresh() {
    if (remoteRefreshTimerRef.current !== null) return;

    remoteRefreshTimerRef.current = setTimeout(() => {
      remoteRefreshTimerRef.current = null;
      refreshFromServer();
    }, 400);
  }

  scheduleRemoteRefreshRef.current = scheduleRemoteRefresh;

  useEffect(() => {
    if (!sprintId) return;

    const targetKey = getKanbanTaskFilterKey(filters);

    if (targetKey === appliedFilterKeyRef.current) {
      filterRequestIdRef.current += 1;
      setFiltering(false);
      return;
    }

    const requestId = ++filterRequestIdRef.current;
    const active = hasActiveKanbanTaskFilters(filters);
    let cancelled = false;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;

    setFiltering(true);

    const applyFilters = async (attempt: number) => {
      try {
        const next = active
          ? await getFilteredKanbanBoard({ sprintId, filters })
          : await getKanbanSnapshot(sprintId);

        if (cancelled || requestId !== filterRequestIdRef.current) return;
        if (!next) return;

        if (
          Object.keys(optimisticRef.current.pendingMutations).length > 0 &&
          attempt < 10
        ) {
          retryTimer = setTimeout(() => {
            retryTimer = null;
            void applyFilters(attempt + 1);
          }, 250);
          return;
        }

        optimisticRef.current.setAuthoritativeState(
          normalizeKanbanSnapshot(next),
        );
        appliedFiltersRef.current = active ? filters : null;
        appliedFilterActiveRef.current = active;
        appliedFilterKeyRef.current = targetKey;
        setAppliedFilterActive(active);
        missedRemoteRef.current = false;
        needsRevalidateRef.current = false;
      } catch {
        if (!cancelled && requestId === filterRequestIdRef.current) {
          toast.error("Could not apply task filters. Try again.");
        }
      } finally {
        if (
          !cancelled &&
          requestId === filterRequestIdRef.current &&
          retryTimer === null
        ) {
          setFiltering(false);
        }
      }
    };

    const timer = setTimeout(() => {
      retryTimer = null;
      void applyFilters(0);
    }, FILTER_DEBOUNCE_MS);

    return () => {
      cancelled = true;
      clearTimeout(timer);
      if (retryTimer !== null) clearTimeout(retryTimer);
    };
  }, [filters, sprintId]);

  useEffect(() => {
    stateRef.current = state;
    optimisticRef.current = optimistic;
  }, [state, optimistic]);

  useEffect(() => {
    if (!persistence.hydrated) return;

    if (!userId || !boardState.sprintId) {
      setCacheReady(true);
      return;
    }

    const key = `${userId}:${boardState.sprintId}`;

    if (restoredCacheKeyRef.current === key) return;
    restoredCacheKeyRef.current = key;

    const cached = persistence.cachedRecord;

    if (
      cached?.userId === userId &&
      cached.boardId === boardState.boardId &&
      cached.sprintId === boardState.sprintId &&
      Object.keys(optimisticRef.current.pendingMutations).length === 0
    ) {
      if (isBrowserOffline()) {
        optimisticRef.current.setAuthoritativeState(cached.state);
      }

      for (const pending of cached.pending) {
        void optimisticRef.current.enqueue(pending.payload, {
          mutationId: pending.mutationId,
        });
      }
    }

    setCacheReady(true);
  }, [
    boardState.boardId,
    boardState.sprintId,
    persistence.cachedRecord,
    persistence.hydrated,
    userId,
  ]);

  useEffect(() => {
    return () => {
      if (remoteRefreshTimerRef.current !== null) {
        clearTimeout(remoteRefreshTimerRef.current);
        remoteRefreshTimerRef.current = null;
      }
    };
  }, [boardState.sprintId]);

  const [api] = useState<KanbanStoreApi>(() => {
    const enqueue = (payload: KanbanMutationPayload) =>
      optimisticRef.current.enqueue(payload);

    return {
      getState: () => stateRef.current,
      moveTask: (input) => {
        broadcastRef.current?.({
          taskId: input.taskId,
          toColumnId: input.toColumnId,
          beforeTaskId: input.beforeTaskId,
          afterTaskId: input.afterTaskId,
        });

        return enqueue({
          kind: "moveTask",
          sprintId: stateRef.current.sprintId,
          taskId: input.taskId,
          toColumnId: input.toColumnId,
          beforeTaskId: input.beforeTaskId,
          afterTaskId: input.afterTaskId,
        });
      },
      createTask: (input) => {
        const { columnId, title, ...fields } = input;

        return enqueue({
          kind: "createTask",
          sprintId: stateRef.current.sprintId,
          taskId: crypto.randomUUID(),
          columnId,
          title,
          ...fields,
        });
      },
      updateTask: (taskId, fields) =>
        enqueue({
          kind: "updateTask",
          sprintId: stateRef.current.sprintId,
          taskId,
          ...fields,
        }),
      deleteTask: (taskId) =>
        enqueue({
          kind: "deleteTask",
          sprintId: stateRef.current.sprintId,
          taskId,
        }),
      createColumn: (name, color) =>
        enqueue({
          kind: "createColumn",
          sprintId: stateRef.current.sprintId,
          columnId: crypto.randomUUID(),
          name,
          ...(color !== undefined ? { color } : {}),
        }),
      renameColumn: (columnId, name, color) =>
        enqueue({
          kind: "updateColumn",
          sprintId: stateRef.current.sprintId,
          columnId,
          name,
          ...(color !== undefined ? { color } : {}),
        }),
      deleteColumn: (columnId) =>
        enqueue({
          kind: "deleteColumn",
          sprintId: stateRef.current.sprintId,
          columnId,
        }),
      setFilter: (field, value) => {
        setLocalFilters((current) =>
          current[field] === value ? current : { ...current, [field]: value },
        );
      },
      clearFilters: () => {
        setLocalFilters({
          assigneeId: null,
          priority: null,
          difficulty: null,
          type: null,
          skillCategoryId: null,
        });
        useKanbanMobileUiStore.getState().clearSearch();
      },
      applyTaskPatch: (patch) => {
        optimisticRef.current.setAuthoritativeState((current) => {
          const tasks = patch.tasks?.map((task) => {
            const existing = current.tasksById[task.id];

            return existing
              ? { ...task, ticketCode: task.ticketCode ?? existing.ticketCode }
              : task;
          });

          return applyKanbanBoardPatch(current, { ...patch, tasks });
        });

        if (appliedFilterActiveRef.current) {
          scheduleRemoteRefreshRef.current();
        }
      },
      applyChecklistProgress: (taskId, done, total) => {
        const checklistTotal = Math.max(0, total);
        const checklistDone = Math.max(0, Math.min(done, checklistTotal));

        optimisticRef.current.setAuthoritativeState((current) => {
          const existing = current.tasksById[taskId];

          if (
            !existing ||
            (existing.checklistDone === checklistDone &&
              existing.checklistTotal === checklistTotal)
          ) {
            return current;
          }

          return {
            ...current,
            tasksById: {
              ...current.tasksById,
              [taskId]: { ...existing, checklistDone, checklistTotal },
            },
          };
        });
      },
      loadMoreTasks: async (columnId) => {
        if (loadingColumnPagesRef.current.has(columnId)) return 0;

        const current = stateRef.current;
        const totals = current.taskTotalsByColumn[columnId];
        const loadedIds = current.taskIdsByColumn[columnId] ?? [];

        if (
          !current.sprintId ||
          !current.columnsById[columnId] ||
          (totals && loadedIds.length >= totals.cards)
        ) {
          return 0;
        }

        let cursor = current.nextTaskCursorByColumn[columnId] ?? null;

        if (!cursor) {
          const lastLoadedId = loadedIds[loadedIds.length - 1];
          const lastTask = lastLoadedId
            ? current.tasksById[lastLoadedId]
            : undefined;

          if (lastTask) {
            cursor = { position: lastTask.position, id: lastTask.id };
          }
        }

        if (!cursor) return 0;

        loadingColumnPagesRef.current.add(columnId);

        try {
          const appliedFilters = appliedFiltersRef.current;
          const page = await getKanbanColumnPage({
            sprintId: current.sprintId,
            columnId,
            cursor,
            ...(appliedFilters ? { filters: appliedFilters } : {}),
          });

          if (!page) return 0;

          let added = 0;

          optimisticRef.current.setAuthoritativeState((previous) => {
            const next = appendKanbanColumnPage(previous, columnId, page);
            added =
              (next.taskIdsByColumn[columnId]?.length ?? 0) -
              (previous.taskIdsByColumn[columnId]?.length ?? 0);
            return next;
          });

          return added;
        } catch {
          toast.error("Could not load more tasks. Try again.");
          return 0;
        } finally {
          loadingColumnPagesRef.current.delete(columnId);
        }
      },
      setConnection: (next) => {
        const previous = connectionRef.current;
        connectionRef.current = next;
        setConnection(next);

        if (next !== "live") {
          if (previous === "live" || next === "offline") {
            missedRemoteRef.current = true;
          }
          return;
        }

        const reconnecting =
          hasConnectedOnceRef.current || missedRemoteRef.current;
        hasConnectedOnceRef.current = true;

        if (previous !== "live" && reconnecting) {
          missedRemoteRef.current = true;
          scheduleRemoteRefreshRef.current();
        }
      },
      applyRemoteEvent: (event) => {
        if (appliedFilterActiveRef.current) {
          scheduleRemoteRefreshRef.current();
          return;
        }

        const current = stateRef.current;
        const taskEvent =
          event.kind === "task" && event.eventType !== "DELETE"
            ? event.task
            : null;
        const existingTask = taskEvent
          ? current.tasksById[taskEvent.id]
          : undefined;
        const unknownTask =
          event.kind === "task"
            ? !current.tasksById[
                event.eventType === "DELETE" ? event.taskId : event.task.id
              ]
            : event.kind === "move"
              ? !current.tasksById[event.move.taskId]
              : false;
        const assigneeChanged = Boolean(
          taskEvent &&
            existingTask &&
            existingTask.codevId !== taskEvent.codevId,
        );

        optimisticRef.current.applyRemoteEvent(event);

        if (unknownTask || assigneeChanged) scheduleRemoteRefresh();
      },
      setBroadcastMove: (broadcast) => {
        broadcastRef.current = broadcast;
      },
      broadcastMove: (move) => {
        broadcastRef.current?.(move);
      },
      flush: () => optimisticRef.current.flush(),
    };
  });

  useEffect(() => {
    const offlineWaiters = offlineWaitersRef.current;

    function handleOffline() {
      missedRemoteRef.current = true;
      api.setConnection("offline");
    }

    function handleOnline() {
      if (connectionRef.current !== "live") {
        api.setConnection("connecting");
      }

      scheduleRemoteRefreshRef.current();
    }

    window.addEventListener("offline", handleOffline);
    window.addEventListener("online", handleOnline);

    return () => {
      window.removeEventListener("offline", handleOffline);
      window.removeEventListener("online", handleOnline);

      for (const [onOnline, resolve] of offlineWaiters) {
        window.removeEventListener("online", onOnline);
        resolve(false);
      }

      offlineWaiters.clear();
    };
  }, [api]);

  const contextValue = useMemo(() => ({ state, api }), [state, api]);

  return (
    <KanbanStoreContext.Provider value={contextValue}>
      {children}
    </KanbanStoreContext.Provider>
  );
}

function useKanbanContext(): KanbanStoreContextValue {
  const context = useContext(KanbanStoreContext);

  if (!context) {
    throw new Error("useKanbanStore must be used inside KanbanStoreProvider");
  }

  return context;
}

export function useKanbanStoreApi(): KanbanStoreApi {
  return useKanbanContext().api;
}

export function useKanbanStore<T>(selector: (state: KanbanState) => T): T {
  return selector(useKanbanContext().state);
}
