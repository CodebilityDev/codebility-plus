"use client";

import { DragOverlay } from "@dnd-kit/core";

import { KanbanTaskCardFace } from "@/components/home/kanban/KanbanTaskCard";
import { useKanbanStore } from "@/providers/home/kanban/KanbanStoreProvider";

export default function KanbanDragOverlay() {
  const activeTask = useKanbanStore((state) =>
    state.activeTaskId ? state.tasksById[state.activeTaskId] : undefined,
  );

  return (
    <DragOverlay>
      {activeTask ? (
        <div className="w-[270px]">
          <KanbanTaskCardFace
            title={activeTask.title}
            priority={activeTask.priority}
            ticketCode={activeTask.ticketCode ?? null}
            points={activeTask.points ?? null}
            assignee={activeTask.assignee ?? null}
            codevId={activeTask.codevId ?? null}
            dragging
          />
        </div>
      ) : null}
    </DragOverlay>
  );
}
