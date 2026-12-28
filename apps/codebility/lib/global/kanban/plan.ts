import {
  assignPositions,
  resolveIndex,
  resolvePosition,
} from "../../../utils/global/kanban/position";

export class KanbanCommandError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "KanbanCommandError";
  }
}

export interface PlannedTaskLocation {
  id: string;
  columnId: string;
  position: number;
}

export interface TaskMoveIntent {
  taskId: string;
  toColumnId: string;
  beforeTaskId: string | null;
  afterTaskId: string | null;
}

export interface TaskMovePlanInput {
  columnIds: string[];
  tasks: PlannedTaskLocation[];
  moves: TaskMoveIntent[];
}

export interface TaskMoveChange {
  id: string;
  columnId: string;
  position: number;
}

export function planTaskMoves(input: TaskMovePlanInput): TaskMoveChange[] {
  const columnIdSet = new Set(input.columnIds);
  const knownTaskIds = new Set(input.tasks.map((task) => task.id));
  const columns = new Map<string, { id: string; position: number }[]>();
  const columnIdByTaskId = new Map<string, string>();

  const ensureColumn = (columnId: string) => {
    const existing = columns.get(columnId);

    if (existing) return existing;

    const created: { id: string; position: number }[] = [];
    columns.set(columnId, created);
    return created;
  };

  for (const move of input.moves) {
    ensureColumn(move.toColumnId);
  }

  for (const task of input.tasks) {
    ensureColumn(task.columnId).push({ id: task.id, position: task.position });
    columnIdByTaskId.set(task.id, task.columnId);
  }

  for (const column of columns.values()) {
    column.sort((left, right) => left.position - right.position);
  }

  for (const move of input.moves) {
    if (!columnIdSet.has(move.toColumnId)) {
      throw new KanbanCommandError(
        `Column ${move.toColumnId} was not found on this board.`,
      );
    }

    if (!knownTaskIds.has(move.taskId)) {
      throw new KanbanCommandError(
        `Task ${move.taskId} was not found on this board.`,
      );
    }
  }

  const changes = new Map<string, TaskMoveChange>();

  for (const move of input.moves) {
    const { taskId, toColumnId, beforeTaskId, afterTaskId } = move;
    const sourceColumnId = columnIdByTaskId.get(taskId);

    if (sourceColumnId) {
      const source = columns.get(sourceColumnId);

      if (source) {
        const sourceIndex = source.findIndex((row) => row.id === taskId);

        if (sourceIndex !== -1) source.splice(sourceIndex, 1);
      }

      columnIdByTaskId.delete(taskId);
    }

    const destination = columns.get(toColumnId);

    if (!destination) {
      throw new KanbanCommandError(
        `Column ${toColumnId} was not found on this board.`,
      );
    }

    const targetIndex = resolveIndex(
      destination.map((row) => row.id),
      beforeTaskId,
      afterTaskId,
    );
    const previous = destination[targetIndex - 1];
    const next = destination[targetIndex];
    const plan = resolvePosition(
      previous?.position ?? null,
      next?.position ?? null,
    );

    if (plan.renumber) {
      const orderedIds = destination.map((row) => row.id);
      orderedIds.splice(targetIndex, 0, taskId);

      const positions = assignPositions(orderedIds);

      columns.set(toColumnId, positions);

      for (const row of positions) {
        columnIdByTaskId.set(row.id, toColumnId);
        changes.set(row.id, {
          id: row.id,
          columnId: toColumnId,
          position: row.position,
        });
      }
    } else {
      destination.splice(targetIndex, 0, {
        id: taskId,
        position: plan.position,
      });
      columnIdByTaskId.set(taskId, toColumnId);
      changes.set(taskId, {
        id: taskId,
        columnId: toColumnId,
        position: plan.position,
      });
    }
  }

  return [...changes.values()];
}
