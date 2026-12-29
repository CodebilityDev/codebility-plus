import "server-only";

import { createClient } from "@supabase/supabase-js";

import { ensureSupabaseEnv } from "@/lib/global/supabase-ensure-env";
import type { Database } from "@/types/global/supabase";

export type TaskAssetVariant = "regular" | "developer";

export const TASK_ASSETS_BUCKET = "codebility";
export const MAX_TASK_IMAGE_BYTES = 5 * 1024 * 1024;
export const MAX_TASK_ATTACHMENT_BYTES = 15 * 1024 * 1024;
export const DEFAULT_ASSET_GRACE_HOURS = 24;

export const TASK_IMAGE_MIME_TYPES = [
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/gif",
] as const;

export const TASK_ATTACHMENT_MIME_TYPES = [
  ...TASK_IMAGE_MIME_TYPES,
  "application/pdf",
  "text/plain",
  "text/markdown",
  "text/csv",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.ms-powerpoint",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  "application/zip",
  "application/x-zip-compressed",
] as const;

const IMAGE_EXTENSION_BY_MIME: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
  "image/gif": "gif",
};

const ATTACHMENT_MIME_BY_EXTENSION: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  gif: "image/gif",
  pdf: "application/pdf",
  txt: "text/plain",
  md: "text/markdown",
  markdown: "text/markdown",
  csv: "text/csv",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xls: "application/vnd.ms-excel",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ppt: "application/vnd.ms-powerpoint",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  zip: "application/zip",
};

const HTML_ENTITIES: Record<string, string> = {
  amp: "&",
  quot: '"',
  apos: "'",
  lt: "<",
  gt: ">",
};

export type TaskAssetsAdminClient = ReturnType<typeof createTaskAssetsAdminClient>;

export function createTaskAssetsAdminClient() {
  const { url, serviceRoleKey } = ensureSupabaseEnv();
  const adminKey = serviceRoleKey ?? process.env.SERVICE_ROLE_KEY;

  if (!adminKey) {
    throw new Error("Supabase service role is not configured.");
  }

  return createClient<Database>(url, adminKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
}

export function decodeHtmlEntities(value: string): string {
  return value.replace(
    /&(#x[0-9a-f]+|#\d+|[a-z]+);/gi,
    (entity: string, code: string) => {
      const lower = code.toLowerCase();

      if (lower in HTML_ENTITIES) return HTML_ENTITIES[lower] ?? entity;

      if (lower.startsWith("#x") || lower.startsWith("#")) {
        const point = lower.startsWith("#x")
          ? Number.parseInt(lower.slice(2), 16)
          : Number.parseInt(lower.slice(1), 10);

        if (Number.isFinite(point) && point >= 0 && point <= 0x10ffff) {
          return String.fromCodePoint(point);
        }
      }

      return entity;
    },
  );
}

function parseHttpUrl(raw: string): URL | null {
  let value = decodeHtmlEntities(raw).trim();

  if (value.startsWith("<") && value.endsWith(">")) {
    value = value.slice(1, -1).trim();
  }

  if (!value) return null;

  try {
    const parsed = new URL(value);

    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return null;
    }

    parsed.hash = "";
    return parsed;
  } catch {
    return null;
  }
}

export function normalizeImageUrl(raw: string): string | null {
  return parseHttpUrl(raw)?.toString() ?? null;
}

export function stripUrlQuery(url: string): string {
  try {
    const parsed = new URL(url);
    parsed.search = "";
    parsed.hash = "";
    return parsed.toString();
  } catch {
    return url.split(/[?#]/)[0] ?? url;
  }
}

export function extractDescriptionImageUrls(
  description: string | null | undefined,
): string[] {
  if (!description) return [];

  const found: string[] = [];
  const markdownPattern =
    /!\[[^\]]*\]\(\s*(<[^>]*>|[^\s)]+)(?:\s+(?:"[^"]*"|'[^']*'|\([^)]*\)))?\s*\)/g;
  const htmlPattern =
    /<img\b[^>]*?\ssrc\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>\x60]+))[^>]*>/gi;

  for (const match of description.matchAll(markdownPattern)) {
    const candidate = normalizeImageUrl(match[1] ?? "");
    if (candidate) found.push(candidate);
  }

  for (const match of description.matchAll(htmlPattern)) {
    const candidate = normalizeImageUrl(match[1] ?? match[2] ?? match[3] ?? "");
    if (candidate) found.push(candidate);
  }

  return [...new Set(found)];
}

export function storagePathFromPublicUrl(
  url: string,
  bucket: string = TASK_ASSETS_BUCKET,
): string | null {
  try {
    const parsed = new URL(stripUrlQuery(url));
    const marker = `/storage/v1/object/public/${bucket}/`;
    const index = parsed.pathname.indexOf(marker);

    if (index === -1) return null;

    return decodeURIComponent(parsed.pathname.slice(index + marker.length));
  } catch {
    return null;
  }
}

export interface TaskImageReference {
  public_url: string;
  storage_path: string;
}

export function imageRowMatchesUrls(
  row: TaskImageReference,
  urls: string[],
): boolean {
  if (urls.length === 0) return false;

  const rowUrl = parseHttpUrl(row.public_url)?.toString() ?? row.public_url;
  const rowStripped = stripUrlQuery(rowUrl);

  return urls.some((rawUrl) => {
    const url = parseHttpUrl(rawUrl)?.toString();
    if (!url) return false;
    if (url === rowUrl || stripUrlQuery(url) === rowStripped) return true;
    return storagePathFromPublicUrl(url) === row.storage_path;
  });
}

export function sanitizeAttachmentFileName(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? "";
  let safe = base
    .normalize("NFKC")
    .replace(/[^A-Za-z0-9._-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/\.{2,}/g, ".")
    .replace(/^[.-]+/, "");

  if (safe.length > 120) {
    const extIndex = safe.lastIndexOf(".");
    const ext =
      extIndex > 0 && safe.length - extIndex <= 12 ? safe.slice(extIndex) : "";
    safe = safe.slice(0, 120 - ext.length) + ext;
  }

  safe = safe.replace(/[.-]+$/, "");
  return safe || "attachment";
}

export function validateTaskImageFile(file: {
  size?: number;
  type?: string;
} | null | undefined):
  | { ok: true; mimeType: string; extension: string }
  | { ok: false; error: string } {
  if (!file || typeof file.size !== "number" || typeof file.type !== "string") {
    return { ok: false, error: "Choose an image to upload." };
  }
  if (file.size <= 0) return { ok: false, error: "The selected image is empty." };
  if (file.size > MAX_TASK_IMAGE_BYTES) {
    return { ok: false, error: "Images must be 5 MB or smaller." };
  }

  const mimeType = file.type.trim().toLowerCase();
  const extension = IMAGE_EXTENSION_BY_MIME[mimeType];

  if (!extension) {
    return {
      ok: false,
      error: "Only PNG, JPEG, WebP, and GIF images are allowed.",
    };
  }

  return { ok: true, mimeType, extension };
}

export function validateTaskAttachmentFile(file: {
  name?: string;
  size?: number;
  type?: string;
} | null | undefined):
  | { ok: true; fileName: string; mimeType: string }
  | { ok: false; error: string } {
  if (!file || typeof file.size !== "number" || typeof file.type !== "string") {
    return { ok: false, error: "Choose a file to upload." };
  }
  if (file.size <= 0) return { ok: false, error: "The selected file is empty." };
  if (file.size > MAX_TASK_ATTACHMENT_BYTES) {
    return { ok: false, error: "Attachments must be 15 MB or smaller." };
  }

  const fileName = sanitizeAttachmentFileName(file.name ?? "");
  const extension = fileName.includes(".")
    ? (fileName.split(".").pop() ?? "").toLowerCase()
    : "";
  const allowedMimes: readonly string[] = TASK_ATTACHMENT_MIME_TYPES;
  const normalizedType = file.type.split(";")[0]?.trim().toLowerCase() ?? "";
  const extensionMime = extension ? ATTACHMENT_MIME_BY_EXTENSION[extension] : null;

  if (extension && !extensionMime) {
    return { ok: false, error: "This file type is not allowed." };
  }

  let mimeType: string | null = null;

  if (allowedMimes.includes(normalizedType)) {
    mimeType = normalizedType;
  } else if (
    extensionMime &&
    (!normalizedType || normalizedType === "application/octet-stream")
  ) {
    mimeType = extensionMime;
  }

  if (!mimeType) {
    return { ok: false, error: "This file type is not allowed." };
  }

  return { ok: true, fileName, mimeType };
}

export interface TaskAssetTaskContext {
  taskId: string;
  projectId: string;
  taskVariant: TaskAssetVariant;
  assigneeId: string | null;
  sidekickIds: string[];
}

export async function loadTaskAssetContext(
  taskId: string,
  admin: TaskAssetsAdminClient = createTaskAssetsAdminClient(),
): Promise<TaskAssetTaskContext | null> {
  const { data: task, error } = await admin
    .from("tasks")
    .select(
      "id, project_id, kanban_column_id, task_variant, codev_id, sidekick_ids",
    )
    .eq("id", taskId)
    .maybeSingle();

  if (error) throw error;
  if (!task) return null;

  let projectId = task.project_id;

  if (!projectId && task.kanban_column_id) {
    const { data: column, error: columnError } = await admin
      .from("kanban_columns")
      .select("board_id")
      .eq("id", task.kanban_column_id)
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

  return {
    taskId: task.id,
    projectId,
    taskVariant: task.task_variant === "developer" ? "developer" : "regular",
    assigneeId: task.codev_id,
    sidekickIds: task.sidekick_ids ?? [],
  };
}

export interface ReconcileTaskImagesInput {
  taskId: string;
  projectId: string;
  description?: string | null;
  now?: Date;
  admin?: TaskAssetsAdminClient;
}

export async function reconcileTaskImages(
  input: ReconcileTaskImagesInput,
): Promise<{ used: number; unused: number }> {
  const admin = input.admin ?? createTaskAssetsAdminClient();
  const nowIso = (input.now ?? new Date()).toISOString();
  const urls = extractDescriptionImageUrls(input.description);

  const [associatedResult, reusableResult] = await Promise.all([
    admin
      .from("task_images")
      .select("id, task_id, project_id, public_url, storage_path, status")
      .eq("task_id", input.taskId),
    admin
      .from("task_images")
      .select("id, task_id, project_id, public_url, storage_path, status")
      .in("status", ["pending", "unused"]),
  ]);

  if (associatedResult.error) throw associatedResult.error;
  if (reusableResult.error) throw reusableResult.error;

  const associated = associatedResult.data;
  const associatedIds = new Set(associated.map((row) => row.id));
  const reusable = reusableResult.data.filter(
    (row) => !associatedIds.has(row.id),
  );

  let used = 0;
  let unused = 0;

  for (const row of associated) {
    if (imageRowMatchesUrls(row, urls)) {
      used += 1;

      if (
        row.status !== "used" ||
        row.task_id !== input.taskId ||
        row.project_id !== input.projectId
      ) {
        const { error } = await admin
          .from("task_images")
          .update({
            status: "used",
            task_id: input.taskId,
            project_id: input.projectId,
            last_used_at: nowIso,
            updated_at: nowIso,
          })
          .eq("id", row.id);

        if (error) throw error;
      }

      continue;
    }

    unused += 1;

    if (row.status !== "unused") {
      const { error } = await admin
        .from("task_images")
        .update({ status: "unused", updated_at: nowIso })
        .eq("id", row.id);

      if (error) throw error;
    }
  }

  for (const row of reusable) {
    if (!imageRowMatchesUrls(row, urls)) continue;

    used += 1;

    const { error } = await admin
      .from("task_images")
      .update({
        status: "used",
        task_id: input.taskId,
        project_id: input.projectId,
        last_used_at: nowIso,
        updated_at: nowIso,
      })
      .eq("id", row.id);

    if (error) throw error;
  }

  return { used, unused };
}

export interface TaskAssetIds {
  imageIds: string[];
  attachmentIds: string[];
}

export async function loadTaskAssetIds(
  taskId: string,
  admin: TaskAssetsAdminClient = createTaskAssetsAdminClient(),
): Promise<TaskAssetIds> {
  const [imageResult, attachmentResult] = await Promise.all([
    admin.from("task_images").select("id").eq("task_id", taskId),
    admin.from("task_attachments").select("id").eq("task_id", taskId),
  ]);

  if (imageResult.error) throw imageResult.error;
  if (attachmentResult.error) throw attachmentResult.error;

  return {
    imageIds: imageResult.data.map((row) => row.id),
    attachmentIds: attachmentResult.data.map((row) => row.id),
  };
}

export async function markTaskAssetsUnused(
  ids: TaskAssetIds,
  now: Date = new Date(),
  admin: TaskAssetsAdminClient = createTaskAssetsAdminClient(),
): Promise<void> {
  const nowIso = now.toISOString();

  if (ids.imageIds.length > 0) {
    const { error } = await admin
      .from("task_images")
      .update({ status: "unused", updated_at: nowIso })
      .in("id", ids.imageIds);

    if (error) throw error;
  }

  if (ids.attachmentIds.length > 0) {
    const { error } = await admin
      .from("task_attachments")
      .update({ status: "unused", updated_at: nowIso })
      .in("id", ids.attachmentIds);

    if (error) throw error;
  }
}

export async function linkTaskAttachments(input: {
  taskId: string;
  projectId: string;
  attachmentIds: string[];
  uploadedBy: string;
  admin?: TaskAssetsAdminClient;
}): Promise<void> {
  if (input.attachmentIds.length === 0) return;

  const admin = input.admin ?? createTaskAssetsAdminClient();
  const { error } = await admin
    .from("task_attachments")
    .update({
      task_id: input.taskId,
      project_id: input.projectId,
      status: "used",
      updated_at: new Date().toISOString(),
    })
    .in("id", input.attachmentIds)
    .eq("uploaded_by", input.uploadedBy)
    .eq("status", "pending")
    .is("task_id", null);

  if (error) throw error;
}

export interface CleanupUnusedTaskAssetsOptions {
  graceHours?: number;
  now?: Date;
  dryRun?: boolean;
  admin?: TaskAssetsAdminClient;
}

export interface CleanupUnusedTaskAssetsResult {
  dryRun: boolean;
  cutoff: string;
  images: { removed: number; markedUsed: number; skipped: number };
  attachments: { removed: number; skipped: number };
  errors: string[];
}

export async function cleanupUnusedTaskAssets(
  options: CleanupUnusedTaskAssetsOptions = {},
): Promise<CleanupUnusedTaskAssetsResult> {
  const graceHours = options.graceHours ?? DEFAULT_ASSET_GRACE_HOURS;

  if (!Number.isFinite(graceHours) || graceHours < 0) {
    throw new Error("graceHours must be a non-negative number.");
  }

  const now = options.now ?? new Date();
  const nowIso = now.toISOString();
  const cutoff = new Date(
    now.getTime() - graceHours * 60 * 60 * 1000,
  ).toISOString();
  const dryRun = options.dryRun ?? false;
  const admin = options.admin ?? createTaskAssetsAdminClient();
  const errors: string[] = [];

  const [imageCandidatesResult, attachmentCandidatesResult, tasksResult] =
    await Promise.all([
      admin
        .from("task_images")
        .select(
          "id, task_id, project_id, public_url, storage_path, status, updated_at",
        )
        .lt("updated_at", cutoff)
        .or("status.neq.used,task_id.is.null"),
      admin
        .from("task_attachments")
        .select("id, task_id, storage_path, status, updated_at")
        .lt("updated_at", cutoff)
        .or("status.neq.used,task_id.is.null"),
      admin
        .from("tasks")
        .select("id, project_id, description")
        .not("description", "is", null)
        .is("deleted_at", null)
        .like("description", "%task-images/%"),
    ]);

  if (imageCandidatesResult.error) throw imageCandidatesResult.error;
  if (attachmentCandidatesResult.error) throw attachmentCandidatesResult.error;
  if (tasksResult.error) throw tasksResult.error;

  const taskReferences = tasksResult.data
    .map((task) => ({
      id: task.id,
      projectId: task.project_id,
      description: task.description,
      urls: extractDescriptionImageUrls(task.description),
    }));

  const images = { removed: 0, markedUsed: 0, skipped: 0 };

  for (const row of imageCandidatesResult.data) {
    const reference = taskReferences.find((task) => {
      if (imageRowMatchesUrls(row, task.urls)) return true;
      if (!task.description) return false;
      return (
        task.description.includes(row.storage_path) ||
        task.description.includes(row.public_url)
      );
    });

    if (reference) {
      if (dryRun) {
        images.markedUsed += 1;
        continue;
      }

      const { error } = await admin
        .from("task_images")
        .update({
          status: "used",
          task_id: reference.id,
          project_id: reference.projectId ?? row.project_id,
          last_used_at: nowIso,
          updated_at: nowIso,
        })
        .eq("id", row.id);

      if (error) {
        errors.push(`image ${row.id}: ${error.message}`);
        images.skipped += 1;
        continue;
      }

      images.markedUsed += 1;
      continue;
    }

    if (dryRun) {
      images.removed += 1;
      continue;
    }

    const { data: current, error: currentError } = await admin
      .from("task_images")
      .select("id, task_id, status, updated_at")
      .eq("id", row.id)
      .maybeSingle();

    if (currentError) {
      errors.push(`image ${row.id}: ${currentError.message}`);
      images.skipped += 1;
      continue;
    }

    if (
      !current ||
      (current.status === "used" && current.task_id !== null) ||
      current.updated_at >= cutoff
    ) {
      images.skipped += 1;
      continue;
    }

    const { error: removeError } = await admin.storage
      .from(TASK_ASSETS_BUCKET)
      .remove([row.storage_path]);

    if (removeError) {
      errors.push(`image ${row.id}: ${removeError.message}`);
      images.skipped += 1;
      continue;
    }

    const { error: deleteError } = await admin
      .from("task_images")
      .delete()
      .eq("id", row.id);

    if (deleteError) {
      errors.push(`image ${row.id}: ${deleteError.message}`);
      images.skipped += 1;
      continue;
    }

    images.removed += 1;
  }

  const attachments = { removed: 0, skipped: 0 };

  for (const row of attachmentCandidatesResult.data) {
    if (dryRun) {
      attachments.removed += 1;
      continue;
    }

    const { data: current, error: currentError } = await admin
      .from("task_attachments")
      .select("id, task_id, status, updated_at")
      .eq("id", row.id)
      .maybeSingle();

    if (currentError) {
      errors.push(`attachment ${row.id}: ${currentError.message}`);
      attachments.skipped += 1;
      continue;
    }

    if (
      !current ||
      (current.status === "used" && current.task_id !== null) ||
      current.updated_at >= cutoff
    ) {
      attachments.skipped += 1;
      continue;
    }

    const { error: removeError } = await admin.storage
      .from(TASK_ASSETS_BUCKET)
      .remove([row.storage_path]);

    if (removeError) {
      errors.push(`attachment ${row.id}: ${removeError.message}`);
      attachments.skipped += 1;
      continue;
    }

    const { error: deleteError } = await admin
      .from("task_attachments")
      .delete()
      .eq("id", row.id);

    if (deleteError) {
      errors.push(`attachment ${row.id}: ${deleteError.message}`);
      attachments.skipped += 1;
      continue;
    }

    attachments.removed += 1;
  }

  return { dryRun, cutoff, images, attachments, errors };
}
