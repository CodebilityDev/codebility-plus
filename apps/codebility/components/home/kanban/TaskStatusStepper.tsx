"use client";

import { useEffect, useRef } from "react";
import type { KeyboardEvent } from "react";

import {
  getKanbanColumnTone,
  KANBAN_COLUMN_ACCENT_BORDER_CLASS,
  KANBAN_COLUMN_ACCENT_TEXT_CLASS,
  KANBAN_COLUMN_DOT_CLASS,
  KANBAN_COLUMN_ICON,
} from "@/components/home/kanban/kanban-column-meta";
import type { KanbanColumnColor } from "@/types/home/kanban/kanban";

import { cn } from "@codevs/ui";
import { Check, Loader2 } from "lucide-react";

export interface TaskStatusStepperColumn {
  id: string;
  name: string;
  color?: KanbanColumnColor;
}

interface TaskStatusStepperProps {
  columns: readonly TaskStatusStepperColumn[];
  activeColumnId: string;
  disabled?: boolean;
  pending?: boolean;
  subtaskProgress?: { completed: number; total: number };
  label?: string;
  onSelect: (columnId: string) => void;
  className?: string;
}

const STEP_LABEL_CLASS =
  "w-full max-w-full truncate text-center text-[10px] leading-3 transition-colors sm:text-[12px] sm:leading-4";

export default function TaskStatusStepper({
  columns,
  activeColumnId,
  disabled = false,
  pending = false,
  subtaskProgress,
  label = "Task status",
  onSelect,
  className,
}: TaskStatusStepperProps) {
  const activeIndex = columns.findIndex(
    (column) => column.id === activeColumnId,
  );
  const controlsDisabled = disabled || pending;
  const buttonRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const activeColumn = activeIndex >= 0 ? columns[activeIndex] : undefined;
  const activeTone = getKanbanColumnTone(activeColumn?.name ?? "");
  const ActiveIcon = KANBAN_COLUMN_ICON[activeTone];
  const activeStep = activeIndex >= 0 ? activeIndex + 1 : 0;
  const totalSteps = columns.length;
  const activeName = activeColumn?.name ?? "Not set";
  const completedSubtasks = subtaskProgress?.completed ?? 0;
  const totalSubtasks = subtaskProgress?.total ?? 0;
  const subtaskPercent =
    totalSubtasks > 0
      ? Math.round((completedSubtasks / totalSubtasks) * 100)
      : 0;
  const subtaskText =
    totalSubtasks > 0
      ? `${subtaskPercent}% complete · ${completedSubtasks} of ${totalSubtasks} ${totalSubtasks === 1 ? "subtask" : "subtasks"} done`
      : "No subtasks yet";

  useEffect(() => {
    buttonRefs.current[activeIndex]?.scrollIntoView({
      block: "nearest",
      inline: "center",
    });
  }, [activeColumnId, activeIndex, columns.length]);

  function selectColumn(index: number) {
    if (controlsDisabled) return;

    const column = columns[index];
    if (!column || column.id === activeColumnId) return;

    onSelect(column.id);
  }

  function handleKeyDown(
    event: KeyboardEvent<HTMLButtonElement>,
    index: number,
  ) {
    if (columns.length === 0) return;

    let nextIndex: number | null = null;

    if (event.key === "ArrowRight" || event.key === "ArrowDown") {
      nextIndex = (index + 1) % columns.length;
    } else if (event.key === "ArrowLeft" || event.key === "ArrowUp") {
      nextIndex = (index - 1 + columns.length) % columns.length;
    } else if (event.key === "Home") {
      nextIndex = 0;
    } else if (event.key === "End") {
      nextIndex = columns.length - 1;
    }

    if (nextIndex === null) return;

    event.preventDefault();

    if (controlsDisabled) return;

    const targetColumn = columns[nextIndex];
    if (!targetColumn) return;

    buttonRefs.current[nextIndex]?.focus();

    if (targetColumn.id !== activeColumnId) onSelect(targetColumn.id);
  }

  return (
    <div className="w-full rounded-[16px] border border-[color:var(--cb-panel-field-border)] bg-[color:var(--cb-glass)] p-3.5 sm:rounded-none sm:border-0 sm:bg-transparent sm:p-0">
      <div
        data-testid="task-status-mobile-header"
        className="mb-3 flex items-center gap-3 sm:hidden"
      >
        <span
          aria-hidden="true"
          className={cn(
            "flex h-11 w-11 shrink-0 items-center justify-center rounded-full border-[3px]",
            KANBAN_COLUMN_ACCENT_BORDER_CLASS[activeTone],
            KANBAN_COLUMN_ACCENT_TEXT_CLASS[activeTone],
          )}
        >
          {pending ? (
            <Loader2 aria-hidden="true" className="h-5 w-5 animate-spin" />
          ) : (
            <ActiveIcon aria-hidden="true" className="h-5 w-5" />
          )}
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <p className="truncate text-[13px] font-medium leading-5 text-[color:var(--cb-white)]">
            {subtaskText}
          </p>
          <p className="truncate text-[12px] leading-4 text-[color:var(--cb-w60)]">
            Status · {activeName}
          </p>
        </div>
      </div>
      <div
        role="radiogroup"
        aria-label={label}
        aria-busy={pending || undefined}
        className={cn(
          "scrollbar-hide flex w-full items-start overflow-x-auto pb-1",
          disabled && "opacity-70",
          className,
        )}
      >
        {columns.map((column, index) => {
          const selected = column.id === activeColumnId;
          const previous = index < activeIndex;
          const tabbable = selected || (activeIndex === -1 && index === 0);
          const toneClass =
            KANBAN_COLUMN_DOT_CLASS[getKanbanColumnTone(column.name)];

          return (
            <div
              key={column.id}
              className="relative flex min-w-[40px] flex-1 flex-col items-center sm:min-w-[88px]"
            >
              {index < columns.length - 1 ? (
                <span
                  aria-hidden="true"
                  className={cn(
                    "absolute left-1/2 top-[11px] hidden h-[2px] w-full sm:block",
                    index < activeIndex
                      ? "bg-[color:var(--cb-selected-border)]"
                      : "bg-[color:var(--cb-panel-field-border)]",
                  )}
                />
              ) : null}
              {index > 0 ? (
                <span
                  aria-hidden="true"
                  className={cn(
                    "absolute right-1/2 top-[11px] hidden h-[2px] w-full sm:block",
                    index <= activeIndex
                      ? "bg-[color:var(--cb-selected-border)]"
                      : "bg-[color:var(--cb-panel-field-border)]",
                  )}
                />
              ) : null}
              <button
                ref={(element) => {
                  buttonRefs.current[index] = element;
                }}
                type="button"
                role="radio"
                aria-checked={selected}
                aria-label={column.name}
                tabIndex={tabbable ? 0 : -1}
                title={column.name}
                disabled={disabled}
                aria-disabled={pending || undefined}
                onClick={() => selectColumn(index)}
                onKeyDown={(event) => handleKeyDown(event, index)}
                className="group relative z-10 flex w-full min-w-0 flex-col items-center justify-center gap-1 rounded-[10px] px-0.5 py-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--cb-focus-ring)] focus-visible:ring-offset-2 focus-visible:ring-offset-[color:var(--cb-panel-bg)] disabled:cursor-not-allowed sm:min-h-10 sm:justify-start sm:gap-1.5 sm:px-1.5 sm:py-0.5"
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "h-1.5 w-full rounded-full transition-colors sm:hidden",
                    index <= activeIndex
                      ? "bg-[color:var(--cb-white)]"
                      : "bg-[color:var(--cb-glass-b)]",
                  )}
                />
                <span
                  aria-hidden="true"
                  className={cn(
                    "hidden h-[22px] w-[22px] shrink-0 items-center justify-center rounded-full border-2 transition-colors sm:flex",
                    selected
                      ? "border-[color:var(--cb-violet)] bg-[color:var(--cb-violet)] text-[color:var(--cb-on-action)] ring-[3px] ring-[color:var(--cb-focus-glow)]"
                      : previous
                        ? "border-[color:var(--cb-selected-border)] bg-[color:var(--cb-glass-b)]"
                        : "border-[color:var(--cb-panel-field-border)] bg-[color:var(--cb-panel-bg)]",
                    !selected &&
                      !controlsDisabled &&
                      "group-hover:border-[color:var(--cb-focus-border)]",
                  )}
                >
                  {selected ? (
                    pending ? (
                      <Loader2
                        aria-hidden="true"
                        className="h-3 w-3 animate-spin"
                      />
                    ) : (
                      <Check
                        aria-hidden="true"
                        className="h-3 w-3"
                        strokeWidth={3}
                      />
                    )
                  ) : (
                    <span
                      aria-hidden="true"
                      className={cn(
                        "h-[7px] w-[7px] rounded-full transition-opacity",
                        toneClass,
                        previous ? "opacity-100" : "opacity-60",
                        !controlsDisabled && "group-hover:opacity-100",
                      )}
                    />
                  )}
                </span>
                <span
                  className={cn(
                    STEP_LABEL_CLASS,
                    selected
                      ? "font-medium text-[color:var(--cb-white)]"
                      : previous
                        ? "text-[color:var(--cb-w75)]"
                        : "text-[color:var(--cb-w60)]",
                    !selected &&
                      !controlsDisabled &&
                      "group-hover:text-[color:var(--cb-white)]",
                  )}
                >
                  {column.name}
                </span>
              </button>
            </div>
          );
        })}
      </div>
      <div
        data-testid="task-status-mobile-footer"
        className="mt-2 flex items-center justify-between gap-2 sm:hidden"
      >
        <span
          className={cn(
            "min-w-0 truncate text-[12px] font-medium leading-4",
            KANBAN_COLUMN_ACCENT_TEXT_CLASS[activeTone],
          )}
        >
          {activeName}
        </span>
        <span className="shrink-0 text-[11px] leading-4 text-[color:var(--cb-w60)]">
          Step {activeStep} of {totalSteps}
        </span>
      </div>
    </div>
  );
}
