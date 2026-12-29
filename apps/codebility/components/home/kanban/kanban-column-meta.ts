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
  progress: "bg-cyan-400 shadow-[0_0_0_3px_rgba(34,211,238,0.16)]",
  review: "bg-amber-400 shadow-[0_0_0_3px_rgba(251,191,36,0.16)]",
  done: "bg-emerald-400 shadow-[0_0_0_3px_rgba(52,211,153,0.16)]",
  neutral: "bg-slate-400 shadow-[0_0_0_3px_rgba(148,163,184,0.16)]",
};
