"use server";

import { randomUUID } from "node:crypto";

import { authorize } from "@/lib/global/authorize";
import { requireProjectAccess } from "@/lib/global/permissions";
import {
  TASK_ASSETS_BUCKET,
  createTaskAssetsAdminClient,
  loadTaskAssetContext,
  validateTaskAttachmentFile,
  validateTaskImageFile,
} from "@/lib/global/kanban-task-assets";
import type { KanbanAttachmentItem } from "@/types/home/kanban/kanban";

interface AttachmentRow {
  id: string;
  task_id: string | null;
  file_name: string;
  storage_path: string;
  mime_type: string | null;
  size_bytes: number | null;
  created_at: string;
}

function toAttachmentItem(
  row: AttachmentRow,
  url: string,
): KanbanAttachmentItem {
  return {
    id: row.id,
    taskId: row.task_id,
    fileName: row.file_name,
    url,
    mimeType: row.mime_type,
    sizeBytes: row.size_bytes,
    createdAt: row.created_at,
  };
}

export async function uploadTaskImage(
  file: File,
): Promise<{ id: string; url: string; storagePath: string }> {
  const identity = await authorize("kanban");
  const validation = validateTaskImageFile(file);

  if (!validation.ok) throw new Error(validation.error);

  const admin = createTaskAssetsAdminClient();
  const storagePath = `task-images/${identity.userId}/${randomUUID()}.${validation.extension}`;

  const { error: uploadError } = await admin.storage
    .from(TASK_ASSETS_BUCKET)
    .upload(storagePath, file, {
      contentType: validation.mimeType,
      cacheControl: "3600",
      upsert: false,
    });

  if (uploadError) {
    throw new Error("Could not upload the image. Please try again.");
  }

  const url = admin.storage
    .from(TASK_ASSETS_BUCKET)
    .getPublicUrl(storagePath).data.publicUrl;

  const { data, error } = await admin
    .from("task_images")
    .insert({
      task_id: null,
      project_id: null,
      uploaded_by: identity.userId,
      storage_path: storagePath,
      public_url: url,
      mime_type: validation.mimeType,
      size_bytes: file.size,
      status: "pending",
    })
    .select("id")
    .single();

  if (error) {
    await admin.storage.from(TASK_ASSETS_BUCKET).remove([storagePath]);
    throw new Error("Could not save the uploaded image.");
  }

  return { id: data.id, url, storagePath };
}

export async function uploadTaskAttachment(
  file: File,
  taskId?: string | null,
): Promise<KanbanAttachmentItem> {
  const identity = await authorize("kanban");
  const validation = validateTaskAttachmentFile(file);

  if (!validation.ok) throw new Error(validation.error);

  let normalizedTaskId: string | null = null;
  let projectId: string | null = null;

  if (taskId) {
    normalizedTaskId = taskId.trim();

    if (!normalizedTaskId) throw new Error("Task not found.");

    const context = await loadTaskAssetContext(normalizedTaskId);

    if (!context) throw new Error("Task not found.");

    await requireProjectAccess(context.projectId, "member");
    projectId = context.projectId;
  }

  const admin = createTaskAssetsAdminClient();
  const storagePath = `task-attachments/${identity.userId}/${randomUUID()}-${validation.fileName}`;

  const { error: uploadError } = await admin.storage
    .from(TASK_ASSETS_BUCKET)
    .upload(storagePath, file, {
      contentType: validation.mimeType,
      cacheControl: "3600",
      upsert: false,
    });

  if (uploadError) {
    throw new Error("Could not upload the attachment. Please try again.");
  }

  const url = admin.storage
    .from(TASK_ASSETS_BUCKET)
    .getPublicUrl(storagePath).data.publicUrl;

  const { data, error } = await admin
    .from("task_attachments")
    .insert({
      task_id: normalizedTaskId,
      project_id: projectId,
      uploaded_by: identity.userId,
      storage_path: storagePath,
      file_name: validation.fileName,
      mime_type: validation.mimeType,
      size_bytes: file.size,
      status: normalizedTaskId ? "used" : "pending",
    })
    .select(
      "id, task_id, file_name, storage_path, mime_type, size_bytes, created_at",
    )
    .single();

  if (error) {
    await admin.storage.from(TASK_ASSETS_BUCKET).remove([storagePath]);
    throw new Error("Could not save the uploaded attachment.");
  }

  return toAttachmentItem(data, url);
}

export async function getTaskAttachments(
  taskId: string,
): Promise<KanbanAttachmentItem[]> {
  await authorize("kanban");

  const id = taskId.trim();
  if (!id) return [];

  const context = await loadTaskAssetContext(id);

  if (!context) return [];

  await requireProjectAccess(context.projectId, "member");

  const admin = createTaskAssetsAdminClient();
  const { data, error } = await admin
    .from("task_attachments")
    .select(
      "id, task_id, file_name, storage_path, mime_type, size_bytes, created_at",
    )
    .eq("task_id", id)
    .eq("status", "used")
    .order("created_at", { ascending: true });

  if (error) throw error;

  return data.map((row) =>
    toAttachmentItem(
      row,
      admin.storage.from(TASK_ASSETS_BUCKET).getPublicUrl(row.storage_path).data
        .publicUrl,
    ),
  );
}

export async function deleteTaskAttachment(
  attachmentId: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const identity = await authorize("kanban");
  const id = attachmentId.trim();

  if (!id) return { ok: false, error: "Attachment not found." };

  const admin = createTaskAssetsAdminClient();
  const { data: attachment, error: loadError } = await admin
    .from("task_attachments")
    .select("id, task_id, project_id, uploaded_by, storage_path, status")
    .eq("id", id)
    .maybeSingle();

  if (loadError) throw loadError;
  if (!attachment) return { ok: false, error: "Attachment not found." };

  if (attachment.task_id) {
    const context = await loadTaskAssetContext(attachment.task_id);

    if (context) {
      await requireProjectAccess(context.projectId, "member");
    } else if (attachment.uploaded_by !== identity.userId) {
      throw new Error("Forbidden: not a member of this project");
    }
  } else {
    const canDeleteOwnPending =
      attachment.uploaded_by === identity.userId &&
      attachment.status !== "used";

    if (!canDeleteOwnPending) {
      if (attachment.project_id) {
        await requireProjectAccess(attachment.project_id, "member");
      } else {
        throw new Error("Forbidden: you cannot delete this attachment");
      }
    }
  }

  const { error: removeError } = await admin.storage
    .from(TASK_ASSETS_BUCKET)
    .remove([attachment.storage_path]);

  if (removeError) {
    return { ok: false, error: "Could not remove the attachment file." };
  }

  const { error: deleteError } = await admin
    .from("task_attachments")
    .delete()
    .eq("id", id);

  if (deleteError) {
    return { ok: false, error: "Could not delete the attachment." };
  }

  return { ok: true };
}
