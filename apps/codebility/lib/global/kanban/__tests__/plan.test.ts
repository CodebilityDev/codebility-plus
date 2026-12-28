import { describe, expect, it } from "vitest";
import {
  KanbanCommandError,
  planTaskMoves,
} from "@/lib/global/kanban/plan";
import type {
  PlannedTaskLocation,
  TaskMoveIntent,
} from "@/lib/global/kanban/plan";

function task(
  id: string,
  columnId: string,
  position: number,
): PlannedTaskLocation {
  return { id, columnId, position };
}

function move(
  taskId: string,
  toColumnId: string,
  anchors: Partial<Pick<TaskMoveIntent, "beforeTaskId" | "afterTaskId">> = {},
): TaskMoveIntent {
  return {
    taskId,
    toColumnId,
    beforeTaskId: anchors.beforeTaskId ?? null,
    afterTaskId: anchors.afterTaskId ?? null,
  };
}

function byId(
  changes: ReturnType<typeof planTaskMoves>,
): Record<string, { columnId: string; position: number }> {
  return Object.fromEntries(
    changes.map((change) => [
      change.id,
      { columnId: change.columnId, position: change.position },
    ]),
  );
}

describe("planTaskMoves", () => {
  it("inserts between neighbours using the midpoint", () => {
    const changes = planTaskMoves({
      columnIds: ["c1"],
      tasks: [task("A", "c1", 1000), task("B", "c1", 2000), task("C", "c1", 3000)],
      moves: [move("C", "c1", { beforeTaskId: "A" })],
    });

    expect(changes).toEqual([{ id: "C", columnId: "c1", position: 1500 }]);
  });

  it("inserts at the start using the task after the insertion point", () => {
    const changes = planTaskMoves({
      columnIds: ["c1", "c2"],
      tasks: [task("A", "c1", 1000), task("B", "c2", 1000), task("C", "c2", 2000)],
      moves: [move("A", "c2", { afterTaskId: "B" })],
    });

    expect(changes).toEqual([{ id: "A", columnId: "c2", position: 0 }]);
  });

  it("appends to the end when only beforeTaskId is known", () => {
    const changes = planTaskMoves({
      columnIds: ["c1", "c2"],
      tasks: [task("A", "c1", 1000), task("B", "c2", 1000), task("C", "c2", 2000)],
      moves: [move("A", "c2", { beforeTaskId: "C" })],
    });

    expect(changes).toEqual([{ id: "A", columnId: "c2", position: 3000 }]);
  });

  it("uses the 1000 gap for an empty destination column", () => {
    const changes = planTaskMoves({
      columnIds: ["c1", "c2"],
      tasks: [task("A", "c1", 1000)],
      moves: [move("A", "c2")],
    });

    expect(changes).toEqual([{ id: "A", columnId: "c2", position: 1000 }]);
  });

  it("renumbers the destination column when neighbours collide", () => {
    const changes = planTaskMoves({
      columnIds: ["c1", "c2"],
      tasks: [task("A", "c1", 1000), task("B", "c2", 1000), task("C", "c2", 1000)],
      moves: [move("A", "c2", { afterTaskId: "C" })],
    });

    expect(changes).toEqual([
      { id: "B", columnId: "c2", position: 1000 },
      { id: "A", columnId: "c2", position: 2000 },
      { id: "C", columnId: "c2", position: 3000 },
    ]);
  });

  it("applies multiple moves sequentially", () => {
    const changes = planTaskMoves({
      columnIds: ["c1", "c2"],
      tasks: [task("A", "c1", 1000), task("B", "c1", 2000), task("C", "c2", 1000)],
      moves: [
        move("B", "c2", { afterTaskId: "C" }),
        move("A", "c2"),
      ],
    });

    expect(changes).toEqual([
      { id: "B", columnId: "c2", position: 0 },
      { id: "A", columnId: "c2", position: 2000 },
    ]);
  });

  it("reorders within a column without touching unchanged tasks", () => {
    const changes = planTaskMoves({
      columnIds: ["c1"],
      tasks: [task("A", "c1", 1000), task("B", "c1", 2000)],
      moves: [move("B", "c1", { afterTaskId: "A" })],
    });

    expect(byId(changes)).toEqual({
      B: { columnId: "c1", position: 0 },
    });
  });

  it("treats unknown anchors as positional hints and appends", () => {
    const changes = planTaskMoves({
      columnIds: ["c1", "c2"],
      tasks: [task("A", "c1", 1000), task("C", "c2", 1000)],
      moves: [
        move("A", "c2", {
          beforeTaskId: "missing-before",
          afterTaskId: "missing-after",
        }),
      ],
    });

    expect(changes).toEqual([{ id: "A", columnId: "c2", position: 2000 }]);
  });

  it("rejects a missing task", () => {
    expect(() =>
      planTaskMoves({
        columnIds: ["c1"],
        tasks: [task("A", "c1", 1000)],
        moves: [move("missing", "c1")],
      }),
    ).toThrowError(KanbanCommandError);
  });

  it("rejects a destination column outside the board", () => {
    expect(() =>
      planTaskMoves({
        columnIds: ["c1"],
        tasks: [task("A", "c1", 1000)],
        moves: [move("A", "other-board-column")],
      }),
    ).toThrowError(/other-board-column/);
  });
});
