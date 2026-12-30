import type { PendingMutations } from "@/types/global/optimistic-sync";
import type { KanbanBoardState } from "@/types/home/kanban/kanban";
import type { KanbanMutationPayload } from "@/types/home/kanban/optimistic";

export interface KanbanCachedPendingMutation {
  mutationId: string;
  payload: KanbanMutationPayload;
}

export interface KanbanBoardCacheRecord {
  key: string;
  version: number;
  userId: string;
  boardId: string;
  projectId: string;
  sprintId: string;
  savedAt: number;
  state: KanbanBoardState;
  pending: KanbanCachedPendingMutation[];
}

export const KANBAN_CACHE_VERSION = 1;

export function kanbanCacheKey(userId: string, sprintId: string): string {
  return `${userId}:${sprintId}`;
}

export function buildKanbanBoardCacheRecord(input: {
  userId: string;
  boardId: string;
  projectId: string;
  sprintId: string;
  state: KanbanBoardState;
  pendingMutations: PendingMutations<
    KanbanMutationPayload,
    KanbanBoardState
  >;
  savedAt?: number;
}): KanbanBoardCacheRecord {
  return {
    key: kanbanCacheKey(input.userId, input.sprintId),
    version: KANBAN_CACHE_VERSION,
    userId: input.userId,
    boardId: input.boardId,
    projectId: input.projectId,
    sprintId: input.sprintId,
    savedAt: input.savedAt ?? Date.now(),
    state: input.state,
    pending: Object.values(input.pendingMutations).map((mutation) => ({
      mutationId: mutation.mutationId,
      payload: mutation.payload,
    })),
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.length > 0;
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

export function isKanbanBoardCacheRecord(
  value: unknown,
): value is KanbanBoardCacheRecord {
  if (!isRecord(value)) return false;
  if (value.version !== KANBAN_CACHE_VERSION) return false;
  if (
    !isNonEmptyString(value.userId) ||
    !isNonEmptyString(value.boardId) ||
    !isNonEmptyString(value.projectId) ||
    !isNonEmptyString(value.sprintId) ||
    !isNonEmptyString(value.key)
  ) {
    return false;
  }
  if (!isFiniteNumber(value.savedAt)) return false;

  const { state, pending } = value;

  if (!isRecord(state)) return false;
  if (
    state.sprintId !== value.sprintId ||
    state.boardId !== value.boardId ||
    state.projectId !== value.projectId
  ) {
    return false;
  }
  if (
    !isRecord(state.columnsById) ||
    !isRecord(state.tasksById) ||
    !isRecord(state.taskIdsByColumn) ||
    !isRecord(state.taskTotalsByColumn) ||
    !isRecord(state.nextTaskCursorByColumn)
  ) {
    return false;
  }
  if (!Array.isArray(pending)) return false;

  return pending.every(
    (entry) =>
      isRecord(entry) &&
      isNonEmptyString(entry.mutationId) &&
      isRecord(entry.payload),
  );
}
