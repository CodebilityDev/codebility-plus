import type { OptimisticActionResult } from "@/types/global/optimistic-sync";
import type { Database } from "@/types/global/supabase";
import type { KanbanBoardSnapshot } from "@/types/home/kanban/kanban";
import type { SupabaseClient } from "@supabase/supabase-js";
import { updateTag } from "next/cache";
import { CACHE_TAGS, kanbanBoardTag } from "@/lib/global/cache-tags";
import { loadBoardSnapshot } from "@/lib/home/kanban/kanban-cached";

export type KanbanClient = SupabaseClient<Database>;

export type KanbanActionResult = OptimisticActionResult<
  KanbanBoardSnapshot,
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

  const { data: board, error: boardError } = await supabase
    .from("kanban_boards")
    .select("id, project_id")
    .eq("id", sprint.board_id)
    .maybeSingle();

  if (boardError) throw boardError;
  if (!board) return null;

  const projectId = sprint.project_id ?? board.project_id;
  if (!projectId) return null;

  return { boardId: board.id, projectId };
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

export async function completeMutation(
  supabase: KanbanClient,
  sprintId: string,
  projectId: string,
): Promise<KanbanActionResult> {
  updateTag(kanbanBoardTag(projectId));
  updateTag(CACHE_TAGS.kanbanProjects);

  return currentStateResult(supabase, sprintId);
}
