import type { HomeWelcomeStats, TaskStatusTone } from "@/types/home/dashboard";

const MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

const DONE_COLUMN_NAMES = new Set(["done", "completed", "complete"]);

const AVATAR_COLORS = [
  "bg-purple-600",
  "bg-blue-600",
  "bg-pink-600",
  "bg-cyan-600",
  "bg-emerald-600",
  "bg-amber-600",
];

const ANNOUNCEMENT_CATEGORY_LABELS: Record<string, string> = {
  "whats-new": "What's new",
  "under-maintenance": "Maintenance",
  "connect-with-us": "Community",
};

interface DateParts {
  year: number;
  month: number;
  day: number;
}

function dateParts(value: string | null | undefined): DateParts | null {
  if (!value) return null;

  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);

  if (month < 1 || month > 12 || day < 1 || day > 31) return null;

  return { year, month, day };
}

function compactColumnName(columnName: string | null | undefined): string {
  return (columnName ?? "").trim().toLowerCase().replace(/[^a-z0-9]/g, "");
}

export function isDoneColumn(columnName: string | null | undefined): boolean {
  return DONE_COLUMN_NAMES.has(compactColumnName(columnName));
}

export function formatShortDate(value: string | null | undefined): string {
  const parts = dateParts(value);
  return parts ? `${MONTHS[parts.month - 1]} ${parts.day}` : "";
}

export function formatProjectPeriod(
  start: string | null | undefined,
  end: string | null | undefined,
): string {
  const startParts = dateParts(start);
  const endParts = dateParts(end);

  if (!startParts && !endParts) return "";
  if (!startParts) return formatShortDate(end);
  if (!endParts) return formatShortDate(start);

  if (
    startParts.year === endParts.year &&
    startParts.month === endParts.month &&
    startParts.day === endParts.day
  ) {
    return formatShortDate(start);
  }

  if (startParts.year === endParts.year) {
    return `${formatShortDate(start)} – ${formatShortDate(end)}`;
  }

  return `${formatShortDate(start)}, ${startParts.year} – ${formatShortDate(end)}, ${endParts.year}`;
}

export function deriveProjectBadge(
  name: string,
  projectCode: string | null | undefined,
): string {
  const code = projectCode?.trim();
  if (code) return code.toUpperCase();

  const words = name
    .trim()
    .split(/\s+/)
    .map((word) => word.replace(/[^A-Za-z0-9]/g, ""))
    .filter(Boolean);

  if (words.length === 0) return "PRJ";

  if (words.length === 1) {
    const word = words[0] ?? "";
    return word.slice(0, 3).toUpperCase() || "PRJ";
  }

  if (words.length === 2 && words.every((word) => word.length <= 2)) {
    return words.join("").slice(0, 4).toUpperCase();
  }

  return (
    words
      .slice(0, 4)
      .map((word) => word[0] ?? "")
      .join("")
      .toUpperCase() || "PRJ"
  );
}

export function selectCurrentSprint<
  T extends { start_at: string; end_at: string },
>(sprints: T[], now: Date = new Date()): T | null {
  if (sprints.length === 0) return null;

  const time = now.getTime();
  const active = sprints.filter((sprint) => {
    const start = Date.parse(sprint.start_at);
    const end = Date.parse(sprint.end_at);
    return (
      Number.isFinite(start) &&
      Number.isFinite(end) &&
      start <= time &&
      time <= end
    );
  });
  const pool = active.length > 0 ? active : sprints;

  return [...pool].sort((left, right) => {
    const leftStart = Date.parse(left.start_at);
    const rightStart = Date.parse(right.start_at);
    return (
      (Number.isFinite(rightStart) ? rightStart : 0) -
      (Number.isFinite(leftStart) ? leftStart : 0)
    );
  })[0] ?? null;
}

export function formatProjectProgress(
  done: number,
  total: number,
  hasBoard = true,
): { progress: number; subtitle: string } {
  if (!hasBoard) return { progress: 0, subtitle: "No board yet" };

  const safeTotal = Math.max(0, Math.trunc(total));
  if (safeTotal === 0) return { progress: 0, subtitle: "No tasks yet" };

  const safeDone = Math.min(Math.max(0, Math.trunc(done)), safeTotal);
  const progress = Math.round((safeDone / safeTotal) * 100);

  return {
    progress,
    subtitle: `${progress}% · ${safeDone} of ${safeTotal} ${safeTotal === 1 ? "task" : "tasks"} done`,
  };
}

export function normalizeTaskStatus(columnName: string | null | undefined): {
  label: string;
  tone: TaskStatusTone;
} {
  const compact = compactColumnName(columnName);

  if (DONE_COLUMN_NAMES.has(compact)) return { label: "Done", tone: "done" };
  if (compact.includes("review") || compact === "qa") {
    return { label: "In Review", tone: "review" };
  }
  if (compact.includes("progress") || compact.includes("doing")) {
    return { label: "In Progress", tone: "todo" };
  }
  if (compact.includes("backlog")) return { label: "Backlog", tone: "todo" };
  if (compact === "todo" || compact === "todos") {
    return { label: "To Do", tone: "todo" };
  }

  const label = columnName?.trim() ?? "";
  return { label: label.length > 0 ? label : "To Do", tone: "todo" };
}

export function formatTaskDueLabel(
  value: string | null | undefined,
  now: Date = new Date(),
): string {
  const parts = dateParts(value);
  if (!parts) return "No due date";

  const dueTime = Date.UTC(parts.year, parts.month - 1, parts.day);
  const todayTime = Date.UTC(
    now.getUTCFullYear(),
    now.getUTCMonth(),
    now.getUTCDate(),
  );
  const differenceDays = Math.round((dueTime - todayTime) / 86_400_000);

  if (differenceDays < 0) {
    return `Overdue · ${formatShortDate(value)}`;
  }
  if (differenceDays === 0) return "Due today";
  if (differenceDays === 1) return "Due tomorrow";
  return `Due ${formatShortDate(value)}`;
}

export function buildTaskHref(
  projectId: string | null | undefined,
  sprintId: string | null | undefined,
): string | null {
  if (!projectId) return null;
  return sprintId
    ? `/home/kanban/${projectId}/${sprintId}`
    : `/home/kanban/${projectId}`;
}

export function stripHtmlToText(
  html: string | null | undefined,
  maxLength = 150,
): string {
  if (!html) return "";

  const text = html
    .replace(/<(script|style)[^>]*>[\s\S]*?<\/\1>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, "\"")
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_, code: string) =>
      String.fromCharCode(Number(code)),
    )
    .replace(/&#x([0-9a-f]+);/gi, (_, code: string) =>
      String.fromCharCode(parseInt(code, 16)),
    )
    .replace(/\s+/g, " ")
    .trim();

  if (text.length <= maxLength) return text;

  const sliced = text.slice(0, maxLength);
  const lastSpace = sliced.lastIndexOf(" ");
  const shortened = lastSpace > maxLength * 0.6 ? sliced.slice(0, lastSpace) : sliced;

  return `${shortened.trimEnd()}…`;
}

export function formatRelativeActivityTime(
  value: string | null | undefined,
  now: Date = new Date(),
): string {
  const time = value ? Date.parse(value) : Number.NaN;
  if (!Number.isFinite(time)) return "";

  const minutes = Math.floor(Math.max(0, now.getTime() - time) / 60_000);
  if (minutes < 1) return "Just now";
  if (minutes < 60) return `${minutes}m ago`;

  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;

  const days = Math.floor(hours / 24);
  if (days === 1) return "Yesterday";
  if (days < 7) return `${days}d ago`;

  const date = new Date(time);
  return `${MONTHS[date.getUTCMonth()]} ${date.getUTCDate()}`;
}

export function formatAnnouncementMeta(
  category: string | null | undefined,
  updatedAt: string | null | undefined,
): string {
  const rawCategory = category?.trim() ?? "";
  const key = rawCategory.toLowerCase();
  const label = key
    ? (ANNOUNCEMENT_CATEGORY_LABELS[key] ??
      rawCategory
        .replace(/[-_]+/g, " ")
        .replace(/\b\w/g, (letter) => letter.toUpperCase()))
    : "Announcement";
  const date = formatShortDate(updatedAt);

  return date ? `${label} · ${date}` : label;
}

export function buildWelcomeSummary(stats: HomeWelcomeStats): string {
  const projectText =
    stats.projectCount === 1 ? "1 project" : `${stats.projectCount} projects`;
  const extras: string[] = [];

  if (stats.applicantsWaiting !== null && stats.applicantsWaiting > 0) {
    extras.push(
      `${stats.applicantsWaiting} ${
        stats.applicantsWaiting === 1 ? "applicant" : "applicants"
      } waiting`,
    );
  }

  if (stats.tasksDueSoon > 0) {
    extras.push(
      `${stats.tasksDueSoon} ${
        stats.tasksDueSoon === 1 ? "task" : "tasks"
      } due soon`,
    );
  }

  let opening =
    stats.projectCount > 0
      ? `You're part of ${projectText} this week`
      : "You're getting started this week";

  if (extras.length > 0) {
    opening += ` with ${
      extras.length === 2 ? `${extras[0]} and ${extras[1]}` : extras[0]
    }`;
  }

  return `${opening}. Here's your week at a glance.`;
}

export function getActivityColumnId(value: unknown): string | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return null;
  }

  const columnId = (value as Record<string, unknown>).columnId;
  return typeof columnId === "string" && columnId.length > 0 ? columnId : null;
}

export function getActivityActionText(
  type: string,
  title: string,
  oldValue: unknown,
  newValue: unknown,
  columnNames: Map<string, string>,
): string {
  const normalizedType = type.toLowerCase();
  const taskTitle = title.trim() || "a task";
  const oldColumn = columnNames.get(getActivityColumnId(oldValue) ?? "");
  const newColumn = columnNames.get(getActivityColumnId(newValue) ?? "");

  if (normalizedType.includes("moved")) {
    if (oldColumn && newColumn) {
      if (oldColumn === newColumn) {
        return `reordered "${taskTitle}" in ${newColumn}`;
      }
      return `moved "${taskTitle}" from ${oldColumn} to ${newColumn}`;
    }
    if (newColumn) return `moved "${taskTitle}" to ${newColumn}`;
    return `moved "${taskTitle}"`;
  }

  if (normalizedType.includes("created")) return `created "${taskTitle}"`;
  if (normalizedType.includes("comment")) {
    return `commented on "${taskTitle}"`;
  }
  if (normalizedType.includes("checklist")) {
    return `updated the checklist on "${taskTitle}"`;
  }

  return `updated "${taskTitle}"`;
}

export function getInitials(
  firstName: string | null | undefined,
  lastName: string | null | undefined,
): string {
  const initials = [firstName, lastName]
    .map((name) => name?.trim()[0] ?? "")
    .join("")
    .toUpperCase();

  return initials || "?";
}

export function getAvatarColor(seed: string): string {
  let hash = 0;
  for (const character of seed) {
    hash = (hash * 31 + character.charCodeAt(0)) >>> 0;
  }
  return AVATAR_COLORS[hash % AVATAR_COLORS.length] ?? "bg-purple-600";
}
