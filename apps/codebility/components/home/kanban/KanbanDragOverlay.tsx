"use client";

import { DragOverlay, useDndContext } from "@dnd-kit/core";

import { KanbanTaskCardFace } from "@/components/home/kanban/KanbanTaskCard";
import { useKanbanStore } from "@/providers/home/kanban/KanbanStoreProvider";

export default function KanbanDragOverlay() {
  const { active } = useDndContext();
  const activeTaskId = active ? String(active.id) : null;
  const activeTask = useKanbanStore((state) =>
    activeTaskId ? state.tasksById[activeTaskId] : undefined,
  );
  const activeColumnName = useKanbanStore((state) => {
    if (!activeTaskId) return "";
    const task = state.tasksById[activeTaskId];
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
            checklistTotal={activeTask.checklistTotal ?? 0}
            checklistDone={activeTask.checklistDone ?? 0}
            dragging
          />
        </div>
      ) : null}
    </DragOverlay>
  );
}
