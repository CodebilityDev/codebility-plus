import { describe, expect, it } from "vitest";

import type { KanbanTask } from "@/types/home/kanban/kanban";
import {
  ALL_TASK_PRIORITIES,
  filterKanbanTaskIds,
  isKanbanTaskFilterActive,
  matchesKanbanTaskFilter,
} from "@/utils/home/kanban/mobile-filters";

function task(overrides: Partial<KanbanTask> = {}): KanbanTask {
  return {
    id: "task-1",
    title: "Fluid Image",
    description: null,
    columnId: "column-1",
    position: 1000,
    priority: "high",
    codevId: null,
    dueDate: null,
    updatedAt: null,
    version: 1,
    difficulty: "medium",
    points: 20,
    type: "FEATURE",
    skillCategoryId: null,
    deadline: null,
    sidekickIds: [],
    prLink: null,
    taskVariant: "regular",
    labels: [],
    ticketCode: "CBP-100",
    assignee: null,
    ...overrides,
  };
}

describe("matchesKanbanTaskFilter", () => {
  it("matches title and ticket code without case sensitivity", () => {
    expect(matchesKanbanTaskFilter(task(), "fluid", ALL_TASK_PRIORITIES)).toBe(true);
    expect(matchesKanbanTaskFilter(task(), "cbp-100", ALL_TASK_PRIORITIES)).toBe(true);
    expect(matchesKanbanTaskFilter(task(), "missing", ALL_TASK_PRIORITIES)).toBe(false);
    expect(matchesKanbanTaskFilter(undefined, "", ALL_TASK_PRIORITIES)).toBe(false);
  });

  it("filters by priority and combines both filters", () => {
    expect(matchesKanbanTaskFilter(task(), "", "high")).toBe(true);
    expect(matchesKanbanTaskFilter(task(), "", "low")).toBe(false);
    expect(matchesKanbanTaskFilter(task(), "fluid", "high")).toBe(true);
    expect(matchesKanbanTaskFilter(task(), "fluid", "low")).toBe(false);
    expect(matchesKanbanTaskFilter(task({ priority: null }), "", "high")).toBe(false);
  });
});

describe("filterKanbanTaskIds", () => {
  it("keeps original order and drops hidden tasks", () => {
    const tasksById = {
      "task-1": task(),
      "task-2": task({ id: "task-2", title: "Careers Page", priority: "low", ticketCode: "CBP-101" }),
      "task-3": task({ id: "task-3", title: "Fluid Image QA", priority: "low", ticketCode: "CBP-102" }),
    };

    expect(
      filterKanbanTaskIds(["task-1", "task-2", "task-3"], tasksById, "fluid", "low"),
    ).toEqual(["task-3"]);
    expect(
      filterKanbanTaskIds(["task-1", "task-2", "task-3"], tasksById, "", ALL_TASK_PRIORITIES),
    ).toEqual(["task-1", "task-2", "task-3"]);
  });
});

describe("isKanbanTaskFilterActive", () => {
  it("ignores whitespace-only search and treats priority filter as active", () => {
    expect(isKanbanTaskFilterActive("   ", ALL_TASK_PRIORITIES)).toBe(false);
    expect(isKanbanTaskFilterActive("x", ALL_TASK_PRIORITIES)).toBe(true);
    expect(isKanbanTaskFilterActive("", "urgent")).toBe(true);
  });
});
