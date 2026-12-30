import type { KanbanColumnColor } from "@/types/home/kanban/kanban";

import {
  getTaskCardColorBackground,
  getTaskCardColorLabel,
  normalizeTaskCardColor,
  TASK_CARD_COLORS,
  TASK_CARD_COLOR_IDS,
} from "./card-colors";

export const COLUMN_COLOR_IDS = TASK_CARD_COLOR_IDS;

export const DEFAULT_COLUMN_COLOR: KanbanColumnColor = "default";

export const COLUMN_COLORS = TASK_CARD_COLORS;

export function normalizeColumnColor(value: unknown): KanbanColumnColor {
  return normalizeTaskCardColor(value);
}

export function getColumnColorBackground(color: KanbanColumnColor): string {
  return "var(--cb-board-column-" + color + ")";
}

export function getColumnColorSwatchBackground(
  color: KanbanColumnColor,
): string {
  return getTaskCardColorBackground(color);
}

export function getColumnColorLabel(color: KanbanColumnColor): string {
  return getTaskCardColorLabel(color);
}
