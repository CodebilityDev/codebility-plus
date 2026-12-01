import "server-only";

import { generateText } from "ai";

import pathsConfig from "@/constants/global/paths";
import { getAssistantModel } from "@/lib/global/assistant/config";

export const WELCOME_ENDPOINT = "/api/assistant/welcome";
export const WELCOME_NOTIFICATION_LIMIT = 5;
export const WELCOME_TASK_LIMIT = 5;
export const WELCOME_PROPOSAL_LIMIT = 5;
export const WELCOME_TASK_HORIZON_DAYS = 7;
export const WELCOME_PROPOSAL_WINDOW_MS = 2 * 60 * 1000;
export const WELCOME_GREETING_TIMEOUT_MS = 2000;
export const WELCOME_GREETING_MAX_LENGTH = 160;

const TITLE_MAX_LENGTH = 120;
const MESSAGE_MAX_LENGTH = 240;
const SUMMARY_MAX_LENGTH = 160;
const NAME_MAX_LENGTH = 40;
const TYPE_MAX_LENGTH = 40;
const PRIORITY_MAX_LENGTH = 20;
const TOOL_MAX_LENGTH = 40;
const HREF_MAX_LENGTH = 2048;
const MAX_COUNT = 9999;
const DAY_MS = 24 * 60 * 60 * 1000;
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface WelcomeBriefCounts {
  unreadNotifications: number;
  openTasks: number;
  overdueTasks: number;
  dueTodayTasks: number;
  upcomingTasks: number;
  pendingProposals: number;
  expiringSoonProposals: number;
}

export interface WelcomeNotificationRow {
  id: string;
  title: string;
  message: string;
  type: string;
  priority: string | null;
  action_url: string | null;
  created_at: string | null;
}

export interface WelcomeTaskRow {
  id: string;
  title: string;
  project_id: string | null;
  priority: string | null;
  due_date: string | null;
}

export interface WelcomeProposalRow {
  id: string;
  tool: string;
  summary: string;
  expires_at: string;
}

export type WelcomeTaskStatus = "overdue" | "due-today" | "upcoming" | "open";

export interface WelcomeNotificationItem {
  id: string;
  title: string;
  message: string;
  type: string;
  priority: string | null;
  createdAt: string | null;
  actionUrl: string | null;
}

export interface WelcomeTaskItem {
  id: string;
  title: string;
  projectId: string | null;
  priority: string | null;
  dueDate: string | null;
  status: WelcomeTaskStatus;
  href: string | null;
}

export interface WelcomeProposalItem {
  proposalId: string;
  tool: string;
  summary: string;
  expiresAt: string;
  expiresInSeconds: number;
}

export interface WelcomeBrief {
  enabled: true;
  generatedAt: string;
  greeting: string;
  notifications: {
    unread: number;
    items: WelcomeNotificationItem[];
  };
  tasks: {
    open: number;
    overdue: number;
    dueToday: number;
    upcoming: number;
    items: WelcomeTaskItem[];
  };
  proposals: {
    pending: number;
    expiringSoon: number;
    items: WelcomeProposalItem[];
  };
}

export interface WelcomeBriefDisabled {
  enabled: false;
}

export type WelcomeBriefResponse = WelcomeBrief | WelcomeBriefDisabled;

export interface WelcomeBriefInput {
  now: Date;
  timeZone?: string | null;
  firstName?: string | null;
  counts: WelcomeBriefCounts;
  notifications: WelcomeNotificationRow[];
  tasks: WelcomeTaskRow[];
  proposals: WelcomeProposalRow[];
  greeting?: string | null;
}

export interface DeterministicGreetingInput {
  now: Date;
  timeZone?: string | null;
  firstName?: string | null;
  counts: WelcomeBriefCounts;
}

export interface GenerateWelcomeGreetingInput {
  sessionId: string;
  firstName?: string | null;
  counts: WelcomeBriefCounts;
  now: Date;
  timeZone?: string | null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function boundCount(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return 0;

  return Math.min(MAX_COUNT, Math.max(0, Math.floor(value)));
}

function normalizeCounts(
  counts: WelcomeBriefCounts | null | undefined,
): WelcomeBriefCounts {
  return {
    unreadNotifications: boundCount(counts?.unreadNotifications),
    openTasks: boundCount(counts?.openTasks),
    overdueTasks: boundCount(counts?.overdueTasks),
    dueTodayTasks: boundCount(counts?.dueTodayTasks),
    upcomingTasks: boundCount(counts?.upcomingTasks),
    pendingProposals: boundCount(counts?.pendingProposals),
    expiringSoonProposals: boundCount(counts?.expiringSoonProposals),
  };
}

function truncateText(value: unknown, maxLength: number): string {
  if (typeof value !== "string") return "";

  const text = value.replace(/\s+/g, " ").trim();

  return text.length > maxLength ? text.slice(0, maxLength).trimEnd() : text;
}

function safeFirstName(value: unknown): string | null {
  if (typeof value !== "string") return null;

  const name = value
    .replace(/[^\p{L}\p{M}' -]/gu, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, NAME_MAX_LENGTH);

  return name || null;
}

function normalizeIsoTimestamp(value: unknown): string | null {
  if (typeof value !== "string") return null;

  const parsed = Date.parse(value);

  return Number.isFinite(parsed) ? new Date(parsed).toISOString() : null;
}

function normalizeIsoDate(value: unknown): string | null {
  if (typeof value !== "string") return null;

  const trimmed = value.trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(trimmed);

  if (!match) return null;

  const parsed = Date.parse(match[0] + "T00:00:00.000Z");

  return Number.isFinite(parsed) ? match[0] : null;
}

function hourInTimeZone(now: Date, timeZone?: string | null): number {
  if (timeZone) {
    try {
      const hour = Number(
        new Intl.DateTimeFormat("en-US", {
          hour: "numeric",
          hourCycle: "h23",
          timeZone,
        }).format(now),
      );

      if (Number.isInteger(hour) && hour >= 0 && hour <= 23) return hour;
    } catch {
      return now.getUTCHours();
    }
  }

  return now.getUTCHours();
}

function greetingPartOfDay(now: Date, timeZone?: string | null): string {
  const hour = hourInTimeZone(now, timeZone);

  if (hour < 12) return "morning";
  if (hour < 18) return "afternoon";

  return "evening";
}

function isoDateInTimeZone(now: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    day: "2-digit",
    month: "2-digit",
    timeZone,
    year: "numeric",
  }).formatToParts(now);

  const part = (type: string) =>
    parts.find((entry) => entry.type === type)?.value ?? "";

  const year = part("year");
  const month = part("month");
  const day = part("day");

  if (
    !/^\d{4}$/.test(year) ||
    !/^\d{2}$/.test(month) ||
    !/^\d{2}$/.test(day)
  ) {
    throw new Error("Unable to read the welcome date");
  }

  return year + "-" + month + "-" + day;
}

export function welcomeLocalDate(
  now: Date,
  timeZone?: string | null,
): string {
  if (timeZone) {
    try {
      return isoDateInTimeZone(now, timeZone);
    } catch {
      return now.toISOString().slice(0, 10);
    }
  }

  return now.toISOString().slice(0, 10);
}

export function addWelcomeDays(isoDate: string, days: number): string {
  const base = Date.parse(isoDate + "T00:00:00.000Z");

  if (!Number.isFinite(base)) return isoDate;

  return new Date(base + days * DAY_MS).toISOString().slice(0, 10);
}

export function readWelcomeEnabled(rules: unknown): boolean {
  return !(isRecord(rules) && rules.welcomeEnabled === false);
}

function hasControlCharacter(value: string): boolean {
  for (const character of value) {
    const code = character.codePointAt(0) ?? 0;

    if (code < 0x20 || code === 0x7f) return true;
  }

  return false;
}

export function safeWelcomeActionUrl(value: unknown): string | null {
  if (typeof value !== "string") return null;

  const raw = value.trim();

  if (!raw || raw.length > HREF_MAX_LENGTH) return null;
  if (!raw.startsWith("/") || raw.startsWith("//")) return null;
  if (raw.includes("\\") || hasControlCharacter(raw)) return null;

  try {
    const url = new URL(raw, "https://welcome.invalid");

    if (url.origin !== "https://welcome.invalid") return null;

    return url.pathname + url.search + url.hash;
  } catch {
    return null;
  }
}

export function welcomeTaskHref(projectId: string | null): string | null {
  if (!projectId || !UUID_PATTERN.test(projectId)) return null;

  return pathsConfig.app.kanban + "/" + projectId;
}

function taskStatus(dueDate: string | null, today: string): WelcomeTaskStatus {
  if (!dueDate) return "open";
  if (dueDate < today) return "overdue";
  if (dueDate === today) return "due-today";

  return "upcoming";
}

function countSentence(
  count: number,
  singular: string,
  plural: string,
  verb: string,
): string {
  return count === 1
    ? count + " " + singular + " " + verb
    : count + " " + plural + " " + verb;
}

export function buildDeterministicGreeting(
  input: DeterministicGreetingInput,
): string {
  const counts = normalizeCounts(input.counts);
  const name = safeFirstName(input.firstName);
  const partOfDay = greetingPartOfDay(input.now, input.timeZone);
  const lead = name ? "Good " + partOfDay + ", " + name : "Good " + partOfDay;
  const sentences: string[] = [];

  if (counts.overdueTasks > 0) {
    sentences.push(
      countSentence(counts.overdueTasks, "task is", "tasks are", "overdue"),
    );
  }

  if (counts.dueTodayTasks > 0) {
    sentences.push(
      countSentence(counts.dueTodayTasks, "task is", "tasks are", "due today"),
    );
  }

  if (counts.expiringSoonProposals > 0) {
    sentences.push(
      countSentence(
        counts.expiringSoonProposals,
        "proposal expires",
        "proposals expire",
        "soon",
      ),
    );
  }

  if (counts.unreadNotifications > 0) {
    sentences.push(
      countSentence(
        counts.unreadNotifications,
        "unread notification is",
        "unread notifications are",
        "waiting",
      ),
    );
  }

  if (sentences.length === 0) {
    if (counts.openTasks > 0) {
      sentences.push(
        "You have " +
          counts.openTasks +
          " open " +
          (counts.openTasks === 1 ? "task" : "tasks") +
          " and nothing due today",
      );
    } else if (counts.pendingProposals > 0) {
      sentences.push(
        "You have " +
          counts.pendingProposals +
          " pending " +
          (counts.pendingProposals === 1 ? "proposal" : "proposals") +
          " awaiting your approval",
      );
    } else {
      sentences.push("You are all caught up");
    }
  }

  return lead + ". " + sentences.join(". ") + ".";
}

function sanitizeGreeting(value: unknown): string | null {
  if (typeof value !== "string") return null;

  const text = value
    .replace(/[*_`#>]+/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, WELCOME_GREETING_MAX_LENGTH)
    .trim();

  return text || null;
}

function buildNotificationItem(
  row: WelcomeNotificationRow,
): WelcomeNotificationItem {
  return {
    id: row.id,
    title: truncateText(row.title, TITLE_MAX_LENGTH),
    message: truncateText(row.message, MESSAGE_MAX_LENGTH),
    type: truncateText(row.type, TYPE_MAX_LENGTH),
    priority: row.priority
      ? truncateText(row.priority, PRIORITY_MAX_LENGTH)
      : null,
    createdAt: normalizeIsoTimestamp(row.created_at),
    actionUrl: safeWelcomeActionUrl(row.action_url),
  };
}

function buildTaskItem(
  row: WelcomeTaskRow,
  today: string,
): WelcomeTaskItem {
  const dueDate = normalizeIsoDate(row.due_date);

  return {
    id: row.id,
    title: truncateText(row.title, TITLE_MAX_LENGTH),
    projectId: row.project_id,
    priority: row.priority
      ? truncateText(row.priority, PRIORITY_MAX_LENGTH)
      : null,
    dueDate,
    status: taskStatus(dueDate, today),
    href: welcomeTaskHref(row.project_id),
  };
}

function buildProposalItem(
  row: WelcomeProposalRow,
  now: Date,
): WelcomeProposalItem | null {
  const expiresAt = normalizeIsoTimestamp(row.expires_at);

  if (!expiresAt) return null;

  return {
    proposalId: row.id,
    tool: truncateText(row.tool, TOOL_MAX_LENGTH),
    summary: truncateText(row.summary, SUMMARY_MAX_LENGTH),
    expiresAt,
    expiresInSeconds: Math.max(
      0,
      Math.ceil((Date.parse(expiresAt) - now.getTime()) / 1000),
    ),
  };
}

function compareTasks(left: WelcomeTaskItem, right: WelcomeTaskItem): number {
  if (left.dueDate === right.dueDate) return left.id.localeCompare(right.id);
  if (left.dueDate === null) return 1;
  if (right.dueDate === null) return -1;

  return left.dueDate < right.dueDate ? -1 : 1;
}

export function buildWelcomeBrief(input: WelcomeBriefInput): WelcomeBrief {
  const counts = normalizeCounts(input.counts);
  const today = welcomeLocalDate(input.now, input.timeZone);
  const nowMs = input.now.getTime();

  const notifications = input.notifications
    .map(buildNotificationItem)
    .sort((left, right) =>
      (right.createdAt ?? "").localeCompare(left.createdAt ?? ""),
    )
    .slice(0, WELCOME_NOTIFICATION_LIMIT);

  const tasks = input.tasks
    .map((row) => buildTaskItem(row, today))
    .sort(compareTasks)
    .slice(0, WELCOME_TASK_LIMIT);

  const proposals = input.proposals
    .map((row) => buildProposalItem(row, input.now))
    .filter(
      (item): item is WelcomeProposalItem =>
        item !== null && Date.parse(item.expiresAt) > nowMs,
    )
    .sort((left, right) => Date.parse(left.expiresAt) - Date.parse(right.expiresAt))
    .slice(0, WELCOME_PROPOSAL_LIMIT);

  const greeting =
    sanitizeGreeting(input.greeting) ??
    buildDeterministicGreeting({
      now: input.now,
      timeZone: input.timeZone,
      firstName: input.firstName,
      counts,
    });

  return {
    enabled: true,
    generatedAt: input.now.toISOString(),
    greeting,
    notifications: { unread: counts.unreadNotifications, items: notifications },
    tasks: {
      open: counts.openTasks,
      overdue: counts.overdueTasks,
      dueToday: counts.dueTodayTasks,
      upcoming: counts.upcomingTasks,
      items: tasks,
    },
    proposals: {
      pending: counts.pendingProposals,
      expiringSoon: counts.expiringSoonProposals,
      items: proposals,
    },
  };
}

export function hasWelcomeContent(counts: WelcomeBriefCounts): boolean {
  const normalized = normalizeCounts(counts);

  return (
    normalized.unreadNotifications > 0 ||
    normalized.openTasks > 0 ||
    normalized.pendingProposals > 0
  );
}

export async function generateWelcomeGreeting(
  input: GenerateWelcomeGreetingInput,
): Promise<string | null> {
  const counts = normalizeCounts(input.counts);
  const model = getAssistantModel(input.sessionId);

  const result = await generateText({
    model,
    system:
      "You write one short greeting for a member's daily briefing. Use only the supplied JSON counts. Plain text, no markdown, no lists, no questions, no emojis, at most 18 words.",
    prompt: JSON.stringify({
      firstName: safeFirstName(input.firstName),
      partOfDay: greetingPartOfDay(input.now, input.timeZone),
      unreadNotifications: counts.unreadNotifications,
      openTasks: counts.openTasks,
      overdueTasks: counts.overdueTasks,
      dueTodayTasks: counts.dueTodayTasks,
      upcomingTasks: counts.upcomingTasks,
      pendingProposals: counts.pendingProposals,
      expiringSoonProposals: counts.expiringSoonProposals,
    }),
    maxOutputTokens: 80,
    maxRetries: 0,
    temperature: 0.5,
    abortSignal: AbortSignal.timeout(WELCOME_GREETING_TIMEOUT_MS),
  });

  return sanitizeGreeting(result.text);
}
