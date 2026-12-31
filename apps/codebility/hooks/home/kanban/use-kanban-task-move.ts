"use client";

import { useCallback, useState } from "react";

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
  const [pending, setPending] = useState(false);

  const moveTask = useCallback(
    async (toColumnId: string) => {
      if (!task || !canEdit || disabled || pending) return;
      if (!toColumnId || toColumnId === task.columnId) return;

      const firstTaskId =
        api.getState().taskIdsByColumn[toColumnId]?.[0] ?? null;

      onErrorChange?.(null);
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
        setPending(false);
      }
    },
    [api, canEdit, disabled, onErrorChange, onSuccess, pending, task],
  );

  return { pending, moveTask };
}
