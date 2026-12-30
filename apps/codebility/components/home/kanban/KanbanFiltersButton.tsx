"use client";

import { ListFilter, Loader2 } from "lucide-react";

import { useModal } from "@/hooks/global/use-modal";
import { useKanbanStore } from "@/providers/home/kanban/KanbanStoreProvider";
import {
  countActiveKanbanTaskFilters,
  hasActiveKanbanTaskFilters,
} from "@/utils/home/kanban/filters";

import { cn } from "@codevs/ui";

const ICON_BUTTON_CLASS =
  "relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-gray-500 transition-colors hover:bg-gray-100 hover:text-gray-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--cb-focus-ring)] dark:text-[color:var(--cb-w60)] dark:hover:bg-[color:var(--cb-glass-hover)] dark:hover:text-[color:var(--cb-white)]";
const LABELED_BUTTON_CLASS =
  "relative inline-flex h-9 shrink-0 items-center justify-center gap-2 rounded-full px-3 text-[13px] font-medium leading-4 text-gray-500 transition-colors hover:bg-gray-100 hover:text-gray-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--cb-focus-ring)] dark:text-[color:var(--cb-w60)] dark:hover:bg-[color:var(--cb-glass-hover)] dark:hover:text-[color:var(--cb-white)]";
const ACTIVE_BUTTON_CLASS =
  "bg-gray-100 text-gray-900 dark:bg-[color:var(--cb-glass-hover)] dark:text-[color:var(--cb-white)]";
const BADGE_CLASS =
  "flex h-4 min-w-4 items-center justify-center rounded-full bg-[color:var(--cb-violet)] px-1 text-[10px] font-semibold leading-none tabular-nums text-[color:var(--cb-on-action)]";

export default function KanbanFiltersButton({
  variant = "icon",
}: {
  variant?: "icon" | "labeled";
}) {
  const onOpen = useModal((state) => state.onOpen);
  const filters = useKanbanStore((state) => state.filters);
  const filtering = useKanbanStore((state) => state.filtering);
  const activeCount = countActiveKanbanTaskFilters(filters);
  const active = hasActiveKanbanTaskFilters(filters);
  const labeled = variant === "labeled";

  return (
    <button
      type="button"
      onClick={() => onOpen("kanbanFiltersDrawer")}
      aria-label="Filter tasks"
      aria-busy={filtering}
      aria-haspopup="dialog"
      title={
        activeCount > 0
          ? `Filter tasks (${activeCount} active)`
          : "Filter tasks"
      }
      className={cn(
        labeled ? LABELED_BUTTON_CLASS : ICON_BUTTON_CLASS,
        active && ACTIVE_BUTTON_CLASS,
      )}
    >
      {filtering ? (
        <Loader2
          aria-hidden="true"
          className="h-[18px] w-[18px] animate-spin"
          strokeWidth={1.6}
        />
      ) : (
        <ListFilter
          aria-hidden="true"
          className="h-[18px] w-[18px]"
          strokeWidth={1.6}
        />
      )}
      {labeled ? <span>Filters</span> : null}
      {activeCount > 0 ? (
        <span
          aria-hidden="true"
          className={cn(
            BADGE_CLASS,
            labeled ? "" : "absolute -right-0.5 -top-0.5 shadow-sm",
          )}
        >
          {activeCount}
        </span>
      ) : null}
    </button>
  );
}
