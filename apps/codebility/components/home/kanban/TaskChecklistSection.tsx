"use client";

import { useRef, useState } from "react";

import { Checkbox } from "@codevs/ui/checkbox";
import { Input } from "@codevs/ui/input";
import { Label } from "@codevs/ui/label";
import { cn } from "@codevs/ui";
import { Loader2, Plus, Trash2 } from "lucide-react";

import type { TaskVariant } from "@/types/home/kanban/kanban";

const FIELD_CONTROL_CLASS =
  "h-[var(--cb-panel-field-height)] rounded-[var(--cb-panel-radius)] border border-[color:var(--cb-panel-field-border)] bg-[color:var(--cb-panel-field-bg)] px-[15px] py-0 text-[14px] leading-5 text-[color:var(--cb-white)] placeholder:text-[color:var(--cb-w40)] focus-visible:border-[color:var(--cb-focus-border)] focus-visible:ring-2 focus-visible:ring-[color:var(--cb-focus-glow)] focus-visible:ring-offset-0 disabled:cursor-not-allowed lg:text-[14px]";
const HASH_INPUT_CLASS =
  "h-9 rounded-[var(--cb-panel-radius)] border border-[color:var(--cb-panel-field-border)] bg-[color:var(--cb-panel-field-bg)] px-3 py-0 font-mono text-[12px] leading-4 text-[color:var(--cb-white)] placeholder:text-[color:var(--cb-w40)] focus-visible:border-[color:var(--cb-focus-border)] focus-visible:ring-2 focus-visible:ring-[color:var(--cb-focus-glow)] focus-visible:ring-offset-0 disabled:cursor-not-allowed lg:text-[12px]";

export interface DrawerChecklistItem {
  id: string;
  label: string;
  done: boolean;
  commitHash: string | null;
}

export type ChecklistActionResult =
  | { ok: true }
  | { ok: false; error: string };

interface TaskChecklistSectionProps {
  items: DrawerChecklistItem[];
  taskVariant: TaskVariant;
  loading?: boolean;
  disabled?: boolean;
  loadError?: string | null;
  onAdd: (label: string) => Promise<ChecklistActionResult>;
  onToggle: (
    item: DrawerChecklistItem,
    done: boolean,
  ) => Promise<ChecklistActionResult>;
  onHashChange: (itemId: string, value: string) => void;
  onHashCommit: (
    item: DrawerChecklistItem,
  ) => Promise<ChecklistActionResult>;
  onDelete: (item: DrawerChecklistItem) => Promise<ChecklistActionResult>;
}

export default function TaskChecklistSection({
  items,
  taskVariant,
  loading = false,
  disabled = false,
  loadError = null,
  onAdd,
  onToggle,
  onHashChange,
  onHashCommit,
  onDelete,
}: TaskChecklistSectionProps) {
  const [label, setLabel] = useState("");
  const [adding, setAdding] = useState(false);
  const [busyIds, setBusyIds] = useState<Record<string, boolean>>({});
  const [blockedId, setBlockedId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [addError, setAddError] = useState<string | null>(null);
  const hashRefs = useRef<Record<string, HTMLInputElement | null>>({});

  const doneCount = items.filter((item) => item.done).length;
  const totalCount = items.length;
  const progressPercent =
    totalCount > 0 ? Math.round((doneCount / totalCount) * 100) : 0;

  function markBusy(itemId: string, busy: boolean) {
    setBusyIds((previous) => {
      const next = { ...previous };

      if (busy) next[itemId] = true;
      else delete next[itemId];

      return next;
    });
  }

  async function handleAdd() {
    const trimmed = label.trim();

    if (!trimmed) {
      setAddError("Enter a subtask.");
      return;
    }

    setAdding(true);
    setAddError(null);
    setError(null);

    const result = await onAdd(trimmed);

    setAdding(false);

    if (!result.ok) {
      setAddError(result.error);
      return;
    }

    setLabel("");
  }

  async function handleToggle(item: DrawerChecklistItem, nextDone: boolean) {
    setError(null);

    if (
      nextDone &&
      taskVariant === "developer" &&
      !(item.commitHash ?? "").trim()
    ) {
      setBlockedId(item.id);
      const input = hashRefs.current[item.id];

      input?.focus();
      input?.scrollIntoView({ block: "nearest" });
      return;
    }

    if (blockedId === item.id) setBlockedId(null);

    markBusy(item.id, true);

    const result = await onToggle(item, nextDone);

    markBusy(item.id, false);

    if (!result.ok) setError(result.error);
  }

  function handleHashChange(item: DrawerChecklistItem, value: string) {
    if (blockedId === item.id && value.trim()) setBlockedId(null);
    onHashChange(item.id, value);
  }

  async function handleHashCommit(item: DrawerChecklistItem) {
    setError(null);

    const result = await onHashCommit(item);

    if (!result.ok) setError(result.error);
  }

  async function handleDelete(item: DrawerChecklistItem) {
    setError(null);
    if (blockedId === item.id) setBlockedId(null);
    markBusy(item.id, true);

    const result = await onDelete(item);

    markBusy(item.id, false);

    if (!result.ok) setError(result.error);
  }

  return (
    <section
      aria-labelledby="task-checklist-heading"
      aria-busy={loading || adding}
      className="flex flex-col gap-2"
    >
      <div className="flex flex-wrap items-center gap-2">
        <h3
          id="task-checklist-heading"
          className="text-[13px] font-normal leading-4 text-[color:var(--cb-w75)]"
        >
          Checklist
        </h3>
        {loading ? null : (
          <span className="text-[12px] leading-4 text-[color:var(--cb-w40)]">
            {doneCount}/{items.length} done
          </span>
        )}
      </div>
      {loading ? null : totalCount > 0 ? (
        <div className="flex items-center gap-3">
          <div
            role="progressbar"
            aria-label="Checklist progress"
            aria-valuemin={0}
            aria-valuemax={totalCount}
            aria-valuenow={doneCount}
            aria-valuetext={`${doneCount} of ${totalCount} subtasks complete`}
            className="h-1.5 flex-1 overflow-hidden rounded-full bg-[color:var(--cb-panel-field-border)]"
          >
            <div
              className="h-full rounded-full bg-[color:var(--cb-violet)] transition-[width] duration-300"
              style={{ width: `${progressPercent}%` }}
            />
          </div>
          <span className="w-8 shrink-0 text-right text-[11px] leading-4 tabular-nums text-[color:var(--cb-w40)]">
            {progressPercent}%
          </span>
        </div>
      ) : null}
      {loading ? (
        <div
          role="status"
          className="flex items-center gap-2 text-[13px] leading-5 text-[color:var(--cb-w60)]"
        >
          <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" />
          Loading checklist...
        </div>
      ) : (
        <>
          {loadError ? (
            <p
              role="alert"
              className="text-[12px] leading-4 text-[color:var(--cb-panel-danger-text)]"
            >
              {loadError}
            </p>
          ) : null}
          {items.length === 0 ? null : (
            <ul className="flex flex-col gap-2">
              {items.map((item) => {
                const blocked = blockedId === item.id;
                const busy = Boolean(busyIds[item.id]);
                const checkboxId = `task-subtask-${item.id}`;
                const hashId = `task-subtask-commit-${item.id}`;
                const errorId = `task-subtask-error-${item.id}`;

                return (
                  <li
                    key={item.id}
                    className="rounded-[var(--cb-panel-radius)] border border-[color:var(--cb-panel-border-soft)] bg-[color:var(--cb-panel-field-bg)] px-3 py-2"
                  >
                    <div className="flex items-start gap-3">
                      <Checkbox
                        id={checkboxId}
                        checked={item.done}
                        onCheckedChange={(checked) =>
                          void handleToggle(item, checked === true)
                        }
                        disabled={disabled || busy}
                        className="mt-0.5 border-[color:var(--cb-panel-field-border)] bg-transparent data-[state=checked]:border-[color:var(--cb-violet)] data-[state=checked]:bg-[color:var(--cb-violet)] dark:border-[color:var(--cb-panel-field-border)] dark:bg-transparent dark:data-[state=checked]:border-[color:var(--cb-violet)] dark:data-[state=checked]:bg-[color:var(--cb-violet)] focus-visible:ring-[color:var(--cb-focus-ring)] focus-visible:ring-offset-0"
                      />
                      <div className="min-w-0 flex-1 space-y-2">
                        <div className="flex items-start justify-between gap-2">
                          <Label
                            htmlFor={checkboxId}
                            className={cn(
                              "cursor-pointer break-words text-[13px] font-normal leading-5 text-[color:var(--cb-white)]",
                              item.done &&
                                "text-[color:var(--cb-w40)] line-through",
                            )}
                          >
                            {item.label}
                          </Label>
                          <button
                            type="button"
                            className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-[8px] text-[color:var(--cb-w40)] transition-colors hover:bg-[color:var(--cb-panel-danger-bg)] hover:text-[color:var(--cb-panel-danger-text)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--cb-focus-ring)] disabled:pointer-events-none disabled:opacity-50"
                            onClick={() => void handleDelete(item)}
                            disabled={disabled || busy}
                            aria-label={`Remove ${item.label}`}
                          >
                            <Trash2 aria-hidden="true" className="h-4 w-4" />
                          </button>
                        </div>
                        {taskVariant === "developer" ? (
                          <div className="space-y-1">
                            <Label
                              htmlFor={hashId}
                              className="text-[12px] leading-4 text-[color:var(--cb-w40)]"
                            >
                              Commit hash
                            </Label>
                            <Input
                              id={hashId}
                              ref={(node) => {
                                hashRefs.current[item.id] = node;
                              }}
                              value={item.commitHash ?? ""}
                              onChange={(event) =>
                                handleHashChange(item, event.target.value)
                              }
                              onBlur={() => void handleHashCommit(item)}
                              onKeyDown={(event) => {
                                if (event.key === "Enter") {
                                  event.preventDefault();
                                  void handleHashCommit(item);
                                }
                              }}
                              placeholder="short hash"
                              disabled={disabled || busy}
                              aria-invalid={blocked}
                              aria-describedby={blocked ? errorId : undefined}
                              className={cn(
                                HASH_INPUT_CLASS,
                                blocked &&
                                  "border-[color:var(--cb-panel-danger-border)]",
                              )}
                            />
                            {blocked ? (
                              <p
                                id={errorId}
                                role="alert"
                                className="text-[12px] leading-4 text-[color:var(--cb-panel-danger-text)]"
                              >
                                Add a commit hash before checking this subtask.
                              </p>
                            ) : null}
                          </div>
                        ) : null}
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
          <div className="flex items-start gap-2">
            <div className="min-w-0 flex-1">
              <Label htmlFor="task-subtask-label" className="sr-only">
                Add a subtask
              </Label>
              <Input
                id="task-subtask-label"
                value={label}
                onChange={(event) => {
                  setLabel(event.target.value);
                  if (addError) setAddError(null);
                }}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    void handleAdd();
                  }
                }}
                placeholder="Add a subtask"
                disabled={disabled || adding}
                className={FIELD_CONTROL_CLASS}
              />
            </div>
            <button
              type="button"
              onClick={() => void handleAdd()}
              disabled={disabled || adding || !label.trim()}
              aria-label="Add subtask"
              className="inline-flex h-[var(--cb-panel-field-height)] w-[var(--cb-panel-field-height)] shrink-0 items-center justify-center whitespace-nowrap rounded-[var(--cb-panel-radius)] border border-[color:var(--cb-panel-field-border)] bg-[color:var(--cb-glass-hover)] px-0 text-[13px] font-medium leading-5 text-[color:var(--cb-w75)] transition-colors hover:bg-[color:var(--cb-glass-b)] hover:text-[color:var(--cb-white)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--cb-focus-ring)] focus-visible:ring-offset-2 focus-visible:ring-offset-[color:var(--cb-panel-bg)] disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto sm:gap-1.5 sm:px-3.5"
            >
              {adding ? (
                <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" />
              ) : (
                <Plus aria-hidden="true" className="h-4 w-4" />
              )}
              <span className="hidden sm:inline">Add subtask</span>
            </button>
          </div>
          {addError ? (
            <p
              role="alert"
              className="text-[12px] leading-4 text-[color:var(--cb-panel-danger-text)]"
            >
              {addError}
            </p>
          ) : null}
        </>
      )}
      {error ? (
        <p
          role="alert"
          className="text-[13px] leading-5 text-[color:var(--cb-panel-danger-text)]"
        >
          {error}
        </p>
      ) : null}
    </section>
  );
}
