"use client";

import { useCallback, useRef, useState } from "react";

import { useKanbanStoreApi } from "@/providers/home/kanban/KanbanStoreProvider";
import type { KanbanTask } from "@/types/home/kanban/kanban";

const MOVE_ERROR = "Could not move the task. Try again.";

export function useKanbanTaskMove({
  task,
  canEdit,
  disabled = false,
  onSuccess,
  onErrorChange,
}: {
  task: Pick<KanbanTask, "id" | "columnId"> | null;
  canEdit: boolean;
  disabled?: boolean;
  onSuccess?: (taskId: string) => void;
  onErrorChange?: (error: string | null) => void;
}) {
  const api = useKanbanStoreApi();
  const pendingCountRef = useRef(0);
  const [pending, setPending] = useState(false);

  const moveTask = useCallback(
    async (toColumnId: string) => {
      if (!task || !canEdit || disabled) return;
      if (!toColumnId) return;

      const state = api.getState();
      const currentColumnId =
        state.tasksById[task.id]?.columnId ?? task.columnId;

      if (toColumnId === currentColumnId) return;

      const firstTaskId = state.taskIdsByColumn[toColumnId]?.[0] ?? null;

      onErrorChange?.(null);
      pendingCountRef.current += 1;
      setPending(true);

      try {
        const result = await api.moveTask({
          taskId: task.id,
          toColumnId,
          targetIndex: 0,
          beforeTaskId: null,
          afterTaskId: firstTaskId,
        });

        if (!result.ok) {
          onErrorChange?.(result.error ?? MOVE_ERROR);
          return;
        }

        onSuccess?.(task.id);
      } catch {
        onErrorChange?.(MOVE_ERROR);
      } finally {
        pendingCountRef.current -= 1;
        if (pendingCountRef.current === 0) setPending(false);
      }
    },
    [api, canEdit, disabled, onErrorChange, onSuccess, task],
  );

  return { pending, moveTask };
}
