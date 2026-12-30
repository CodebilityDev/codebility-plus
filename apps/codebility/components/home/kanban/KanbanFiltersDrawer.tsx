"use client";

import type { ReactNode } from "react";
import { useEffect, useState } from "react";

import { ChevronDown, Loader2, Search, X } from "lucide-react";

import { getKanbanFilterOptions } from "@/actions/home/kanban/filters";
import {
  DIFFICULTY_LEVELS,
  PRIORITY_LEVELS,
  TASK_TYPES,
} from "@/constants/home/kanban/kanban";
import { useModal } from "@/hooks/global/use-modal";
import { useKanbanMobileUiStore } from "@/hooks/global/use-kanban-mobile-ui";
import {
  useKanbanStore,
  useKanbanStoreApi,
} from "@/providers/home/kanban/KanbanStoreProvider";
import type { KanbanFilterOptions } from "@/types/home/kanban/kanban";
import {
  countActiveKanbanTaskFilters,
  hasActiveKanbanTaskFilters,
  UNASSIGNED_ASSIGNEE_FILTER,
} from "@/utils/home/kanban/filters";

import { cn } from "@codevs/ui";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@codevs/ui/sheet";

const FIELD_LABEL_CLASS =
  "text-[13px] font-medium leading-5 text-[color:var(--cb-w75)]";
const INPUT_CLASS =
  "h-11 w-full rounded-[var(--cb-panel-radius)] border border-[color:var(--cb-panel-field-border)] bg-[color:var(--cb-panel-field-bg)] px-3 text-[14px] text-[color:var(--cb-white)] placeholder:text-[color:var(--cb-w40)] focus-visible:border-[color:var(--cb-focus-border)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--cb-focus-glow)]";
const SELECT_CLASS =
  "h-11 w-full appearance-none rounded-[var(--cb-panel-radius)] border border-[color:var(--cb-panel-field-border)] bg-[color:var(--cb-panel-field-bg)] pl-3 pr-9 text-[14px] text-[color:var(--cb-white)] focus-visible:border-[color:var(--cb-focus-border)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--cb-focus-glow)] [&>option]:bg-[color:var(--cb-panel-bg)] [&>option]:text-[color:var(--cb-white)]";
const CLOSE_BUTTON_CLASS =
  "inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[color:var(--cb-panel-field-border)] bg-transparent text-[color:var(--cb-w60)] transition-colors hover:bg-[color:var(--cb-glass-hover)] hover:text-[color:var(--cb-white)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--cb-focus-ring)] focus-visible:ring-offset-2 focus-visible:ring-offset-[color:var(--cb-panel-bg)]";
const ACTION_BUTTON_CLASS =
  "inline-flex min-h-10 shrink-0 items-center justify-center gap-2 rounded-[var(--cb-panel-radius)] border border-[color:var(--cb-panel-field-border)] bg-[color:var(--cb-panel-field-bg)] px-4 text-[13px] font-medium leading-5 text-[color:var(--cb-w75)] transition-colors hover:bg-[color:var(--cb-glass-hover)] hover:text-[color:var(--cb-white)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--cb-focus-ring)] focus-visible:ring-offset-2 focus-visible:ring-offset-[color:var(--cb-panel-bg)] disabled:cursor-not-allowed disabled:opacity-50";

function formatOptionLabel(value: string) {
  return value.charAt(0).toUpperCase() + value.slice(1).toLowerCase();
}

function FilterField({
  id,
  label,
  children,
}: {
  id: string;
  label: string;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className={FIELD_LABEL_CLASS}>
        {label}
      </label>
      {children}
    </div>
  );
}

function FilterSelect({
  id,
  value,
  onChange,
  children,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  children: ReactNode;
}) {
  return (
    <div className="relative">
      <select
        id={id}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className={SELECT_CLASS}
      >
        {children}
      </select>
      <ChevronDown
        aria-hidden="true"
        className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[color:var(--cb-w40)]"
      />
    </div>
  );
}

export default function KanbanFiltersDrawer() {
  const isOpen = useModal((state) => state.isOpen);
  const onClose = useModal((state) => state.onClose);
  const projectId = useKanbanStore((state) => state.projectId);
  const filters = useKanbanStore((state) => state.filters);
  const filtering = useKanbanStore((state) => state.filtering);
  const taskTotalsByColumn = useKanbanStore(
    (state) => state.taskTotalsByColumn,
  );
  const api = useKanbanStoreApi();
  const searchQuery = useKanbanMobileUiStore((state) => state.searchQuery);
  const setSearchQuery = useKanbanMobileUiStore((state) => state.setSearchQuery);
  const [loadedOptions, setLoadedOptions] = useState<
    Record<string, KanbanFilterOptions>
  >({});
  const [optionsErrors, setOptionsErrors] = useState<Record<string, string>>({});
  const [retryCount, setRetryCount] = useState(0);
  const options = loadedOptions[projectId] ?? null;
  const activeError = optionsErrors[projectId] ?? null;
  const optionsLoading =
    isOpen && projectId.length > 0 && !options && !activeError;

  useEffect(() => {
    if (!isOpen || !projectId || options || activeError) return;

    let cancelled = false;

    void getKanbanFilterOptions(projectId)
      .then((next) => {
        if (cancelled) return;
        setLoadedOptions((current) => ({ ...current, [projectId]: next }));
      })
      .catch(() => {
        if (cancelled) return;
        setOptionsErrors((current) => ({
          ...current,
          [projectId]: "Could not load filter options.",
        }));
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen, projectId, options, activeError, retryCount]);

  if (!isOpen) return null;

  const activeCount = countActiveKanbanTaskFilters(filters);
  const hasActiveFilters = hasActiveKanbanTaskFilters(filters);
  const resultCount = Object.values(taskTotalsByColumn).reduce(
    (total, totals) => total + totals.cards,
    0,
  );

  function handleClearAll() {
    useKanbanMobileUiStore.getState().clearSearch();
    api.clearFilters();
  }

  function handleRetryOptions() {
    setOptionsErrors((current) => {
      const next = { ...current };
      delete next[projectId];
      return next;
    });
    setRetryCount((count) => count + 1);
  }

  return (
    <Sheet
      open={isOpen}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <SheetContent
        side="right"
        className="flex h-full w-full flex-col gap-0 overflow-hidden border-l border-[color:var(--cb-panel-field-border)] !bg-[color:var(--cb-panel-bg)] !p-0 text-[color:var(--cb-white)] sm:max-w-md [&>button]:hidden [box-shadow:var(--cb-panel-shadow)]"
      >
        <SheetHeader className="flex shrink-0 flex-row items-start justify-between gap-3 border-b border-[color:var(--cb-panel-field-border)] !space-y-0 px-5 pb-4 pt-5 text-left">
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <SheetTitle className="text-[18px] font-semibold leading-6 tracking-tight text-[color:var(--cb-white)]">
              Filters
            </SheetTitle>
            <SheetDescription className="text-[13px] leading-5 text-[color:var(--cb-w60)]">
              Results update as filters change.
            </SheetDescription>
          </div>
          <button
            type="button"
            aria-label="Close filters"
            onClick={onClose}
            className={CLOSE_BUTTON_CLASS}
          >
            <X aria-hidden="true" className="h-4 w-4" />
          </button>
        </SheetHeader>
        <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-5 py-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-[13px] leading-5 text-[color:var(--cb-w75)]">
              Showing {resultCount} {resultCount === 1 ? "task" : "tasks"}
            </p>
            {filtering ? (
              <p
                role="status"
                className="inline-flex items-center gap-1.5 text-[12px] leading-5 text-[color:var(--cb-w60)]"
              >
                <Loader2
                  aria-hidden="true"
                  className="h-3.5 w-3.5 animate-spin"
                />
                Updating tasks...
              </p>
            ) : null}
          </div>
          {optionsLoading ? (
            <p
              role="status"
              className="inline-flex items-center gap-2 text-[13px] leading-5 text-[color:var(--cb-w60)]"
            >
              <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" />
              Loading filter options...
            </p>
          ) : null}
          {activeError ? (
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--cb-panel-radius)] border border-[color:var(--cb-panel-danger-border)] bg-[color:var(--cb-panel-danger-bg)] px-3 py-2 text-[13px] leading-5 text-[color:var(--cb-panel-danger-text)]"
            >
              <span>{activeError}</span>
              <button
                type="button"
                onClick={handleRetryOptions}
                className="rounded-md px-2 py-1 text-[12px] font-medium leading-4 underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--cb-focus-ring)]"
              >
                Try again
              </button>
            </div>
          ) : null}
          <FilterField id="kanban-filter-search" label="Search by task name">
            <div className="relative">
              <Search
                aria-hidden="true"
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[color:var(--cb-w40)]"
              />
              <input
                id="kanban-filter-search"
                type="search"
                value={searchQuery}
                onChange={(event) => setSearchQuery(event.target.value)}
                placeholder="Search tasks by name"
                aria-label="Search tasks by name"
                className={cn(
                  INPUT_CLASS,
                  "pl-9 pr-10 [&::-webkit-search-cancel-button]:hidden",
                )}
              />
              {searchQuery ? (
                <button
                  type="button"
                  aria-label="Clear search"
                  onClick={() => setSearchQuery("")}
                  className="absolute right-2 top-1/2 inline-flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full text-[color:var(--cb-w40)] transition-colors hover:bg-[color:var(--cb-glass-hover)] hover:text-[color:var(--cb-white)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--cb-focus-ring)]"
                >
                  <X aria-hidden="true" className="h-4 w-4" />
                </button>
              ) : null}
            </div>
          </FilterField>
          <FilterField id="kanban-filter-assignee" label="Assignee">
            <FilterSelect
              id="kanban-filter-assignee"
              value={filters.assigneeId ?? ""}
              onChange={(value) =>
                api.setFilter("assigneeId", value === "" ? null : value)
              }
            >
              <option value="">All assignees</option>
              <option value={UNASSIGNED_ASSIGNEE_FILTER}>Unassigned</option>
              {(options?.assignees ?? []).map((member) => {
                const name =
                  `${member.firstName} ${member.lastName}`.trim() || "Member";

                return (
                  <option key={member.id} value={member.id}>
                    {name}
                  </option>
                );
              })}
            </FilterSelect>
          </FilterField>
          <FilterField id="kanban-filter-priority" label="Priority">
            <FilterSelect
              id="kanban-filter-priority"
              value={filters.priority ?? ""}
              onChange={(value) =>
                api.setFilter("priority", value === "" ? null : value)
              }
            >
              <option value="">All priorities</option>
              {PRIORITY_LEVELS.map((level) => (
                <option key={level} value={level}>
                  {formatOptionLabel(level)}
                </option>
              ))}
            </FilterSelect>
          </FilterField>
          <FilterField id="kanban-filter-difficulty" label="Difficulty">
            <FilterSelect
              id="kanban-filter-difficulty"
              value={filters.difficulty ?? ""}
              onChange={(value) =>
                api.setFilter("difficulty", value === "" ? null : value)
              }
            >
              <option value="">All difficulties</option>
              {DIFFICULTY_LEVELS.map((level) => (
                <option key={level} value={level}>
                  {formatOptionLabel(level)}
                </option>
              ))}
            </FilterSelect>
          </FilterField>
          <FilterField id="kanban-filter-type" label="Task Type">
            <FilterSelect
              id="kanban-filter-type"
              value={filters.type ?? ""}
              onChange={(value) =>
                api.setFilter("type", value === "" ? null : value)
              }
            >
              <option value="">All task types</option>
              {TASK_TYPES.map((type) => (
                <option key={type} value={type}>
                  {formatOptionLabel(type)}
                </option>
              ))}
            </FilterSelect>
          </FilterField>
          <FilterField id="kanban-filter-skill" label="Skill Category">
            <FilterSelect
              id="kanban-filter-skill"
              value={filters.skillCategoryId ?? ""}
              onChange={(value) =>
                api.setFilter("skillCategoryId", value === "" ? null : value)
              }
            >
              <option value="">All skill categories</option>
              {(options?.skillCategories ?? []).map((category) => (
                <option key={category.id} value={category.id}>
                  {category.name}
                </option>
              ))}
            </FilterSelect>
          </FilterField>
        </div>
        <div className="flex shrink-0 items-center justify-between gap-3 border-t border-[color:var(--cb-panel-field-border)] px-5 pb-[calc(16px+env(safe-area-inset-bottom))] pt-4">
          <p className="text-[13px] leading-5 text-[color:var(--cb-w60)]">
            {activeCount} active {activeCount === 1 ? "filter" : "filters"}
          </p>
          <button
            type="button"
            onClick={handleClearAll}
            disabled={!hasActiveFilters}
            className={ACTION_BUTTON_CLASS}
          >
            Clear all
          </button>
        </div>
      </SheetContent>
    </Sheet>
  );
}
