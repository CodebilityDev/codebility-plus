"use server";

import type { OptimisticActionInput, OptimisticActionResult } from "@/types/global/optimistic-sync";
import type { KanbanBoardSnapshot } from "@/types/home/kanban/kanban";
import type {
  CreateColumnPayload,
  DeleteColumnPayload,
  UpdateColumnPayload,
} from "@/types/home/kanban/optimistic";
import { authorize } from "@/lib/global/authorize";
import { requireProjectAccess, requireTaskManager } from "@/lib/global/permissions";
import { createClientServerComponent } from "@/lib/global/supabase-server";
import {
  completeMutation,
  conflictResult,
  currentStateResult,
  failureResult,
  resolveSprintBoard,
} from "@/lib/home/kanban/mutation-context";
import { POSITION_GAP } from "@/utils/home/kanban/position";
import { z } from "zod";

const columnNameSchema = z.string().trim().min(1).max(60);

const createColumnActionSchema = z.object({
  mutationId: z.string().min(1),
  baseVersion: z.null(),
  payload: z.object({
    kind: z.literal("createColumn"),
    sprintId: z.string().min(1),
    columnId: z.string().min(1),
    name: columnNameSchema,
  }),
});

const updateColumnActionSchema = z.object({
  mutationId: z.string().min(1),
  baseVersion: z.string().nullable(),
  payload: z.object({
    kind: z.literal("updateColumn"),
    sprintId: z.string().min(1),
    columnId: z.string().min(1),
    name: columnNameSchema,
  }),
});

const deleteColumnActionSchema = z.object({
  mutationId: z.string().min(1),
  baseVersion: z.string().nullable(),
  payload: z.object({
    kind: z.literal("deleteColumn"),
    sprintId: z.string().min(1),
    columnId: z.string().min(1),
  }),
});

export async function createColumn(
  input: OptimisticActionInput<CreateColumnPayload>,
): Promise<OptimisticActionResult<KanbanBoardSnapshot, KanbanBoardSnapshot>> {
  const parsed = createColumnActionSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Invalid column input.",
    };
  }

  const { payload } = parsed.data;

  await authorize("kanban");
  await requireTaskManager();

  const supabase = await createClientServerComponent();
  const context = await resolveSprintBoard(supabase, payload.sprintId);
  if (!context) return { ok: false, error: "Sprint board not found." };

  await requireProjectAccess(context.projectId, "member");

  const { data: existing, error: existingError } = await supabase
    .from("kanban_columns")
    .select("id, board_id")
    .eq("id", payload.columnId)
    .maybeSingle();

  if (existingError) throw existingError;

  if (existing) {
    if (existing.board_id === context.boardId) {
      return currentStateResult(supabase, payload.sprintId);
    }
    return failureResult(supabase, payload.sprintId, "Column already exists.");
  }

  const { data: lastColumns, error: lastColumnsError } = await supabase
    .from("kanban_columns")
    .select("position")
    .eq("board_id", context.boardId)
    .order("position", { ascending: false })
    .limit(1);

  if (lastColumnsError) throw lastColumnsError;

  const position = (lastColumns[0]?.position ?? 0) + POSITION_GAP;

  const { error: insertError } = await supabase
    .from("kanban_columns")
    .insert({
      id: payload.columnId,
      board_id: context.boardId,
      name: payload.name,
      position,
    })
    .select("id")
    .single();

  if (insertError) {
    if (insertError.code === "23505") {
      const { data: duplicate, error: duplicateError } = await supabase
        .from("kanban_columns")
        .select("id, board_id")
        .eq("id", payload.columnId)
        .maybeSingle();

      if (duplicateError) throw duplicateError;

      if (duplicate) {
        if (duplicate.board_id === context.boardId) {
          return currentStateResult(supabase, payload.sprintId);
        }
        return failureResult(supabase, payload.sprintId, "Column already exists.");
      }
    }
    throw insertError;
  }

  return completeMutation(supabase, payload.sprintId, context.projectId);
}

export async function updateColumn(
  input: OptimisticActionInput<UpdateColumnPayload>,
): Promise<OptimisticActionResult<KanbanBoardSnapshot, KanbanBoardSnapshot>> {
  const parsed = updateColumnActionSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Invalid column input.",
    };
  }

  const { baseVersion, payload } = parsed.data;

  await authorize("kanban");
  await requireTaskManager();

  const supabase = await createClientServerComponent();
  const context = await resolveSprintBoard(supabase, payload.sprintId);
  if (!context) return { ok: false, error: "Sprint board not found." };

  await requireProjectAccess(context.projectId, "member");

  const { data: column, error: columnError } = await supabase
    .from("kanban_columns")
    .select("id, board_id, updated_at")
    .eq("id", payload.columnId)
    .maybeSingle();

  if (columnError) throw columnError;

  if (!column) {
    return failureResult(supabase, payload.sprintId, "Column no longer exists.");
  }

  if (column.board_id !== context.boardId) {
    return failureResult(
      supabase,
      payload.sprintId,
      "Column not found on this board.",
    );
  }

  if (column.updated_at !== baseVersion) {
    return conflictResult(supabase, payload.sprintId);
  }

  const baseQuery = supabase
    .from("kanban_columns")
    .update({ name: payload.name, updated_at: new Date().toISOString() })
    .eq("id", payload.columnId)
    .eq("board_id", context.boardId);

  const { data: updated, error: updateError } =
    baseVersion === null
      ? await baseQuery.is("updated_at", null).select("id")
      : await baseQuery.eq("updated_at", baseVersion).select("id");

  if (updateError) throw updateError;
  if (updated.length === 0) {
    return conflictResult(supabase, payload.sprintId);
  }

  return completeMutation(supabase, payload.sprintId, context.projectId);
}

export async function deleteColumn(
  input: OptimisticActionInput<DeleteColumnPayload>,
): Promise<OptimisticActionResult<KanbanBoardSnapshot, KanbanBoardSnapshot>> {
  const parsed = deleteColumnActionSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Invalid column input.",
    };
  }

  const { baseVersion, payload } = parsed.data;

  await authorize("kanban");
  await requireTaskManager();

  const supabase = await createClientServerComponent();
  const context = await resolveSprintBoard(supabase, payload.sprintId);
  if (!context) return { ok: false, error: "Sprint board not found." };

  await requireProjectAccess(context.projectId, "member");

  const { data: column, error: columnError } = await supabase
    .from("kanban_columns")
    .select("id, board_id, updated_at")
    .eq("id", payload.columnId)
    .maybeSingle();

  if (columnError) throw columnError;
  if (!column) return currentStateResult(supabase, payload.sprintId);

  if (column.board_id !== context.boardId) {
    return failureResult(
      supabase,
      payload.sprintId,
      "Column not found on this board.",
    );
  }

  if (column.updated_at !== baseVersion) {
    return conflictResult(supabase, payload.sprintId);
  }

  const { error: deleteError } = await supabase.rpc("delete_kanban_column", {
    p_column_id: payload.columnId,
  });

  if (deleteError) throw deleteError;

  return completeMutation(supabase, payload.sprintId, context.projectId);
}
