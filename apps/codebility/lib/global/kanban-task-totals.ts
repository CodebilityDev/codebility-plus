import type { Database } from "@/types/global/supabase";
import type { SupabaseClient } from "@supabase/supabase-js";

export type KanbanClient = SupabaseClient<Database>;

export interface TaskTotals {
  cards: number;
  points: number;
}

const TASKS_PAGE_SIZE = 1000;
const COLUMN_CHUNK_SIZE = 50;

export async function loadTaskTotalsByColumn(
  supabase: KanbanClient,
  columnIds: string[],
): Promise<Map<string, TaskTotals>> {
  const totals = new Map<string, TaskTotals>();

  for (let index = 0; index < columnIds.length; index += COLUMN_CHUNK_SIZE) {
    const chunk = columnIds.slice(index, index + COLUMN_CHUNK_SIZE);

    for (let from = 0; ; ) {
      const { data: tasks, error: tasksError } = await supabase
        .from("tasks")
        .select("id, kanban_column_id, points")
        .in("kanban_column_id", chunk)
        .eq("is_archive", false)
        .order("id")
        .range(from, from + TASKS_PAGE_SIZE - 1);

      if (tasksError) throw tasksError;
      if (tasks.length === 0) break;

      for (const task of tasks) {
        if (!task.kanban_column_id) continue;
        const current = totals.get(task.kanban_column_id) ?? {
          cards: 0,
          points: 0,
        };
        current.cards += 1;
        current.points += task.points ?? 0;
        totals.set(task.kanban_column_id, current);
      }

      from += tasks.length;
    }
  }

  return totals;
}
