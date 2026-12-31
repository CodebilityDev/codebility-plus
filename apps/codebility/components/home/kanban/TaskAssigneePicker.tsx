"use client";

import { useEffect, useRef, useState } from "react";

import { Check, Loader2, Plus, X } from "lucide-react";

import { getAssigneesByIds } from "@/actions/home/kanban/assignees";
import { useProjectMembersInfinite } from "@/hooks/home/kanban/use-project-members-infinite";
import type { AssigneeOption } from "@/types/home/kanban/kanban";

import { Avatar, AvatarFallback, AvatarImage } from "@codevs/ui/avatar";
import { Input } from "@codevs/ui/input";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@codevs/ui/popover";

function initials(candidate: AssigneeOption) {
  return `${candidate.firstName.charAt(0)}${candidate.lastName.charAt(0)}`;
}

function PickerError({
  message,
  onRetry,
}: {
  message: string;
  onRetry: () => void;
}) {
  return (
    <div
      role="alert"
      className="flex flex-wrap items-center justify-between gap-2 rounded-[8px] border border-[color:var(--cb-panel-danger-border)] bg-[color:var(--cb-panel-danger-bg)] px-2 py-2 text-[12px] leading-4 text-[color:var(--cb-panel-danger-text)]"
    >
      <span className="min-w-0 break-words">{message}</span>
      <button
        type="button"
        onClick={onRetry}
        className="shrink-0 rounded-md px-2 py-1 text-[12px] font-medium leading-4 underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--cb-focus-ring)]"
      >
        Try again
      </button>
    </div>
  );
}

const assigneeCache = new Map<string, AssigneeOption>();

export default function TaskAssigneePicker({
  label,
  multiple,
  projectId,
  disabledIds = [],
  value,
  onChange,
  disabled = false,
  initialAssignees,
}: {
  label: string;
  multiple: boolean;
  projectId: string;
  disabledIds?: string[];
  value: string[];
  onChange: (ids: string[]) => void;
  disabled?: boolean;
  initialAssignees?: AssigneeOption[];
}) {
  const [options, setOptions] = useState<Record<string, AssigneeOption>>(() => {
    const initial: Record<string, AssigneeOption> = {};

    for (const assignee of initialAssignees ?? []) {
      assigneeCache.set(assignee.id, assignee);
    }

    for (const id of value) {
      const cached = assigneeCache.get(id);

      if (cached) initial[id] = cached;
    }

    return initial;
  });
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [portalContainer, setPortalContainer] = useState<HTMLElement | null>(
    null,
  );
  const loadMoreRef = useRef<HTMLDivElement | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const {
    members,
    isLoading,
    isFetchingNextPage,
    hasNextPage,
    fetchNextPage,
    error,
    retry,
  } = useProjectMembersInfinite(query, projectId, open);
  const valueKey = value.join(",");

  useEffect(() => {
    if (!initialAssignees || initialAssignees.length === 0) return;

    for (const assignee of initialAssignees) {
      assigneeCache.set(assignee.id, assignee);
    }
  }, [initialAssignees]);

  useEffect(() => {
    const ids = valueKey ? valueKey.split(",") : [];
    const unknown = ids.filter((id) => !options[id] && !assigneeCache.has(id));

    if (unknown.length === 0) return;

    let active = true;

    getAssigneesByIds(unknown, projectId)
      .then((rows) => {
        if (rows.length === 0) return;

        for (const row of rows) assigneeCache.set(row.id, row);

        if (!active) return;

        setOptions((previous) => {
          const next = { ...previous };

          for (const row of rows) next[row.id] = row;

          return next;
        });
      })
      .catch(() => undefined);

    return () => {
      active = false;
    };
  }, [valueKey, options, projectId]);

  useEffect(() => {
    const sentinel = loadMoreRef.current;

    if (!open || !sentinel || !hasNextPage || isFetchingNextPage) return;
    if (typeof IntersectionObserver === "undefined") return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          void fetchNextPage();
        }
      },
      { rootMargin: "80px 0px" },
    );

    observer.observe(sentinel);

    return () => observer.disconnect();
  }, [fetchNextPage, hasNextPage, isFetchingNextPage, open]);

  function lookup(id: string) {
    return (
      options[id] ??
      initialAssignees?.find((entry) => entry.id === id) ??
      assigneeCache.get(id) ??
      members.find((entry) => entry.id === id)
    );
  }

  function toggle(candidate: AssigneeOption) {
    const exists = value.includes(candidate.id);
    const next = exists
      ? value.filter((id) => id !== candidate.id)
      : multiple
        ? [...value, candidate.id]
        : [candidate.id];

    if (!exists) {
      assigneeCache.set(candidate.id, candidate);
      setOptions((previous) => ({ ...previous, [candidate.id]: candidate }));
    }

    onChange(next);
  }

  function remove(id: string) {
    onChange(value.filter((entry) => entry !== id));
  }

  return (
    <div ref={rootRef} className="flex flex-wrap items-center gap-2">
      {value.map((id) => {
        const member = lookup(id);

        if (!member) return null;

        return (
          <button
            key={id}
            type="button"
            onClick={() => remove(id)}
            disabled={disabled}
            aria-label={`Remove ${member.firstName} ${member.lastName}`}
            className="group relative h-[var(--cb-panel-avatar-size)] w-[var(--cb-panel-avatar-size)] shrink-0 rounded-full border border-[color:var(--cb-panel-border-soft)] bg-[color:var(--cb-panel-field-bg)] outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--cb-focus-ring)] disabled:pointer-events-none disabled:opacity-50"
          >
            <Avatar aria-hidden="true" className="h-full w-full">
              <AvatarImage
                src={member.imageUrl ?? undefined}
                alt={`${member.firstName} ${member.lastName}`}
              />
              <AvatarFallback className="bg-[color:var(--cb-glass-b)] text-[12px] font-medium uppercase text-[color:var(--cb-white)]">
                {initials(member)}
              </AvatarFallback>
            </Avatar>
            <span className="absolute inset-0 hidden items-center justify-center rounded-full bg-[color:var(--cb-member-overlay)] group-hover:flex">
              <X
                aria-hidden="true"
                className="h-4 w-4 text-[color:var(--cb-white)]"
              />
            </span>
          </button>
        );
      })}
      <Popover
        open={open}
        onOpenChange={(next) => {
          if (disabled) return;
          if (!next) setQuery("");
          if (next) {
            setPortalContainer(
              rootRef.current?.closest<HTMLElement>('[role="dialog"]') ?? null,
            );
          }
          setOpen(next);
        }}
      >
        <PopoverTrigger asChild>
          <button
            type="button"
            disabled={disabled}
            aria-label={`Add ${label}`}
            className="inline-flex h-[var(--cb-panel-avatar-size)] w-[var(--cb-panel-avatar-size)] shrink-0 items-center justify-center rounded-full border border-[color:var(--cb-panel-border-soft)] bg-[color:var(--cb-panel-field-bg)] p-0 text-[color:var(--cb-w60)] transition-colors hover:border-[color:var(--cb-panel-field-border)] hover:bg-[color:var(--cb-glass-hover)] hover:text-[color:var(--cb-white)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--cb-focus-ring)] disabled:pointer-events-none disabled:opacity-50"
          >
            <Plus aria-hidden="true" className="h-[18px] w-[18px]" />
          </button>
        </PopoverTrigger>
        <PopoverContent
          align="start"
          portalContainer={portalContainer}
          aria-label={`Select ${label}`}
          className="w-72 border-[color:var(--cb-panel-field-border)] bg-[color:var(--cb-panel-bg)] p-0 text-[color:var(--cb-white)]"
        >
          <div className="border-b border-[color:var(--cb-panel-border-soft)] p-2">
            <Input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search by name or username"
              aria-label={`Search ${label}`}
              className="h-9 rounded-[8px] border border-[color:var(--cb-panel-field-border)] bg-[color:var(--cb-panel-field-bg)] px-3 py-0 text-[13px] leading-4 text-[color:var(--cb-white)] placeholder:text-[color:var(--cb-w40)] focus-visible:border-[color:var(--cb-focus-border)] focus-visible:ring-2 focus-visible:ring-[color:var(--cb-focus-glow)] focus-visible:ring-offset-0 lg:text-[13px]"
            />
          </div>
          <div className="max-h-64 overflow-y-auto p-1">
            {isLoading ? (
              <div
                role="status"
                aria-label="Loading assignees"
                className="flex flex-col gap-1"
              >
                {[0, 1, 2].map((row) => (
                  <div
                    key={row}
                    className="flex animate-pulse items-center gap-3 rounded-[8px] px-2 py-2"
                  >
                    <span className="h-8 w-8 shrink-0 rounded-full bg-[color:var(--cb-panel-field-bg)]" />
                    <span className="flex min-w-0 flex-1 flex-col gap-1.5">
                      <span className="h-3 w-2/5 rounded-full bg-[color:var(--cb-glass)]" />
                      <span className="h-2.5 w-3/5 rounded-full bg-[color:var(--cb-glass)]" />
                    </span>
                  </div>
                ))}
              </div>
            ) : members.length === 0 ? (
              error ? (
                <PickerError message={error} onRetry={retry} />
              ) : (
                <p className="px-2 py-3 text-[12px] leading-4 text-[color:var(--cb-w40)]">
                  No users found
                </p>
              )
            ) : (
              <>
                <ul className="flex flex-col">
                  {members.map((candidate) => {
                    const isSelected = value.includes(candidate.id);
                    const isDisabled =
                      !isSelected && disabledIds.includes(candidate.id);

                    return (
                      <li key={candidate.id}>
                        <button
                          type="button"
                          onClick={() => toggle(candidate)}
                          disabled={isDisabled}
                          aria-pressed={isSelected}
                          className="flex w-full items-center gap-3 rounded-[8px] px-2 py-2 text-left transition-colors hover:bg-[color:var(--cb-glass-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--cb-focus-ring)] disabled:pointer-events-none disabled:opacity-50"
                        >
                          <Avatar aria-hidden="true" className="h-8 w-8 shrink-0">
                            <AvatarImage
                              src={candidate.imageUrl ?? undefined}
                              alt={`${candidate.firstName} ${candidate.lastName}`}
                            />
                            <AvatarFallback className="bg-[color:var(--cb-glass-b)] text-[11px] font-medium uppercase text-[color:var(--cb-white)]">
                              {initials(candidate)}
                            </AvatarFallback>
                          </Avatar>
                          <span className="flex min-w-0 flex-1 flex-col">
                            <span className="truncate text-[13px] font-medium leading-5 text-[color:var(--cb-white)]">
                              {candidate.firstName} {candidate.lastName}
                            </span>
                            {candidate.displayPosition ? (
                              <span className="truncate text-[12px] leading-4 text-[color:var(--cb-w40)]">
                                {candidate.displayPosition}
                              </span>
                            ) : null}
                          </span>
                          {isSelected ? (
                            <Check
                              aria-hidden="true"
                              className="h-4 w-4 shrink-0 text-[color:var(--cb-p200)]"
                            />
                          ) : null}
                        </button>
                      </li>
                    );
                  })}
                </ul>
                {error ? (
                  <div className="mt-1">
                    <PickerError message={error} onRetry={retry} />
                  </div>
                ) : hasNextPage ? (
                  <div ref={loadMoreRef} className="flex justify-center pt-1">
                    {isFetchingNextPage ? (
                      <p
                        role="status"
                        className="flex items-center gap-2 px-2 py-2 text-[12px] leading-4 text-[color:var(--cb-w40)]"
                      >
                        <Loader2
                          aria-hidden="true"
                          className="h-3.5 w-3.5 animate-spin"
                        />
                        Loading more assignees...
                      </p>
                    ) : (
                      <button
                        type="button"
                        onClick={() => void fetchNextPage()}
                        className="rounded-md px-3 py-2 text-[12px] leading-4 text-[color:var(--cb-w40)] transition-colors hover:text-[color:var(--cb-w75)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--cb-focus-ring)]"
                      >
                        Load more
                      </button>
                    )}
                  </div>
                ) : null}
              </>
            )}
          </div>
        </PopoverContent>
      </Popover>
    </div>
  );
}
