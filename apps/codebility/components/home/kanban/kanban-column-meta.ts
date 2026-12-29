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
