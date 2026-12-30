"use server";

import type { OptimisticActionInput } from "@/types/global/optimistic-sync";
import type { Database } from "@/types/global/supabase";
import type {
  AssigneeOption,
  KanbanTask,
} from "@/types/home/kanban/kanban";
import type {
  CreateTaskPayload,
  DeleteTaskPayload,
  KanbanBoardPatch,
  MoveTaskPayload,
  UpdateTaskPayload,
} from "@/types/home/kanban/optimistic";
import { authorize } from "@/lib/global/authorize";
import {
  assertKanbanManager,
  assertKanbanMember,
  assertKanbanTaskEdit,
  getKanbanAccess,
  isAssignedToKanbanTask,
} from "@/lib/home/kanban/permissions";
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
import {
  linkTaskAttachments,
  loadTaskAssetIds,
  markTaskAssetsUnused,
  reconcileTaskImages,
} from "@/lib/global/kanban-task-assets";
import { TASK_DETAIL_COLUMNS } from "@/constants/home/kanban/kanban";
import {
  DEFAULT_TASK_CARD_COLOR,
  TASK_CARD_COLOR_IDS,
} from "@/constants/home/kanban/card-colors";
import {
  assignPositions,
  POSITION_GAP,
  resolveIndex,
  resolvePosition,
} from "@/utils/home/kanban/position";
import { toKanbanTask } from "@/utils/home/kanban/task";
import { z } from "zod";

function isHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

function normalizeOptionalText(
  value: string | null | undefined,
): string | null {
  if (value === undefined || value === null) return null;
  return value.length > 0 ? value : null;
}

const prLinkSchema = z.union([
  z
    .string()
    .trim()
    .max(500)
    .refine(
      (value) => value === "" || isHttpUrl(value),
      "Enter a valid URL starting with http:// or https://.",
    ),
  z.null(),
]);

const checklistItemSchema = z.object({
  label: z.string().trim().min(1).max(300),
  done: z.boolean().optional(),
  commitHash: z.string().trim().max(100).nullable().optional(),
});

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
  taskVariant: z.enum(["regular", "developer"]).optional(),
  cardColor: z.enum(TASK_CARD_COLOR_IDS).optional(),
  prLink: prLinkSchema.optional(),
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
    checklistItems: z.array(checklistItemSchema).optional(),
    attachmentIds: z.array(z.string().min(1)).optional(),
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

function invalidInput(error: z.ZodError): KanbanActionResult {
  return {
    ok: false,
    error: error.issues[0]?.message ?? "Invalid task input.",
  };
}

async function taskPatch(
  supabase: KanbanClient,
  rows: Parameters<typeof toKanbanTask>[0][],
): Promise<KanbanBoardPatch> {
  const tasks = rows.flatMap((row) => {
    const task = toKanbanTask(row);
    return task ? [task] : [];
  });
  const assigneeIds = [
    ...new Set(
      tasks
        .map((task) => task.codevId)
        .filter((id): id is string => id !== null),
    ),
  ];

  if (assigneeIds.length === 0) return { tasks };

  const { data, error } = await supabase
    .from("codev")
    .select("id, first_name, last_name, image_url, display_position")
    .in("id", assigneeIds);

  if (error) throw error;

  const assigneeById = new Map(
    data.map((row) => [
      row.id,
      {
        id: row.id,
        firstName: row.first_name,
        lastName: row.last_name,
        imageUrl: row.image_url,
        displayPosition: row.display_position,
      },
    ]),
  );

  return {
    tasks: tasks.map((task) =>
      task.codevId
        ? { ...task, assignee: assigneeById.get(task.codevId) ?? null }
        : task,
    ),
  };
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

export async function moveTask(
  input: OptimisticActionInput<MoveTaskPayload>,
): Promise<KanbanActionResult> {
  const parsed = moveTaskActionSchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error);

  const { baseVersion, payload } = parsed.data;

  const identity = await authorize("kanban");

  const supabase = await createClientServerComponent();
  const [context, taskResult] = await Promise.all([
    resolveSprintBoard(supabase, payload.sprintId),
    supabase
      .from("tasks")
      .select(
        "id, kanban_column_id, position, version, is_archive, codev_id, sidekick_ids",
      )
      .eq("id", payload.taskId)
      .maybeSingle(),
  ]);
  if (!context) return { ok: false, error: "Sprint board not found." };

  const access = await getKanbanAccess(identity, context.projectId);
  assertKanbanMember(access);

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

  assertKanbanTaskEdit(access, identity, {
    primaryId: task.codev_id,
    helperIds: task.sidekick_ids ?? [],
  });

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
    await taskPatch(supabase, [...movedRows, ...renumberedRows.flat()]),
  );
}

export async function createTask(
  input: OptimisticActionInput<CreateTaskPayload>,
): Promise<KanbanActionResult> {
  const parsed = createTaskActionSchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error);

  const { payload } = parsed.data;

  const identity = await authorize("kanban");

  const supabase = await createClientServerComponent();
  const context = await resolveSprintBoard(supabase, payload.sprintId);
  if (!context) return { ok: false, error: "Sprint board not found." };

  const access = await getKanbanAccess(identity, context.projectId);
  assertKanbanManager(access);

  const taskVariant = payload.taskVariant ?? "regular";
  const checklistItems = (payload.checklistItems ?? []).map((item, index) => {
    const commitHash = item.commitHash?.trim() ?? "";

    return {
      label: item.label,
      done: item.done ?? false,
      commitHash: commitHash.length > 0 ? commitHash : null,
      position: (index + 1) * POSITION_GAP,
    };
  });

  if (
    taskVariant === "developer" &&
    checklistItems.some((item) => item.done && !item.commitHash)
  ) {
    return failureResult(
      supabase,
      payload.sprintId,
      "Add a commit hash before checking this subtask.",
    );
  }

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
  const prLink = normalizeOptionalText(payload.prLink);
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
      task_variant: taskVariant,
      card_color: payload.cardColor ?? DEFAULT_TASK_CARD_COLOR,
      pr_link: prLink,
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

  const ticketCodeResult = await supabase
    .from("task_ticket_codes")
    .select("ticket_code")
    .eq("task_id", payload.taskId)
    .maybeSingle();

  if (ticketCodeResult.error) throw ticketCodeResult.error;

  if (checklistItems.length > 0) {
    const { error: checklistError } = await supabase
      .from("task_checklist_items")
      .insert(
        checklistItems.map((item) => ({
          task_id: payload.taskId,
          label: item.label,
          done: item.done,
          commit_hash: item.commitHash,
          position: item.position,
        })),
      );

    if (checklistError) throw checklistError;
  }

  await linkTaskAttachments({
    taskId: payload.taskId,
    projectId: context.projectId,
    attachmentIds: payload.attachmentIds ?? [],
    uploadedBy: identity.userId,
  });

  await reconcileTaskImages({
    taskId: payload.taskId,
    projectId: context.projectId,
    description: payload.description ?? null,
  });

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

  const createdPatch = await taskPatch(supabase, [created]);
  const createdTasks = createdPatch.tasks?.map((task) =>
    task.id === payload.taskId
      ? {
          ...task,
          ticketCode: ticketCodeResult.data?.ticket_code ?? null,
          checklistTotal: checklistItems.length,
          checklistDone: checklistItems.filter((item) => item.done).length,
        }
      : task,
  );

  return completeMutation(context.projectId, {
    ...createdPatch,
    tasks: createdTasks,
    allowNewTasks: true,
  });
}

export async function updateTask(
  input: OptimisticActionInput<UpdateTaskPayload>,
): Promise<KanbanActionResult> {
  const parsed = updateTaskActionSchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error);

  const { baseVersion, payload } = parsed.data;

  const identity = await authorize("kanban");

  const supabase = await createClientServerComponent();
  const context = await resolveSprintBoard(supabase, payload.sprintId);
  if (!context) return { ok: false, error: "Sprint board not found." };

  const access = await getKanbanAccess(identity, context.projectId);
  assertKanbanMember(access);

  const { data: task, error: taskError } = await supabase
    .from("tasks")
    .select(
      "id, title, kanban_column_id, version, is_archive, codev_id, sidekick_ids, card_color",
    )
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

  assertKanbanTaskEdit(access, identity, {
    primaryId: task.codev_id,
    helperIds: task.sidekick_ids ?? [],
  });

  if (!access.canManage) {
    if (payload.codevId !== undefined && payload.codevId !== task.codev_id) {
      throw new Error("Forbidden: only admins and project leads can change assignees");
    }

    if (payload.sidekickIds !== undefined) {
      const current = new Set(task.sidekick_ids ?? []);
      const next = new Set(payload.sidekickIds);

      if (current.size !== next.size || [...next].some((id) => !current.has(id))) {
        throw new Error("Forbidden: only admins and project leads can change assignees");
      }
    }

    if (payload.cardColor !== undefined && payload.cardColor !== task.card_color) {
      throw new Error("Forbidden: only admins and project leads can change card color");
    }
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
  if (payload.taskVariant !== undefined) {
    update.task_variant = payload.taskVariant;
  }
  if (payload.cardColor !== undefined) {
    update.card_color = payload.cardColor;
  }
  if (payload.prLink !== undefined) {
    update.pr_link = normalizeOptionalText(payload.prLink);
  }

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

  if (payload.description !== undefined) {
    await reconcileTaskImages({
      taskId: payload.taskId,
      projectId: context.projectId,
      description: payload.description,
    });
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

  return completeMutation(
    context.projectId,
    await taskPatch(supabase, updated),
  );
}

export async function deleteTask(
  input: OptimisticActionInput<DeleteTaskPayload>,
): Promise<KanbanActionResult> {
  const parsed = deleteTaskActionSchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error);

  const { baseVersion, payload } = parsed.data;

  const identity = await authorize("kanban");

  const supabase = await createClientServerComponent();
  const context = await resolveSprintBoard(supabase, payload.sprintId);
  if (!context) return { ok: false, error: "Sprint board not found." };

  const access = await getKanbanAccess(identity, context.projectId);
  assertKanbanManager(access);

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

  const assetIds = await loadTaskAssetIds(payload.taskId);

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

  await markTaskAssetsUnused(assetIds);

  return completeMutation(context.projectId, {
    removedTaskIds: [payload.taskId],
  });
}

export async function assignTaskToSelf(input: { taskId: string }): Promise<
  | { ok: true; task: KanbanTask; assignee: AssigneeOption }
  | { ok: false; error: string }
> {
  const parsed = z.object({ taskId: z.string().trim().min(1) }).safeParse(input);

  if (!parsed.success) return { ok: false, error: "Task not found." };

  const identity = await authorize("kanban");
  const supabase = await createClientServerComponent();

  const [taskResult, codevResult] = await Promise.all([
    supabase
      .from("tasks")
      .select(
        "id, project_id, kanban_column_id, version, is_archive, codev_id, sidekick_ids",
      )
      .eq("id", parsed.data.taskId)
      .maybeSingle(),
    supabase
      .from("codev")
      .select(
        "id, first_name, last_name, image_url, display_position, username",
      )
      .eq("id", identity.userId)
      .maybeSingle(),
  ]);

  if (taskResult.error) throw taskResult.error;
  if (codevResult.error) throw codevResult.error;

  const task = taskResult.data;
  const codev = codevResult.data;

  if (!task || task.is_archive || !task.kanban_column_id || !task.project_id) {
    return { ok: false, error: "Task no longer exists." };
  }

  if (!codev) {
    return { ok: false, error: "Could not load your profile. Try again." };
  }

  const access = await getKanbanAccess(identity, task.project_id);
  assertKanbanMember(access);

  const currentAssignees = {
    primaryId: task.codev_id,
    helperIds: task.sidekick_ids ?? [],
  };

  if (isAssignedToKanbanTask(identity.userId, currentAssignees)) {
    return { ok: false, error: "You are already assigned to this task." };
  }

  const nextPrimaryId = task.codev_id ?? identity.userId;
  const nextHelperIds =
    task.codev_id === null
      ? currentAssignees.helperIds
      : [...currentAssignees.helperIds, identity.userId];

  const { data: updatedRows, error: updateError } = await supabase
    .from("tasks")
    .update({
      codev_id: nextPrimaryId,
      sidekick_ids: nextHelperIds,
      updated_at: new Date().toISOString(),
    })
    .eq("id", task.id)
    .eq("version", task.version)
    .eq("is_archive", false)
    .select(TASK_DETAIL_COLUMNS);

  if (updateError) throw updateError;
  if (updatedRows.length === 0) {
    return { ok: false, error: "Task changed. Reopen the panel and try again." };
  }

  const updatedRow = updatedRows[0];

  if (!updatedRow) {
    return { ok: false, error: "Task changed. Reopen the panel and try again." };
  }

  const updatedTask = toKanbanTask(updatedRow);

  if (!updatedTask) return { ok: false, error: "Task no longer exists." };

  const assignee: AssigneeOption = {
    id: codev.id,
    firstName: codev.first_name,
    lastName: codev.last_name,
    imageUrl: codev.image_url,
    displayPosition: codev.display_position,
    username: codev.username,
  };

  scheduleTaskActivity({
    taskId: task.id,
    projectId: task.project_id,
    actorId: identity.userId,
    type: "task_assigned",
    oldValue: {
      codevId: task.codev_id,
      sidekickIds: task.sidekick_ids ?? [],
    },
    newValue: {
      codevId: nextPrimaryId,
      sidekickIds: nextHelperIds,
    },
  });

  completeMutation(task.project_id, await taskPatch(supabase, [updatedRow]));

  return { ok: true, task: { ...updatedTask, assignee }, assignee };
}
