"use client";

import { DragOverlay } from "@dnd-kit/core";

import { KanbanTaskCardFace } from "@/components/home/kanban/KanbanTaskCard";
import { useKanbanStore } from "@/providers/home/kanban/KanbanStoreProvider";

export default function KanbanDragOverlay() {
  const activeTask = useKanbanStore((state) =>
    state.activeTaskId ? state.tasksById[state.activeTaskId] : undefined,
  );
  const activeColumnName = useKanbanStore((state) => {
    if (!state.activeTaskId) return "";
    const task = state.tasksById[state.activeTaskId];
    return task ? (state.columnsById[task.columnId]?.name ?? "") : "";
  });

  return (
    <DragOverlay>
      {activeTask ? (
        <div className="w-[calc(var(--cb-board-column-width)-26px)]">
          <KanbanTaskCardFace
            title={activeTask.title}
            columnName={activeColumnName}
            ticketCode={activeTask.ticketCode ?? null}
            points={activeTask.points ?? null}
            assignee={activeTask.assignee ?? null}
            codevId={activeTask.codevId ?? null}
            cardColor={activeTask.cardColor}
            dragging
          />
        </div>
      ) : null}
    </DragOverlay>
  );
}
