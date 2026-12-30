"use client";

import { useModal } from "@/hooks/global/use-modal";
import { useKanbanStoreApi } from "@/providers/home/kanban/KanbanStoreProvider";
import type { KanbanColumnColor } from "@/types/home/kanban/kanban";

export function useColumnActions() {
  const api = useKanbanStoreApi();
  const onOpen = useModal((state) => state.onOpen);

  async function renameColumn(
    columnId: string,
    name: string,
    color?: KanbanColumnColor,
  ) {
    await api.renameColumn(columnId, name, color);
  }

  function confirmDeleteColumn(columnId: string) {
    const state = api.getState();
    const name = state.columnsById[columnId]?.name ?? "";
    const count = (state.taskIdsByColumn[columnId] ?? []).length;

    onOpen(
      "deleteWarningModal",
      {
        title: `Delete "${name}"?`,
        description: `This deletes the column and its ${count} ${
          count === 1 ? "task" : "tasks"
        }. This cannot be undone.`,
        confirmLabel: "Delete column",
      },
      undefined,
      () => {
        void api.deleteColumn(columnId);
      },
    );
  }

  return {
    renameColumn,
    confirmDeleteColumn,
  };
}
