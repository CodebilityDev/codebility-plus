/* eslint-disable codebility/route-scope */
import { describe, expect, it } from "vitest";

import {
  DEFAULT_TASK_CARD_COLOR,
  getTaskCardColorBackground,
  getTaskCardColorLabel,
  normalizeTaskCardColor,
  TASK_CARD_COLOR_IDS,
  TASK_CARD_COLORS,
} from "@/constants/home/kanban/card-colors";
import type { KanbanBoardSnapshot, KanbanTask } from "@/types/home/kanban/kanban";
import {
  applyKanbanOptimisticUpdate,
  normalizeKanbanSnapshot,
} from "@/utils/home/kanban/optimistic";
import { toKanbanTask } from "@/utils/home/kanban/task";

function task(overrides: Partial<KanbanTask> = {}): KanbanTask {
  return {
    id: "t1",
    title: "Task one",
    description: null,
    columnId: "c1",
    position: 1000,
    priority: null,
    codevId: null,
    dueDate: null,
    updatedAt: null,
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

function baseState() {
  const snapshot: KanbanBoardSnapshot = {
    boardId: "b1",
    boardName: "Board",
    projectId: "p1",
    projectName: "Project",
    sprintId: "s1",
    sprintName: "Sprint",
    columns: [{ id: "c1", name: "Todo", position: 1000, updatedAt: null }],
    tasks: [task()],
  };

  return normalizeKanbanSnapshot(snapshot);
}

const taskRow = {
  id: "t1",
  title: "Task one",
  description: null,
  kanban_column_id: "c1",
  position: 1000,
  priority: null,
  codev_id: null,
  due_date: null,
  updated_at: null,
  version: 1,
  difficulty: null,
  points: null,
  type: null,
  skill_category_id: null,
  deadline: null,
  sidekick_ids: [],
  is_archive: false,
  pr_link: null,
  task_variant: "regular",
  labels: [],
  card_color: "blue",
} as Parameters<typeof toKanbanTask>[0];

describe("task card colors", () => {
  it("normalizes unknown values to the plain default", () => {
    expect(DEFAULT_TASK_CARD_COLOR).toBe("default");
    expect(normalizeTaskCardColor("blue")).toBe("blue");
    expect(normalizeTaskCardColor("violet")).toBe("violet");
    expect(normalizeTaskCardColor(undefined)).toBe("default");
    expect(normalizeTaskCardColor("neon")).toBe("default");
    expect(normalizeTaskCardColor(null)).toBe("default");
  });

  it("offers the default, blue, and additional selectable presets", () => {
    expect(TASK_CARD_COLOR_IDS).toEqual([
      "default",
      "blue",
      "violet",
      "teal",
      "amber",
      "rose",
    ]);
    expect(TASK_CARD_COLORS.map((option) => option.id)).toEqual([...TASK_CARD_COLOR_IDS]);
    expect(getTaskCardColorLabel("blue")).toBe("Blue");
    expect(getTaskCardColorBackground("default")).toBe("var(--cb-board-card-default)");
    expect(getTaskCardColorBackground("blue")).toBe("var(--cb-board-card-blue)");
  });

  it("maps card_color from task rows and falls back for legacy rows", () => {
    expect(toKanbanTask(taskRow)?.cardColor).toBe("blue");
    expect(toKanbanTask({ ...taskRow, card_color: "rose" })?.cardColor).toBe("rose");
    expect(toKanbanTask({ ...taskRow, card_color: "unknown" })?.cardColor).toBe("default");
  });

  it("updates cardColor optimistically and treats the same value as a no-op", () => {
    const state = baseState();
    const next = applyKanbanOptimisticUpdate(state, {
      kind: "updateTask",
      sprintId: "s1",
      taskId: "t1",
      cardColor: "blue",
    });

    expect(next.tasksById.t1?.cardColor).toBe("blue");
    expect(state.tasksById.t1?.cardColor).toBe("default");
    expect(
      applyKanbanOptimisticUpdate(next, {
        kind: "updateTask",
        sprintId: "s1",
        taskId: "t1",
        cardColor: "blue",
      }),
    ).toBe(next);
  });

  it("defaults new optimistic tasks to the plain color and accepts a selected preset", () => {
    const state = baseState();
    const created = applyKanbanOptimisticUpdate(state, {
      kind: "createTask",
      sprintId: "s1",
      taskId: "t2",
      columnId: "c1",
      title: "New task",
    });
    expect(created.tasksById.t2?.cardColor).toBe("default");

    const blueCreated = applyKanbanOptimisticUpdate(state, {
      kind: "createTask",
      sprintId: "s1",
      taskId: "t3",
      columnId: "c1",
      title: "Blue task",
      cardColor: "blue",
    });
    expect(blueCreated.tasksById.t3?.cardColor).toBe("blue");
  });
});
