"use client";

import { memo, useCallback, useRef } from "react";
import { useDroppable } from "@dnd-kit/core";
import { defaultRangeExtractor, useVirtualizer } from "@tanstack/react-virtual";
import type { Range } from "@tanstack/react-virtual";
import { Palette, Plus, Trash2 } from "lucide-react";

import { cn } from "@codevs/ui";

import KanbanTaskCard from "@/components/home/kanban/KanbanTaskCard";
import {
  getKanbanColumnTone,
  KANBAN_COLUMN_DOT_CLASS,
} from "@/components/home/kanban/kanban-column-meta";
import { useModal } from "@/hooks/global/use-modal";
import { useColumnActions } from "@/hooks/home/kanban/use-column-actions";
import { useKanbanStore } from "@/providers/home/kanban/KanbanStoreProvider";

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
}: {
  columnId: string;
  canManage: boolean;
  currentUserId: string | null;
}) {
  const column = useKanbanStore((state) => state.columnsById[columnId]);
  const taskIds = useKanbanStore(
    (state) => state.taskIdsByColumn[columnId] ?? NO_TASKS,
  );
  const activeTaskId = useKanbanStore((state) => state.activeTaskId);
  const boardId = useKanbanStore((state) => state.boardId);
  const onOpen = useModal((state) => state.onOpen);
  const { confirmDeleteColumn } = useColumnActions();
  const scrollRef = useRef<HTMLDivElement | null>(null);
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

  return (
    <div
      role="region"
      aria-label={`${column.name} column`}
      className="flex h-full w-[var(--cb-board-column-width)] shrink-0 flex-col overflow-hidden rounded-[var(--cb-board-column-radius)] border border-black/[0.06] bg-[#f4f2fb] dark:border-[color:var(--cb-section-divider)] dark:bg-[color:var(--cb-panel)]"
    >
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
            aria-label={`${taskIds.length} tasks`}
            className="flex h-[17px] shrink-0 items-center rounded-full bg-black/[0.06] px-2 text-[12px] font-semibold leading-[15px] tabular-nums text-gray-600 dark:bg-[color:var(--cb-board-pill-bg)] dark:text-[color:var(--cb-w60)]"
          >
            {taskIds.length}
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
      <div
        ref={setCardContentRef}
        className={cn(
          "kanban-column-scrollbar flex min-h-0 w-full flex-1 flex-col overflow-x-hidden overflow-y-auto transition-colors",
          isOver && "bg-violet-500/[0.04] dark:bg-[color:var(--cb-glass)]",
        )}
      >
        <div className="flex flex-1 flex-col px-[13px] pb-[23px]">
          {taskIds.length === 0 ? (
            <div className="flex flex-1 items-center justify-center text-[13px] leading-4 text-gray-400 dark:text-[color:var(--cb-w40)]">
              No issues
            </div>
          ) : (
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
                  />
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
});

export default KanbanColumn;
