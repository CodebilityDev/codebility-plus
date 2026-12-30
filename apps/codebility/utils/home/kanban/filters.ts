import type { KanbanTaskFilters } from "@/types/home/kanban/kanban";

export const UNASSIGNED_ASSIGNEE_FILTER = "unassigned";

export const EMPTY_KANBAN_TASK_FILTERS: KanbanTaskFilters = {
  search: "",
  assigneeId: null,
  priority: null,
  difficulty: null,
  type: null,
  skillCategoryId: null,
};

export function countActiveKanbanTaskFilters(filters: KanbanTaskFilters) {
  let count = filters.search.trim().length > 0 ? 1 : 0;

  if (filters.assigneeId) count += 1;
  if (filters.priority) count += 1;
  if (filters.difficulty) count += 1;
  if (filters.type) count += 1;
  if (filters.skillCategoryId) count += 1;

  return count;
}

export function hasActiveKanbanTaskFilters(filters: KanbanTaskFilters) {
  return countActiveKanbanTaskFilters(filters) > 0;
}

export function getKanbanTaskFilterKey(filters: KanbanTaskFilters) {
  return JSON.stringify([
    filters.search.trim(),
    filters.assigneeId ?? "",
    filters.priority ?? "",
    filters.difficulty ?? "",
    filters.type ?? "",
    filters.skillCategoryId ?? "",
  ]);
}

export function escapeKanbanSearchTerm(value: string) {
  return value.replace(/[\\%_]/g, "\\$&");
}
