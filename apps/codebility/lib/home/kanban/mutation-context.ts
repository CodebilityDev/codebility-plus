import type { OptimisticActionResult } from "@/types/global/optimistic-sync";
import type { Database } from "@/types/global/supabase";
import type { KanbanBoardSnapshot } from "@/types/home/kanban/kanban";
import type { KanbanBoardPatch } from "@/types/home/kanban/optimistic";
import type { SupabaseClient } from "@supabase/supabase-js";
import { revalidateTag } from "next/cache";
import { after } from "next/server";
import { CACHE_TAGS, kanbanBoardTag } from "@/lib/global/cache-tags";
import { loadBoardSnapshot } from "@/lib/home/kanban/kanban-cached";
import { createClientServerComponent } from "@/lib/global/supabase-server";
import type { Json } from "@/types/global/supabase";

export type KanbanClient = SupabaseClient<Database>;

export type KanbanActionResult = OptimisticActionResult<
  KanbanBoardPatch | KanbanBoardSnapshot,
  KanbanBoardSnapshot
>;

export interface SprintBoardContext {
  boardId: string;
  projectId: string;
}

export async function resolveSprintBoard(
  supabase: KanbanClient,
  sprintId: string,
): Promise<SprintBoardContext | null> {
  const { data: sprint, error: sprintError } = await supabase
    .from("kanban_sprints")
    .select("id, board_id, project_id")
    .eq("id", sprintId)
    .maybeSingle();

  if (sprintError) throw sprintError;
  if (!sprint?.board_id) return null;

  let projectId = sprint.project_id;

  if (!projectId) {
    const { data: board, error: boardError } = await supabase
      .from("kanban_boards")
      .select("project_id")
      .eq("id", sprint.board_id)
      .maybeSingle();

    if (boardError) throw boardError;
    projectId = board?.project_id ?? null;
  }

  if (!projectId) return null;

  return { boardId: sprint.board_id, projectId };
}

export async function currentStateResult(
  supabase: KanbanClient,
  sprintId: string,
): Promise<KanbanActionResult> {
  const snapshot = await loadBoardSnapshot(supabase, sprintId);

  return snapshot
    ? { ok: true, data: snapshot }
    : { ok: false, error: "Board not found." };
}

export async function conflictResult(
  supabase: KanbanClient,
  sprintId: string,
): Promise<KanbanActionResult> {
  const snapshot = await loadBoardSnapshot(supabase, sprintId);

  return snapshot
    ? { ok: false, conflictData: snapshot }
    : { ok: false, error: "Board not found." };
}

export async function failureResult(
  supabase: KanbanClient,
  sprintId: string,
  error: string,
): Promise<KanbanActionResult> {
  const snapshot = await loadBoardSnapshot(supabase, sprintId);

  return snapshot
    ? { ok: false, error, conflictData: snapshot }
    : { ok: false, error };
}

export function completeMutation(
  projectId: string,
  data: KanbanBoardPatch,
): KanbanActionResult {
  revalidateTag(kanbanBoardTag(projectId), "max");
  revalidateTag(CACHE_TAGS.kanbanProjects, "max");

  return { ok: true, data };
}

export function scheduleTaskActivity(input: {
  taskId: string;
  projectId: string;
  actorId: string;
  type: string;
  oldValue?: Record<string, unknown>;
  newValue?: Record<string, unknown>;
}): void {
  after(async () => {
    const supabase = await createClientServerComponent();
    const { error } = await supabase.from("task_activity").insert({
      task_id: input.taskId,
      project_id: input.projectId,
      actor_id: input.actorId,
      type: input.type,
      old_value: (input.oldValue ?? null) as Json,
      new_value: (input.newValue ?? null) as Json,
    });

    if (error) throw error;
  });
}
