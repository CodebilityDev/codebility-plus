import type { WelcomeBrief } from "@/lib/global/assistant/welcome";

export const WELCOME_STORAGE_PREFIX = "codebility.assistant.welcome.";
export const WELCOME_STORAGE_VALUE = "1";

export interface WelcomeStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function localDayKey(now: Date): string {
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");

  return year + "-" + month + "-" + day;
}

export function welcomeStorageKey(conversationId: string, day: string): string {
  return WELCOME_STORAGE_PREFIX + conversationId + ":" + day;
}

export function getWelcomeStorage(): WelcomeStorage | null {
  if (typeof window === "undefined") return null;

  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function hasSeenWelcome(
  storage: WelcomeStorage | null,
  conversationId: string,
  day: string,
): boolean {
  if (!storage || !conversationId || !day) return false;

  try {
    return storage.getItem(welcomeStorageKey(conversationId, day)) !== null;
  } catch {
    return false;
  }
}

export function markWelcomeSeen(
  storage: WelcomeStorage | null,
  conversationId: string,
  day: string,
): boolean {
  if (!storage || !conversationId || !day) return false;

  try {
    storage.setItem(welcomeStorageKey(conversationId, day), WELCOME_STORAGE_VALUE);
    return true;
  } catch {
    return false;
  }
}

export function parseWelcomeBrief(value: unknown): WelcomeBrief | null {
  if (!isRecord(value) || value.enabled !== true) return null;

  const { greeting, notifications, tasks, proposals } = value;

  if (typeof greeting !== "string" || !greeting.trim()) return null;
  if (!isRecord(notifications) || !Array.isArray(notifications.items)) {
    return null;
  }
  if (!isRecord(tasks) || !Array.isArray(tasks.items)) return null;
  if (!isRecord(proposals) || !Array.isArray(proposals.items)) return null;

  return value as unknown as WelcomeBrief;
}

export function hasWelcomeContent(brief: WelcomeBrief): boolean {
  return (
    brief.notifications.unread > 0 ||
    brief.tasks.open > 0 ||
    brief.proposals.pending > 0
  );
}
