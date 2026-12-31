import type { LucideIcon } from "lucide-react";
import { CheckCircle2, Circle, CircleDot, Clock } from "lucide-react";

export type KanbanColumnTone = "progress" | "review" | "done" | "neutral";

export function getKanbanColumnTone(name: string): KanbanColumnTone {
  const normalized = name.toLowerCase();

  if (normalized.includes("progress")) return "progress";
  if (normalized.includes("review")) return "review";
  if (normalized.includes("done") || normalized.includes("complete")) {
    return "done";
  }

  return "neutral";
}

export function isCompletedColumnName(name: string): boolean {
  return getKanbanColumnTone(name) === "done";
}

export const KANBAN_COLUMN_DOT_CLASS: Record<KanbanColumnTone, string> = {
  progress: "bg-[color:var(--cb-cyan)]",
  review: "bg-[color:var(--cb-board-review)]",
  done: "bg-[color:var(--cb-success)]",
  neutral: "bg-[color:var(--cb-w40)]",
};

export const KANBAN_COLUMN_ICON: Record<KanbanColumnTone, LucideIcon> = {
  progress: Clock,
  review: CircleDot,
  done: CheckCircle2,
  neutral: Circle,
};

export const KANBAN_COLUMN_GLYPH_CLASS: Record<KanbanColumnTone, string> = {
  progress: "text-cyan-600 dark:text-[color:var(--cb-cyan)]",
  review: "text-amber-600 dark:text-[color:var(--cb-board-review)]",
  done: "text-emerald-600 dark:text-[color:var(--cb-success)]",
  neutral: "text-gray-500 dark:text-[color:var(--cb-w60)]",
};

export const KANBAN_COLUMN_ACCENT_TEXT_CLASS: Record<KanbanColumnTone, string> = {
  progress: "text-[color:var(--cb-cyan)]",
  review: "text-[color:var(--cb-board-review)]",
  done: "text-[color:var(--cb-success)]",
  neutral: "text-[color:var(--cb-w60)]",
};

export const KANBAN_COLUMN_ACCENT_BORDER_CLASS: Record<
  KanbanColumnTone,
  string
> = {
  progress: "border-[color:var(--cb-cyan)]",
  review: "border-[color:var(--cb-board-review)]",
  done: "border-[color:var(--cb-success)]",
  neutral: "border-[color:var(--cb-w60)]",
};
