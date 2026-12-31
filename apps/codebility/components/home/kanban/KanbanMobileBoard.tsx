"use client";

import { useEffect, useRef, useState } from "react";

import {
  ChartNoAxesColumn,
  MoreHorizontal,
  Palette,
  Trash2,
  Users,
} from "lucide-react";

import { cn } from "@codevs/ui";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@codevs/ui/dropdown-menu";

import KanbanBoardSummary from "@/components/home/kanban/KanbanBoardSummary";
import KanbanColumn from "@/components/home/kanban/KanbanColumn";
import KanbanColumnGlyph from "@/components/home/kanban/KanbanColumnGlyph";
import KanbanFiltersButton from "@/components/home/kanban/KanbanFiltersButton";
import KanbanMobileMembersSheet from "@/components/home/kanban/KanbanMobileMembersSheet";
import {
  getKanbanColumnTone,
  KANBAN_COLUMN_DOT_CLASS,
} from "@/components/home/kanban/kanban-column-meta";
import {
  getColumnColorSwatchBackground,
  normalizeColumnColor,
} from "@/constants/home/kanban/column-colors";
import { useModal } from "@/hooks/global/use-modal";
import { useKanbanMobileUiStore } from "@/hooks/global/use-kanban-mobile-ui";
import { useColumnActions } from "@/hooks/home/kanban/use-column-actions";
import { useKanbanColumnSwipe } from "@/hooks/home/kanban/use-kanban-column-swipe";
import {
  useKanbanStore,
  useKanbanStoreApi,
} from "@/providers/home/kanban/KanbanStoreProvider";
import { hasActiveKanbanTaskFilters } from "@/utils/home/kanban/filters";

const NO_TASKS: string[] = [];

const ICON_BUTTON_CLASS =
  "flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-gray-500 transition-colors hover:bg-gray-100 hover:text-gray-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--cb-focus-ring)] dark:text-[color:var(--cb-w60)] dark:hover:bg-[color:var(--cb-glass-hover)] dark:hover:text-[color:var(--cb-white)]";
const ACTIVE_ICON_BUTTON_CLASS =
  "bg-gray-100 text-gray-900 dark:bg-[color:var(--cb-glass-hover)] dark:text-[color:var(--cb-white)]";

function ColumnDot({
  name,
  color,
}: {
  name: string;
  color: string | undefined;
}) {
  const normalized = normalizeColumnColor(color);

  if (normalized !== "default") {
    return (
      <span
        aria-hidden="true"
        className="h-2 w-2 shrink-0 rounded-full"
        style={{ background: getColumnColorSwatchBackground(normalized) }}
      />
    );
  }

  return (
    <span
      aria-hidden="true"
      className={cn(
        "h-2 w-2 shrink-0 rounded-full",
        KANBAN_COLUMN_DOT_CLASS[getKanbanColumnTone(name)],
      )}
    />
  );
}

export default function KanbanMobileBoard({
  canManage,
  currentUserId,
}: {
  canManage: boolean;
  currentUserId: string | null;
}) {
  const columnOrder = useKanbanStore((state) => state.columnOrder);
  const columnsById = useKanbanStore((state) => state.columnsById);
  const taskIdsByColumn = useKanbanStore((state) => state.taskIdsByColumn);
  const taskTotalsByColumn = useKanbanStore(
    (state) => state.taskTotalsByColumn,
  );
  const boardId = useKanbanStore((state) => state.boardId);
  const projectId = useKanbanStore((state) => state.projectId);
  const filters = useKanbanStore((state) => state.filters);
  const filtering = useKanbanStore((state) => state.filtering);
  const selectedColumnId = useKanbanMobileUiStore(
    (state) => state.selectedColumnId,
  );
  const setSelectedColumnId = useKanbanMobileUiStore(
    (state) => state.setSelectedColumnId,
  );
  const onOpen = useModal((state) => state.onOpen);
  const api = useKanbanStoreApi();
  const { confirmDeleteColumn } = useColumnActions();
  const [showSummary, setShowSummary] = useState(false);
  const [membersOpen, setMembersOpen] = useState(false);
  const activeChipRef = useRef<HTMLButtonElement | null>(null);

  const activeColumnId =
    selectedColumnId && columnOrder.includes(selectedColumnId)
      ? selectedColumnId
      : (columnOrder[0] ?? null);
  const activeColumn = activeColumnId
    ? columnsById[activeColumnId]
    : undefined;
  const filtersActive = hasActiveKanbanTaskFilters(filters);

  const countsByColumn: Record<string, number> = {};

  for (const columnId of columnOrder) {
    const loadedTaskIds = taskIdsByColumn[columnId] ?? NO_TASKS;
    countsByColumn[columnId] =
      taskTotalsByColumn[columnId]?.cards ?? loadedTaskIds.length;
  }

  const visibleTotal = columnOrder.reduce(
    (total, columnId) => total + (countsByColumn[columnId] ?? 0),
    0,
  );

  const swipeHandlers = useKanbanColumnSwipe({
    columnOrder,
    activeColumnId,
    onSelectColumn: setSelectedColumnId,
  });

  useEffect(() => {
    if (!activeColumnId) return;

    activeChipRef.current?.scrollIntoView({
      block: "nearest",
      inline: "nearest",
    });
  }, [activeColumnId]);

  if (!activeColumnId || !activeColumn) return null;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div
        data-testid="kanban-mobile-meta"
        className="flex shrink-0 items-center justify-between gap-2 px-4 pb-3 pt-2.5"
      >
        <div className="flex min-w-0 items-center gap-2">
          <span className="whitespace-nowrap text-[13px] font-medium leading-4 text-gray-600 dark:text-[color:var(--cb-w75)]">
            {filtering
              ? "Updating tasks..."
              : `${visibleTotal} ${visibleTotal === 1 ? "task" : "tasks"}`}
          </span>
          {filtersActive ? (
            <button
              type="button"
              onClick={() => api.clearFilters()}
              className="rounded-md px-1 text-[12px] leading-4 text-[color:var(--cb-violet)] transition-colors hover:text-[color:var(--cb-violet-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--cb-focus-ring)] dark:text-[color:var(--cb-p200)] dark:hover:text-[color:var(--cb-white)]"
            >
              Clear
            </button>
          ) : null}
        </div>
        <div className="flex shrink-0 items-center gap-0.5">
          <button
            type="button"
            aria-label={showSummary ? "Hide board summary" : "Show board summary"}
            aria-pressed={showSummary}
            title="Board summary"
            className={cn(
              ICON_BUTTON_CLASS,
              showSummary && ACTIVE_ICON_BUTTON_CLASS,
            )}
            onClick={() => setShowSummary((current) => !current)}
          >
            <ChartNoAxesColumn
              className="h-[18px] w-[18px]"
              strokeWidth={1.6}
              aria-hidden="true"
            />
          </button>
          <KanbanFiltersButton variant="icon" />
          <button
            type="button"
            aria-label="Project members"
            title="Members"
            className={ICON_BUTTON_CLASS}
            onClick={() => setMembersOpen(true)}
          >
            <Users
              className="h-[18px] w-[18px]"
              strokeWidth={1.6}
              aria-hidden="true"
            />
          </button>
          {canManage ? (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  aria-label="Column options"
                  title="Column options"
                  className={ICON_BUTTON_CLASS}
                >
                  <MoreHorizontal
                    className="h-[18px] w-[18px]"
                    strokeWidth={1.6}
                    aria-hidden="true"
                  />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent
                align="end"
                className="w-56 border-[color:var(--cb-panel-field-border)] bg-[color:var(--cb-panel-bg)] text-[color:var(--cb-white)]"
              >
                <DropdownMenuLabel className="flex items-center gap-2 text-[12px] font-medium text-[color:var(--cb-w60)]">
                  <ColumnDot
                    name={activeColumn.name}
                    color={activeColumn.color}
                  />
                  <span className="truncate">{activeColumn.name}</span>
                </DropdownMenuLabel>
                <DropdownMenuItem
                  onSelect={() =>
                    onOpen("columnCreateDrawer", {
                      boardId,
                      columnId: activeColumnId,
                    })
                  }
                  className="gap-2 focus:bg-[color:var(--cb-glass-hover)] focus:text-[color:var(--cb-white)]"
                >
                  <Palette aria-hidden="true" className="h-4 w-4" />
                  Edit column
                </DropdownMenuItem>
                <DropdownMenuItem
                  onSelect={() => confirmDeleteColumn(activeColumnId)}
                  className="gap-2 text-[color:var(--cb-panel-danger-text)] focus:bg-red-500/10 focus:text-red-300"
                >
                  <Trash2 aria-hidden="true" className="h-4 w-4" />
                  Delete column
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          ) : null}
        </div>
      </div>

      {showSummary ? (
        <div className="shrink-0 px-4 pb-3">
          <KanbanBoardSummary compact />
        </div>
      ) : null}

      <div
        role="tablist"
        aria-label="Board columns"
        className="scrollbar-hide flex shrink-0 gap-2 overflow-x-auto px-4 pb-2"
      >
        {columnOrder.map((columnId) => {
          const column = columnsById[columnId];
          if (!column) return null;

          const selected = columnId === activeColumnId;
          const count = countsByColumn[columnId] ?? 0;

          return (
            <button
              key={columnId}
              ref={selected ? activeChipRef : undefined}
              id={`kanban-mobile-tab-${columnId}`}
              type="button"
              role="tab"
              aria-selected={selected}
              aria-controls={`kanban-mobile-panel-${columnId}`}
              onClick={() => {
                setSelectedColumnId(columnId);
              }}
              className={cn(
                "flex h-8 shrink-0 items-center gap-1.5 rounded-full border px-2.5 text-[12px] font-medium leading-4 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--cb-focus-ring)]",
                selected
                  ? "border-transparent bg-[color:var(--cb-violet)] text-[color:var(--cb-on-action)]"
                  : "border-gray-200 bg-white/80 text-gray-600 hover:bg-gray-100 hover:text-gray-900 dark:border-[color:var(--cb-border)] dark:bg-[color:var(--cb-glass)] dark:text-[color:var(--cb-w75)] dark:hover:bg-[color:var(--cb-glass-hover)] dark:hover:text-[color:var(--cb-white)]",
              )}
            >
              <KanbanColumnGlyph name={column.name} selected={selected} />
              <span className="max-w-[140px] truncate">{column.name}</span>
              <span
                className={cn(
                  "flex h-[18px] min-w-[18px] items-center justify-center rounded-full px-1 text-[10px] font-semibold tabular-nums",
                  selected
                    ? "bg-black/20 text-[color:var(--cb-on-action)]"
                    : "bg-gray-100 text-gray-600 dark:bg-[color:var(--cb-board-pill-bg)] dark:text-[color:var(--cb-w60)]",
                )}
              >
                {count}
              </span>
            </button>
          );
        })}
      </div>

      <div
        id={`kanban-mobile-panel-${activeColumnId}`}
        role="tabpanel"
        aria-labelledby={`kanban-mobile-tab-${activeColumnId}`}
        className="touch-pan-y min-h-0 flex-1 pb-3"
        {...swipeHandlers}
      >
        <KanbanColumn
          columnId={activeColumnId}
          canManage={canManage}
          currentUserId={currentUserId}
          mobile
          emptyLabel={
            filtersActive || filtering ? "No matching tasks" : "No tasks yet"
          }
        />
      </div>

      <KanbanMobileMembersSheet
        open={membersOpen}
        onOpenChange={setMembersOpen}
        projectId={projectId}
      />
    </div>
  );
}
