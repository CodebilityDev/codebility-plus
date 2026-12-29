"use server";

import type { OptimisticActionInput } from "@/types/global/optimistic-sync";
import type { Database } from "@/types/global/supabase";
import type { KanbanTask } from "@/types/home/kanban/kanban";
import type {
  CreateTaskPayload,
  DeleteTaskPayload,
  KanbanBoardPatch,
  MoveTaskPayload,
  UpdateTaskPayload,
} from "@/types/home/kanban/optimistic";
import { authorize } from "@/lib/global/authorize";
import { requireProjectAccess, requireProjectAccessForEntities, requireTaskManager } from "@/lib/global/permissions";
import { createClientServerComponent } from "@/lib/global/supabase-server";
import {
  completeMutation,
  conflictResult,
  currentStateResult,
  failureResult,
  resolveSprintBoard,
  scheduleTaskActivity,
} from "@/lib/home/kanban/mutation-context";
import type { KanbanClient, KanbanActionResult } from "@/lib/home/kanban/mutation-context";
import { TASK_DETAIL_COLUMNS } from "@/constants/home/kanban/kanban";
import {
  assignPositions,
  resolveIndex,
  resolvePosition,
} from "@/utils/home/kanban/position";
import { toKanbanTask } from "@/utils/home/kanban/task";
import { z } from "zod";

const optionalTaskFields = {
  description: z.string().optional(),
  priority: z.string().optional(),
  difficulty: z.string().optional(),
  points: z.number().int().min(0).optional(),
  type: z.string().optional(),
  skillCategoryId: z.string().min(1).optional(),
  deadline: z.string().min(1).optional(),
  codevId: z.string().min(1).optional(),
  sidekickIds: z.array(z.string().min(1)).optional(),
};

const moveTaskActionSchema = z.object({
  mutationId: z.string().min(1),
  baseVersion: z.number().int().nullable(),
  payload: z.object({
    kind: z.literal("moveTask"),
    sprintId: z.string().min(1),
    taskId: z.string().min(1),
    toColumnId: z.string().min(1),
    beforeTaskId: z.string().min(1).nullable(),
    afterTaskId: z.string().min(1).nullable(),
  }),
});

const createTaskActionSchema = z.object({
  mutationId: z.string().min(1),
  baseVersion: z.null(),
  payload: z.object({
    kind: z.literal("createTask"),
    sprintId: z.string().min(1),
    taskId: z.string().min(1),
    columnId: z.string().min(1),
    title: z.string().trim().min(1),
    ...optionalTaskFields,
  }),
});

const updateTaskActionSchema = z.object({
  mutationId: z.string().min(1),
  baseVersion: z.number().int().nullable(),
  payload: z.object({
    kind: z.literal("updateTask"),
    sprintId: z.string().min(1),
    taskId: z.string().min(1),
    title: z.string().trim().min(1).optional(),
    ...optionalTaskFields,
  }),
});

const deleteTaskActionSchema = z.object({
  mutationId: z.string().min(1),
  baseVersion: z.number().int().nullable(),
  payload: z.object({
    kind: z.literal("deleteTask"),
    sprintId: z.string().min(1),
    taskId: z.string().min(1),
  }),
});

const taskIdSchema = z.string().min(1);

function invalidInput(error: z.ZodError): KanbanActionResult {
  return {
    ok: false,
    error: error.issues[0]?.message ?? "Invalid task input.",
  };
}

function taskPatch(
  rows: Parameters<typeof toKanbanTask>[0][],
): KanbanBoardPatch {
  const tasks = rows.flatMap((row) => {
    const task = toKanbanTask(row);
    return task ? [task] : [];
  });

  return { tasks };
}

async function existingTaskResult(
  supabase: KanbanClient,
  boardId: string,
  sprintId: string,
  taskId: string,
): Promise<KanbanActionResult | null> {
  const { data: existing, error } = await supabase
    .from("tasks")
    .select("id, kanban_column_id")
    .eq("id", taskId)
    .maybeSingle();

  if (error) throw error;
  if (!existing) return null;

  if (!existing.kanban_column_id) {
    return failureResult(supabase, sprintId, "Task ID is already in use.");
  }

  const { data: column, error: columnError } = await supabase
    .from("kanban_columns")
    .select("id, board_id")
    .eq("id", existing.kanban_column_id)
    .maybeSingle();

  if (columnError) throw columnError;

  if (column?.board_id === boardId) {
    return currentStateResult(supabase, sprintId);
  }

  return failureResult(supabase, sprintId, "Task ID is already in use.");
}

export async function getTaskDetail(taskId: string): Promise<KanbanTask | null> {
  const id = taskIdSchema.parse(taskId);

  await authorize("kanban");
  await requireProjectAccessForEntities({ taskIds: [id] });

  const supabase = await createClientServerComponent();

  const { data, error } = await supabase
    .from("tasks")
    .select(TASK_DETAIL_COLUMNS)
    .eq("id", id)
    .eq("is_archive", false)
    .maybeSingle();

  if (error) throw error;

  if (!data) return null;

  return {
    id: data.id,
    title: data.title,
    description: data.description,
    columnId: data.kanban_column_id ?? "",
    position: data.position,
    priority: data.priority,
    codevId: data.codev_id,
    dueDate: data.due_date,
    updatedAt: data.updated_at,
    version: data.version,
    difficulty: data.difficulty,
    points: data.points,
    type: data.type,
    skillCategoryId: data.skill_category_id,
    deadline: data.deadline,
    sidekickIds: data.sidekick_ids ?? [],
  };
}

export async function moveTask(
  input: OptimisticActionInput<MoveTaskPayload>,
): Promise<KanbanActionResult> {
  const parsed = moveTaskActionSchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error);

  const { baseVersion, payload } = parsed.data;

  const supabase = await createClientServerComponent();
  const [identity, context, taskResult] = await Promise.all([
    authorize("kanban"),
    resolveSprintBoard(supabase, payload.sprintId),
    supabase
      .from("tasks")
      .select("id, kanban_column_id, position, version, is_archive")
      .eq("id", payload.taskId)
      .maybeSingle(),
  ]);
  if (!context) return { ok: false, error: "Sprint board not found." };

  await requireTaskManager();
  await requireProjectAccess(context.projectId, "member");

  if (taskResult.error) throw taskResult.error;

  const task = taskResult.data;
  if (!task) {
    return failureResult(supabase, payload.sprintId, "Task no longer exists.");
  }
  if (task.is_archive || !task.kanban_column_id) {
    return failureResult(
      supabase,
      payload.sprintId,
      "Task is no longer on this board.",
    );
  }

  if (task.version !== baseVersion) {
    return conflictResult(supabase, payload.sprintId);
  }

  const sourceColumnId = task.kanban_column_id;
  const columnIds = [...new Set([sourceColumnId, payload.toColumnId])];

  const [columnsResult, columnTasksResult] = await Promise.all([
    supabase
      .from("kanban_columns")
      .select("id, board_id")
      .in("id", columnIds),
    supabase
      .from("tasks")
      .select("id, kanban_column_id, position")
      .in("kanban_column_id", columnIds)
      .eq("is_archive", false)
      .order("position", { ascending: true }),
  ]);

  if (columnsResult.error) throw columnsResult.error;
  if (columnTasksResult.error) throw columnTasksResult.error;

  const columnBoardById = new Map(
    columnsResult.data.map((column) => [column.id, column.board_id]),
  );

  if (columnBoardById.get(sourceColumnId) !== context.boardId) {
    return failureResult(supabase, payload.sprintId, "Task is not on this board.");
  }

  if (columnBoardById.get(payload.toColumnId) !== context.boardId) {
    return failureResult(
      supabase,
      payload.sprintId,
      "Column not found on this board.",
    );
  }

  const columnTasks = columnTasksResult.data;

  const columns = new Map<string, { id: string; position: number }[]>();

  for (const columnId of columnIds) columns.set(columnId, []);

  for (const row of columnTasks) {
    if (!row.kanban_column_id) continue;
    const list = columns.get(row.kanban_column_id);
    if (!list) continue;
    list.push({ id: row.id, position: row.position });
  }

  const sourceList = columns.get(sourceColumnId);
  const destinationList = columns.get(payload.toColumnId);

  if (!sourceList || !destinationList) {
    return failureResult(
      supabase,
      payload.sprintId,
      "Board columns could not be resolved.",
    );
  }

  const sourceIndex = sourceList.findIndex((row) => row.id === payload.taskId);
  if (sourceIndex !== -1) sourceList.splice(sourceIndex, 1);

  const targetIndex = resolveIndex(
    destinationList.map((row) => row.id),
    payload.beforeTaskId,
    payload.afterTaskId,
  );

  const plan = resolvePosition(
    destinationList[targetIndex - 1]?.position ?? null,
    destinationList[targetIndex]?.position ?? null,
  );

  let movedPosition = plan.position;
  const renumbered: { id: string; position: number }[] = [];

  if (plan.renumber) {
    const orderedIds = destinationList.map((row) => row.id);
    orderedIds.splice(targetIndex, 0, payload.taskId);
    const positions = assignPositions(orderedIds);
    const moved = positions.find((row) => row.id === payload.taskId);

    if (!moved) {
      return failureResult(
        supabase,
        payload.sprintId,
        "Could not resolve the task position.",
      );
    }

    movedPosition = moved.position;

    for (const row of positions) {
      if (row.id !== payload.taskId) renumbered.push(row);
    }
  }

  const updatedAt = new Date().toISOString();

  const { data: movedRows, error: moveError } = await supabase
    .from("tasks")
    .update({
      kanban_column_id: payload.toColumnId,
      position: movedPosition,
      updated_at: updatedAt,
    })
    .eq("id", payload.taskId)
    .eq("version", baseVersion)
    .select(TASK_DETAIL_COLUMNS);

  if (moveError) throw moveError;
  if (movedRows.length === 0) {
    return conflictResult(supabase, payload.sprintId);
  }

  const renumberedRows = await Promise.all(
    renumbered.map(async (row) => {
      const { data: updatedRows, error: renumberError } = await supabase
        .from("tasks")
        .update({ position: row.position, updated_at: updatedAt })
        .eq("id", row.id)
        .eq("kanban_column_id", payload.toColumnId)
        .eq("is_archive", false)
        .select(TASK_DETAIL_COLUMNS);

      if (renumberError) throw renumberError;

      return updatedRows;
    }),
  );

  scheduleTaskActivity({
    taskId: payload.taskId,
    projectId: context.projectId,
    actorId: identity.userId,
    type: "task_moved",
    oldValue: {
      columnId: sourceColumnId,
      position: task.position,
    },
    newValue: {
      columnId: payload.toColumnId,
      position: movedPosition,
    },
  });

  return completeMutation(
    context.projectId,
    taskPatch([...movedRows, ...renumberedRows.flat()]),
  );
}

export async function createTask(
  input: OptimisticActionInput<CreateTaskPayload>,
): Promise<KanbanActionResult> {
  const parsed = createTaskActionSchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error);

  const { payload } = parsed.data;

  const supabase = await createClientServerComponent();
  const [identity, context] = await Promise.all([
    authorize("kanban"),
    resolveSprintBoard(supabase, payload.sprintId),
  ]);
  if (!context) return { ok: false, error: "Sprint board not found." };

  await requireTaskManager();
  await requireProjectAccess(context.projectId, "member");

  const [columnResult, existingResult, lastTasksResult] = await Promise.all([
    supabase
      .from("kanban_columns")
      .select("id, board_id")
      .eq("id", payload.columnId)
      .maybeSingle(),
    existingTaskResult(
      supabase,
      context.boardId,
      payload.sprintId,
      payload.taskId,
    ),
    supabase
      .from("tasks")
      .select("position")
      .eq("kanban_column_id", payload.columnId)
      .order("position", { ascending: false })
      .limit(1),
  ]);

  if (columnResult.error) throw columnResult.error;
  if (columnResult.data?.board_id !== context.boardId) {
    return failureResult(
      supabase,
      payload.sprintId,
      "Column not found on this board.",
    );
  }

  if (existingResult) return existingResult;

  if (lastTasksResult.error) throw lastTasksResult.error;

  const lastTasks = lastTasksResult.data;

  const plan = resolvePosition(lastTasks[0]?.position ?? null, null);
  const { data: created, error: insertError } = await supabase
    .from("tasks")
    .insert({
      id: payload.taskId,
      kanban_column_id: payload.columnId,
      title: payload.title,
      description: payload.description,
      priority: payload.priority,
      difficulty: payload.difficulty,
      points: payload.points,
      type: payload.type,
      skill_category_id: payload.skillCategoryId,
      deadline: payload.deadline,
      codev_id: payload.codevId,
      sidekick_ids: payload.sidekickIds,
      position: plan.position,
      updated_at: new Date().toISOString(),
    })
    .select(TASK_DETAIL_COLUMNS)
    .single();

  if (insertError) {
    if (insertError.code === "23505") {
      const raceResult = await existingTaskResult(
        supabase,
        context.boardId,
        payload.sprintId,
        payload.taskId,
      );
      if (raceResult) return raceResult;
    }
    throw insertError;
  }

  scheduleTaskActivity({
    taskId: payload.taskId,
    projectId: context.projectId,
    actorId: identity.userId,
    type: "task_created",
    newValue: {
      columnId: payload.columnId,
      title: payload.title,
    },
  });

  return completeMutation(context.projectId, taskPatch([created]));
}

export async function updateTask(
  input: OptimisticActionInput<UpdateTaskPayload>,
): Promise<KanbanActionResult> {
  const parsed = updateTaskActionSchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error);

  const { baseVersion, payload } = parsed.data;

  const supabase = await createClientServerComponent();
  const [identity, context] = await Promise.all([
    authorize("kanban"),
    resolveSprintBoard(supabase, payload.sprintId),
  ]);
  if (!context) return { ok: false, error: "Sprint board not found." };

  await requireTaskManager();
  await requireProjectAccess(context.projectId, "member");

  const { data: task, error: taskError } = await supabase
    .from("tasks")
    .select("id, title, kanban_column_id, version, is_archive")
    .eq("id", payload.taskId)
    .maybeSingle();

  if (taskError) throw taskError;
  if (!task || task.is_archive || !task.kanban_column_id) {
    return failureResult(supabase, payload.sprintId, "Task no longer exists.");
  }

  const { data: column, error: columnError } = await supabase
    .from("kanban_columns")
    .select("id, board_id")
    .eq("id", task.kanban_column_id)
    .maybeSingle();

  if (columnError) throw columnError;
  if (column?.board_id !== context.boardId) {
    return failureResult(supabase, payload.sprintId, "Task is not on this board.");
  }

  if (task.version !== baseVersion) {
    return conflictResult(supabase, payload.sprintId);
  }

  const update: Database["public"]["Tables"]["tasks"]["Update"] = {
    updated_at: new Date().toISOString(),
  };

  if (payload.title !== undefined) update.title = payload.title;
  if (payload.description !== undefined) update.description = payload.description;
  if (payload.priority !== undefined) update.priority = payload.priority;
  if (payload.difficulty !== undefined) update.difficulty = payload.difficulty;
  if (payload.points !== undefined) update.points = payload.points;
  if (payload.type !== undefined) update.type = payload.type;
  if (payload.skillCategoryId !== undefined) {
    update.skill_category_id = payload.skillCategoryId;
  }
  if (payload.deadline !== undefined) update.deadline = payload.deadline;
  if (payload.codevId !== undefined) update.codev_id = payload.codevId;
  if (payload.sidekickIds !== undefined) update.sidekick_ids = payload.sidekickIds;

  const { data: updated, error: updateError } = await supabase
    .from("tasks")
    .update(update)
    .eq("id", payload.taskId)
    .eq("version", baseVersion)
    .select(TASK_DETAIL_COLUMNS);

  if (updateError) throw updateError;
  if (updated.length === 0) {
    return conflictResult(supabase, payload.sprintId);
  }

  const updatedTitle = updated[0]?.title ?? payload.title ?? task.title;

  scheduleTaskActivity({
    taskId: payload.taskId,
    projectId: context.projectId,
    actorId: identity.userId,
    type: "task_updated",
    oldValue: { title: task.title },
    newValue: { title: updatedTitle },
  });

  return completeMutation(context.projectId, taskPatch(updated));
}

export async function deleteTask(
  input: OptimisticActionInput<DeleteTaskPayload>,
): Promise<KanbanActionResult> {
  const parsed = deleteTaskActionSchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error);

  const { baseVersion, payload } = parsed.data;

  const supabase = await createClientServerComponent();
  const [, context] = await Promise.all([
    authorize("kanban"),
    resolveSprintBoard(supabase, payload.sprintId),
  ]);
  if (!context) return { ok: false, error: "Sprint board not found." };

  await requireTaskManager();
  await requireProjectAccess(context.projectId, "member");

  const { data: task, error: taskError } = await supabase
    .from("tasks")
    .select("id, kanban_column_id, version, is_archive")
    .eq("id", payload.taskId)
    .maybeSingle();

  if (taskError) throw taskError;
  if (!task) return currentStateResult(supabase, payload.sprintId);
  if (!task.kanban_column_id) {
    return currentStateResult(supabase, payload.sprintId);
  }

  const { data: column, error: columnError } = await supabase
    .from("kanban_columns")
    .select("id, board_id")
    .eq("id", task.kanban_column_id)
    .maybeSingle();

  if (columnError) throw columnError;
  if (!column) return currentStateResult(supabase, payload.sprintId);
  if (column.board_id !== context.boardId) {
    return failureResult(supabase, payload.sprintId, "Task is not on this board.");
  }
  if (task.is_archive) return currentStateResult(supabase, payload.sprintId);

  if (task.version !== baseVersion) {
    return conflictResult(supabase, payload.sprintId);
  }

  const { data: deleted, error: deleteError } = await supabase
    .from("tasks")
    .delete()
    .eq("id", payload.taskId)
    .eq("version", baseVersion)
    .select("id");

  if (deleteError) throw deleteError;
  if (deleted.length === 0) {
    return conflictResult(supabase, payload.sprintId);
  }

  return completeMutation(context.projectId, {
    removedTaskIds: [payload.taskId],
  });
}
