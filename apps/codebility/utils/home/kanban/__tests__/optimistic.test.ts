/* eslint-disable codebility/route-scope */
import { describe, expect, it } from "vitest";

import type {
  KanbanBoardSnapshot,
  KanbanBoardState,
  KanbanColumn,
  KanbanTask,
} from "@/types/home/kanban/kanban";
import type {
  KanbanMutationPayload,
  MoveTaskPayload,
} from "@/types/home/kanban/optimistic";
import type {
  PendingMutation,
  PendingMutations,
} from "@/types/global/optimistic-sync";
import {
  appendKanbanColumnPage,
  applyKanbanBoardPatch,
  applyKanbanOptimisticUpdate,
  applyKanbanPreviewMove,
  getKanbanBaseVersion,
  getKanbanEntityKey,
  getKanbanScopeKey,
  getPendingColumnIds,
  getPendingTaskIds,
  isKanbanBoardSnapshot,
  isKanbanRemoteEventPending,
  normalizeKanbanSnapshot,
  reconcileKanbanRemoteEvent,
} from "@/utils/home/kanban/optimistic";
import { POSITION_GAP } from "@/utils/home/kanban/position";

type KanbanPendingMutations = PendingMutations<
  KanbanMutationPayload,
  KanbanBoardState
>;

const PENDING: KanbanPendingMutations = {};

function task(
  id: string,
  columnId: string,
  position: number,
  overrides: Partial<KanbanTask> = {},
): KanbanTask {
  return {
    id,
    title: `Task ${id}`,
    description: null,
    columnId,
    position,
    priority: null,
    codevId: null,
    dueDate: null,
    updatedAt: "2026-01-01T00:00:00.000Z",
    version: 1,
    difficulty: null,
    points: null,
    type: null,
    skillCategoryId: null,
    deadline: null,
    sidekickIds: [],
    prLink: null,
    taskVariant: "regular",
    cardColor: "default",
    labels: [],
    ticketCode: null,
    assignee: null,
    ...overrides,
  };
}

function column(
  id: string,
  position: number,
  overrides: Partial<KanbanColumn> = {},
): KanbanColumn {
  return {
    id,
    name: `Column ${id}`,
    position,
    updatedAt: "2026-01-01T00:00:00.000Z",
    color: "default",
    ...overrides,
  };
}

function snapshot(
  tasks: KanbanTask[],
  columns: KanbanColumn[],
  overrides: Partial<KanbanBoardSnapshot> = {},
): KanbanBoardSnapshot {
  return {
    boardId: "board-1",
    boardName: "Board One",
    projectId: "project-1",
    projectName: "Project One",
    sprintId: "sprint-1",
    sprintName: "Sprint One",
    columns,
    tasks,
    ...overrides,
  };
}

function baseState(): KanbanBoardState {
  return normalizeKanbanSnapshot(
    snapshot(
      [
        task("t1", "col-a", 1000, {
          title: "Alpha",
          description: "First",
          priority: "high",
          codevId: "codev-1",
          dueDate: "2026-02-01",
          version: 3,
          updatedAt: "2026-01-02T00:00:00.000Z",
        }),
        task("t2", "col-a", 2000, {
          title: "Beta",
          version: 4,
          updatedAt: "2026-01-03T00:00:00.000Z",
        }),
        task("t3", "col-a", 3000, { title: "Gamma" }),
        task("t4", "col-b", 1000, { title: "Delta" }),
        task("t5", "col-b", 2000, { title: "Epsilon" }),
      ],
      [
        column("col-a", 1000, { name: "Todo" }),
        column("col-b", 2000, { name: "Doing" }),
        column("col-empty", 3000, { name: "Done" }),
      ],
    ),
  );
}

function paginatedState(): KanbanBoardState {
  return normalizeKanbanSnapshot(
    snapshot(
      [
        task("p1", "col-a", 1000, { points: 3 }),
        task("p2", "col-a", 2000, { points: 5 }),
        task("p3", "col-b", 1000, { points: 7 }),
      ],
      [
        column("col-a", 1000, { name: "Todo" }),
        column("col-b", 2000, { name: "Doing" }),
        column("col-empty", 3000, { name: "Done" }),
      ],
      {
        taskTotalsByColumn: {
          "col-a": { cards: 5, points: 20 },
          "col-b": { cards: 2, points: 10 },
          "col-empty": { cards: 3, points: 9 },
        },
        nextTaskCursorByColumn: {
          "col-a": { position: 2000, id: "p2" },
          "col-b": { position: 1000, id: "p3" },
          "col-empty": { position: 5000, id: "unloaded" },
        },
      },
    ),
  );
}

function pendingMap(
  entries: { mutationId: string; payload: KanbanMutationPayload }[],
  rollbackSnapshot: KanbanBoardState,
): KanbanPendingMutations {
  const pending: Record<
    string,
    PendingMutation<KanbanMutationPayload, KanbanBoardState>
  > = {};

  for (const { mutationId, payload } of entries) {
    pending[mutationId] = {
      mutationId,
      entityKey: getKanbanEntityKey(payload),
      scopeKey: getKanbanScopeKey(rollbackSnapshot, payload),
      payload,
      rollbackSnapshot,
      startedAt: 1,
    };
  }

  return pending;
}

describe("normalizeKanbanSnapshot", () => {
  it("sorts columns and tasks by position then id and preserves board metadata", () => {
    const state = normalizeKanbanSnapshot(
      snapshot(
        [
          task("t-b", "col-a", 1000),
          task("t-a", "col-a", 1000),
          task("t-z", "col-b", 500),
          task("t-orphan", "missing", 100),
        ],
        [
          column("col-b", 2000, { name: "Second" }),
          column("col-a", 1000, { name: "First" }),
          column("col-c", 1000, { name: "Tie" }),
        ],
      ),
    );

    expect(state).toMatchObject({
      boardId: "board-1",
      boardName: "Board One",
      projectId: "project-1",
      projectName: "Project One",
      sprintId: "sprint-1",
      sprintName: "Sprint One",
    });
    expect(state.columnOrder).toEqual(["col-a", "col-c", "col-b"]);
    expect(state.columnsById["col-a"]).toEqual(
      column("col-a", 1000, { name: "First" }),
    );
    expect(state.columnsById["col-b"]).toEqual(
      column("col-b", 2000, { name: "Second" }),
    );
    expect(state.columnsById["col-c"]).toEqual(
      column("col-c", 1000, { name: "Tie" }),
    );
    expect(state.taskIdsByColumn).toEqual({
      "col-a": ["t-a", "t-b"],
      "col-b": ["t-z"],
      "col-c": [],
    });
    expect(state.tasksById["t-orphan"]?.id).toBe("t-orphan");
    expect(Object.keys(state.tasksById)).toEqual([
      "t-orphan",
      "t-z",
      "t-a",
      "t-b",
    ]);
  });

  it("normalizes column colors and defaults unknown values", () => {
    const state = normalizeKanbanSnapshot(
      snapshot(
        [],
        [
          column("col-blue", 1000, { color: "blue" }),
          column("col-unknown", 2000, { color: "neon" as never }),
        ],
      ),
    );

    expect(state.columnsById["col-blue"]?.color).toBe("blue");
    expect(state.columnsById["col-unknown"]?.color).toBe("default");
  });
});

describe("applyKanbanOptimisticUpdate moveTask", () => {
  it("moves between columns using before and after anchors", () => {
    const state = baseState();
    const payload: MoveTaskPayload = {
      kind: "moveTask",
      sprintId: "sprint-1",
      taskId: "t2",
      toColumnId: "col-b",
      beforeTaskId: "t4",
      afterTaskId: "t5",
    };

    const next = applyKanbanOptimisticUpdate(state, payload, "mutation-1");

    expect(next).not.toBe(state);
    expect(next.tasksById.t2).toMatchObject({
      columnId: "col-b",
      position: 1500,
      version: 4,
      updatedAt: "2026-01-03T00:00:00.000Z",
    });
    expect(next.taskIdsByColumn["col-a"]).toEqual(["t1", "t3"]);
    expect(next.taskIdsByColumn["col-b"]).toEqual(["t4", "t2", "t5"]);
    expect(next.tasksById.t4?.position).toBe(1000);
    expect(next.tasksById.t5?.position).toBe(2000);
    expect(state.tasksById.t2?.columnId).toBe("col-a");
    expect(state.taskIdsByColumn["col-b"]).toEqual(["t4", "t5"]);
  });

  it("reorders within a column using position interpolation", () => {
    const state = baseState();
    const next = applyKanbanOptimisticUpdate(state, {
      kind: "moveTask",
      sprintId: "sprint-1",
      taskId: "t1",
      toColumnId: "col-a",
      beforeTaskId: "t2",
      afterTaskId: "t3",
    });

    expect(next.tasksById.t1?.position).toBe(2500);
    expect(next.taskIdsByColumn["col-a"]).toEqual(["t2", "t1", "t3"]);
    expect(next.tasksById.t1?.version).toBe(3);
    expect(next.tasksById.t1?.updatedAt).toBe(
      "2026-01-02T00:00:00.000Z",
    );
  });

  it("moves to the start and the end using a single anchor", () => {
    const state = baseState();
    const toStart = applyKanbanOptimisticUpdate(state, {
      kind: "moveTask",
      sprintId: "sprint-1",
      taskId: "t5",
      toColumnId: "col-b",
      beforeTaskId: null,
      afterTaskId: "t4",
    });
    const toEnd = applyKanbanOptimisticUpdate(state, {
      kind: "moveTask",
      sprintId: "sprint-1",
      taskId: "t4",
      toColumnId: "col-b",
      beforeTaskId: "t5",
      afterTaskId: null,
    });

    expect(toStart.tasksById.t5?.position).toBe(0);
    expect(toStart.taskIdsByColumn["col-b"]).toEqual(["t5", "t4"]);
    expect(toEnd.tasksById.t4?.position).toBe(3000);
    expect(toEnd.taskIdsByColumn["col-b"]).toEqual(["t5", "t4"]);
  });

  it("renumbers the destination column when positions cannot be interpolated", () => {
    const state = normalizeKanbanSnapshot(
      snapshot(
        [
          task("x", "col-a", 1000, {
            version: 2,
            updatedAt: "2026-01-02T00:00:00.000Z",
          }),
          task("y", "col-a", 1000, {
            version: 3,
            updatedAt: "2026-01-03T00:00:00.000Z",
          }),
          task("z", "col-b", 500, {
            version: 4,
            updatedAt: "2026-01-04T00:00:00.000Z",
          }),
        ],
        [column("col-a", 1000), column("col-b", 2000)],
      ),
    );
    const next = applyKanbanOptimisticUpdate(state, {
      kind: "moveTask",
      sprintId: "sprint-1",
      taskId: "z",
      toColumnId: "col-a",
      beforeTaskId: "x",
      afterTaskId: "y",
    });

    expect(next.taskIdsByColumn["col-a"]).toEqual(["x", "z", "y"]);
    expect(next.tasksById.x).toMatchObject({
      position: 1000,
      version: 2,
      updatedAt: "2026-01-02T00:00:00.000Z",
    });
    expect(next.tasksById.z).toMatchObject({
      columnId: "col-a",
      position: 2000,
      version: 4,
      updatedAt: "2026-01-04T00:00:00.000Z",
    });
    expect(next.tasksById.y).toMatchObject({
      position: 3000,
      version: 3,
      updatedAt: "2026-01-03T00:00:00.000Z",
    });
  });

  it("returns the same state for no-op and invalid moves", () => {
    const state = baseState();

    expect(
      applyKanbanOptimisticUpdate(state, {
        kind: "moveTask",
        sprintId: "sprint-1",
        taskId: "t2",
        toColumnId: "col-a",
        beforeTaskId: "t1",
        afterTaskId: "t3",
      }),
    ).toBe(state);
    expect(
      applyKanbanOptimisticUpdate(state, {
        kind: "moveTask",
        sprintId: "sprint-1",
        taskId: "missing",
        toColumnId: "col-b",
        beforeTaskId: null,
        afterTaskId: null,
      }),
    ).toBe(state);
    expect(
      applyKanbanOptimisticUpdate(state, {
        kind: "moveTask",
        sprintId: "sprint-1",
        taskId: "t1",
        toColumnId: "missing",
        beforeTaskId: null,
        afterTaskId: null,
      }),
    ).toBe(state);
  });
});

describe("applyKanbanOptimisticUpdate createTask", () => {
  it("inserts an optimistic task at the end of the column with defaults", () => {
    const state = baseState();
    const sidekickIds = ["s1"];
    const next = applyKanbanOptimisticUpdate(state, {
      kind: "createTask",
      sprintId: "sprint-1",
      taskId: "t-new",
      columnId: "col-b",
      title: "New task",
      description: "Details",
      priority: "low",
      points: 5,
      sidekickIds,
    });

    expect(next).not.toBe(state);
    expect(next.tasksById["t-new"]).toEqual({
      id: "t-new",
      title: "New task",
      description: "Details",
      columnId: "col-b",
      position: 3000,
      priority: "low",
      codevId: null,
      dueDate: null,
      updatedAt: null,
      version: 0,
      difficulty: null,
      points: 5,
      type: null,
      skillCategoryId: null,
      deadline: null,
      sidekickIds: ["s1"],
      prLink: null,
      taskVariant: "regular",
      cardColor: "default",
      labels: [],
      ticketCode: null,
      checklistTotal: 0,
      checklistDone: 0,
      assignee: null,
    });
    expect(next.tasksById["t-new"]?.sidekickIds).not.toBe(sidekickIds);
    expect(next.taskIdsByColumn["col-b"]).toEqual(["t4", "t5", "t-new"]);
    expect(state.tasksById["t-new"]).toBeUndefined();
  });

  it("tracks checklist progress on optimistic task creation", () => {
    const state = baseState();
    const next = applyKanbanOptimisticUpdate(state, {
      kind: "createTask",
      sprintId: "sprint-1",
      taskId: "t-checklist",
      columnId: "col-b",
      title: "Task with subtasks",
      checklistItems: [
        { label: "Done item", done: true },
        { label: "Open item" },
      ],
    });

    expect(next.tasksById["t-checklist"]?.checklistTotal).toBe(2);
    expect(next.tasksById["t-checklist"]?.checklistDone).toBe(1);
  });

  it("inserts into an empty column and ignores duplicates or missing columns", () => {
    const state = baseState();
    const next = applyKanbanOptimisticUpdate(state, {
      kind: "createTask",
      sprintId: "sprint-1",
      taskId: "t-empty",
      columnId: "col-empty",
      title: "Empty",
    });

    expect(next.tasksById["t-empty"]?.position).toBe(POSITION_GAP);
    expect(next.tasksById["t-empty"]?.updatedAt).toBeNull();
    expect(next.tasksById["t-empty"]?.version).toBe(0);
    expect(next.tasksById["t-empty"]?.sidekickIds).toEqual([]);
    expect(next.taskIdsByColumn["col-empty"]).toEqual(["t-empty"]);
    expect(
      applyKanbanOptimisticUpdate(state, {
        kind: "createTask",
        sprintId: "sprint-1",
        taskId: "t1",
        columnId: "col-b",
        title: "Duplicate",
      }),
    ).toBe(state);
    expect(
      applyKanbanOptimisticUpdate(state, {
        kind: "createTask",
        sprintId: "sprint-1",
        taskId: "t-missing",
        columnId: "missing",
        title: "No column",
      }),
    ).toBe(state);
  });
});

describe("applyKanbanOptimisticUpdate updateTask", () => {
  it("merges only defined fields and preserves version and updatedAt", () => {
    const state = baseState();
    const next = applyKanbanOptimisticUpdate(state, {
      kind: "updateTask",
      sprintId: "sprint-1",
      taskId: "t1",
      title: "Alpha updated",
      description: "Changed",
      priority: undefined,
      points: 8,
      sidekickIds: ["s1", "s2"],
    });

    expect(next.tasksById.t1).toMatchObject({
      title: "Alpha updated",
      description: "Changed",
      priority: "high",
      codevId: "codev-1",
      dueDate: "2026-02-01",
      points: 8,
      version: 3,
      updatedAt: "2026-01-02T00:00:00.000Z",
      sidekickIds: ["s1", "s2"],
    });
    expect(state.tasksById.t1?.title).toBe("Alpha");
    expect(next.taskIdsByColumn["col-a"]).toEqual(["t1", "t2", "t3"]);
  });

  it("ignores no-op updates and missing tasks", () => {
    const state = baseState();

    expect(
      applyKanbanOptimisticUpdate(state, {
        kind: "updateTask",
        sprintId: "sprint-1",
        taskId: "t1",
      }),
    ).toBe(state);
    expect(
      applyKanbanOptimisticUpdate(state, {
        kind: "updateTask",
        sprintId: "sprint-1",
        taskId: "t1",
        title: "Alpha",
      }),
    ).toBe(state);
    expect(
      applyKanbanOptimisticUpdate(state, {
        kind: "updateTask",
        sprintId: "sprint-1",
        taskId: "missing",
        title: "Nope",
      }),
    ).toBe(state);
  });
});

describe("applyKanbanOptimisticUpdate deleteTask", () => {
  it("removes the task and ignores missing tasks", () => {
    const state = baseState();
    const next = applyKanbanOptimisticUpdate(state, {
      kind: "deleteTask",
      sprintId: "sprint-1",
      taskId: "t2",
    });

    expect(next.tasksById.t2).toBeUndefined();
    expect(next.taskIdsByColumn["col-a"]).toEqual(["t1", "t3"]);
    expect(state.tasksById.t2).toBeDefined();
    expect(
      applyKanbanOptimisticUpdate(state, {
        kind: "deleteTask",
        sprintId: "sprint-1",
        taskId: "missing",
      }),
    ).toBe(state);
  });
});

describe("column optimistic updates", () => {
  it("creates a column at the end with no timestamp", () => {
    const state = baseState();
    const next = applyKanbanOptimisticUpdate(state, {
      kind: "createColumn",
      sprintId: "sprint-1",
      columnId: "col-new",
      name: "New",
    });

    expect(next.columnsById["col-new"]).toEqual({
      id: "col-new",
      name: "New",
      position: 4000,
      updatedAt: null,
      color: "default",
    });
    expect(next.columnOrder).toEqual([
      "col-a",
      "col-b",
      "col-empty",
      "col-new",
    ]);
    expect(next.taskIdsByColumn["col-new"]).toEqual([]);
    expect(
      applyKanbanOptimisticUpdate(state, {
        kind: "createColumn",
        sprintId: "sprint-1",
        columnId: "col-a",
        name: "Duplicate",
      }),
    ).toBe(state);
  });

  it("creates the first column on an empty board at the base position", () => {
    const state = normalizeKanbanSnapshot(snapshot([], []));
    const next = applyKanbanOptimisticUpdate(state, {
      kind: "createColumn",
      sprintId: "sprint-1",
      columnId: "c1",
      name: "First",
    });

    expect(next.columnsById.c1?.position).toBe(POSITION_GAP);
    expect(next.columnOrder).toEqual(["c1"]);
    expect(next.taskIdsByColumn).toEqual({ c1: [] });
  });

  it("updates a column name while preserving position and updatedAt", () => {
    const state = baseState();
    const next = applyKanbanOptimisticUpdate(state, {
      kind: "updateColumn",
      sprintId: "sprint-1",
      columnId: "col-a",
      name: "Backlog",
    });

    expect(next.columnsById["col-a"]).toEqual({
      id: "col-a",
      name: "Backlog",
      position: 1000,
      updatedAt: "2026-01-01T00:00:00.000Z",
      color: "default",
    });
    expect(next.columnOrder).toEqual(state.columnOrder);
    expect(
      applyKanbanOptimisticUpdate(state, {
        kind: "updateColumn",
        sprintId: "sprint-1",
        columnId: "col-a",
        name: "Todo",
      }),
    ).toBe(state);
    expect(
      applyKanbanOptimisticUpdate(state, {
        kind: "updateColumn",
        sprintId: "sprint-1",
        columnId: "missing",
        name: "Nope",
      }),
    ).toBe(state);
  });

  it("creates and updates column colors without changing other fields", () => {
    const state = baseState();
    const created = applyKanbanOptimisticUpdate(state, {
      kind: "createColumn",
      sprintId: "sprint-1",
      columnId: "col-new",
      name: "Colored",
      color: "teal",
    });

    expect(created.columnsById["col-new"]?.color).toBe("teal");

    const updated = applyKanbanOptimisticUpdate(state, {
      kind: "updateColumn",
      sprintId: "sprint-1",
      columnId: "col-a",
      name: "Todo",
      color: "rose",
    });

    expect(updated.columnsById["col-a"]).toMatchObject({
      name: "Todo",
      position: 1000,
      updatedAt: "2026-01-01T00:00:00.000Z",
      color: "rose",
    });
    expect(
      applyKanbanOptimisticUpdate(updated, {
        kind: "updateColumn",
        sprintId: "sprint-1",
        columnId: "col-a",
        name: "Todo",
        color: "rose",
      }),
    ).toBe(updated);
  });

  it("deletes a column with its tasks and ignores missing columns", () => {
    const state = baseState();
    const next = applyKanbanOptimisticUpdate(state, {
      kind: "deleteColumn",
      sprintId: "sprint-1",
      columnId: "col-a",
    });

    expect(next.columnsById["col-a"]).toBeUndefined();
    expect(next.columnOrder).toEqual(["col-b", "col-empty"]);
    expect(next.tasksById.t1).toBeUndefined();
    expect(next.tasksById.t2).toBeUndefined();
    expect(next.tasksById.t3).toBeUndefined();
    expect(next.tasksById.t4).toBeDefined();
    expect(next.taskIdsByColumn).toEqual({
      "col-b": ["t4", "t5"],
      "col-empty": [],
    });
    expect(
      applyKanbanOptimisticUpdate(state, {
        kind: "deleteColumn",
        sprintId: "sprint-1",
        columnId: "missing",
      }),
    ).toBe(state);
  });
});

describe("applyKanbanPreviewMove", () => {
  it("moves by target index across columns without touching version or timestamp", () => {
    const state = baseState();
    const next = applyKanbanPreviewMove(state, {
      taskId: "t2",
      toColumnId: "col-b",
      targetIndex: 1,
    });

    expect(next.taskIdsByColumn["col-b"]).toEqual(["t4", "t2", "t5"]);
    expect(next.taskIdsByColumn["col-a"]).toEqual(["t1", "t3"]);
    expect(next.tasksById.t2).toMatchObject({
      columnId: "col-b",
      position: 1500,
      version: 4,
      updatedAt: "2026-01-03T00:00:00.000Z",
    });
    expect(state.taskIdsByColumn["col-b"]).toEqual(["t4", "t5"]);
  });

  it("reorders in place, clamps indexes, and ignores invalid previews", () => {
    const state = baseState();
    const next = applyKanbanPreviewMove(state, {
      taskId: "t1",
      toColumnId: "col-a",
      targetIndex: 2,
    });

    expect(next.taskIdsByColumn["col-a"]).toEqual(["t2", "t3", "t1"]);
    expect(next.tasksById.t1?.position).toBe(4000);
    expect(next.tasksById.t1?.version).toBe(3);
    expect(
      applyKanbanPreviewMove(state, {
        taskId: "t1",
        toColumnId: "col-a",
        targetIndex: 0,
      }),
    ).toBe(state);
    expect(
      applyKanbanPreviewMove(state, {
        taskId: "t3",
        toColumnId: "col-a",
        targetIndex: 99,
      }).taskIdsByColumn["col-a"],
    ).toEqual(["t1", "t2", "t3"]);
    expect(
      applyKanbanPreviewMove(state, {
        taskId: "missing",
        toColumnId: "col-b",
        targetIndex: 0,
      }),
    ).toBe(state);
    expect(
      applyKanbanPreviewMove(state, {
        taskId: "t1",
        toColumnId: "missing",
        targetIndex: 0,
      }),
    ).toBe(state);
  });
});

describe("kanban optimistic helpers", () => {
  const state = baseState();

  it("builds operation-scoped entity keys", () => {
    expect(
      getKanbanEntityKey({
        kind: "moveTask",
        sprintId: "sprint-1",
        taskId: "t1",
        toColumnId: "col-b",
        beforeTaskId: null,
        afterTaskId: null,
      }),
    ).toBe("task-move:t1");
    expect(
      getKanbanEntityKey({
        kind: "createTask",
        sprintId: "sprint-1",
        taskId: "t1",
        columnId: "col-a",
        title: "T",
      }),
    ).toBe("task-create:t1");
    expect(
      getKanbanEntityKey({
        kind: "updateTask",
        sprintId: "sprint-1",
        taskId: "t1",
        title: "T",
      }),
    ).toBe("task-update:t1");
    expect(
      getKanbanEntityKey({
        kind: "deleteTask",
        sprintId: "sprint-1",
        taskId: "t1",
      }),
    ).toBe("task-delete:t1");
    expect(
      getKanbanEntityKey({
        kind: "createColumn",
        sprintId: "sprint-1",
        columnId: "c1",
        name: "C",
      }),
    ).toBe("column-create:c1");
    expect(
      getKanbanEntityKey({
        kind: "updateColumn",
        sprintId: "sprint-1",
        columnId: "c1",
        name: "C",
      }),
    ).toBe("column-update:c1");
    expect(
      getKanbanEntityKey({
        kind: "deleteColumn",
        sprintId: "sprint-1",
        columnId: "c1",
      }),
    ).toBe("column-delete:c1");
  });

  it("scopes by board and resolves base versions per operation", () => {
    expect(
      getKanbanScopeKey(state, {
        kind: "deleteColumn",
        sprintId: "sprint-1",
        columnId: "col-a",
      }),
    ).toBe("board:board-1");
    expect(
      getKanbanBaseVersion(state, {
        kind: "moveTask",
        sprintId: "sprint-1",
        taskId: "t1",
        toColumnId: "col-b",
        beforeTaskId: null,
        afterTaskId: null,
      }),
    ).toBe(3);
    expect(
      getKanbanBaseVersion(state, {
        kind: "updateTask",
        sprintId: "sprint-1",
        taskId: "t1",
        title: "x",
      }),
    ).toBe(3);
    expect(
      getKanbanBaseVersion(state, {
        kind: "deleteTask",
        sprintId: "sprint-1",
        taskId: "t1",
      }),
    ).toBe(3);
    expect(
      getKanbanBaseVersion(state, {
        kind: "updateTask",
        sprintId: "sprint-1",
        taskId: "missing",
        title: "x",
      }),
    ).toBeNull();
    expect(
      getKanbanBaseVersion(state, {
        kind: "updateColumn",
        sprintId: "sprint-1",
        columnId: "col-a",
        name: "x",
      }),
    ).toBe("2026-01-01T00:00:00.000Z");
    expect(
      getKanbanBaseVersion(state, {
        kind: "deleteColumn",
        sprintId: "sprint-1",
        columnId: "col-a",
      }),
    ).toBe("2026-01-01T00:00:00.000Z");
    expect(
      getKanbanBaseVersion(state, {
        kind: "updateColumn",
        sprintId: "sprint-1",
        columnId: "missing",
        name: "x",
      }),
    ).toBeNull();
    expect(
      getKanbanBaseVersion(state, {
        kind: "createTask",
        sprintId: "sprint-1",
        taskId: "t-new",
        columnId: "col-a",
        title: "x",
      }),
    ).toBeNull();
    expect(
      getKanbanBaseVersion(state, {
        kind: "createColumn",
        sprintId: "sprint-1",
        columnId: "c-new",
        name: "x",
      }),
    ).toBeNull();
  });

  it("collects pending task and column ids from payloads", () => {
    const pending = pendingMap(
      [
        {
          mutationId: "m1",
          payload: {
            kind: "moveTask",
            sprintId: "sprint-1",
            taskId: "t1",
            toColumnId: "col-b",
            beforeTaskId: null,
            afterTaskId: null,
          },
        },
        {
          mutationId: "m2",
          payload: {
            kind: "createTask",
            sprintId: "sprint-1",
            taskId: "t2",
            columnId: "col-a",
            title: "T",
          },
        },
        {
          mutationId: "m3",
          payload: {
            kind: "updateTask",
            sprintId: "sprint-1",
            taskId: "t3",
            title: "T",
          },
        },
        {
          mutationId: "m4",
          payload: {
            kind: "deleteTask",
            sprintId: "sprint-1",
            taskId: "t4",
          },
        },
        {
          mutationId: "m5",
          payload: {
            kind: "createColumn",
            sprintId: "sprint-1",
            columnId: "c1",
            name: "C",
          },
        },
        {
          mutationId: "m6",
          payload: {
            kind: "updateColumn",
            sprintId: "sprint-1",
            columnId: "c2",
            name: "C",
          },
        },
        {
          mutationId: "m7",
          payload: {
            kind: "deleteColumn",
            sprintId: "sprint-1",
            columnId: "c3",
          },
        },
      ],
      state,
    );

    expect([...getPendingTaskIds(pending)].sort()).toEqual([
      "t1",
      "t2",
      "t3",
      "t4",
    ]);
    expect([...getPendingColumnIds(pending)].sort()).toEqual([
      "c1",
      "c2",
      "c3",
    ]);
    expect(getPendingTaskIds({}).size).toBe(0);
    expect(getPendingColumnIds({}).size).toBe(0);
  });
});

describe("reconcileKanbanRemoteEvent", () => {
  it("ignores events whose mutationId matches a pending mutation", () => {
    const state = baseState();
    const pending = pendingMap(
      [
        {
          mutationId: "m-1",
          payload: {
            kind: "updateTask",
            sprintId: "sprint-1",
            taskId: "t1",
            title: "Local",
          },
        },
      ],
      state,
    );

    expect(
      reconcileKanbanRemoteEvent(
        state,
        {
          kind: "task",
          eventType: "UPDATE",
          task: task("t1", "col-a", 1000, {
            title: "Remote",
            version: 9,
          }),
          mutationId: "m-1",
        },
        pending,
      ),
    ).toBeNull();
    expect(
      reconcileKanbanRemoteEvent(
        state,
        {
          kind: "column",
          eventType: "UPDATE",
          column: column("col-a", 1000, {
            name: "Remote",
            updatedAt: "2026-02-01T00:00:00.000Z",
          }),
          mutationId: "m-1",
        },
        pending,
      ),
    ).toBeNull();
    expect(
      reconcileKanbanRemoteEvent(
        state,
        {
          kind: "move",
          move: {
            mutationId: "m-1",
            taskId: "t1",
            toColumnId: "col-b",
            beforeTaskId: "t4",
            afterTaskId: null,
          },
        },
        pending,
      ),
    ).toBeNull();
  });

  it("ignores events for entities with pending mutations", () => {
    const state = baseState();
    const pending = pendingMap(
      [
        {
          mutationId: "m-task",
          payload: {
            kind: "updateTask",
            sprintId: "sprint-1",
            taskId: "t1",
            title: "Local",
          },
        },
        {
          mutationId: "m-column",
          payload: {
            kind: "updateColumn",
            sprintId: "sprint-1",
            columnId: "col-a",
            name: "Local",
          },
        },
      ],
      state,
    );

    expect(
      reconcileKanbanRemoteEvent(
        state,
        {
          kind: "task",
          eventType: "UPDATE",
          task: task("t1", "col-a", 1000, {
            title: "Remote",
            version: 99,
          }),
          mutationId: "m-other",
        },
        pending,
      ),
    ).toBeNull();
    expect(
      reconcileKanbanRemoteEvent(
        state,
        { kind: "task", eventType: "DELETE", taskId: "t1" },
        pending,
      ),
    ).toBeNull();
    expect(
      reconcileKanbanRemoteEvent(
        state,
        {
          kind: "column",
          eventType: "UPDATE",
          column: column("col-a", 1000, {
            name: "Remote",
            updatedAt: "2026-09-01T00:00:00.000Z",
          }),
          mutationId: "m-other",
        },
        pending,
      ),
    ).toBeNull();
    expect(
      reconcileKanbanRemoteEvent(
        state,
        { kind: "column", eventType: "DELETE", columnId: "col-a" },
        pending,
      ),
    ).toBeNull();
    expect(
      reconcileKanbanRemoteEvent(
        state,
        {
          kind: "move",
          move: {
            taskId: "t1",
            toColumnId: "col-b",
            beforeTaskId: "t4",
            afterTaskId: null,
          },
        },
        pending,
      ),
    ).toBeNull();
  });

  it("upserts task INSERT and newer task UPDATE events", () => {
    const state = baseState();
    const inserted = reconcileKanbanRemoteEvent(
      state,
      {
        kind: "task",
        eventType: "INSERT",
        task: task("t6", "col-a", 1500, {
          title: "Inserted",
          version: 1,
        }),
      },
      PENDING,
    );

    expect(inserted?.tasksById.t6?.title).toBe("Inserted");
    expect(inserted?.taskIdsByColumn["col-a"]).toEqual([
      "t1",
      "t6",
      "t2",
      "t3",
    ]);

    const updated = reconcileKanbanRemoteEvent(
      state,
      {
        kind: "task",
        eventType: "UPDATE",
        task: task("t2", "col-b", 3000, {
          title: "Moved remotely",
          version: 5,
          updatedAt: "2026-01-05T00:00:00.000Z",
        }),
      },
      PENDING,
    );

    expect(updated?.tasksById.t2).toMatchObject({
      columnId: "col-b",
      position: 3000,
      title: "Moved remotely",
      version: 5,
    });
    expect(updated?.taskIdsByColumn["col-a"]).toEqual(["t1", "t3"]);
    expect(updated?.taskIdsByColumn["col-b"]).toEqual([
      "t4",
      "t5",
      "t2",
    ]);
    expect(state.tasksById.t2?.columnId).toBe("col-a");
  });

  it("preserves ticket codes on remote task updates", () => {
    const state = normalizeKanbanSnapshot(
      snapshot(
        [task("t1", "col-a", 1000, { ticketCode: "CBP-145" })],
        [column("col-a", 1000, { name: "Todo" })],
      ),
    );
    const updated = reconcileKanbanRemoteEvent(
      state,
      {
        kind: "task",
        eventType: "UPDATE",
        task: task("t1", "col-a", 1000, {
          title: "Remote title",
          version: 2,
          ticketCode: null,
        }),
      },
      PENDING,
    );

    expect(updated?.tasksById.t1?.title).toBe("Remote title");
    expect(updated?.tasksById.t1?.ticketCode).toBe("CBP-145");
  });

  it("preserves assignee avatars and checklist progress on remote task updates", () => {
    const assignee = {
      id: "codev-1",
      firstName: "Ada",
      lastName: "Lovelace",
      imageUrl: null,
      displayPosition: null,
    };
    const state = normalizeKanbanSnapshot(
      snapshot(
        [
          task("t1", "col-a", 1000, {
            codevId: "codev-1",
            assignee,
            checklistTotal: 5,
            checklistDone: 3,
          }),
        ],
        [column("col-a", 1000, { name: "Todo" })],
      ),
    );
    const updated = reconcileKanbanRemoteEvent(
      state,
      {
        kind: "task",
        eventType: "UPDATE",
        task: task("t1", "col-a", 1000, {
          title: "Remote title",
          version: 2,
          codevId: "codev-1",
          assignee: null,
        }),
      },
      PENDING,
    );

    expect(updated?.tasksById.t1?.title).toBe("Remote title");
    expect(updated?.tasksById.t1?.assignee).toEqual(assignee);
    expect(updated?.tasksById.t1?.checklistTotal).toBe(5);
    expect(updated?.tasksById.t1?.checklistDone).toBe(3);
  });

  it("rejects stale task versions and unknown task deletes", () => {
    const state = baseState();

    expect(
      reconcileKanbanRemoteEvent(
        state,
        {
          kind: "task",
          eventType: "UPDATE",
          task: task("t2", "col-a", 2000, {
            title: "Stale",
            version: 4,
          }),
        },
        PENDING,
      ),
    ).toBeNull();
    expect(
      reconcileKanbanRemoteEvent(
        state,
        {
          kind: "task",
          eventType: "UPDATE",
          task: task("t2", "col-a", 2000, {
            title: "Older",
            version: 1,
          }),
        },
        PENDING,
      ),
    ).toBeNull();
    expect(
      reconcileKanbanRemoteEvent(
        state,
        { kind: "task", eventType: "DELETE", taskId: "missing" },
        PENDING,
      ),
    ).toBeNull();
  });

  it("removes deleted tasks", () => {
    const state = baseState();
    const next = reconcileKanbanRemoteEvent(
      state,
      { kind: "task", eventType: "DELETE", taskId: "t4" },
      PENDING,
    );

    expect(next?.tasksById.t4).toBeUndefined();
    expect(next?.taskIdsByColumn["col-b"]).toEqual(["t5"]);
    expect(state.tasksById.t4).toBeDefined();
  });

  it("upserts column INSERT and newer column UPDATE events", () => {
    const state = baseState();
    const inserted = reconcileKanbanRemoteEvent(
      state,
      {
        kind: "column",
        eventType: "INSERT",
        column: column("col-c", 500, {
          name: "Zero",
          updatedAt: "2026-01-01T00:00:00.000Z",
        }),
      },
      PENDING,
    );

    expect(inserted?.columnOrder).toEqual([
      "col-c",
      "col-a",
      "col-b",
      "col-empty",
    ]);
    expect(inserted?.taskIdsByColumn["col-c"]).toEqual([]);

    const updated = reconcileKanbanRemoteEvent(
      state,
      {
        kind: "column",
        eventType: "UPDATE",
        column: column("col-a", 1000, {
          name: "Renamed",
          updatedAt: "2026-02-01T00:00:00.000Z",
        }),
      },
      PENDING,
    );

    expect(updated?.columnsById["col-a"]).toMatchObject({
      name: "Renamed",
      updatedAt: "2026-02-01T00:00:00.000Z",
    });
  });

  it("rejects stale column updates and accepts updates with a null timestamp on either side", () => {
    const state = baseState();

    expect(
      reconcileKanbanRemoteEvent(
        state,
        {
          kind: "column",
          eventType: "UPDATE",
          column: column("col-a", 1000, {
            name: "Equal",
            updatedAt: "2026-01-01T00:00:00.000Z",
          }),
        },
        PENDING,
      ),
    ).toBeNull();
    expect(
      reconcileKanbanRemoteEvent(
        state,
        {
          kind: "column",
          eventType: "UPDATE",
          column: column("col-a", 1000, {
            name: "Older",
            updatedAt: "2025-12-31T23:59:59.000Z",
          }),
        },
        PENDING,
      ),
    ).toBeNull();

    const incomingNull = reconcileKanbanRemoteEvent(
      state,
      {
        kind: "column",
        eventType: "UPDATE",
        column: column("col-a", 1000, {
          name: "No timestamp",
          updatedAt: null,
        }),
      },
      PENDING,
    );

    expect(incomingNull?.columnsById["col-a"]?.name).toBe("No timestamp");

    const localNull = normalizeKanbanSnapshot(
      snapshot(
        [],
        [column("col-a", 1000, { name: "Local", updatedAt: null })],
      ),
    );
    const accepted = reconcileKanbanRemoteEvent(
      localNull,
      {
        kind: "column",
        eventType: "UPDATE",
        column: column("col-a", 1000, {
          name: "Server",
          updatedAt: "2026-01-01T00:00:00.000Z",
        }),
      },
      PENDING,
    );

    expect(accepted?.columnsById["col-a"]?.name).toBe("Server");
    expect(accepted?.columnsById["col-a"]?.updatedAt).toBe(
      "2026-01-01T00:00:00.000Z",
    );
  });

  it("removes deleted columns with their tasks and ignores unknown columns", () => {
    const state = baseState();
    const next = reconcileKanbanRemoteEvent(
      state,
      { kind: "column", eventType: "DELETE", columnId: "col-a" },
      PENDING,
    );

    expect(next?.columnsById["col-a"]).toBeUndefined();
    expect(next?.columnOrder).toEqual(["col-b", "col-empty"]);
    expect(next?.tasksById.t1).toBeUndefined();
    expect(next?.tasksById.t2).toBeUndefined();
    expect(next?.tasksById.t3).toBeUndefined();
    expect(next?.taskIdsByColumn).toEqual({
      "col-b": ["t4", "t5"],
      "col-empty": [],
    });
    expect(
      reconcileKanbanRemoteEvent(
        state,
        { kind: "column", eventType: "DELETE", columnId: "missing" },
        PENDING,
      ),
    ).toBeNull();
  });

  it("applies move broadcasts using anchors", () => {
    const state = baseState();
    const next = reconcileKanbanRemoteEvent(
      state,
      {
        kind: "move",
        move: {
          taskId: "t1",
          toColumnId: "col-b",
          beforeTaskId: "t5",
          afterTaskId: null,
        },
      },
      PENDING,
    );

    expect(next?.taskIdsByColumn["col-a"]).toEqual(["t2", "t3"]);
    expect(next?.taskIdsByColumn["col-b"]).toEqual(["t4", "t5", "t1"]);
    expect(next?.tasksById.t1).toMatchObject({
      columnId: "col-b",
      position: 3000,
      version: 3,
      updatedAt: "2026-01-02T00:00:00.000Z",
    });
    expect(state.tasksById.t1?.columnId).toBe("col-a");
  });

  it("ignores move broadcasts for missing entities and no-op moves", () => {
    const state = baseState();

    expect(
      reconcileKanbanRemoteEvent(
        state,
        {
          kind: "move",
          move: {
            taskId: "missing",
            toColumnId: "col-b",
            beforeTaskId: null,
            afterTaskId: null,
          },
        },
        PENDING,
      ),
    ).toBeNull();
    expect(
      reconcileKanbanRemoteEvent(
        state,
        {
          kind: "move",
          move: {
            taskId: "t1",
            toColumnId: "missing",
            beforeTaskId: null,
            afterTaskId: null,
          },
        },
        PENDING,
      ),
    ).toBeNull();
    expect(
      reconcileKanbanRemoteEvent(
        state,
        {
          kind: "move",
          move: {
            taskId: "t2",
            toColumnId: "col-a",
            beforeTaskId: "t1",
            afterTaskId: "t3",
          },
        },
        PENDING,
      ),
    ).toBeNull();
  });
});

describe("applyKanbanBoardPatch", () => {
  it("replaces returned tasks and rebuilds column order", () => {
    const state = baseState();
    const next = applyKanbanBoardPatch(state, {
      tasks: [
        task("t2", "col-b", 1500, {
          title: "Beta moved",
          version: 5,
          updatedAt: "2026-01-04T00:00:00.000Z",
        }),
        task("t4", "col-b", 1200, { version: 2 }),
      ],
    });

    expect(next.taskIdsByColumn["col-a"]).toEqual(["t1", "t3"]);
    expect(next.taskIdsByColumn["col-b"]).toEqual(["t4", "t2", "t5"]);
    expect(next.tasksById.t2).toMatchObject({
      title: "Beta moved",
      version: 5,
      position: 1500,
    });
    expect(next.tasksById.t4?.version).toBe(2);
    expect(state.tasksById.t2?.title).toBe("Beta");
  });

  it("removes tasks and columns and adds returned columns", () => {
    const state = baseState();
    const next = applyKanbanBoardPatch(state, {
      removedTaskIds: ["t4"],
      removedColumnIds: ["col-b"],
      columns: [
        column("col-c", 500, { name: "Zero", updatedAt: null }),
      ],
    });

    expect(next.columnOrder).toEqual(["col-c", "col-a", "col-empty"]);
    expect(next.columnsById["col-b"]).toBeUndefined();
    expect(next.columnsById["col-c"]?.name).toBe("Zero");
    expect(next.tasksById.t4).toBeUndefined();
    expect(next.tasksById.t5).toBeUndefined();
    expect(next.taskIdsByColumn["col-b"]).toBeUndefined();
    expect(next.taskIdsByColumn["col-c"]).toEqual([]);
    expect(state.columnsById["col-b"]).toBeDefined();
  });

  it("preserves existing ticket codes when a patch task has none", () => {
    const state = normalizeKanbanSnapshot(
      snapshot(
        [task("t1", "col-a", 1000, { ticketCode: "CBP-145" })],
        [column("col-a", 1000, { name: "Todo" })],
      ),
    );
    const next = applyKanbanBoardPatch(state, {
      tasks: [
        task("t1", "col-a", 1000, {
          title: "Updated",
          version: 2,
          ticketCode: null,
        }),
      ],
    });

    expect(next.tasksById.t1?.title).toBe("Updated");
    expect(next.tasksById.t1?.ticketCode).toBe("CBP-145");
  });

  it("preserves assignee avatars and checklist progress when patches omit them", () => {
    const assignee = {
      id: "codev-1",
      firstName: "Ada",
      lastName: "Lovelace",
      imageUrl: null,
      displayPosition: null,
    };
    const state = normalizeKanbanSnapshot(
      snapshot(
        [
          task("t1", "col-a", 1000, {
            codevId: "codev-1",
            assignee,
            checklistTotal: 4,
            checklistDone: 1,
          }),
        ],
        [column("col-a", 1000, { name: "Todo" })],
      ),
    );
    const next = applyKanbanBoardPatch(state, {
      tasks: [
        task("t1", "col-a", 1000, {
          title: "Updated",
          version: 2,
          codevId: "codev-1",
          assignee: null,
        }),
      ],
    });

    expect(next.tasksById.t1?.title).toBe("Updated");
    expect(next.tasksById.t1?.assignee).toEqual(assignee);
    expect(next.tasksById.t1?.checklistTotal).toBe(4);
    expect(next.tasksById.t1?.checklistDone).toBe(1);
  });

  it("accepts a full snapshot as canonical state", () => {
    const state = baseState();
    const canonical = snapshot(
      [task("t9", "col-empty", 1000, { title: "Canonical", version: 7 })],
      [
        column("col-a", 1000, { name: "Todo" }),
        column("col-b", 2000, { name: "Doing" }),
        column("col-empty", 3000, { name: "Done" }),
      ],
    );

    expect(isKanbanBoardSnapshot(canonical)).toBe(true);
    expect(isKanbanBoardSnapshot({ tasks: [] })).toBe(false);

    const next = applyKanbanBoardPatch(state, canonical);

    expect(next).toEqual(normalizeKanbanSnapshot(canonical));
    expect(next.taskIdsByColumn["col-empty"]).toEqual(["t9"]);
    expect(next.tasksById.t1).toBeUndefined();
  });
});

describe("isKanbanRemoteEventPending", () => {
  const state = baseState();
  const pending = pendingMap(
    [
      {
        mutationId: "m-task",
        payload: {
          kind: "updateTask",
          sprintId: "sprint-1",
          taskId: "t1",
          title: "Local",
        },
      },
      {
        mutationId: "m-column",
        payload: {
          kind: "deleteColumn",
          sprintId: "sprint-1",
          columnId: "col-a",
        },
      },
    ],
    state,
  );

  it("matches pending task and column entities", () => {
    expect(
      isKanbanRemoteEventPending(pending, {
        kind: "task",
        eventType: "UPDATE",
        task: task("t1", "col-a", 1000, { title: "Remote", version: 99 }),
      }),
    ).toBe(true);
    expect(
      isKanbanRemoteEventPending(pending, {
        kind: "task",
        eventType: "DELETE",
        taskId: "t1",
      }),
    ).toBe(true);
    expect(
      isKanbanRemoteEventPending(pending, {
        kind: "move",
        move: {
          taskId: "t1",
          toColumnId: "col-b",
          beforeTaskId: null,
          afterTaskId: null,
        },
      }),
    ).toBe(true);
    expect(
      isKanbanRemoteEventPending(pending, {
        kind: "column",
        eventType: "DELETE",
        columnId: "col-a",
      }),
    ).toBe(true);
  });

  it("ignores events for other entities and matches pending mutation ids", () => {
    expect(
      isKanbanRemoteEventPending(pending, {
        kind: "task",
        eventType: "UPDATE",
        task: task("t2", "col-a", 2000, { title: "Remote", version: 99 }),
      }),
    ).toBe(false);
    expect(
      isKanbanRemoteEventPending(pending, {
        kind: "move",
        move: {
          taskId: "t2",
          toColumnId: "col-b",
          beforeTaskId: null,
          afterTaskId: null,
        },
      }),
    ).toBe(false);
    expect(
      isKanbanRemoteEventPending(pending, {
        kind: "column",
        eventType: "UPDATE",
        column: column("col-b", 2000, { name: "Remote" }),
      }),
    ).toBe(false);
    expect(
      isKanbanRemoteEventPending(pending, {
        kind: "column",
        eventType: "UPDATE",
        column: column("col-b", 2000, { name: "Remote" }),
        mutationId: "m-column",
      }),
    ).toBe(true);
  });
});

describe("normalizeKanbanSnapshot pagination", () => {
  it("computes totals and cursors when the snapshot does not provide them", () => {
    const state = normalizeKanbanSnapshot(
      snapshot(
        [
          task("a1", "col-a", 1000, { points: 3 }),
          task("a2", "col-a", 2000, { points: 5 }),
          task("b1", "col-b", 1000),
        ],
        [column("col-a", 1000), column("col-b", 2000), column("col-c", 3000)],
      ),
    );

    expect(state.taskTotalsByColumn).toEqual({
      "col-a": { cards: 2, points: 8 },
      "col-b": { cards: 1, points: 0 },
      "col-c": { cards: 0, points: 0 },
    });
    expect(state.nextTaskCursorByColumn).toEqual({
      "col-a": null,
      "col-b": null,
      "col-c": null,
    });
  });

  it("uses provided totals and cursors and falls back only for omitted entries", () => {
    const state = normalizeKanbanSnapshot(
      snapshot(
        [
          task("a1", "col-a", 1000, { points: 3 }),
          task("a2", "col-a", 2000, { points: 5 }),
          task("b1", "col-b", 1000, { points: 5 }),
          task("b2", "col-b", 2000, { points: 5 }),
          task("c1", "col-c", 3000, { points: 2 }),
          task("c2", "col-c", 4000, { points: 4 }),
          task("d1", "col-d", 1000, { points: 1 }),
          task("d2", "col-d", 2000, { points: 1 }),
        ],
        [
          column("col-a", 1000),
          column("col-b", 2000),
          column("col-c", 3000),
          column("col-d", 4000),
        ],
        {
          taskTotalsByColumn: {
            "col-a": { cards: 10, points: 40 },
            "col-b": { cards: 8, points: 10 },
            "col-c": { cards: 5, points: 20 },
          },
          nextTaskCursorByColumn: {
            "col-a": { position: 50, id: "remote-a" },
            "col-b": null,
          },
        },
      ),
    );

    expect(state.taskTotalsByColumn).toEqual({
      "col-a": { cards: 10, points: 40 },
      "col-b": { cards: 8, points: 10 },
      "col-c": { cards: 5, points: 20 },
      "col-d": { cards: 2, points: 2 },
    });
    expect(state.nextTaskCursorByColumn).toEqual({
      "col-a": { position: 50, id: "remote-a" },
      "col-b": null,
      "col-c": { position: 4000, id: "c2" },
      "col-d": null,
    });
  });
});

describe("applyKanbanOptimisticUpdate pagination totals", () => {
  it("adjusts source and destination totals on move while preserving cursors", () => {
    const state = paginatedState();
    const next = applyKanbanOptimisticUpdate(state, {
      kind: "moveTask",
      sprintId: "sprint-1",
      taskId: "p1",
      toColumnId: "col-b",
      beforeTaskId: "p3",
      afterTaskId: null,
    });

    expect(next.taskIdsByColumn["col-a"]).toEqual(["p2"]);
    expect(next.taskIdsByColumn["col-b"]).toEqual(["p3", "p1"]);
    expect(next.taskTotalsByColumn).toEqual({
      "col-a": { cards: 4, points: 17 },
      "col-b": { cards: 3, points: 13 },
      "col-empty": { cards: 3, points: 9 },
    });
    expect(next.nextTaskCursorByColumn).toBe(state.nextTaskCursorByColumn);
    expect(state.taskTotalsByColumn["col-a"]).toEqual({ cards: 5, points: 20 });
  });

  it("keeps totals unchanged for a within-column reorder", () => {
    const state = paginatedState();
    const next = applyKanbanOptimisticUpdate(state, {
      kind: "moveTask",
      sprintId: "sprint-1",
      taskId: "p1",
      toColumnId: "col-a",
      beforeTaskId: "p2",
      afterTaskId: null,
    });

    expect(next.taskIdsByColumn["col-a"]).toEqual(["p2", "p1"]);
    expect(next.taskTotalsByColumn).toBe(state.taskTotalsByColumn);
    expect(next.nextTaskCursorByColumn).toBe(state.nextTaskCursorByColumn);
  });

  it("updates only affected column id arrays on move and keeps unrelated references", () => {
    const state = paginatedState();
    const colA = state.taskIdsByColumn["col-a"];
    const colB = state.taskIdsByColumn["col-b"];
    const colEmpty = state.taskIdsByColumn["col-empty"];
    const next = applyKanbanOptimisticUpdate(state, {
      kind: "moveTask",
      sprintId: "sprint-1",
      taskId: "p1",
      toColumnId: "col-b",
      beforeTaskId: null,
      afterTaskId: "p3",
    });

    expect(next.taskIdsByColumn["col-empty"]).toBe(colEmpty);
    expect(next.taskIdsByColumn["col-a"]).not.toBe(colA);
    expect(next.taskIdsByColumn["col-b"]).not.toBe(colB);
    expect(next.tasksById).not.toBe(state.tasksById);
    expect(state.taskIdsByColumn["col-a"]).toEqual(["p1", "p2"]);
    expect(state.taskIdsByColumn["col-b"]).toEqual(["p3"]);
  });

  it("adds a created card and its points to column totals", () => {
    const state = paginatedState();
    const next = applyKanbanOptimisticUpdate(state, {
      kind: "createTask",
      sprintId: "sprint-1",
      taskId: "p-new",
      columnId: "col-a",
      title: "New",
      points: 4,
    });

    expect(next.taskTotalsByColumn["col-a"]).toEqual({ cards: 6, points: 24 });
    expect(next.taskTotalsByColumn["col-b"]).toEqual({ cards: 2, points: 10 });
    expect(next.nextTaskCursorByColumn).toBe(state.nextTaskCursorByColumn);
    expect(state.taskTotalsByColumn["col-a"]).toEqual({ cards: 5, points: 20 });
  });

  it("counts a created card without points as a card only", () => {
    const state = paginatedState();
    const next = applyKanbanOptimisticUpdate(state, {
      kind: "createTask",
      sprintId: "sprint-1",
      taskId: "p-new",
      columnId: "col-empty",
      title: "No points",
    });

    expect(next.taskTotalsByColumn["col-empty"]).toEqual({
      cards: 4,
      points: 9,
    });
  });

  it("removes deleted cards and their points from totals", () => {
    const state = paginatedState();
    const next = applyKanbanOptimisticUpdate(state, {
      kind: "deleteTask",
      sprintId: "sprint-1",
      taskId: "p2",
    });

    expect(next.taskTotalsByColumn["col-a"]).toEqual({ cards: 4, points: 15 });
    expect(next.taskTotalsByColumn["col-b"]).toEqual({ cards: 2, points: 10 });
    expect(next.nextTaskCursorByColumn).toBe(state.nextTaskCursorByColumn);
    expect(state.taskTotalsByColumn["col-a"]).toEqual({ cards: 5, points: 20 });
  });

  it("adjusts points totals for updated tasks", () => {
    const state = paginatedState();
    const next = applyKanbanOptimisticUpdate(state, {
      kind: "updateTask",
      sprintId: "sprint-1",
      taskId: "p1",
      points: 8,
    });

    expect(next.taskTotalsByColumn["col-a"]).toEqual({ cards: 5, points: 25 });
    expect(next.taskTotalsByColumn["col-b"]).toEqual({ cards: 2, points: 10 });
    expect(next.nextTaskCursorByColumn).toBe(state.nextTaskCursorByColumn);
  });
});

describe("column optimistic updates pagination totals", () => {
  it("initializes totals and cursor for a created column", () => {
    const state = paginatedState();
    const next = applyKanbanOptimisticUpdate(state, {
      kind: "createColumn",
      sprintId: "sprint-1",
      columnId: "col-new",
      name: "New",
    });

    expect(next.taskTotalsByColumn).toEqual({
      "col-a": { cards: 5, points: 20 },
      "col-b": { cards: 2, points: 10 },
      "col-empty": { cards: 3, points: 9 },
      "col-new": { cards: 0, points: 0 },
    });
    expect(next.nextTaskCursorByColumn).toEqual({
      "col-a": { position: 2000, id: "p2" },
      "col-b": { position: 1000, id: "p3" },
      "col-empty": { position: 5000, id: "unloaded" },
      "col-new": null,
    });
  });

  it("removes totals and cursor for a deleted column", () => {
    const state = paginatedState();
    const next = applyKanbanOptimisticUpdate(state, {
      kind: "deleteColumn",
      sprintId: "sprint-1",
      columnId: "col-a",
    });

    expect(next.taskTotalsByColumn).toEqual({
      "col-b": { cards: 2, points: 10 },
      "col-empty": { cards: 3, points: 9 },
    });
    expect(next.nextTaskCursorByColumn).toEqual({
      "col-b": { position: 1000, id: "p3" },
      "col-empty": { position: 5000, id: "unloaded" },
    });
  });
});

describe("applyKanbanBoardPatch pagination", () => {
  it("ignores unknown tasks unless allowNewTasks is set", () => {
    const state = paginatedState();
    const ignored = applyKanbanBoardPatch(state, {
      tasks: [
        task("p1", "col-a", 1000, { points: 8 }),
        task("ghost", "col-b", 1500, { points: 100 }),
      ],
    });

    expect(ignored.tasksById.ghost).toBeUndefined();
    expect(ignored.taskIdsByColumn["col-b"]).toEqual(["p3"]);
    expect(ignored.taskTotalsByColumn["col-a"]).toEqual({
      cards: 5,
      points: 25,
    });
    expect(ignored.taskTotalsByColumn["col-b"]).toEqual({
      cards: 2,
      points: 10,
    });
    expect(ignored.nextTaskCursorByColumn).toBe(state.nextTaskCursorByColumn);

    const allowed = applyKanbanBoardPatch(state, {
      allowNewTasks: true,
      tasks: [task("ghost", "col-b", 1500, { points: 6 })],
    });

    expect(allowed.tasksById.ghost).toBeDefined();
    expect(allowed.taskIdsByColumn["col-b"]).toEqual(["p3", "ghost"]);
    expect(allowed.taskTotalsByColumn["col-b"]).toEqual({
      cards: 3,
      points: 16,
    });
    expect(allowed.taskTotalsByColumn["col-a"]).toEqual({
      cards: 5,
      points: 20,
    });
  });

  it("adjusts totals for removed tasks and deletes removed column entries", () => {
    const state = paginatedState();
    const next = applyKanbanBoardPatch(state, {
      removedTaskIds: ["p2"],
      removedColumnIds: ["col-b"],
    });

    expect(next.taskIdsByColumn).toEqual({
      "col-a": ["p1"],
      "col-empty": [],
    });
    expect(next.taskTotalsByColumn).toEqual({
      "col-a": { cards: 4, points: 15 },
      "col-empty": { cards: 3, points: 9 },
    });
    expect(next.nextTaskCursorByColumn).toEqual({
      "col-a": { position: 2000, id: "p2" },
      "col-empty": { position: 5000, id: "unloaded" },
    });
  });

  it("initializes totals and cursor for added columns without overwriting existing entries", () => {
    const state = paginatedState();
    const next = applyKanbanBoardPatch(state, {
      columns: [column("col-new", 4000, { name: "New" })],
    });

    expect(next.taskTotalsByColumn).toEqual({
      "col-a": { cards: 5, points: 20 },
      "col-b": { cards: 2, points: 10 },
      "col-empty": { cards: 3, points: 9 },
      "col-new": { cards: 0, points: 0 },
    });
    expect(next.nextTaskCursorByColumn).toEqual({
      "col-a": { position: 2000, id: "p2" },
      "col-b": { position: 1000, id: "p3" },
      "col-empty": { position: 5000, id: "unloaded" },
      "col-new": null,
    });
    expect(next.taskIdsByColumn["col-new"]).toEqual([]);
  });
});

describe("appendKanbanColumnPage", () => {
  it("merges page tasks without duplicates and sets absolute totals and cursor", () => {
    const state = paginatedState();
    const colBIds = state.taskIdsByColumn["col-b"];
    const colBTotal = state.taskTotalsByColumn["col-b"];
    const emptyIds = state.taskIdsByColumn["col-empty"];
    const nextCursor = { position: 4000, id: "p4" };
    const next = appendKanbanColumnPage(state, "col-a", {
      tasks: [
        task("p1", "col-a", 1000, { points: 3 }),
        task("p1", "col-a", 1000, { points: 3, title: "Alpha duplicate" }),
        task("p2", "col-a", 2000, { points: 5 }),
        task("p4", "col-a", 3000, { points: 9 }),
      ],
      nextCursor,
      totals: { cards: 6, points: 30 },
    });

    expect(next.taskIdsByColumn["col-a"]).toEqual(["p1", "p2", "p4"]);
    expect(next.tasksById.p1?.title).toBe("Alpha duplicate");
    expect(next.taskTotalsByColumn["col-a"]).toEqual({ cards: 6, points: 30 });
    expect(next.nextTaskCursorByColumn["col-a"]).toEqual(nextCursor);
    expect(next.taskTotalsByColumn["col-b"]).toBe(colBTotal);
    expect(next.taskIdsByColumn["col-b"]).toBe(colBIds);
    expect(next.taskIdsByColumn["col-empty"]).toBe(emptyIds);
    expect(state.taskTotalsByColumn["col-a"]).toEqual({ cards: 5, points: 20 });
    expect(state.nextTaskCursorByColumn["col-a"]).toEqual({
      position: 2000,
      id: "p2",
    });
  });

  it("rebuilds the column from loaded and page tasks sorted by position then id", () => {
    const state = paginatedState();
    const next = appendKanbanColumnPage(state, "col-b", {
      tasks: [task("p5", "col-b", 2000), task("p4", "col-b", 500)],
      nextCursor: null,
      totals: { cards: 8, points: 21 },
    });

    expect(next.taskIdsByColumn["col-b"]).toEqual(["p4", "p3", "p5"]);
    expect(next.taskTotalsByColumn["col-b"]).toEqual({ cards: 8, points: 21 });
    expect(next.nextTaskCursorByColumn["col-b"]).toBeNull();
    expect(next.taskIdsByColumn["col-a"]).toBe(state.taskIdsByColumn["col-a"]);
  });

  it("ignores pages for missing columns", () => {
    const state = paginatedState();

    expect(
      appendKanbanColumnPage(state, "missing", {
        tasks: [],
        nextCursor: null,
        totals: { cards: 0, points: 0 },
      }),
    ).toBe(state);
  });
});

describe("reconcileKanbanRemoteEvent pagination", () => {
  it("ignores UPDATE events for tasks that are not loaded", () => {
    const state = paginatedState();

    expect(
      reconcileKanbanRemoteEvent(
        state,
        {
          kind: "task",
          eventType: "UPDATE",
          task: task("ghost", "col-a", 9000, { points: 100, version: 5 }),
        },
        PENDING,
      ),
    ).toBeNull();
    expect(state.tasksById.ghost).toBeUndefined();
    expect(state.taskTotalsByColumn["col-a"]).toEqual({ cards: 5, points: 20 });
  });

  it("adds inserted tasks and adjusts totals", () => {
    const state = paginatedState();
    const next = reconcileKanbanRemoteEvent(
      state,
      {
        kind: "task",
        eventType: "INSERT",
        task: task("p4", "col-b", 2000, { points: 6, version: 1 }),
      },
      PENDING,
    );

    expect(next?.taskIdsByColumn["col-b"]).toEqual(["p3", "p4"]);
    expect(next?.taskTotalsByColumn["col-b"]).toEqual({ cards: 3, points: 16 });
    expect(next?.nextTaskCursorByColumn).toBe(state.nextTaskCursorByColumn);
  });

  it("applies loaded task updates and deletes with totals", () => {
    const state = paginatedState();
    const updated = reconcileKanbanRemoteEvent(
      state,
      {
        kind: "task",
        eventType: "UPDATE",
        task: task("p2", "col-a", 2000, {
          points: 9,
          version: 2,
          updatedAt: "2026-01-05T00:00:00.000Z",
        }),
      },
      PENDING,
    );

    expect(updated?.taskTotalsByColumn["col-a"]).toEqual({
      cards: 5,
      points: 24,
    });
    expect(updated?.taskIdsByColumn["col-a"]).toEqual(["p1", "p2"]);

    const deleted = reconcileKanbanRemoteEvent(
      state,
      { kind: "task", eventType: "DELETE", taskId: "p3" },
      PENDING,
    );

    expect(deleted?.taskTotalsByColumn["col-b"]).toEqual({
      cards: 1,
      points: 3,
    });
    expect(deleted?.taskIdsByColumn["col-b"]).toEqual([]);
  });

  it("removes totals and cursor when a column is deleted", () => {
    const state = paginatedState();
    const next = reconcileKanbanRemoteEvent(
      state,
      { kind: "column", eventType: "DELETE", columnId: "col-a" },
      PENDING,
    );

    expect(next?.taskTotalsByColumn).toEqual({
      "col-b": { cards: 2, points: 10 },
      "col-empty": { cards: 3, points: 9 },
    });
    expect(next?.nextTaskCursorByColumn).toEqual({
      "col-b": { position: 1000, id: "p3" },
      "col-empty": { position: 5000, id: "unloaded" },
    });
  });

  it("initializes totals and cursor for inserted columns", () => {
    const state = paginatedState();
    const next = reconcileKanbanRemoteEvent(
      state,
      {
        kind: "column",
        eventType: "INSERT",
        column: column("col-new", 4000, {
          name: "New",
          updatedAt: "2026-01-01T00:00:00.000Z",
        }),
      },
      PENDING,
    );

    expect(next?.taskTotalsByColumn["col-new"]).toEqual({
      cards: 0,
      points: 0,
    });
    expect(next?.nextTaskCursorByColumn["col-new"]).toBeNull();
    expect(next?.taskTotalsByColumn["col-a"]).toEqual({
      cards: 5,
      points: 20,
    });
  });

  it("adjusts totals for move broadcasts", () => {
    const state = paginatedState();
    const next = reconcileKanbanRemoteEvent(
      state,
      {
        kind: "move",
        move: {
          taskId: "p1",
          toColumnId: "col-b",
          beforeTaskId: null,
          afterTaskId: "p3",
        },
      },
      PENDING,
    );

    expect(next?.taskTotalsByColumn["col-a"]).toEqual({
      cards: 4,
      points: 17,
    });
    expect(next?.taskTotalsByColumn["col-b"]).toEqual({
      cards: 3,
      points: 13,
    });
    expect(next?.nextTaskCursorByColumn).toBe(state.nextTaskCursorByColumn);
  });
});
