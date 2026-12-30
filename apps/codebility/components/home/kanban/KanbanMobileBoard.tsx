"use client";

import { useEffect, useState } from "react";

import {
  ChartNoAxesColumn,
  ListFilter,
  MoreHorizontal,
  Palette,
  Plus,
  Trash2,
  Users,
} from "lucide-react";

import { cn } from "@codevs/ui";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@codevs/ui/dropdown-menu";

import KanbanBoardSummary from "@/components/home/kanban/KanbanBoardSummary";
import KanbanColumn from "@/components/home/kanban/KanbanColumn";
import KanbanMobileMembersSheet from "@/components/home/kanban/KanbanMobileMembersSheet";
import {
  getKanbanColumnTone,
  KANBAN_COLUMN_DOT_CLASS,
} from "@/components/home/kanban/kanban-column-meta";
import { PRIORITY_LEVELS } from "@/constants/home/kanban/kanban";
import {
  getColumnColorSwatchBackground,
  normalizeColumnColor,
} from "@/constants/home/kanban/column-colors";
import { useModal } from "@/hooks/global/use-modal";
import { useKanbanMobileUiStore } from "@/hooks/global/use-kanban-mobile-ui";
import { useColumnActions } from "@/hooks/home/kanban/use-column-actions";
import {
  useKanbanStore,
  useKanbanStoreApi,
} from "@/providers/home/kanban/KanbanStoreProvider";
import {
  ALL_TASK_PRIORITIES,
  filterKanbanTaskIds,
  isKanbanTaskFilterActive,
} from "@/utils/home/kanban/mobile-filters";

const NO_TASKS: string[] = [];

const ICON_BUTTON_CLASS =
  "flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-gray-500 transition-colors hover:bg-gray-100 hover:text-gray-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--cb-focus-ring)] dark:text-[color:var(--cb-w60)] dark:hover:bg-[color:var(--cb-glass-hover)] dark:hover:text-[color:var(--cb-white)]";
const ACTIVE_ICON_BUTTON_CLASS =
  "bg-gray-100 text-gray-900 dark:bg-[color:var(--cb-glass-hover)] dark:text-[color:var(--cb-white)]";

function capitalize(value: string) {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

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
  const tasksById = useKanbanStore((state) => state.tasksById);
  const taskTotalsByColumn = useKanbanStore(
    (state) => state.taskTotalsByColumn,
  );
  const boardId = useKanbanStore((state) => state.boardId);
  const projectId = useKanbanStore((state) => state.projectId);
  const searchQuery = useKanbanMobileUiStore((state) => state.searchQuery);
  const clearSearch = useKanbanMobileUiStore((state) => state.clearSearch);
  const onOpen = useModal((state) => state.onOpen);
  const api = useKanbanStoreApi();
  const { confirmDeleteColumn } = useColumnActions();
  const [selectedColumnId, setSelectedColumnId] = useState<string | null>(null);
  const [priorityFilter, setPriorityFilter] = useState<string>(
    ALL_TASK_PRIORITIES,
  );
  const [showSummary, setShowSummary] = useState(false);
  const [membersOpen, setMembersOpen] = useState(false);

  const activeColumnId =
    selectedColumnId && columnOrder.includes(selectedColumnId)
      ? selectedColumnId
      : (columnOrder[0] ?? null);
  const activeColumn = activeColumnId
    ? columnsById[activeColumnId]
    : undefined;
  const filterActive = isKanbanTaskFilterActive(searchQuery, priorityFilter);

  const countsByColumn: Record<string, number> = {};

  for (const columnId of columnOrder) {
    const loadedTaskIds = taskIdsByColumn[columnId] ?? NO_TASKS;

    countsByColumn[columnId] = filterActive
      ? filterKanbanTaskIds(
          loadedTaskIds,
          tasksById,
          searchQuery,
          priorityFilter,
        ).length
      : (taskTotalsByColumn[columnId]?.cards ?? loadedTaskIds.length);
  }

  const visibleTaskIds =
    activeColumnId && filterActive
      ? filterKanbanTaskIds(
          taskIdsByColumn[activeColumnId] ?? NO_TASKS,
          tasksById,
          searchQuery,
          priorityFilter,
        )
      : undefined;

  const visibleTotal = columnOrder.reduce(
    (total, columnId) => total + (countsByColumn[columnId] ?? 0),
    0,
  );
  const hasUnloadedTasks = columnOrder.some((columnId) => {
    const loaded = (taskIdsByColumn[columnId] ?? NO_TASKS).length;
    return (taskTotalsByColumn[columnId]?.cards ?? loaded) > loaded;
  });

  useEffect(() => {
    if (!filterActive || !hasUnloadedTasks) return;

    for (const columnId of columnOrder) {
      const loaded = (taskIdsByColumn[columnId] ?? NO_TASKS).length;
      const total = taskTotalsByColumn[columnId]?.cards ?? loaded;

      if (total > loaded) {
        void api.loadMoreTasks(columnId);
      }
    }
  }, [
    api,
    columnOrder,
    filterActive,
    hasUnloadedTasks,
    taskIdsByColumn,
    taskTotalsByColumn,
  ]);

  function clearFilters() {
    setPriorityFilter(ALL_TASK_PRIORITIES);
    clearSearch();
  }

  if (!activeColumnId || !activeColumn) return null;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex shrink-0 items-center justify-between gap-2 px-4 pb-3">
        <div className="flex min-w-0 items-center gap-2">
          <span className="whitespace-nowrap text-[13px] font-medium leading-4 text-gray-600 dark:text-[color:var(--cb-w75)]">
            {visibleTotal} {visibleTotal === 1 ? "task" : "tasks"}
          </span>
          {filterActive ? (
            <button
              type="button"
              onClick={clearFilters}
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
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                aria-label="Filter by priority"
                title="Filter by priority"
                className={cn(
                  ICON_BUTTON_CLASS,
                  filterActive && ACTIVE_ICON_BUTTON_CLASS,
                )}
              >
                <ListFilter
                  className="h-[18px] w-[18px]"
                  strokeWidth={1.6}
                  aria-hidden="true"
                />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent
              align="end"
              className="w-48 border-[color:var(--cb-panel-field-border)] bg-[color:var(--cb-panel-bg)] text-[color:var(--cb-white)]"
            >
              <DropdownMenuLabel className="text-[11px] uppercase tracking-wide text-[color:var(--cb-w40)]">
                Priority
              </DropdownMenuLabel>
              <DropdownMenuRadioGroup
                value={priorityFilter}
                onValueChange={setPriorityFilter}
              >
                <DropdownMenuRadioItem
                  value={ALL_TASK_PRIORITIES}
                  className="focus:bg-[color:var(--cb-glass-hover)] focus:text-[color:var(--cb-white)]"
                >
                  All priorities
                </DropdownMenuRadioItem>
                {PRIORITY_LEVELS.map((level) => (
                  <DropdownMenuRadioItem
                    key={level}
                    value={level}
                    className="focus:bg-[color:var(--cb-glass-hover)] focus:text-[color:var(--cb-white)]"
                  >
                    {capitalize(level)}
                  </DropdownMenuRadioItem>
                ))}
              </DropdownMenuRadioGroup>
            </DropdownMenuContent>
          </DropdownMenu>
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
                  aria-label="Board and column options"
                  title="Board options"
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
                <DropdownMenuLabel className="text-[11px] uppercase tracking-wide text-[color:var(--cb-w40)]">
                  Board
                </DropdownMenuLabel>
                <DropdownMenuItem
                  onSelect={() =>
                    onOpen("taskCreateDrawer", { columnId: activeColumnId })
                  }
                  className="gap-2 focus:bg-[color:var(--cb-glass-hover)] focus:text-[color:var(--cb-white)]"
                >
                  <Plus aria-hidden="true" className="h-4 w-4" />
                  Add task
                </DropdownMenuItem>
                <DropdownMenuItem
                  onSelect={() => onOpen("columnCreateDrawer", { boardId })}
                  className="gap-2 focus:bg-[color:var(--cb-glass-hover)] focus:text-[color:var(--cb-white)]"
                >
                  <Plus aria-hidden="true" className="h-4 w-4" />
                  Add column
                </DropdownMenuItem>
                <DropdownMenuSeparator className="bg-[color:var(--cb-border)]" />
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
          <KanbanBoardSummary />
        </div>
      ) : null}

      <div
        role="tablist"
        aria-label="Board columns"
        className="scrollbar-hide flex shrink-0 gap-2 overflow-x-auto px-4 pb-3"
      >
        {columnOrder.map((columnId) => {
          const column = columnsById[columnId];
          if (!column) return null;

          const selected = columnId === activeColumnId;
          const count = countsByColumn[columnId] ?? 0;

          return (
            <button
              key={columnId}
              id={`kanban-mobile-tab-${columnId}`}
              type="button"
              role="tab"
              aria-selected={selected}
              aria-controls={`kanban-mobile-panel-${columnId}`}
              onClick={() => {
                setSelectedColumnId(columnId);
              }}
              className={cn(
                "flex h-9 shrink-0 items-center gap-2 rounded-full border px-3 text-[13px] font-medium leading-4 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--cb-focus-ring)]",
                selected
                  ? "border-transparent bg-[color:var(--cb-violet)] text-[color:var(--cb-on-action)]"
                  : "border-gray-200 bg-white/80 text-gray-600 hover:bg-gray-100 hover:text-gray-900 dark:border-[color:var(--cb-border)] dark:bg-[color:var(--cb-glass)] dark:text-[color:var(--cb-w75)] dark:hover:bg-[color:var(--cb-glass-hover)] dark:hover:text-[color:var(--cb-white)]",
              )}
            >
              <ColumnDot name={column.name} color={column.color} />
              <span className="max-w-[140px] truncate">{column.name}</span>
              <span
                className={cn(
                  "flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-[11px] font-semibold tabular-nums",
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
        className="min-h-0 flex-1 px-4 pb-3"
      >
        <KanbanColumn
          columnId={activeColumnId}
          canManage={canManage}
          currentUserId={currentUserId}
          mobile
          taskIdsOverride={visibleTaskIds}
          emptyLabel={filterActive ? "No matching tasks" : "No tasks yet"}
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
