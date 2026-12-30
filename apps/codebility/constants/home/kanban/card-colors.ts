import type { TaskCardColor } from "@/types/home/kanban/kanban";

export const TASK_CARD_COLOR_IDS = [
  "default",
  "blue",
  "violet",
  "teal",
  "amber",
  "rose",
] as const;

export const DEFAULT_TASK_CARD_COLOR: TaskCardColor = "default";

export interface TaskCardColorOption {
  id: TaskCardColor;
  label: string;
}

export const TASK_CARD_COLORS: readonly TaskCardColorOption[] = [
  { id: "default", label: "Default" },
  { id: "blue", label: "Blue" },
  { id: "violet", label: "Violet" },
  { id: "teal", label: "Teal" },
  { id: "amber", label: "Amber" },
  { id: "rose", label: "Rose" },
];

export function normalizeTaskCardColor(value: unknown): TaskCardColor {
  return typeof value === "string" &&
    (TASK_CARD_COLOR_IDS as readonly string[]).includes(value)
    ? (value as TaskCardColor)
    : DEFAULT_TASK_CARD_COLOR;
}

export function getTaskCardColorBackground(color: TaskCardColor): string {
  return "var(--cb-board-card-" + color + ")";
}

export function getTaskCardColorLabel(color: TaskCardColor): string {
  return (
    TASK_CARD_COLORS.find((option) => option.id === color)?.label ?? "Default"
  );
}
