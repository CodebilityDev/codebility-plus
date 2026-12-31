"use client";

import { memo, useCallback, useEffect, useRef, useState } from "react";
import type { UIEvent } from "react";
import { useDndContext, useDroppable } from "@dnd-kit/core";
import { defaultRangeExtractor, useVirtualizer } from "@tanstack/react-virtual";
import type { Range } from "@tanstack/react-virtual";
import { Loader2, Palette, Plus, Trash2 } from "lucide-react";

import { cn } from "@codevs/ui";

import KanbanTaskCard from "@/components/home/kanban/KanbanTaskCard";
import {
  getKanbanColumnTone,
  KANBAN_COLUMN_DOT_CLASS,
} from "@/components/home/kanban/kanban-column-meta";
import { useModal } from "@/hooks/global/use-modal";
import { useColumnActions } from "@/hooks/home/kanban/use-column-actions";
import {
  useKanbanStore,
  useKanbanStoreApi,
} from "@/providers/home/kanban/KanbanStoreProvider";
import {
  getColumnColorBackground,
  normalizeColumnColor,
} from "@/constants/home/kanban/column-colors";
import { hasActiveKanbanTaskFilters } from "@/utils/home/kanban/filters";

const NO_TASKS: string[] = [];
const CARD_GAP = 10;
const CARD_ESTIMATE = 107;
const OVERSCAN = 6;

const COLUMN_ACTION_CLASS =
  "flex h-[26px] w-[26px] shrink-0 items-center justify-center rounded-md text-gray-500 transition-colors hover:bg-black/[0.05] hover:text-gray-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500/60 dark:text-[color:var(--cb-w40)] dark:hover:bg-[color:var(--cb-glass-hover)] dark:hover:text-[color:var(--cb-white)]";

const KanbanColumn = memo(function KanbanColumn({
  columnId,
  canManage,
  currentUserId,
  mobile = false,
  taskIdsOverride,
  emptyLabel,
}: {
  columnId: string;
  canManage: boolean;
  currentUserId: string | null;
  mobile?: boolean;
  taskIdsOverride?: string[];
  emptyLabel?: string;
}) {
  const column = useKanbanStore((state) => state.columnsById[columnId]);
  const storedTaskIds = useKanbanStore(
    (state) => state.taskIdsByColumn[columnId] ?? NO_TASKS,
  );
  const storedTotalCount = useKanbanStore(
    (state) => state.taskTotalsByColumn[columnId]?.cards ?? storedTaskIds.length,
  );
  const taskIds = taskIdsOverride ?? storedTaskIds;
  const totalCount = taskIdsOverride ? taskIds.length : storedTotalCount;
  const nextCursor = useKanbanStore(
    (state) => state.nextTaskCursorByColumn[columnId] ?? null,
  );
  const { active } = useDndContext();
  const activeTaskId = active ? String(active.id) : null;
  const boardId = useKanbanStore((state) => state.boardId);
  const filtersActive = useKanbanStore((state) =>
    hasActiveKanbanTaskFilters(state.filters),
  );
  const api = useKanbanStoreApi();
  const onOpen = useModal((state) => state.onOpen);
  const { confirmDeleteColumn } = useColumnActions();
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const loadMoreInFlightRef = useRef(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadExhausted, setLoadExhausted] = useState(false);
  const hasMore =
    !taskIdsOverride &&
    !loadExhausted &&
    (nextCursor !== null || totalCount > taskIds.length);

  const loadMore = useCallback(async () => {
    if (loadMoreInFlightRef.current || !hasMore) return;

    loadMoreInFlightRef.current = true;
    setLoadingMore(true);

    try {
      const added = await api.loadMoreTasks(columnId);

      if (added === 0) setLoadExhausted(true);
    } finally {
      loadMoreInFlightRef.current = false;
      setLoadingMore(false);
    }
  }, [api, columnId, hasMore]);

  const handleScroll = useCallback(
    (event: UIEvent<HTMLDivElement>) => {
      if (!hasMore || loadMoreInFlightRef.current) return;

      const element = event.currentTarget;

      if (
        element.scrollHeight - element.scrollTop - element.clientHeight <=
        280
      ) {
        void loadMore();
      }
    },
    [hasMore, loadMore],
  );

  useEffect(() => {
    if (taskIds.length === 0 && totalCount > 0 && hasMore && !loadingMore) {
      void loadMore();
    }
  }, [hasMore, loadMore, loadingMore, taskIds.length, totalCount]);
  const { setNodeRef, isOver } = useDroppable({
    id: columnId,
    data: { type: "column", columnId, index: taskIds.length },
  });

  const setCardContentRef = useCallback(
    (node: HTMLDivElement | null) => {
      scrollRef.current = node;
      setNodeRef(node);
    },
    [setNodeRef],
  );

  const activeIndex = activeTaskId ? taskIds.indexOf(activeTaskId) : -1;

  const rangeExtractor = useCallback(
    (range: Range) => {
      const indexes = defaultRangeExtractor(range);
      if (activeIndex >= 0 && !indexes.includes(activeIndex)) {
        indexes.push(activeIndex);
        indexes.sort((a, b) => a - b);
      }
      return indexes;
    },
    [activeIndex],
  );

  const virtualizer = useVirtualizer({
    count: taskIds.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => CARD_ESTIMATE,
    getItemKey: (index) => taskIds[index] ?? index,
    gap: CARD_GAP,
    overscan: OVERSCAN,
    rangeExtractor,
  });

  if (!column) {
    return null;
  }

  const virtualItems = virtualizer.getVirtualItems();
  const dotClass =
    KANBAN_COLUMN_DOT_CLASS[getKanbanColumnTone(column.name)];
  const columnColor = normalizeColumnColor(column.color);

  return (
    <div
      role="region"
      aria-label={`${column.name} column`}
      data-column-color={columnColor}
      style={{ backgroundImage: getColumnColorBackground(columnColor) }}
      className={cn(
        "flex h-full shrink-0 flex-col overflow-hidden border border-black/[0.06] bg-[#f4f2fb] dark:border-[color:var(--cb-section-divider)] dark:bg-[color:var(--cb-panel)]",
        mobile
          ? "w-full rounded-none border-x-0"
          : "w-[var(--cb-board-column-width)] rounded-[var(--cb-board-column-radius)]",
      )}
    >
      {!mobile ? (
        <div className="flex h-[53px] shrink-0 items-center justify-between gap-[10px] px-[19px] pb-3 pt-[15px]">
          <div className="flex min-w-0 items-center gap-2">
            <span
              aria-hidden="true"
              className={cn("h-2 w-2 shrink-0 rounded-full", dotClass)}
            />
            <h2 className="truncate text-[15px] font-semibold leading-[19px] text-gray-900 dark:text-[color:var(--cb-white)]">
              {column.name}
            </h2>
            <span
              aria-label={`${totalCount} tasks`}
              className="flex h-[17px] shrink-0 items-center rounded-full bg-black/[0.06] px-2 text-[12px] font-semibold leading-[15px] tabular-nums text-gray-600 dark:bg-[color:var(--cb-board-pill-bg)] dark:text-[color:var(--cb-w60)]"
            >
              {totalCount}
            </span>
          </div>
          {canManage ? (
            <div className="flex shrink-0 items-center gap-0.5">
              <button
                type="button"
                aria-label="Add a task to this column"
                title="Add task"
                className={COLUMN_ACTION_CLASS}
                onClick={() => onOpen("taskCreateDrawer", { columnId })}
              >
                <Plus
                  className="h-[18px] w-[18px]"
                  strokeWidth={1.5}
                  aria-hidden="true"
                />
              </button>
              <button
                type="button"
                aria-label={`Edit column ${column.name}`}
                title="Edit column"
                className={COLUMN_ACTION_CLASS}
                onClick={() =>
                  onOpen("columnCreateDrawer", { boardId, columnId })
                }
              >
                <Palette
                  className="h-[18px] w-[18px]"
                  strokeWidth={1.5}
                  aria-hidden="true"
                />
              </button>
              <button
                type="button"
                aria-label={`Delete column ${column.name}`}
                title="Delete column"
                className={cn(
                  COLUMN_ACTION_CLASS,
                  "hover:bg-red-500/10 hover:text-red-500 dark:hover:bg-red-500/15 dark:hover:text-red-400",
                )}
                onClick={() => confirmDeleteColumn(columnId)}
              >
                <Trash2
                  className="h-[18px] w-[18px]"
                  strokeWidth={1.5}
                  aria-hidden="true"
                />
              </button>
            </div>
          ) : null}
        </div>
      ) : null}
      <div
        ref={setCardContentRef}
        onScroll={handleScroll}
        className={cn(
          "kanban-column-scrollbar flex min-h-0 w-full flex-1 flex-col overflow-x-hidden overflow-y-auto transition-colors",
          isOver && "bg-violet-500/[0.04] dark:bg-[color:var(--cb-glass)]",
        )}
      >
        <div
          className={cn(
            "flex flex-1 flex-col pb-[23px]",
            mobile ? "px-3 pt-3" : "px-[13px]",
          )}
        >
          {taskIds.length === 0 ? (
            totalCount > 0 && hasMore ? (
              <div className="flex flex-1 items-center justify-center py-6">
                {loadingMore ? (
                  <span
                    role="status"
                    className="flex items-center gap-2 text-[12px] leading-4 text-[color:var(--cb-w40)]"
                  >
                    <Loader2
                      aria-hidden="true"
                      className="h-3.5 w-3.5 animate-spin"
                    />
                    Loading tasks...
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => void loadMore()}
                    className="rounded-md px-2 py-1 text-[12px] leading-4 text-[color:var(--cb-w60)] transition-colors hover:text-[color:var(--cb-white)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--cb-focus-ring)]"
                  >
                    Load tasks
                  </button>
                )}
              </div>
            ) : (
              <div className="flex flex-1 items-center justify-center text-[13px] leading-4 text-gray-400 dark:text-[color:var(--cb-w40)]">
                {emptyLabel ?? (filtersActive ? "No matching tasks" : "No issues")}
              </div>
            )
          ) : (
            <>
              <ul
                className="relative w-full shrink-0 list-none"
                style={{ height: virtualizer.getTotalSize() }}
              >
                {virtualItems.map((item) => {
                  const taskId = taskIds[item.index];
                  if (!taskId) {
                    return null;
                  }
                  return (
                    <KanbanTaskCard
                      key={taskId}
                      taskId={taskId}
                      columnId={columnId}
                      columnName={column.name}
                      index={item.index}
                      start={item.start}
                      measureRef={virtualizer.measureElement}
                      canManage={canManage}
                      currentUserId={currentUserId}
                      mobile={mobile}
                    />
                  );
                })}
              </ul>
              {hasMore || loadingMore ? (
                <div className="flex h-9 shrink-0 items-center justify-center">
                  {loadingMore ? (
                    <span
                      role="status"
                      className="flex items-center gap-2 text-[12px] leading-4 text-[color:var(--cb-w40)]"
                    >
                      <Loader2
                        aria-hidden="true"
                        className="h-3.5 w-3.5 animate-spin"
                      />
                      Loading more...
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void loadMore()}
                      className="rounded-md px-2 py-1 text-[12px] leading-4 text-[color:var(--cb-w40)] transition-colors hover:text-[color:var(--cb-w75)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--cb-focus-ring)]"
                    >
                      Load more tasks
                    </button>
                  )}
                </div>
              ) : null}
            </>
          )}
          {mobile && canManage ? (
            <button
              type="button"
              onClick={() => onOpen("taskCreateDrawer", { columnId })}
              className="mt-3 flex h-[72px] w-full shrink-0 items-center justify-center gap-2 rounded-[var(--cb-board-card-radius)] border border-dashed border-gray-300 bg-white/70 text-[14px] font-medium text-gray-600 transition-colors hover:border-[color:var(--cb-violet)] hover:bg-white hover:text-gray-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--cb-focus-ring)] dark:border-[color:var(--cb-panel-field-border)] dark:bg-[color:var(--cb-glass)] dark:text-[color:var(--cb-w75)] dark:hover:border-[color:var(--cb-violet)] dark:hover:bg-[color:var(--cb-glass-hover)] dark:hover:text-[color:var(--cb-white)]"
            >
              <Plus
                aria-hidden="true"
                className="h-[18px] w-[18px]"
                strokeWidth={1.8}
              />
              Add task
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
});

export default KanbanColumn;
