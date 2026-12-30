import type { KanbanTask } from "@/types/home/kanban/kanban";

export const ALL_TASK_PRIORITIES = "all";

export function matchesKanbanTaskFilter(
  task: KanbanTask | undefined,
  query: string,
  priority: string,
): boolean {
  if (!task) return false;

  if (
    priority !== ALL_TASK_PRIORITIES &&
    (task.priority ?? "").toLowerCase() !== priority
  ) {
    return false;
  }

  const term = query.trim().toLowerCase();
  if (!term) return true;

  return (
    task.title.toLowerCase().includes(term) ||
    (task.ticketCode ?? "").toLowerCase().includes(term)
  );
}

export function filterKanbanTaskIds(
  taskIds: readonly string[],
  tasksById: Record<string, KanbanTask>,
  query: string,
  priority: string,
): string[] {
  return taskIds.filter((taskId) =>
    matchesKanbanTaskFilter(tasksById[taskId], query, priority),
  );
}

export function isKanbanTaskFilterActive(query: string, priority: string) {
  return query.trim().length > 0 || priority !== ALL_TASK_PRIORITIES;
}
