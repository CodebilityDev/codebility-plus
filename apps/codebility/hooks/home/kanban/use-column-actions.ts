"use client";

import { toast } from "sonner";

import { useModal } from "@/hooks/global/use-modal";
import { useKanbanStoreApi } from "@/providers/home/kanban/KanbanStoreProvider";
import { sendKanbanCommand } from "@/utils/home/kanban/commands-client";

export function useColumnActions() {
  const store = useKanbanStoreApi();
  const onOpen = useModal((state) => state.onOpen);

  async function renameColumn(columnId: string, name: string) {
    const state = store.getState();
    const previous = state.columnsById[columnId];
    const boardId = state.boardId;
    const commandId = crypto.randomUUID();

    if (previous) store.getState().upsertColumn({ ...previous, name });

    if (!boardId) {
      if (previous) store.getState().upsertColumn(previous);
      toast.error("The board is not ready yet.");
      return;
    }

    store.getState().trackCommand(commandId, []);

    try {
      await sendKanbanCommand({
        commandId,
        boardId,
        type: "updateColumn",
        payload: { columnId, name },
      });
    } catch (caught) {
      store.getState().ackCommand(commandId);
      if (previous) store.getState().upsertColumn(previous);
      toast.error(
        caught instanceof Error
          ? caught.message
          : "Could not rename the column.",
      );
    }
  }

  async function createColumn(boardId: string, name: string) {
    const commandId = crypto.randomUUID();
    const targetBoardId = store.getState().boardId ?? boardId;

    store.getState().trackCommand(commandId, []);

    try {
      await sendKanbanCommand({
        commandId,
        boardId: targetBoardId,
        type: "createColumn",
        payload: { name },
      });
    } catch (caught) {
      store.getState().ackCommand(commandId);
      throw caught;
    }
  }

  async function remove(columnId: string) {
    const previous = store.getState();
    const column = previous.columnsById[columnId];
    const tasks = Object.values(previous.tasksById).filter(
      (task) => task.columnId === columnId,
    );
    const boardId = previous.boardId;
    const commandId = crypto.randomUUID();

    store.getState().removeColumn(columnId);

    if (!boardId) {
      if (column) store.getState().upsertColumn(column);
      for (const task of tasks) store.getState().replaceTask(task);
      toast.error("The board is not ready yet.");
      return;
    }

    store.getState().trackCommand(commandId, []);

    try {
      await sendKanbanCommand({
        commandId,
        boardId,
        type: "deleteColumn",
        payload: { columnId },
      });
    } catch (caught) {
      store.getState().ackCommand(commandId);
      if (column) store.getState().upsertColumn(column);
      for (const task of tasks) store.getState().replaceTask(task);
      toast.error(
        caught instanceof Error
          ? caught.message
          : "Could not delete the column.",
      );
    }
  }

  function confirmDeleteColumn(columnId: string) {
    const state = store.getState();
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
        void remove(columnId);
      },
    );
  }

  return {
    createColumn,
    renameColumn,
    deleteColumn: remove,
    confirmDeleteColumn,
  };
}
