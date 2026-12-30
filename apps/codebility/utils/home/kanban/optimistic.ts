import type {
  KanbanBoardSnapshot,
  KanbanBoardState,
  KanbanColumn,
  KanbanTask,
  KanbanTaskCursor,
  KanbanTaskTotals,
} from "@/types/home/kanban/kanban";
import type {
  KanbanBoardPatch,
  CreateColumnPayload,
  CreateTaskPayload,
  KanbanMutationPayload,
  KanbanMovePreview,
  KanbanRemoteEvent,
  UpdateColumnPayload,
  UpdateTaskPayload,
} from "@/types/home/kanban/optimistic";
import type {
  OptimisticVersion,
  PendingMutations,
} from "@/types/global/optimistic-sync";
import {
  POSITION_GAP,
  assignPositions,
  resolveIndex,
  resolvePosition,
} from "@/utils/home/kanban/position";
import { normalizeTaskCardColor } from "@/constants/home/kanban/card-colors";
import { normalizeColumnColor } from "@/constants/home/kanban/column-colors";

type KanbanPendingMutations = PendingMutations<
  KanbanMutationPayload,
  KanbanBoardState
>;

const ENTITY_KEY_PREFIX: Record<KanbanMutationPayload["kind"], string> = {
  moveTask: "task-move",
  createTask: "task-create",
  updateTask: "task-update",
  deleteTask: "task-delete",
  createColumn: "column-create",
  updateColumn: "column-update",
  deleteColumn: "column-delete",
};

function compareByPosition(
  first: { id: string; position: number },
  second: { id: string; position: number },
): number {
  return first.position - second.position || first.id.localeCompare(second.id);
}

function sortColumnIds(columnsById: Record<string, KanbanColumn>): string[] {
  return Object.values(columnsById)
    .sort(compareByPosition)
    .map((column) => column.id);
}

function tasksInColumn(
  tasksById: Record<string, KanbanTask>,
  columnId: string,
): KanbanTask[] {
  return Object.values(tasksById)
    .filter((task) => task.columnId === columnId)
    .sort(compareByPosition);
}

function buildTaskIdsByColumn(
  columnsById: Record<string, KanbanColumn>,
  tasksById: Record<string, KanbanTask>,
): Record<string, string[]> {
  const taskIdsByColumn: Record<string, string[]> = {};

  for (const columnId of Object.keys(columnsById)) {
    taskIdsByColumn[columnId] = [];
  }

  for (const task of Object.values(tasksById).sort(compareByPosition)) {
    taskIdsByColumn[task.columnId]?.push(task.id);
  }

  return taskIdsByColumn;
}

function taskPoints(task: KanbanTask): number {
  return task.points ?? 0;
}

function loadedTotalsByColumn(
  tasksById: Record<string, KanbanTask>,
): Record<string, KanbanTaskTotals> {
  const totals: Record<string, KanbanTaskTotals> = {};

  for (const task of Object.values(tasksById)) {
    const entry = totals[task.columnId] ?? { cards: 0, points: 0 };

    entry.cards += 1;
    entry.points += taskPoints(task);
    totals[task.columnId] = entry;
  }

  return totals;
}

function adjustTotalsForTasks(
  state: KanbanBoardState,
  tasksById: Record<string, KanbanTask>,
): Record<string, KanbanTaskTotals> {
  const before = loadedTotalsByColumn(state.tasksById);
  const after = loadedTotalsByColumn(tasksById);
  const next: Record<string, KanbanTaskTotals> = {};

  for (const columnId of Object.keys(state.columnsById)) {
    const current = state.taskTotalsByColumn[columnId] ?? {
      cards: 0,
      points: 0,
    };

    next[columnId] = {
      cards:
        current.cards +
        (after[columnId]?.cards ?? 0) -
        (before[columnId]?.cards ?? 0),
      points:
        current.points +
        (after[columnId]?.points ?? 0) -
        (before[columnId]?.points ?? 0),
    };
  }

  return next;
}

function cursorsForColumns(
  state: KanbanBoardState,
): Record<string, KanbanTaskCursor | null> {
  const columnIds = Object.keys(state.columnsById);
  const current = state.nextTaskCursorByColumn;

  if (
    columnIds.every((id) => Object.hasOwn(current, id)) &&
    Object.keys(current).length === columnIds.length
  ) {
    return current;
  }

  const next: Record<string, KanbanTaskCursor | null> = {};

  for (const columnId of columnIds) {
    next[columnId] = current[columnId] ?? null;
  }

  return next;
}

function withTasks(
  state: KanbanBoardState,
  tasksById: Record<string, KanbanTask>,
): KanbanBoardState {
  return {
    ...state,
    tasksById,
    taskIdsByColumn: buildTaskIdsByColumn(state.columnsById, tasksById),
    taskTotalsByColumn: adjustTotalsForTasks(state, tasksById),
    nextTaskCursorByColumn: cursorsForColumns(state),
  };
}

function sameIds(first: string[], second: string[]): boolean {
  return (
    first.length === second.length &&
    first.every((id, index) => id === second[index])
  );
}

function moveTask(
  state: KanbanBoardState,
  taskId: string,
  toColumnId: string,
  getTargetIndex: (rest: KanbanTask[]) => number,
): KanbanBoardState {
  const task = state.tasksById[taskId];

  if (!task || !state.columnsById[toColumnId]) return state;

  const currentColumn = tasksInColumn(state.tasksById, toColumnId);
  const rest = currentColumn.filter((entry) => entry.id !== taskId);
  const rawIndex = getTargetIndex(rest);
  const index = Math.min(Math.max(rawIndex, 0), rest.length);
  const currentIndex = currentColumn.findIndex((entry) => entry.id === taskId);
  const sourceColumnId = task.columnId;

  if (sourceColumnId === toColumnId && currentIndex === index) return state;

  const previous = rest[index - 1]?.position ?? null;
  const next = rest[index]?.position ?? null;
  const plan = resolvePosition(previous, next);
  const tasksById: Record<string, KanbanTask> = { ...state.tasksById };
  const restIds = rest.map((entry) => entry.id);
  let destinationIds: string[];

  if (plan.renumber) {
    const orderedIds = [...restIds];

    orderedIds.splice(index, 0, taskId);

    for (const row of assignPositions(orderedIds)) {
      const entry = tasksById[row.id];

      if (!entry) continue;

      tasksById[row.id] = {
        ...entry,
        columnId: toColumnId,
        position: row.position,
      };
    }

    destinationIds = orderedIds;
  } else {
    tasksById[taskId] = {
      ...task,
      columnId: toColumnId,
      position: plan.position,
    };
    destinationIds = [...restIds];
    destinationIds.splice(index, 0, taskId);
  }

  const taskIdsByColumn = {
    ...state.taskIdsByColumn,
    [toColumnId]: destinationIds,
  };

  if (sourceColumnId !== toColumnId) {
    const sourceIds =
      state.taskIdsByColumn[sourceColumnId] ??
      tasksInColumn(state.tasksById, sourceColumnId).map((entry) => entry.id);

    taskIdsByColumn[sourceColumnId] = sourceIds.filter((id) => id !== taskId);
  }

  const taskTotalsByColumn =
    sourceColumnId === toColumnId
      ? state.taskTotalsByColumn
      : moveTaskTotals(state, sourceColumnId, toColumnId, task);

  return {
    ...state,
    tasksById,
    taskIdsByColumn,
    taskTotalsByColumn,
  };
}

function moveTaskTotals(
  state: KanbanBoardState,
  sourceColumnId: string,
  destinationColumnId: string,
  task: KanbanTask,
): Record<string, KanbanTaskTotals> {
  const source = state.taskTotalsByColumn[sourceColumnId] ?? {
    cards: 0,
    points: 0,
  };
  const destination = state.taskTotalsByColumn[destinationColumnId] ?? {
    cards: 0,
    points: 0,
  };

  return {
    ...state.taskTotalsByColumn,
    [sourceColumnId]: {
      cards: source.cards - 1,
      points: source.points - taskPoints(task),
    },
    [destinationColumnId]: {
      cards: destination.cards + 1,
      points: destination.points + taskPoints(task),
    },
  };
}

function moveTaskByAnchors(
  state: KanbanBoardState,
  taskId: string,
  toColumnId: string,
  beforeTaskId: string | null,
  afterTaskId: string | null,
): KanbanBoardState {
  return moveTask(state, taskId, toColumnId, (rest) =>
    resolveIndex(
      rest.map((entry) => entry.id),
      beforeTaskId,
      afterTaskId,
    ),
  );
}

function applyCreateTask(
  state: KanbanBoardState,
  payload: CreateTaskPayload,
): KanbanBoardState {
  if (state.tasksById[payload.taskId] || !state.columnsById[payload.columnId]) {
    return state;
  }

  const columnTasks = tasksInColumn(state.tasksById, payload.columnId);
  const lastTask = columnTasks[columnTasks.length - 1];
  const checklistItems = payload.checklistItems ?? [];
  const task: KanbanTask = {
    id: payload.taskId,
    title: payload.title,
    description: payload.description ?? null,
    columnId: payload.columnId,
    position: (lastTask?.position ?? 0) + POSITION_GAP,
    priority: payload.priority ?? null,
    codevId: payload.codevId ?? null,
    dueDate: null,
    updatedAt: null,
    version: 0,
    difficulty: payload.difficulty ?? null,
    points: payload.points ?? null,
    type: payload.type ?? null,
    skillCategoryId: payload.skillCategoryId ?? null,
    deadline: payload.deadline ?? null,
    sidekickIds:
      payload.sidekickIds === undefined ? [] : [...payload.sidekickIds],
    prLink: payload.prLink ?? null,
    taskVariant: payload.taskVariant ?? "regular",
    cardColor: normalizeTaskCardColor(payload.cardColor),
    labels: [],
    ticketCode: null,
    checklistTotal: checklistItems.length,
    checklistDone: checklistItems.filter((item) => item.done).length,
    assignee: null,
  };

  return withTasks(state, { ...state.tasksById, [task.id]: task });
}

function applyUpdateTask(
  state: KanbanBoardState,
  payload: UpdateTaskPayload,
): KanbanBoardState {
  const existing = state.tasksById[payload.taskId];

  if (!existing) return state;

  const next: KanbanTask = { ...existing };
  let changed = false;

  if (payload.title !== undefined && payload.title !== existing.title) {
    next.title = payload.title;
    changed = true;
  }

  if (
    payload.description !== undefined &&
    payload.description !== existing.description
  ) {
    next.description = payload.description;
    changed = true;
  }

  if (payload.priority !== undefined && payload.priority !== existing.priority) {
    next.priority = payload.priority;
    changed = true;
  }

  if (
    payload.difficulty !== undefined &&
    payload.difficulty !== existing.difficulty
  ) {
    next.difficulty = payload.difficulty;
    changed = true;
  }

  if (payload.points !== undefined && payload.points !== existing.points) {
    next.points = payload.points;
    changed = true;
  }

  if (payload.type !== undefined && payload.type !== existing.type) {
    next.type = payload.type;
    changed = true;
  }

  if (
    payload.skillCategoryId !== undefined &&
    payload.skillCategoryId !== existing.skillCategoryId
  ) {
    next.skillCategoryId = payload.skillCategoryId;
    changed = true;
  }

  if (payload.deadline !== undefined && payload.deadline !== existing.deadline) {
    next.deadline = payload.deadline;
    changed = true;
  }

  if (payload.codevId !== undefined && payload.codevId !== existing.codevId) {
    next.codevId = payload.codevId;
    changed = true;
  }

  if (
    payload.sidekickIds !== undefined &&
    !sameIds(existing.sidekickIds, payload.sidekickIds)
  ) {
    next.sidekickIds = [...payload.sidekickIds];
    changed = true;
  }

  if (
    payload.taskVariant !== undefined &&
    payload.taskVariant !== existing.taskVariant
  ) {
    next.taskVariant = payload.taskVariant;
    changed = true;
  }

  if (payload.prLink !== undefined && payload.prLink !== existing.prLink) {
    next.prLink = payload.prLink;
    changed = true;
  }

  if (
    payload.cardColor !== undefined &&
    normalizeTaskCardColor(payload.cardColor) !==
      normalizeTaskCardColor(existing.cardColor)
  ) {
    next.cardColor = normalizeTaskCardColor(payload.cardColor);
    changed = true;
  }

  if (!changed) return state;

  return withTasks(state, { ...state.tasksById, [next.id]: next });
}

function applyDeleteTask(
  state: KanbanBoardState,
  taskId: string,
): KanbanBoardState {
  if (!state.tasksById[taskId]) return state;

  const tasksById = { ...state.tasksById };

  delete tasksById[taskId];

  return withTasks(state, tasksById);
}

function applyCreateColumn(
  state: KanbanBoardState,
  payload: CreateColumnPayload,
): KanbanBoardState {
  if (state.columnsById[payload.columnId]) return state;

  const columns = Object.values(state.columnsById).sort(compareByPosition);
  const lastColumn = columns[columns.length - 1];
  const column: KanbanColumn = {
    id: payload.columnId,
    name: payload.name,
    position: (lastColumn?.position ?? 0) + POSITION_GAP,
    updatedAt: null,
    color: normalizeColumnColor(payload.color),
  };
  const columnsById = { ...state.columnsById, [column.id]: column };

  return withTasks(
    { ...state, columnsById, columnOrder: sortColumnIds(columnsById) },
    state.tasksById,
  );
}

function applyUpdateColumn(
  state: KanbanBoardState,
  payload: UpdateColumnPayload,
): KanbanBoardState {
  const existing = state.columnsById[payload.columnId];

  if (!existing) return state;

  const nextColor =
    payload.color === undefined
      ? normalizeColumnColor(existing.color)
      : normalizeColumnColor(payload.color);

  if (
    existing.name === payload.name &&
    normalizeColumnColor(existing.color) === nextColor
  ) {
    return state;
  }

  const columnsById = {
    ...state.columnsById,
    [existing.id]: { ...existing, name: payload.name, color: nextColor },
  };

  return { ...state, columnsById };
}

function applyDeleteColumn(
  state: KanbanBoardState,
  columnId: string,
): KanbanBoardState {
  if (!state.columnsById[columnId]) return state;

  const columnsById = { ...state.columnsById };

  delete columnsById[columnId];

  const tasksById: Record<string, KanbanTask> = {};

  for (const [id, task] of Object.entries(state.tasksById)) {
    if (task.columnId !== columnId) tasksById[id] = task;
  }

  return withTasks(
    {
      ...state,
      columnsById,
      columnOrder: state.columnOrder.filter((id) => id !== columnId),
    },
    tasksById,
  );
}

function isStaleColumn(existing: KanbanColumn, incoming: KanbanColumn): boolean {
  if (existing.updatedAt === null || incoming.updatedAt === null) return false;

  const existingTime = Date.parse(existing.updatedAt);
  const incomingTime = Date.parse(incoming.updatedAt);

  if (Number.isNaN(existingTime) || Number.isNaN(incomingTime)) {
    return incoming.updatedAt <= existing.updatedAt;
  }

  return incomingTime <= existingTime;
}

function hasPendingMutationId(
  pendingMutations: KanbanPendingMutations,
  mutationId: string | undefined,
): boolean {
  return mutationId !== undefined && Object.hasOwn(pendingMutations, mutationId);
}

export function isKanbanRemoteEventPending(
  pendingMutations: KanbanPendingMutations,
  event: KanbanRemoteEvent,
): boolean {
  const mutationId =
    event.kind === "move" ? event.move.mutationId : event.mutationId;

  if (hasPendingMutationId(pendingMutations, mutationId)) return true;

  if (event.kind === "task") {
    const taskId = event.eventType === "DELETE" ? event.taskId : event.task.id;
    return getPendingTaskIds(pendingMutations).has(taskId);
  }

  if (event.kind === "column") {
    const columnId =
      event.eventType === "DELETE" ? event.columnId : event.column.id;
    return getPendingColumnIds(pendingMutations).has(columnId);
  }

  return getPendingTaskIds(pendingMutations).has(event.move.taskId);
}

export function normalizeKanbanSnapshot(
  snapshot: KanbanBoardSnapshot,
): KanbanBoardState {
  const columnsById: Record<string, KanbanColumn> = {};

  for (const column of [...snapshot.columns].sort(compareByPosition)) {
    columnsById[column.id] = {
      ...column,
      color: normalizeColumnColor(column.color),
    };
  }

  const tasksById: Record<string, KanbanTask> = {};

  for (const task of [...snapshot.tasks].sort(compareByPosition)) {
    tasksById[task.id] = task;
  }

  const taskIdsByColumn = buildTaskIdsByColumn(columnsById, tasksById);
  const taskTotalsByColumn: Record<string, KanbanTaskTotals> = {};
  const nextTaskCursorByColumn: Record<string, KanbanTaskCursor | null> = {};

  for (const columnId of Object.keys(columnsById)) {
    const loadedTasks = (taskIdsByColumn[columnId] ?? [])
      .map((id) => tasksById[id])
      .filter((task): task is KanbanTask => task !== undefined);
    const providedTotals = snapshot.taskTotalsByColumn?.[columnId];
    const totals = providedTotals
      ? { ...providedTotals }
      : {
          cards: loadedTasks.length,
          points: loadedTasks.reduce((sum, task) => sum + taskPoints(task), 0),
        };

    taskTotalsByColumn[columnId] = totals;

    if (
      snapshot.nextTaskCursorByColumn &&
      Object.hasOwn(snapshot.nextTaskCursorByColumn, columnId)
    ) {
      nextTaskCursorByColumn[columnId] =
        snapshot.nextTaskCursorByColumn[columnId] ?? null;
      continue;
    }

    const lastTask = loadedTasks[loadedTasks.length - 1];

    nextTaskCursorByColumn[columnId] =
      totals.cards > loadedTasks.length && lastTask
        ? { position: lastTask.position, id: lastTask.id }
        : null;
  }

  return {
    boardId: snapshot.boardId,
    boardName: snapshot.boardName,
    projectId: snapshot.projectId,
    projectName: snapshot.projectName,
    sprintId: snapshot.sprintId,
    sprintName: snapshot.sprintName,
    columnsById,
    columnOrder: sortColumnIds(columnsById),
    tasksById,
    taskIdsByColumn,
    taskTotalsByColumn,
    nextTaskCursorByColumn,
  };
}

export function isKanbanBoardSnapshot(
  data: KanbanBoardPatch | KanbanBoardSnapshot,
): data is KanbanBoardSnapshot {
  return "boardId" in data;
}

export function applyKanbanBoardPatch(
  state: KanbanBoardState,
  patch: KanbanBoardPatch | KanbanBoardSnapshot,
): KanbanBoardState {
  if (isKanbanBoardSnapshot(patch)) {
    return normalizeKanbanSnapshot(patch);
  }

  const removedTaskIds = new Set(patch.removedTaskIds ?? []);
  const removedColumnIds = new Set(patch.removedColumnIds ?? []);
  const tasksById: Record<string, KanbanTask> = {};

  for (const [id, task] of Object.entries(state.tasksById)) {
    if (removedTaskIds.has(id) || removedColumnIds.has(task.columnId)) continue;
    tasksById[id] = task;
  }

  for (const task of patch.tasks ?? []) {
    const existing = state.tasksById[task.id];

    if (!existing && patch.allowNewTasks !== true) continue;

    tasksById[task.id] = existing
      ? {
          ...task,
          ticketCode: task.ticketCode ?? existing.ticketCode,
          assignee:
            task.assignee ??
            (existing.codevId === task.codevId ? existing.assignee : null),
          checklistTotal: task.checklistTotal ?? existing.checklistTotal,
          checklistDone: task.checklistDone ?? existing.checklistDone,
        }
      : task;
  }

  let columnsById = state.columnsById;

  if (patch.columns || removedColumnIds.size > 0) {
    const nextColumns = { ...state.columnsById };

    for (const columnId of removedColumnIds) delete nextColumns[columnId];
    for (const column of patch.columns ?? []) nextColumns[column.id] = column;

    columnsById = nextColumns;
  }

  return withTasks(
    {
      ...state,
      columnsById,
      columnOrder: sortColumnIds(columnsById),
    },
    tasksById,
  );
}

export function appendKanbanColumnPage(
  state: KanbanBoardState,
  columnId: string,
  page: {
    tasks: KanbanTask[];
    nextCursor: KanbanTaskCursor | null;
    totals: KanbanTaskTotals;
  },
): KanbanBoardState {
  if (!state.columnsById[columnId]) return state;

  const tasksById: Record<string, KanbanTask> = { ...state.tasksById };

  for (const task of page.tasks) {
    tasksById[task.id] = task;
  }

  const columnTaskIds = Object.values(tasksById)
    .filter((task) => task.columnId === columnId)
    .sort(compareByPosition)
    .map((task) => task.id);

  return {
    ...state,
    tasksById,
    taskIdsByColumn: {
      ...state.taskIdsByColumn,
      [columnId]: columnTaskIds,
    },
    taskTotalsByColumn: {
      ...state.taskTotalsByColumn,
      [columnId]: { ...page.totals },
    },
    nextTaskCursorByColumn: {
      ...state.nextTaskCursorByColumn,
      [columnId]: page.nextCursor,
    },
  };
}

export function applyKanbanOptimisticUpdate(
  state: KanbanBoardState,
  payload: KanbanMutationPayload,
  _mutationId?: string,
): KanbanBoardState {
  switch (payload.kind) {
    case "moveTask":
      return moveTaskByAnchors(
        state,
        payload.taskId,
        payload.toColumnId,
        payload.beforeTaskId,
        payload.afterTaskId,
      );
    case "createTask":
      return applyCreateTask(state, payload);
    case "updateTask":
      return applyUpdateTask(state, payload);
    case "deleteTask":
      return applyDeleteTask(state, payload.taskId);
    case "createColumn":
      return applyCreateColumn(state, payload);
    case "updateColumn":
      return applyUpdateColumn(state, payload);
    case "deleteColumn":
      return applyDeleteColumn(state, payload.columnId);
  }
}

export function applyKanbanPreviewMove(
  state: KanbanBoardState,
  preview: KanbanMovePreview,
): KanbanBoardState {
  const targetIndex = Number.isFinite(preview.targetIndex)
    ? Math.trunc(preview.targetIndex)
    : 0;

  return moveTask(state, preview.taskId, preview.toColumnId, () => targetIndex);
}

export function getKanbanEntityKey(payload: KanbanMutationPayload): string {
  const entityId = "taskId" in payload ? payload.taskId : payload.columnId;

  return `${ENTITY_KEY_PREFIX[payload.kind]}:${entityId}`;
}

export function getKanbanScopeKey(
  state: KanbanBoardState,
  _payload: KanbanMutationPayload,
): string {
  return `board:${state.boardId}`;
}

export function getKanbanBaseVersion(
  state: KanbanBoardState,
  payload: KanbanMutationPayload,
): OptimisticVersion {
  switch (payload.kind) {
    case "moveTask":
    case "updateTask":
    case "deleteTask":
      return state.tasksById[payload.taskId]?.version ?? null;
    case "updateColumn":
    case "deleteColumn":
      return state.columnsById[payload.columnId]?.updatedAt ?? null;
    case "createTask":
    case "createColumn":
      return null;
  }
}

export function getPendingTaskIds(
  pendingMutations: KanbanPendingMutations,
): Set<string> {
  const ids = new Set<string>();

  for (const pending of Object.values(pendingMutations)) {
    const payload = pending.payload;

    switch (payload.kind) {
      case "moveTask":
      case "createTask":
      case "updateTask":
      case "deleteTask":
        ids.add(payload.taskId);
        break;
      default:
        break;
    }
  }

  return ids;
}

export function getPendingColumnIds(
  pendingMutations: KanbanPendingMutations,
): Set<string> {
  const ids = new Set<string>();

  for (const pending of Object.values(pendingMutations)) {
    const payload = pending.payload;

    switch (payload.kind) {
      case "createColumn":
      case "updateColumn":
      case "deleteColumn":
        ids.add(payload.columnId);
        break;
      default:
        break;
    }
  }

  return ids;
}

export function reconcileKanbanRemoteEvent(
  current: KanbanBoardState,
  event: KanbanRemoteEvent,
  pendingMutations: KanbanPendingMutations,
): KanbanBoardState | null {
  const mutationId =
    event.kind === "move" ? event.move.mutationId : event.mutationId;

  if (hasPendingMutationId(pendingMutations, mutationId)) return null;

  const pendingTaskIds = getPendingTaskIds(pendingMutations);
  const pendingColumnIds = getPendingColumnIds(pendingMutations);

  if (event.kind === "task") {
    const taskId = event.eventType === "DELETE" ? event.taskId : event.task.id;

    if (pendingTaskIds.has(taskId)) return null;

    if (event.eventType === "DELETE") {
      const next = applyDeleteTask(current, event.taskId);

      return next === current ? null : next;
    }

    const existing = current.tasksById[event.task.id];

    if (event.eventType === "UPDATE" && !existing) return null;
    if (existing && existing.version >= event.task.version) return null;

    const nextTask = {
      ...event.task,
      ticketCode: event.task.ticketCode ?? existing?.ticketCode ?? null,
      assignee:
        event.task.assignee ??
        (existing?.codevId === event.task.codevId ? existing.assignee : null),
      checklistTotal:
        event.task.checklistTotal ?? existing?.checklistTotal ?? 0,
      checklistDone:
        event.task.checklistDone ?? existing?.checklistDone ?? 0,
    };

    return withTasks(current, {
      ...current.tasksById,
      [event.task.id]: nextTask,
    });
  }

  if (event.kind === "column") {
    const columnId =
      event.eventType === "DELETE" ? event.columnId : event.column.id;

    if (pendingColumnIds.has(columnId)) return null;

    if (event.eventType === "DELETE") {
      const next = applyDeleteColumn(current, event.columnId);

      return next === current ? null : next;
    }

    const incomingColumn = {
      ...event.column,
      color: normalizeColumnColor(event.column.color),
    };
    const existing = current.columnsById[incomingColumn.id];

    if (existing && isStaleColumn(existing, incomingColumn)) return null;

    const columnsById = {
      ...current.columnsById,
      [incomingColumn.id]: incomingColumn,
    };

    return withTasks(
      {
        ...current,
        columnsById,
        columnOrder: sortColumnIds(columnsById),
      },
      current.tasksById,
    );
  }

  if (pendingTaskIds.has(event.move.taskId)) return null;

  const next = moveTaskByAnchors(
    current,
    event.move.taskId,
    event.move.toColumnId,
    event.move.beforeTaskId,
    event.move.afterTaskId,
  );

  return next === current ? null : next;
}
