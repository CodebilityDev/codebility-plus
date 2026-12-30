import type { Database } from "@/types/global/supabase";
import type { KanbanTask } from "@/types/home/kanban/kanban";
import { normalizeTaskCardColor } from "@/constants/home/kanban/card-colors";

type KanbanTaskRow = Pick<
  Database["public"]["Tables"]["tasks"]["Row"],
  | "id"
  | "is_archive"
  | "title"
  | "description"
  | "kanban_column_id"
  | "position"
  | "priority"
  | "codev_id"
  | "due_date"
  | "updated_at"
  | "version"
  | "difficulty"
  | "points"
  | "type"
  | "skill_category_id"
  | "deadline"
  | "sidekick_ids"
  | "pr_link"
  | "task_variant"
  | "card_color"
> & {
  labels: string[] | null;
};

export function toKanbanTask(row: KanbanTaskRow): KanbanTask | null {
  if (!row.kanban_column_id || row.is_archive) return null;

  return {
    id: row.id,
    title: row.title,
    description: row.description,
    columnId: row.kanban_column_id,
    position: row.position,
    priority: row.priority,
    codevId: row.codev_id,
    dueDate: row.due_date,
    updatedAt: row.updated_at,
    version: row.version,
    difficulty: row.difficulty,
    points: row.points,
    type: row.type,
    skillCategoryId: row.skill_category_id,
    deadline: row.deadline,
    sidekickIds: row.sidekick_ids ?? [],
    prLink: row.pr_link,
    taskVariant: row.task_variant === "developer" ? "developer" : "regular",
    cardColor: normalizeTaskCardColor(row.card_color),
    labels: row.labels ?? [],
    ticketCode: null,
    assignee: null,
  };
}
