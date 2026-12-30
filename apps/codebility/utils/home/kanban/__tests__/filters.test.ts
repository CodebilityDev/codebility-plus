import { describe, expect, it } from "vitest";

import {
  countActiveKanbanTaskFilters,
  EMPTY_KANBAN_TASK_FILTERS,
  escapeKanbanSearchTerm,
  getKanbanTaskFilterKey,
  hasActiveKanbanTaskFilters,
} from "@/utils/home/kanban/filters";

describe("Kanban task filters", () => {
  it("counts and detects active filters, ignoring blank search", () => {
    expect(countActiveKanbanTaskFilters(EMPTY_KANBAN_TASK_FILTERS)).toBe(0);
    expect(hasActiveKanbanTaskFilters({ ...EMPTY_KANBAN_TASK_FILTERS, search: "   " })).toBe(false);
    expect(
      countActiveKanbanTaskFilters({
        ...EMPTY_KANBAN_TASK_FILTERS,
        search: " portal ",
        assigneeId: "user-1",
        priority: "high",
        difficulty: "medium",
        type: "BUG",
        skillCategoryId: "skill-1",
      }),
    ).toBe(6);
  });

  it("builds stable keys independent of search whitespace", () => {
    expect(
      getKanbanTaskFilterKey({ ...EMPTY_KANBAN_TASK_FILTERS, search: "  image  " }),
    ).toBe(getKanbanTaskFilterKey({ ...EMPTY_KANBAN_TASK_FILTERS, search: "image" }));
    expect(
      getKanbanTaskFilterKey({ ...EMPTY_KANBAN_TASK_FILTERS, priority: "high" }),
    ).not.toBe(getKanbanTaskFilterKey(EMPTY_KANBAN_TASK_FILTERS));
  });

  it("escapes search wildcards for ilike queries", () => {
    expect(escapeKanbanSearchTerm("100%_done\\now")).toBe("100\\%\\_done\\\\now");
  });
});
