"use client";

import { useMemo, useState } from "react";
import {
  DndContext,
  KeyboardSensor,
  MeasuringStrategy,
  PointerSensor,
  TouchSensor,
  closestCorners,
  pointerWithin,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import type {
  CollisionDetection,
  DragEndEvent,
  DragOverEvent,
  DragStartEvent,
  Over,
} from "@dnd-kit/core";
import { sortableKeyboardCoordinates } from "@dnd-kit/sortable";

import EmptyState from "@/components/global/feedback/EmptyState";
import KanbanBoardSkeleton from "@/components/home/kanban/KanbanBoardSkeleton";
import KanbanColumn from "@/components/home/kanban/KanbanColumn";
import KanbanDragOverlay from "@/components/home/kanban/KanbanDragOverlay";
import KanbanMobileBoard from "@/components/home/kanban/KanbanMobileBoard";
import {
  COLUMN_GAP,
  COLUMN_STRIDE,
  useKanbanColumnVirtualizer,
} from "@/hooks/home/kanban/use-kanban-column-virtualizer";
import { useMediaQuery } from "@/hooks/global/useMediaQuery";
import {
  useKanbanStore,
  useKanbanStoreApi,
} from "@/providers/home/kanban/KanbanStoreProvider";

function resolveTarget(over: Over | null) {
  const data = over?.data.current;
  if (!data) {
    return null;
  }
  const columnId: unknown = data.columnId;
  const index: unknown = data.index;
  if (typeof columnId !== "string" || typeof index !== "number") {
    return null;
  }
  return { columnId, index };
}

function createCollisionDetection(
  columnIds: Set<string>,
): CollisionDetection {
  return (args) => {
    const collisions = pointerWithin(args);
    if (collisions.length === 0) {
      return closestCorners(args);
    }
    const tasks = collisions.filter(
      (collision) => !columnIds.has(String(collision.id)),
    );
    return tasks.length > 0 ? tasks : collisions;
  };
}

export default function KanbanBoard({
  canManage,
  currentUserId,
}: {
  canManage: boolean;
  currentUserId: string | null;
}) {
  const columnOrder = useKanbanStore((state) => state.columnOrder);
  const api = useKanbanStoreApi();
  const isDesktop = useMediaQuery("(min-width: 1024px)");
  const [dragColumns, setDragColumns] = useState<{
    active: string | null;
    over: string | null;
  }>({ active: null, over: null });

  const keepMountedIds = useMemo(() => {
    const ids = new Set<string>();
    if (dragColumns.active) {
      ids.add(dragColumns.active);
    }
    if (dragColumns.over) {
      ids.add(dragColumns.over);
    }
    return ids;
  }, [dragColumns]);

  const collisionDetection = useMemo(
    () => createCollisionDetection(new Set(columnOrder)),
    [columnOrder],
  );

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } }),
    useSensor(TouchSensor, {
      activationConstraint: { delay: 250, tolerance: 5 },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );

  const { scrollRef, stripRef, totalSize, indexes } =
    useKanbanColumnVirtualizer({ columnOrder, keepMountedIds });

  function handleDragStart(event: DragStartEvent) {
    const columnId: unknown = event.active.data.current?.columnId;
    setDragColumns({
      active: typeof columnId === "string" ? columnId : null,
      over: null,
    });
  }

  function handleDragOver(event: DragOverEvent) {
    const target = resolveTarget(event.over);
    if (!target) {
      return;
    }
    setDragColumns((current) =>
      current.over === target.columnId
        ? current
        : { ...current, over: target.columnId },
    );
  }

  function handleDragEnd(event: DragEndEvent) {
    const taskId = String(event.active.id);
    const target = resolveTarget(event.over);
    setDragColumns({ active: null, over: null });
    if (!target) {
      return;
    }
    const list = api.getState().taskIdsByColumn[target.columnId] ?? [];
    const rest = list.filter((id) => id !== taskId);
    const beforeTaskId = rest[target.index - 1] ?? null;
    const afterTaskId = rest[target.index] ?? null;
    void api.moveTask({
      taskId,
      toColumnId: target.columnId,
      targetIndex: target.index,
      beforeTaskId,
      afterTaskId,
    });
  }

  function handleDragCancel() {
    setDragColumns({ active: null, over: null });
  }

  if (columnOrder.length === 0) {
    return (
      <div className="px-4">
        <EmptyState
          title="This board has no columns"
          description="Add a column to start tracking tasks."
        />
      </div>
    );
  }

  return (
    <DndContext
      id="kanban-board"
      sensors={sensors}
      collisionDetection={collisionDetection}
      measuring={{ droppable: { strategy: MeasuringStrategy.BeforeDragging } }}
      onDragStart={handleDragStart}
      onDragOver={handleDragOver}
      onDragEnd={handleDragEnd}
      onDragCancel={handleDragCancel}
    >
      {isDesktop ? (
        <>
          <div
            ref={scrollRef}
            className="kanban-scrollbar relative flex min-h-0 w-full flex-1 items-stretch overflow-x-auto overflow-y-hidden px-4 pb-4 lg:px-10"
            aria-label="Kanban board"
          >
            <div
              ref={stripRef}
              className="relative h-full shrink-0"
              style={{
                width: Math.max(totalSize - COLUMN_GAP, 0),
              }}
            >
              {indexes.map((index) => {
                const columnId = columnOrder[index];
                if (!columnId) {
                  return null;
                }
                return (
                  <div
                    key={columnId}
                    className="absolute top-0 h-full w-[var(--cb-board-column-width)]"
                    style={{ left: index * COLUMN_STRIDE }}
                  >
                    <KanbanColumn
                      columnId={columnId}
                      canManage={canManage}
                      currentUserId={currentUserId}
                    />
                  </div>
                );
              })}
            </div>
            {indexes.length === 0 ? (
              <div className="absolute inset-0 px-4 pb-4">
                <KanbanBoardSkeleton />
              </div>
            ) : null}
          </div>
          <KanbanDragOverlay />
        </>
      ) : (
        <KanbanMobileBoard
          canManage={canManage}
          currentUserId={currentUserId}
        />
      )}
    </DndContext>
  );
}
