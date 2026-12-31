"use client";

import { Columns3, ListPlus, Plus, X } from "lucide-react";

import { useModal } from "@/hooks/global/use-modal";
import { useKanbanMobileUiStore } from "@/hooks/global/use-kanban-mobile-ui";
import { useKanbanStore } from "@/providers/home/kanban/KanbanStoreProvider";

import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerTitle,
} from "@codevs/ui/drawer";

const OPTION_CLASS =
  "flex min-h-16 w-full items-center gap-3 rounded-[var(--cb-panel-radius)] border border-[color:var(--cb-panel-field-border)] bg-[color:var(--cb-panel-field-bg)] px-3 py-3 text-left transition-colors hover:border-[color:var(--cb-glass-b)] hover:bg-[color:var(--cb-glass-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--cb-focus-ring)] focus-visible:ring-offset-2 focus-visible:ring-offset-[color:var(--cb-panel-bg)] disabled:cursor-not-allowed disabled:opacity-50";

export default function KanbanQuickCreateDrawer({
  canManage,
}: {
  canManage: boolean;
}) {
  const isOpen = useModal((state) => state.isOpen);
  const onOpen = useModal((state) => state.onOpen);
  const onClose = useModal((state) => state.onClose);
  const boardId = useKanbanStore((state) => state.boardId);
  const columnOrder = useKanbanStore((state) => state.columnOrder);
  const columnsById = useKanbanStore((state) => state.columnsById);
  const selectedColumnId = useKanbanMobileUiStore(
    (state) => state.selectedColumnId,
  );

  if (!isOpen || !canManage) return null;

  const activeColumnId =
    selectedColumnId && columnsById[selectedColumnId]
      ? selectedColumnId
      : (columnOrder[0] ?? null);
  const activeColumn = activeColumnId ? columnsById[activeColumnId] : undefined;

  function handleAddTask() {
    if (!activeColumnId) return;
    onOpen("taskCreateDrawer", { columnId: activeColumnId });
  }

  function handleAddColumn() {
    if (!boardId) return;
    onOpen("columnCreateDrawer", { boardId });
  }

  return (
    <Drawer
      direction="bottom"
      open={isOpen}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <DrawerContent
        side="bottom"
        className="h-auto gap-0 !rounded-t-[20px] border-[color:var(--cb-panel-field-border)] !bg-[color:var(--cb-panel-bg)] p-0 pb-[calc(16px+env(safe-area-inset-bottom))] text-[color:var(--cb-white)] [box-shadow:var(--cb-panel-shadow)]"
      >
        <div className="flex max-h-[calc(82dvh_-_1.5rem)] flex-col overflow-y-auto overscroll-contain">
          <DrawerHeader className="!flex shrink-0 flex-row items-start justify-between !gap-3 !px-5 !pb-4 !pt-1 !text-left">
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <DrawerTitle className="!text-[17px] font-semibold !leading-6 tracking-tight text-[color:var(--cb-white)]">
                Create
              </DrawerTitle>
              <DrawerDescription className="!text-[13px] !leading-5 !text-[color:var(--cb-w60)]">
                Add a task or column to this board.
              </DrawerDescription>
            </div>
            <button
              type="button"
              aria-label="Close create menu"
              onClick={onClose}
              className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[color:var(--cb-panel-field-border)] bg-transparent text-[color:var(--cb-w60)] transition-colors hover:bg-[color:var(--cb-glass-hover)] hover:text-[color:var(--cb-white)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--cb-focus-ring)] focus-visible:ring-offset-2 focus-visible:ring-offset-[color:var(--cb-panel-bg)]"
            >
              <X aria-hidden="true" className="h-4 w-4" />
            </button>
          </DrawerHeader>
          <div className="flex flex-col gap-2 px-5 pb-2">
            <button
              type="button"
              onClick={handleAddTask}
              disabled={!activeColumnId}
              className={OPTION_CLASS}
            >
              <span
                aria-hidden="true"
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[var(--cb-panel-radius)] bg-[color:var(--cb-violet)] text-[color:var(--cb-on-action)]"
              >
                <ListPlus className="h-5 w-5" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[14px] font-medium leading-5 text-[color:var(--cb-white)]">
                  Add task
                </span>
                <span className="block truncate text-[12px] leading-4 text-[color:var(--cb-w60)]">
                  {activeColumn
                    ? `Add to ${activeColumn.name}`
                    : "Create a column first"}
                </span>
              </span>
              <Plus
                aria-hidden="true"
                className="h-4 w-4 shrink-0 text-[color:var(--cb-w40)]"
              />
            </button>
            <button
              type="button"
              onClick={handleAddColumn}
              disabled={!boardId}
              className={OPTION_CLASS}
            >
              <span
                aria-hidden="true"
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[var(--cb-panel-radius)] border border-[color:var(--cb-panel-field-border)] bg-[color:var(--cb-glass)] text-[color:var(--cb-w75)]"
              >
                <Columns3 className="h-5 w-5" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[14px] font-medium leading-5 text-[color:var(--cb-white)]">
                  Add column
                </span>
                <span className="block truncate text-[12px] leading-4 text-[color:var(--cb-w60)]">
                  Create another column on this board
                </span>
              </span>
              <Plus
                aria-hidden="true"
                className="h-4 w-4 shrink-0 text-[color:var(--cb-w40)]"
              />
            </button>
          </div>
        </div>
      </DrawerContent>
    </Drawer>
  );
}
