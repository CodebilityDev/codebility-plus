import type { TaskPanelData } from "@/types/home/kanban/kanban";

export const TASK_PANEL_CACHE_TTL_MS = 5 * 60 * 1000;
export const TASK_PANEL_CREATE_KEY = "__create__";

interface TaskPanelCacheEntry {
  data: TaskPanelData;
  cachedAt: number;
}

type TaskPanelPatch = Partial<
  Pick<TaskPanelData, "checklist" | "attachments" | "assignees">
>;

type TaskPanelRequest = Promise<TaskPanelData | null>;

const cache = new Map<string, TaskPanelCacheEntry>();
const inflight = new Map<string, TaskPanelRequest>();

export function getCachedTaskPanel(
  key: string,
  storeUpdatedAt?: string | null,
  now: number = Date.now(),
): TaskPanelData | null {
  const entry = cache.get(key);

  if (!entry) return null;

  if (now - entry.cachedAt >= TASK_PANEL_CACHE_TTL_MS) {
    cache.delete(key);
    return null;
  }

  const cachedTask = entry.data.task;
  const storeTime = storeUpdatedAt ? Date.parse(storeUpdatedAt) : NaN;
  const cachedTime = cachedTask?.updatedAt ? Date.parse(cachedTask.updatedAt) : NaN;

  if (Number.isFinite(storeTime) && Number.isFinite(cachedTime) && storeTime > cachedTime) {
    cache.delete(key);
    return null;
  }

  return entry.data;
}

export function setCachedTaskPanel(
  key: string,
  data: TaskPanelData,
  now: number = Date.now(),
): void {
  cache.set(key, { data, cachedAt: now });
}

export function updateCachedTaskPanel(key: string, patch: TaskPanelPatch): void {
  const entry = cache.get(key);

  if (!entry) return;

  cache.set(key, {
    ...entry,
    data: { ...entry.data, ...patch },
  });
}

export function invalidateTaskPanel(key: string): void {
  cache.delete(key);
  inflight.delete(key);
}

export function getTaskPanelRequest(key: string): TaskPanelRequest | null {
  return inflight.get(key) ?? null;
}

export function setTaskPanelRequest(
  key: string,
  request: TaskPanelRequest,
): void {
  inflight.set(key, request);
}

export function clearTaskPanelRequest(
  key: string,
  request: TaskPanelRequest,
): void {
  if (inflight.get(key) === request) inflight.delete(key);
}

export function clearTaskPanelCache(): void {
  cache.clear();
  inflight.clear();
}
