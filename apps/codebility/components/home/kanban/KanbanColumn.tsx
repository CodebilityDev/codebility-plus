"use client";

import { memo, useCallback, useRef } from "react";
import { useDroppable } from "@dnd-kit/core";
import { defaultRangeExtractor, useVirtualizer } from "@tanstack/react-virtual";
import type { Range } from "@tanstack/react-virtual";
import { Palette, Plus, Trash2 } from "lucide-react";

import { cn } from "@codevs/ui";
import { Card, CardContent, CardHeader, CardTitle } from "@codevs/ui/card";

import { Button } from "@/components/global/ui/button";
import KanbanTaskCard from "@/components/home/kanban/KanbanTaskCard";
import {
  getKanbanColumnTone,
  KANBAN_COLUMN_DOT_CLASS,
} from "@/components/home/kanban/kanban-column-meta";
import { useModal } from "@/hooks/global/use-modal";
import { useColumnActions } from "@/hooks/home/kanban/use-column-actions";
import { useKanbanStore } from "@/providers/home/kanban/KanbanStoreProvider";

const NO_TASKS: string[] = [];
const CARD_GAP = 8;
const CARD_ESTIMATE = 100;
const OVERSCAN = 6;

const HEADER_ICON_BUTTON =
  "h-6 w-6 shrink-0 rounded-md !p-0 text-gray-500 hover:bg-black/5 hover:text-gray-900 dark:text-gray-400 dark:hover:bg-white/10 dark:hover:text-white";

const KanbanColumn = memo(function KanbanColumn({
  columnId,
  canManage,
}: {
  columnId: string;
  canManage: boolean;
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
    <Card
      role="region"
      aria-label={`${column.name} column`}
      className="flex h-full w-72 shrink-0 flex-col overflow-hidden rounded-2xl border border-black/[0.06] bg-[#f0eef8] shadow-none dark:border-white/[0.07] dark:bg-[#121019]"
    >
      <CardHeader className="flex shrink-0 flex-row items-center justify-between gap-1.5 space-y-0 px-3 py-2.5">
        <div className="flex min-w-0 items-center gap-2">
          <span
            aria-hidden="true"
            className={cn("h-2 w-2 shrink-0 rounded-full", dotClass)}
          />
          <CardTitle className="truncate text-[13px] font-semibold leading-4 tracking-normal text-gray-800 dark:text-gray-100">
            {column.name}
          </CardTitle>
          <span
            aria-label={`${taskIds.length} tasks`}
            className="shrink-0 rounded-full bg-black/[0.06] px-1.5 py-0.5 text-[10px] font-semibold leading-none tabular-nums text-gray-600 dark:bg-white/10 dark:text-gray-300"
          >
            {taskIds.length}
          </span>
        </div>
        {canManage ? (
          <div className="flex shrink-0 items-center gap-0.5">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="Add a task to this column"
              title="Add task"
              className={HEADER_ICON_BUTTON}
              onClick={() => onOpen("taskCreateDrawer", { columnId })}
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label={`Edit column ${column.name}`}
              title="Edit column"
              className={HEADER_ICON_BUTTON}
              onClick={() =>
                onOpen("columnCreateDrawer", { boardId, columnId })
              }
            >
              <Palette className="h-3.5 w-3.5" aria-hidden="true" />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label={`Delete column ${column.name}`}
              title="Delete column"
              className="h-6 w-6 shrink-0 rounded-md !p-0 text-gray-500 hover:bg-red-500/10 hover:text-red-500 dark:text-gray-400 dark:hover:bg-red-500/15 dark:hover:text-red-400"
              onClick={() => confirmDeleteColumn(columnId)}
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            </Button>
          </div>
        ) : null}
      </CardHeader>
      <CardContent
        ref={setCardContentRef}
        className={cn(
          "kanban-scrollbar relative flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto p-2 pt-1 transition-colors",
          isOver && "bg-violet-500/[0.06] dark:bg-violet-400/[0.08]",
        )}
      >
        {taskIds.length === 0 ? (
          <div className="flex flex-1 items-center justify-center rounded-xl border border-dashed border-black/[0.07] px-2 py-6 text-xs font-medium text-gray-400 dark:border-white/[0.07] dark:text-gray-500">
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
                  index={item.index}
                  start={item.start}
                  measureRef={virtualizer.measureElement}
                  canManage={canManage}
                />
              );
            })}
          </ul>
        )}
      </CardContent>
    </Card>
  );
});

export default KanbanColumn;
