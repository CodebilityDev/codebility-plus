"use server";

import { authorize } from "@/lib/global/authorize";
import { requireProjectAccess } from "@/lib/global/permissions";
import {
  createTaskAssetsAdminClient,
  loadTaskAssetContext,
} from "@/lib/global/kanban-task-assets";
import type { KanbanChecklistItem } from "@/types/home/kanban/kanban";

interface ChecklistRow {
  id: string;
  task_id: string;
  label: string;
  done: boolean;
  commit_hash: string | null;
  position: number;
}

const CHECKLIST_COLUMNS =
  "id, task_id, label, done, commit_hash, position";

function toChecklistItem(row: ChecklistRow): KanbanChecklistItem {
  return {
    id: row.id,
    taskId: row.task_id,
    label: row.label,
    done: row.done,
    commitHash: row.commit_hash,
    position: row.position,
  };
}

function parseLabel(
  value: unknown,
): { ok: true; label: string } | { ok: false; error: string } {
  if (typeof value !== "string") {
    return { ok: false, error: "Label is required." };
  }

  const label = value.trim();

  if (label.length < 1 || label.length > 300) {
    return {
      ok: false,
      error: "Label must be between 1 and 300 characters.",
    };
  }

  return { ok: true, label };
}

function parseCommitHash(
  value: unknown,
): { ok: true; commitHash: string | null } | { ok: false; error: string } {
  if (value === undefined || value === null) {
    return { ok: true, commitHash: null };
  }

  if (typeof value !== "string") {
    return { ok: false, error: "Commit hash must be text." };
  }

  const commitHash = value.trim();

  if (commitHash.length > 100) {
    return {
      ok: false,
      error: "Commit hash must be 100 characters or fewer.",
    };
  }

  return { ok: true, commitHash: commitHash || null };
}

export async function getTaskChecklist(
  taskId: string,
): Promise<KanbanChecklistItem[]> {
  await authorize("kanban");

  const id = taskId.trim();
  if (!id) return [];

  const context = await loadTaskAssetContext(id);

  if (!context) return [];

  await requireProjectAccess(context.projectId, "member");

  const admin = createTaskAssetsAdminClient();
  const { data, error } = await admin
    .from("task_checklist_items")
    .select(CHECKLIST_COLUMNS)
    .eq("task_id", id)
    .order("position", { ascending: true })
    .order("created_at", { ascending: true });

  if (error) throw error;

  return data.map(toChecklistItem);
}

export async function addTaskChecklistItem(input: {
  taskId: string;
  label: string;
  commitHash?: string | null;
}): Promise<
  { ok: true; item: KanbanChecklistItem } | { ok: false; error: string }
> {
  await authorize("kanban");

  const taskId = input.taskId.trim();

  if (!taskId) return { ok: false, error: "Task not found." };

  const parsedLabel = parseLabel(input.label);

  if (!parsedLabel.ok) return parsedLabel;

  const parsedHash = parseCommitHash(input.commitHash);

  if (!parsedHash.ok) return parsedHash;

  const context = await loadTaskAssetContext(taskId);

  if (!context) return { ok: false, error: "Task not found." };

  await requireProjectAccess(context.projectId, "member");

  const admin = createTaskAssetsAdminClient();
  const { data: last, error: lastError } = await admin
    .from("task_checklist_items")
    .select("position")
    .eq("task_id", taskId)
    .order("position", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (lastError) throw lastError;

  const position = (last?.position ?? 0) + 1000;
  const { data, error } = await admin
    .from("task_checklist_items")
    .insert({
      task_id: taskId,
      label: parsedLabel.label,
      done: false,
      commit_hash: parsedHash.commitHash,
      position,
    })
    .select(CHECKLIST_COLUMNS)
    .single();

  if (error) throw error;

  return { ok: true, item: toChecklistItem(data) };
}

export async function updateTaskChecklistItem(input: {
  itemId: string;
  label?: string;
  commitHash?: string | null;
  done?: boolean;
}): Promise<
  { ok: true; item: KanbanChecklistItem } | { ok: false; error: string }
> {
  await authorize("kanban");

  const itemId = input.itemId.trim();

  if (!itemId) return { ok: false, error: "Checklist item not found." };

  const admin = createTaskAssetsAdminClient();
  const { data: item, error: itemError } = await admin
    .from("task_checklist_items")
    .select(CHECKLIST_COLUMNS)
    .eq("id", itemId)
    .maybeSingle();

  if (itemError) throw itemError;
  if (!item) return { ok: false, error: "Checklist item not found." };

  const context = await loadTaskAssetContext(item.task_id);

  if (!context) return { ok: false, error: "Task not found." };

  await requireProjectAccess(context.projectId, "member");

  let nextLabel = item.label;

  if (input.label !== undefined) {
    const parsedLabel = parseLabel(input.label);

    if (!parsedLabel.ok) return parsedLabel;

    nextLabel = parsedLabel.label;
  }

  let nextHash = item.commit_hash;

  if (input.commitHash !== undefined) {
    const parsedHash = parseCommitHash(input.commitHash);

    if (!parsedHash.ok) return parsedHash;

    nextHash = parsedHash.commitHash;
  }

  if (input.done !== undefined && typeof input.done !== "boolean") {
    return { ok: false, error: "Done must be true or false." };
  }

  const nextDone = input.done ?? item.done;

  if (nextDone && context.taskVariant === "developer" && !nextHash) {
    return {
      ok: false,
      error: "Add a commit hash before checking this subtask.",
    };
  }

  const { data, error } = await admin
    .from("task_checklist_items")
    .update({
      label: nextLabel,
      done: nextDone,
      commit_hash: nextHash,
    })
    .eq("id", itemId)
    .select(CHECKLIST_COLUMNS)
    .single();

  if (error) throw error;

  return { ok: true, item: toChecklistItem(data) };
}

export async function deleteTaskChecklistItem(input: {
  itemId: string;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  await authorize("kanban");

  const itemId = input.itemId.trim();

  if (!itemId) return { ok: false, error: "Checklist item not found." };

  const admin = createTaskAssetsAdminClient();
  const { data: item, error: itemError } = await admin
    .from("task_checklist_items")
    .select("id, task_id")
    .eq("id", itemId)
    .maybeSingle();

  if (itemError) throw itemError;
  if (!item) return { ok: false, error: "Checklist item not found." };

  const context = await loadTaskAssetContext(item.task_id);

  if (!context) return { ok: false, error: "Task not found." };

  await requireProjectAccess(context.projectId, "member");

  const { error } = await admin
    .from("task_checklist_items")
    .delete()
    .eq("id", itemId);

  if (error) throw error;

  return { ok: true };
}
