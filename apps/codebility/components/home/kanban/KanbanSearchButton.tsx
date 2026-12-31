"use client";

import type { KeyboardEvent } from "react";
import { useRef, useState } from "react";

import { Loader2, Search, X } from "lucide-react";

import { useKanbanMobileUiStore } from "@/hooks/global/use-kanban-mobile-ui";
import { useKanbanStore } from "@/providers/home/kanban/KanbanStoreProvider";

import { cn } from "@codevs/ui";

const BUTTON_CLASS =
  "relative inline-flex h-9 shrink-0 items-center justify-center gap-2 rounded-full px-3 text-[13px] font-medium leading-4 text-gray-500 transition-colors hover:bg-gray-100 hover:text-gray-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--cb-focus-ring)] dark:text-[color:var(--cb-w60)] dark:hover:bg-[color:var(--cb-glass-hover)] dark:hover:text-[color:var(--cb-white)]";
const ACTIVE_BUTTON_CLASS =
  "bg-gray-100 text-gray-900 dark:bg-[color:var(--cb-glass-hover)] dark:text-[color:var(--cb-white)]";
const INPUT_CLASS =
  "h-9 w-full rounded-full border border-gray-200 bg-white/80 pl-8 pr-9 text-[13px] leading-5 text-gray-900 placeholder:text-gray-400 transition-colors focus:border-[color:var(--cb-focus-border)] focus:outline-none focus:ring-2 focus:ring-[color:var(--cb-focus-ring)] dark:border-[color:var(--cb-glass-b)] dark:bg-[color:var(--cb-glass)] dark:text-[color:var(--cb-white)] dark:placeholder:text-[color:var(--cb-w40)] [&::-webkit-search-cancel-button]:hidden";
const CLEAR_BUTTON_CLASS =
  "absolute right-1 top-1/2 inline-flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full text-gray-500 transition-colors hover:bg-gray-200 hover:text-gray-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--cb-focus-ring)] dark:text-[color:var(--cb-w60)] dark:hover:bg-[color:var(--cb-glass-hover)] dark:hover:text-[color:var(--cb-white)]";

export default function KanbanSearchButton() {
  const [isOpen, setIsOpen] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const searchQuery = useKanbanMobileUiStore((state) => state.searchQuery);
  const setSearchQuery = useKanbanMobileUiStore((state) => state.setSearchQuery);
  const clearSearch = useKanbanMobileUiStore((state) => state.clearSearch);
  const filtering = useKanbanStore((state) => state.filtering);
  const hasText = searchQuery.length > 0;
  const hasActiveQuery = searchQuery.trim().length > 0;
  const active = isOpen || hasActiveQuery;

  function close() {
    setIsOpen(false);
    buttonRef.current?.focus();
  }

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key !== "Escape" || !isOpen) return;

    event.preventDefault();
    close();
  }

  return (
    <div
      className="flex min-w-0 items-center gap-2"
      onKeyDown={handleKeyDown}
    >
      <button
        ref={buttonRef}
        type="button"
        aria-label="Search tasks"
        aria-expanded={isOpen}
        aria-controls={isOpen ? "kanban-desktop-search" : undefined}
        aria-busy={filtering}
        aria-describedby={hasActiveQuery ? "kanban-search-active" : undefined}
        title={hasActiveQuery ? "Search tasks (active search)" : "Search tasks"}
        onClick={() => {
          if (isOpen) {
            close();
            return;
          }

          setIsOpen(true);
        }}
        className={cn(BUTTON_CLASS, active && ACTIVE_BUTTON_CLASS)}
      >
        {filtering ? (
          <Loader2
            aria-hidden="true"
            className="h-[18px] w-[18px] animate-spin"
            strokeWidth={1.6}
          />
        ) : (
          <Search
            aria-hidden="true"
            className="h-[18px] w-[18px]"
            strokeWidth={1.6}
          />
        )}
        <span>Search</span>
        {hasActiveQuery ? (
          <span
            aria-hidden="true"
            data-search-active="true"
            className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-[color:var(--cb-violet)]"
          />
        ) : null}
      </button>
      {hasActiveQuery ? (
        <span id="kanban-search-active" className="sr-only">
          Search active
        </span>
      ) : null}
      {isOpen ? (
        <div className="relative w-48 xl:w-56">
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400 dark:text-[color:var(--cb-w40)]"
          />
          <input
            id="kanban-desktop-search"
            type="search"
            value={searchQuery}
            autoFocus
            onChange={(event) => setSearchQuery(event.target.value)}
            placeholder="Search tasks by name"
            aria-label="Search tasks by name"
            className={INPUT_CLASS}
          />
          {hasText ? (
            <button
              type="button"
              aria-label="Clear search"
              onMouseDown={(event) => event.preventDefault()}
              onClick={clearSearch}
              className={CLEAR_BUTTON_CLASS}
            >
              <X aria-hidden="true" className="h-3.5 w-3.5" />
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
