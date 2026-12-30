"use server";

import { z } from "zod";

import { authorize } from "@/lib/global/authorize";
import {
  createTaskAssetsAdminClient,
  TASK_ASSETS_BUCKET,
} from "@/lib/global/kanban-task-assets";
import type { TaskAssetsAdminClient } from "@/lib/global/kanban-task-assets";
import { getProjectAccess } from "@/lib/global/permissions";
import { getSkillCategories } from "@/lib/global/skill-categories-cached";
import { logPerf } from "@/lib/global/timing";
import type {
  AssigneeOption,
  KanbanAttachmentItem,
  KanbanChecklistItem,
  SkillCategoryOption,
  TaskPanelData,
} from "@/types/home/kanban/kanban";
import { descriptionToDraft } from "@/utils/home/kanban/task-description";
import { toKanbanTask } from "@/utils/home/kanban/task";

const taskIdSchema = z.string().trim().min(1).nullable();

const CHECKLIST_COLUMNS =
  "id, task_id, label, done, commit_hash, position";
const ATTACHMENT_COLUMNS =
  "id, task_id, file_name, storage_path, mime_type, size_bytes, created_at";
const ASSIGNEE_COLUMNS =
  "id, first_name, last_name, image_url, display_position, username";

function toSkillCategoryOptions(
  rows: Awaited<ReturnType<typeof getSkillCategories>>,
): SkillCategoryOption[] {
  return rows.map((category) => ({ id: category.id, name: category.name }));
}

async function loadChecklist(
  admin: TaskAssetsAdminClient,
  taskId: string,
): Promise<KanbanChecklistItem[]> {
  const { data, error } = await admin
    .from("task_checklist_items")
    .select(CHECKLIST_COLUMNS)
    .eq("task_id", taskId)
    .order("position", { ascending: true })
    .order("created_at", { ascending: true });

  if (error) throw error;

  return data.map((row) => ({
    id: row.id,
    taskId: row.task_id,
    label: row.label,
    done: row.done,
    commitHash: row.commit_hash,
    position: row.position,
  }));
}

async function loadAttachments(
  admin: TaskAssetsAdminClient,
  taskId: string,
): Promise<KanbanAttachmentItem[]> {
  const { data, error } = await admin
    .from("task_attachments")
    .select(ATTACHMENT_COLUMNS)
    .eq("task_id", taskId)
    .eq("status", "used")
    .order("created_at", { ascending: true });

  if (error) throw error;

  return data.map((row) => ({
    id: row.id,
    taskId: row.task_id,
    fileName: row.file_name,
    url: admin.storage
      .from(TASK_ASSETS_BUCKET)
      .getPublicUrl(row.storage_path).data.publicUrl,
    mimeType: row.mime_type,
    sizeBytes: row.size_bytes,
    createdAt: row.created_at,
  }));
}

async function loadAssignees(
  admin: TaskAssetsAdminClient,
  ids: string[],
): Promise<AssigneeOption[]> {
  if (ids.length === 0) return [];

  const { data, error } = await admin
    .from("codev")
    .select(ASSIGNEE_COLUMNS)
    .in("id", ids);

  if (error) throw error;

  return data.map((row) => ({
    id: row.id,
    firstName: row.first_name,
    lastName: row.last_name,
    imageUrl: row.image_url,
    displayPosition: row.display_position,
    username: row.username,
  }));
}

export async function getTaskPanelData(
  taskId: string | null,
): Promise<TaskPanelData | null> {
  const startedAt = performance.now();
  const categoriesPromise = getSkillCategories();
  const parsed = taskIdSchema.safeParse(taskId);

  if (!parsed.success) throw new Error("Invalid task ID.");

  const identity = await authorize("kanban");
  const id = parsed.data;

  if (!id) {
    const categories = await categoriesPromise;
    logPerf("taskPanel.create", startedAt);

    return {
      task: null,
      checklist: [],
      attachments: [],
      assignees: [],
      skillCategories: toSkillCategoryOptions(categories),
    };
  }

  const admin = createTaskAssetsAdminClient();
  const { data: taskRow, error: taskError } = await admin
    .from("tasks")
    .select(
      "id, title, description, kanban_column_id, position, priority, codev_id, due_date, updated_at, version, difficulty, points, type, skill_category_id, deadline, sidekick_ids, is_archive, pr_link, task_variant, labels, card_color, project_id",
    )
    .eq("id", id)
    .eq("is_archive", false)
    .maybeSingle();

  if (taskError) throw taskError;
  if (!taskRow) return null;

  const task = toKanbanTask(taskRow);

  if (!task) return null;

  task.description = descriptionToDraft(taskRow.description);

  let projectId = taskRow.project_id;

  if (!projectId && taskRow.kanban_column_id) {
    const { data: column, error: columnError } = await admin
      .from("kanban_columns")
      .select("board_id")
      .eq("id", taskRow.kanban_column_id)
      .maybeSingle();

    if (columnError) throw columnError;

    if (column?.board_id) {
      const { data: board, error: boardError } = await admin
        .from("kanban_boards")
        .select("project_id")
        .eq("id", column.board_id)
        .maybeSingle();

      if (boardError) throw boardError;
      projectId = board?.project_id ?? null;
    }
  }

  if (!projectId) return null;

  if (!identity.hasFullAccess) {
    const access = await getProjectAccess(projectId);

    if (!access.isMember) {
      throw new Error("Forbidden: not a member of this project");
    }
  }

  const assigneeIds = [
    ...new Set(
      [taskRow.codev_id, ...(taskRow.sidekick_ids ?? [])].filter(
        (value): value is string => Boolean(value),
      ),
    ),
  ];
  const [checklist, attachments, assignees, categories] = await Promise.all([
    loadChecklist(admin, id),
    loadAttachments(admin, id),
    loadAssignees(admin, assigneeIds),
    categoriesPromise,
  ]);

  logPerf("taskPanel.total", startedAt);

  return {
    task,
    checklist,
    attachments,
    assignees,
    skillCategories: toSkillCategoryOptions(categories),
  };
}
