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
import { useOptimisticSync } from "@/hooks/use-optimistic-sync";
import type { OptimisticActionInput } from "@/types/global/optimistic-sync";
import type {
  KanbanBoardSnapshot,
  KanbanBoardState,
  KanbanConnection,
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
  createColumn: (name: string) => Promise<KanbanMutationResult>;
  renameColumn: (
    columnId: string,
    name: string,
  ) => Promise<KanbanMutationResult>;
  deleteColumn: (columnId: string) => Promise<KanbanMutationResult>;
  applyTaskPatch: (patch: KanbanBoardPatch) => void;
  loadMoreTasks: (columnId: string) => Promise<number>;
  setConnection: (connection: KanbanConnection) => void;
  applyRemoteEvent: (event: KanbanRemoteEvent) => void;
  setBroadcastMove: (
    broadcast: ((move: KanbanMoveBroadcast) => void) | null,
  ) => void;
  broadcastMove: (move: KanbanMoveBroadcast) => void;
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
  children,
}: {
  snapshot: KanbanBoardSnapshot | null;
  children: ReactNode;
}) {
  const boardState = useMemo(
    () => (snapshot ? normalizeKanbanSnapshot(snapshot) : EMPTY_BOARD_STATE),
    [snapshot],
  );
  const { sprintId } = boardState;
  const missedRemoteRef = useRef(false);
  const needsRevalidateRef = useRef(false);
  const connectionRef = useRef<KanbanConnection>("connecting");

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
      const result = await executeKanbanMutation(input);

      if (result.ok) {
        if (result.data === undefined) {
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

      const next = await getKanbanSnapshot(sprintId);

      if (!next) return null;

      missedRemoteRef.current = false;
      needsRevalidateRef.current = false;

      return normalizeKanbanSnapshot(next);
    },
    onError: (message) => {
      toast.error(message);
    },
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
    }),
    [
      optimisticBoard,
      pending,
      connection,
      optimistic.pendingCount,
    ],
  );

  const stateRef = useRef(state);
  const optimisticRef = useRef(optimistic);
  const loadingColumnPagesRef = useRef<Set<string>>(new Set());
  const remoteRefreshTimerRef = useRef<ReturnType<typeof setTimeout> | null>(
    null,
  );
  const remoteRefreshInFlightRef = useRef(false);

  function refreshFromServer() {
    if (remoteRefreshInFlightRef.current) return;

    const currentSprintId = stateRef.current.sprintId;
    if (!currentSprintId) return;

    remoteRefreshInFlightRef.current = true;

    void getKanbanSnapshot(currentSprintId)
      .then((next) => {
        if (!next) return;
        if (Object.keys(optimisticRef.current.pendingMutations).length > 0) {
          return;
        }
        optimisticRef.current.setAuthoritativeState(normalizeKanbanSnapshot(next));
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

  useEffect(() => {
    stateRef.current = state;
    optimisticRef.current = optimistic;
  }, [state, optimistic]);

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
      createColumn: (name) =>
        enqueue({
          kind: "createColumn",
          sprintId: stateRef.current.sprintId,
          columnId: crypto.randomUUID(),
          name,
        }),
      renameColumn: (columnId, name) =>
        enqueue({
          kind: "updateColumn",
          sprintId: stateRef.current.sprintId,
          columnId,
          name,
        }),
      deleteColumn: (columnId) =>
        enqueue({
          kind: "deleteColumn",
          sprintId: stateRef.current.sprintId,
          columnId,
        }),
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
          const page = await getKanbanColumnPage({
            sprintId: current.sprintId,
            columnId,
            cursor,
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
        connectionRef.current = next;
        setConnection(next);
      },
      applyRemoteEvent: (event) => {
        const current = stateRef.current;
        const unknownTask =
          event.kind === "task"
            ? !current.tasksById[
                event.eventType === "DELETE" ? event.taskId : event.task.id
              ]
            : event.kind === "move"
              ? !current.tasksById[event.move.taskId]
              : false;

        optimisticRef.current.applyRemoteEvent(event);

        if (unknownTask) scheduleRemoteRefresh();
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
