"use client";

import { useState } from "react";

import { assignTaskToSelf } from "@/actions/home/kanban/tasks";
import {
  getKanbanColumnTone,
  KANBAN_COLUMN_DOT_CLASS,
} from "@/components/home/kanban/kanban-column-meta";
import { PRIORITY_LEVELS } from "@/constants/home/kanban/kanban";
import { useModal } from "@/hooks/global/use-modal";
import {
  useKanbanStore,
  useKanbanStoreApi,
} from "@/providers/home/kanban/KanbanStoreProvider";
import { invalidateTaskPanel } from "@/utils/home/kanban/task-panel-cache";

import { cn } from "@codevs/ui";
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerTitle,
} from "@codevs/ui/drawer";
import { Check, Trash2, UserRound, X } from "lucide-react";

const SECTION_TITLE_CLASS =
  "text-[13px] font-medium leading-5 text-[color:var(--cb-w75)]";
const OPTION_BASE_CLASS =
  "inline-flex min-h-10 items-center gap-2 rounded-[var(--cb-panel-radius)] border px-3 py-2 text-left text-[13px] leading-5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--cb-focus-ring)] focus-visible:ring-offset-2 focus-visible:ring-offset-[color:var(--cb-panel-bg)] disabled:cursor-not-allowed disabled:opacity-50";
const OPTION_SELECTED_CLASS =
  "border-[color:var(--cb-selected-border)] bg-[color:var(--cb-selected-fill)] text-[color:var(--cb-white)]";
const OPTION_IDLE_CLASS =
  "border-[color:var(--cb-panel-field-border)] bg-[color:var(--cb-panel-field-bg)] text-[color:var(--cb-w75)] hover:border-[color:var(--cb-glass-b)]";
const ACTION_BASE_CLASS =
  "inline-flex min-h-10 items-center justify-center gap-2 rounded-[var(--cb-panel-radius)] border px-4 text-[13px] font-medium leading-5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--cb-focus-ring)] focus-visible:ring-offset-2 focus-visible:ring-offset-[color:var(--cb-panel-bg)] disabled:cursor-not-allowed disabled:opacity-50";

function readId(data: unknown, key: string): string | null {
  if (typeof data !== "object" || data === null) return null;

  const value = (data as Record<string, unknown>)[key];

  return typeof value === "string" && value.length > 0 ? value : null;
}

function capitalize(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

export default function TaskActionsDrawer({
  canManage,
  currentUserId,
}: {
  canManage: boolean;
  currentUserId: string | null;
}) {
  const isOpen = useModal((state) => state.isOpen);
  const onOpen = useModal((state) => state.onOpen);
  const onClose = useModal((state) => state.onClose);
  const taskId = useModal((state) => readId(state.data, "taskId"));
  const task = useKanbanStore((state) =>
    taskId ? state.tasksById[taskId] : undefined,
  );
  const columnsById = useKanbanStore((state) => state.columnsById);
  const columnOrder = useKanbanStore((state) => state.columnOrder);
  const api = useKanbanStoreApi();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!isOpen || !task) return null;

  const columns = columnOrder.flatMap((columnId) => {
    const column = columnsById[columnId];

    return column ? [column] : [];
  });
  const isAssigned = Boolean(
    currentUserId &&
      (task.codevId === currentUserId ||
        task.sidekickIds.includes(currentUserId)),
  );
  const canEdit = canManage || isAssigned;

  async function handleMove(toColumnId: string) {
    if (!task || !canEdit || pending || toColumnId === task.columnId) return;

    const firstTaskId = api.getState().taskIdsByColumn[toColumnId]?.[0] ?? null;

    setError(null);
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
        setError(result.error ?? "Could not move the task. Try again.");
        return;
      }

      onClose();
    } catch {
      setError("Could not move the task. Try again.");
    } finally {
      setPending(false);
    }
  }

  async function handlePriority(priority: string) {
    if (!task || !canEdit || pending || task.priority === priority) return;

    setError(null);
    setPending(true);

    try {
      const result = await api.updateTask(task.id, { priority });

      if (!result.ok) {
        setError(result.error ?? "Could not update priority. Try again.");
        return;
      }

      onClose();
    } catch {
      setError("Could not update priority. Try again.");
    } finally {
      setPending(false);
    }
  }

  async function handleAssignToSelf() {
    if (!task || pending || isAssigned || !currentUserId) return;

    setError(null);
    setPending(true);

    try {
      const result = await assignTaskToSelf({ taskId: task.id });

      if (!result.ok) {
        setError(result.error);
        return;
      }

      api.applyTaskPatch({ tasks: [result.task] });
      invalidateTaskPanel(task.id);
      onClose();
    } catch {
      setError("Could not assign this task. Try again.");
    } finally {
      setPending(false);
    }
  }

  function handleDelete() {
    if (!task || !canManage) return;

    const targetTaskId = task.id;

    invalidateTaskPanel(targetTaskId);
    onOpen("deleteWarningModal", undefined, undefined, () => {
      void api.deleteTask(targetTaskId);
    });
  }

  function handleEditAssignees() {
    if (!task) return;

    onOpen("taskCreateDrawer", { taskId: task.id });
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
        className="max-h-[88dvh] gap-0 overflow-y-auto !rounded-t-[20px] border-[color:var(--cb-panel-field-border)] !bg-[color:var(--cb-panel-bg)] p-0 pb-[calc(16px+env(safe-area-inset-bottom))] text-[color:var(--cb-white)] [box-shadow:var(--cb-panel-shadow)]"
      >
        <DrawerHeader className="!flex shrink-0 flex-row items-start justify-between !gap-3 !px-5 !pb-3 !pt-1 !text-left">
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <DrawerTitle className="!text-[17px] font-semibold !leading-6 tracking-tight text-[color:var(--cb-white)]">
              Task actions
            </DrawerTitle>
            <DrawerDescription className="truncate !text-[13px] !leading-5 !text-[color:var(--cb-w60)]">
              {task.title}
            </DrawerDescription>
          </div>
          <button
            type="button"
            aria-label="Close task actions"
            onClick={onClose}
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[color:var(--cb-panel-field-border)] bg-transparent text-[color:var(--cb-w60)] transition-colors hover:bg-[color:var(--cb-glass-hover)] hover:text-[color:var(--cb-white)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--cb-focus-ring)] focus-visible:ring-offset-2 focus-visible:ring-offset-[color:var(--cb-panel-bg)]"
          >
            <X aria-hidden="true" className="h-4 w-4" />
          </button>
        </DrawerHeader>
        {error ? (
          <p
            role="alert"
            className="mx-5 mb-3 rounded-[var(--cb-panel-radius)] border border-[color:var(--cb-panel-danger-border)] bg-[color:var(--cb-panel-danger-bg)] px-3 py-2 text-[13px] leading-5 text-[color:var(--cb-panel-danger-text)]"
          >
            {error}
          </p>
        ) : null}
        <div className="flex flex-col gap-5 px-5 pb-2 pt-1">
          <section className="flex flex-col gap-2">
            <h3 className={SECTION_TITLE_CLASS}>Move To</h3>
            <div
              role="radiogroup"
              aria-label="Move to column"
              className="grid grid-cols-2 gap-2 sm:grid-cols-3"
            >
              {columns.map((column) => {
                const selected = column.id === task.columnId;

                return (
                  <button
                    key={column.id}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    disabled={!canEdit || pending}
                    onClick={() => void handleMove(column.id)}
                    className={cn(
                      OPTION_BASE_CLASS,
                      selected ? OPTION_SELECTED_CLASS : OPTION_IDLE_CLASS,
                    )}
                  >
                    <span
                      aria-hidden="true"
                      className={cn(
                        "h-2 w-2 shrink-0 rounded-full",
                        KANBAN_COLUMN_DOT_CLASS[
                          getKanbanColumnTone(column.name)
                        ],
                      )}
                    />
                    <span className="min-w-0 flex-1 truncate">
                      {column.name}
                    </span>
                    {selected ? (
                      <Check
                        aria-hidden="true"
                        className="h-4 w-4 shrink-0 text-[color:var(--cb-p200)]"
                      />
                    ) : null}
                  </button>
                );
              })}
            </div>
          </section>
          <section className="flex flex-col gap-2">
            <h3 className={SECTION_TITLE_CLASS}>Change Priority</h3>
            <div
              role="radiogroup"
              aria-label="Change priority"
              className="grid grid-cols-2 gap-2 sm:grid-cols-4"
            >
              {PRIORITY_LEVELS.map((level) => {
                const selected = task.priority === level;

                return (
                  <button
                    key={level}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    disabled={!canEdit || pending}
                    onClick={() => void handlePriority(level)}
                    className={cn(
                      OPTION_BASE_CLASS,
                      "justify-between",
                      selected ? OPTION_SELECTED_CLASS : OPTION_IDLE_CLASS,
                    )}
                  >
                    <span className="min-w-0 truncate">
                      {capitalize(level)}
                    </span>
                    {selected ? (
                      <Check
                        aria-hidden="true"
                        className="h-4 w-4 shrink-0 text-[color:var(--cb-p200)]"
                      />
                    ) : null}
                  </button>
                );
              })}
            </div>
          </section>
          {currentUserId || canManage ? (
            <section className="flex flex-col gap-2">
              <h3 className={SECTION_TITLE_CLASS}>Assign</h3>
              <div className="flex flex-wrap items-center gap-2">
                {isAssigned ? (
                  <p className="inline-flex min-h-10 items-center gap-2 text-[13px] leading-5 text-[color:var(--cb-w75)]">
                    <UserRound aria-hidden="true" className="h-4 w-4" />
                    Assigned to you
                  </p>
                ) : currentUserId ? (
                  <button
                    type="button"
                    onClick={() => void handleAssignToSelf()}
                    disabled={pending}
                    className={cn(
                      ACTION_BASE_CLASS,
                      "border-transparent bg-[color:var(--cb-violet)] text-[color:var(--cb-on-action)] hover:bg-[color:var(--cb-violet-hover)]",
                    )}
                  >
                    Assign to me
                  </button>
                ) : null}
                {canManage ? (
                  <button
                    type="button"
                    onClick={handleEditAssignees}
                    disabled={pending}
                    className={cn(
                      ACTION_BASE_CLASS,
                      "border-[color:var(--cb-panel-field-border)] bg-[color:var(--cb-panel-field-bg)] text-[color:var(--cb-w75)] hover:bg-[color:var(--cb-glass-hover)] hover:text-[color:var(--cb-white)]",
                    )}
                  >
                    Edit assignees
                  </button>
                ) : null}
              </div>
            </section>
          ) : null}
          {canManage ? (
            <button
              type="button"
              onClick={handleDelete}
              disabled={pending}
              className={cn(
                ACTION_BASE_CLASS,
                "w-full border-[color:var(--cb-panel-danger-border)] bg-[color:var(--cb-panel-danger-bg)] text-[color:var(--cb-panel-danger-text)] hover:brightness-110",
              )}
            >
              <Trash2 aria-hidden="true" className="h-4 w-4" />
              Delete task
            </button>
          ) : null}
        </div>
      </DrawerContent>
    </Drawer>
  );
}
