import { cn } from "@codevs/ui";

import {
  getKanbanColumnTone,
  KANBAN_COLUMN_GLYPH_CLASS,
  KANBAN_COLUMN_ICON,
} from "@/components/home/kanban/kanban-column-meta";

export default function KanbanColumnGlyph({
  name,
  selected = false,
  className,
  strokeWidth = 1.8,
}: {
  name: string;
  selected?: boolean;
  className?: string;
  strokeWidth?: number;
}) {
  const tone = getKanbanColumnTone(name);
  const Icon = KANBAN_COLUMN_ICON[tone];

  return (
    <Icon
      aria-hidden="true"
      strokeWidth={strokeWidth}
      className={cn(
        "h-3.5 w-3.5 shrink-0",
        selected
          ? "text-[color:var(--cb-on-action)]"
          : KANBAN_COLUMN_GLYPH_CLASS[tone],
        className,
      )}
    />
  );
}
