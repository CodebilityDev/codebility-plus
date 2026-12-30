"use server";

import type { OptimisticActionInput } from "@/types/global/optimistic-sync";
import type {
  CreateColumnPayload,
  DeleteColumnPayload,
  KanbanBoardPatch,
  UpdateColumnPayload,
} from "@/types/home/kanban/optimistic";
import { COLUMN_COLUMNS } from "@/constants/home/kanban/kanban";
import {
  COLUMN_COLOR_IDS,
  DEFAULT_COLUMN_COLOR,
  normalizeColumnColor,
} from "@/constants/home/kanban/column-colors";
import { authorize } from "@/lib/global/authorize";
import { assertKanbanManager, getKanbanAccess } from "@/lib/home/kanban/permissions";
import { createClientServerComponent } from "@/lib/global/supabase-server";
import {
  completeMutation,
  conflictResult,
  currentStateResult,
  failureResult,
  resolveSprintBoard,
} from "@/lib/home/kanban/mutation-context";
import type { KanbanActionResult } from "@/lib/home/kanban/mutation-context";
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
    color: z.enum(COLUMN_COLOR_IDS).optional(),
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
    color: z.enum(COLUMN_COLOR_IDS).optional(),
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

function columnPatch(row: {
  id: string;
  name: string;
  position: number;
  updated_at: string | null;
  color: string;
}): KanbanBoardPatch {
  return {
    columns: [
      {
        id: row.id,
        name: row.name,
        position: row.position,
        updatedAt: row.updated_at,
        color: normalizeColumnColor(row.color),
      },
    ],
  };
}

export async function createColumn(
  input: OptimisticActionInput<CreateColumnPayload>,
): Promise<KanbanActionResult> {
  const parsed = createColumnActionSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Invalid column input.",
    };
  }

  const { payload } = parsed.data;

  const identity = await authorize("kanban");

  const supabase = await createClientServerComponent();
  const context = await resolveSprintBoard(supabase, payload.sprintId);
  if (!context) return { ok: false, error: "Sprint board not found." };

  const access = await getKanbanAccess(identity, context.projectId);
  assertKanbanManager(access);

  const [existingResult, lastColumnsResult] = await Promise.all([
    supabase
      .from("kanban_columns")
      .select("id, board_id")
      .eq("id", payload.columnId)
      .maybeSingle(),
    supabase
      .from("kanban_columns")
      .select("position")
      .eq("board_id", context.boardId)
      .order("position", { ascending: false })
      .limit(1),
  ]);

  if (existingResult.error) throw existingResult.error;

  const existing = existingResult.data;

  if (existing) {
    if (existing.board_id === context.boardId) {
      return currentStateResult(supabase, payload.sprintId);
    }
    return failureResult(supabase, payload.sprintId, "Column already exists.");
  }

  if (lastColumnsResult.error) throw lastColumnsResult.error;

  const lastColumns = lastColumnsResult.data;
  const position = (lastColumns[0]?.position ?? 0) + POSITION_GAP;

  const { data: created, error: insertError } = await supabase
    .from("kanban_columns")
    .insert({
      id: payload.columnId,
      board_id: context.boardId,
      name: payload.name,
      position,
      color: payload.color ?? DEFAULT_COLUMN_COLOR,
    })
    .select(COLUMN_COLUMNS)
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

  return completeMutation(context.projectId, columnPatch(created));
}

export async function updateColumn(
  input: OptimisticActionInput<UpdateColumnPayload>,
): Promise<KanbanActionResult> {
  const parsed = updateColumnActionSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Invalid column input.",
    };
  }

  const { baseVersion, payload } = parsed.data;

  const identity = await authorize("kanban");

  const supabase = await createClientServerComponent();
  const context = await resolveSprintBoard(supabase, payload.sprintId);
  if (!context) return { ok: false, error: "Sprint board not found." };

  const access = await getKanbanAccess(identity, context.projectId);
  assertKanbanManager(access);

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

  const update: {
    name: string;
    updated_at: string;
    color?: string;
  } = { name: payload.name, updated_at: new Date().toISOString() };

  if (payload.color !== undefined) update.color = payload.color;

  const baseQuery = supabase
    .from("kanban_columns")
    .update(update)
    .eq("id", payload.columnId)
    .eq("board_id", context.boardId);

  const { data: updated, error: updateError } =
    baseVersion === null
      ? await baseQuery.is("updated_at", null).select(COLUMN_COLUMNS)
      : await baseQuery.eq("updated_at", baseVersion).select(COLUMN_COLUMNS);

  if (updateError) throw updateError;

  const updatedColumn = updated[0];

  if (!updatedColumn) {
    return conflictResult(supabase, payload.sprintId);
  }

  return completeMutation(context.projectId, columnPatch(updatedColumn));
}

export async function deleteColumn(
  input: OptimisticActionInput<DeleteColumnPayload>,
): Promise<KanbanActionResult> {
  const parsed = deleteColumnActionSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Invalid column input.",
    };
  }

  const { baseVersion, payload } = parsed.data;

  const identity = await authorize("kanban");

  const supabase = await createClientServerComponent();
  const context = await resolveSprintBoard(supabase, payload.sprintId);
  if (!context) return { ok: false, error: "Sprint board not found." };

  const access = await getKanbanAccess(identity, context.projectId);
  assertKanbanManager(access);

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

  return completeMutation(context.projectId, {
    removedColumnIds: [payload.columnId],
  });
}
