"use client";

import { useRef, useState } from "react";

import { Button } from "@/components/global/ui/button";
import { Button as IconButton } from "@codevs/ui/button";
import { Checkbox } from "@codevs/ui/checkbox";
import { Input } from "@codevs/ui/input";
import { Label } from "@codevs/ui/label";
import { cn } from "@codevs/ui";
import { Loader2, Plus, Trash2 } from "lucide-react";

import type { TaskVariant } from "@/types/home/kanban/kanban";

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
      className="space-y-3 rounded-md border border-gray-200 p-4 dark:border-gray-700"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h3
            id="task-checklist-heading"
            className="text-sm font-semibold text-gray-900 dark:text-gray-100"
          >
            Checklist
          </h3>
          {loading ? null : (
            <span className="text-xs text-muted-foreground">
              {doneCount}/{items.length} done
            </span>
          )}
        </div>
      </div>
      {loading ? (
        <div
          role="status"
          className="flex items-center gap-2 text-sm text-muted-foreground"
        >
          <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" />
          Loading checklist...
        </div>
      ) : (
        <>
          {loadError ? (
            <p role="alert" className="text-sm text-destructive">
              {loadError}
            </p>
          ) : null}
          {items.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No subtasks yet. Add one below.
            </p>
          ) : (
            <ul className="space-y-2">
              {items.map((item) => {
                const blocked = blockedId === item.id;
                const busy = Boolean(busyIds[item.id]);
                const checkboxId = `task-subtask-${item.id}`;
                const hashId = `task-subtask-commit-${item.id}`;
                const errorId = `task-subtask-error-${item.id}`;

                return (
                  <li
                    key={item.id}
                    className="rounded-md bg-muted/30 px-3 py-2"
                  >
                    <div className="flex items-start gap-3">
                      <Checkbox
                        id={checkboxId}
                        checked={item.done}
                        onCheckedChange={(checked) =>
                          void handleToggle(item, checked === true)
                        }
                        disabled={disabled || busy}
                        className="mt-0.5"
                      />
                      <div className="min-w-0 flex-1 space-y-2">
                        <div className="flex items-start justify-between gap-2">
                          <Label
                            htmlFor={checkboxId}
                            className={cn(
                              "cursor-pointer text-sm font-medium break-words",
                              item.done &&
                                "text-muted-foreground line-through",
                            )}
                          >
                            {item.label}
                          </Label>
                          <IconButton
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="h-7 w-7 shrink-0 text-muted-foreground hover:text-destructive"
                            onClick={() => void handleDelete(item)}
                            disabled={disabled || busy}
                            aria-label={`Remove ${item.label}`}
                          >
                            <Trash2 aria-hidden="true" className="h-4 w-4" />
                          </IconButton>
                        </div>
                        {taskVariant === "developer" ? (
                          <div className="space-y-1">
                            <Label
                              htmlFor={hashId}
                              className="text-xs text-muted-foreground"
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
                              className="h-8 font-mono text-xs"
                            />
                            {blocked ? (
                              <p
                                id={errorId}
                                role="alert"
                                className="text-xs text-destructive"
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
              />
            </div>
            <Button
              type="button"
              variant="hollow"
              size="sm"
              className="h-8 w-auto shrink-0 px-3 py-1.5 text-xs lg:text-xs"
              onClick={() => void handleAdd()}
              disabled={disabled || adding || !label.trim()}
            >
              {adding ? (
                <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" />
              ) : (
                <Plus aria-hidden="true" className="h-4 w-4" />
              )}
              Add subtask
            </Button>
          </div>
          {addError ? (
            <p role="alert" className="text-sm text-destructive">
              {addError}
            </p>
          ) : null}
        </>
      )}
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
    </section>
  );
}
