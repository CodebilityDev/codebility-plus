"use client";

import Link from "next/link";
import { useCallback, useState } from "react";
import { ChevronLeft, ChevronRight, Loader2, Search } from "lucide-react";

import { getKanbanProjectsPage } from "@/actions/home/kanban/lists";
import EmptyState from "@/components/global/feedback/EmptyState";
import KanbanProjectListSkeleton from "@/components/home/kanban/KanbanProjectListSkeleton";
import KanbanProjectsTable from "@/components/home/kanban/KanbanProjectsTable";
import pathsConfig from "@/constants/global/paths";
import { useKanbanInfiniteList } from "@/hooks/home/kanban/use-kanban-infinite-list";
import { useKanbanListLayout } from "@/hooks/home/kanban/use-kanban-list-layout";
import type { ProjectListItem } from "@/types/home/kanban/kanban";
import { cn } from "@/utils/global/cn";
import { formatDateRange } from "@/utils/global/date";
import { getProjectStatusMeta } from "@/utils/global/project-status";

import { Badge } from "@codevs/ui/badge";
import { Card } from "@codevs/ui/card";
import { Input } from "@codevs/ui/input";

const EMPTY_VALUE = "\u2014";
const FOCUS_RING =
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--cb-focus-ring)] focus-visible:ring-offset-2 focus-visible:ring-offset-white dark:focus-visible:ring-offset-[#020617]";
const SEARCH_INPUT_CLASS = cn(
  "h-9 rounded-lg border border-gray-200 bg-white pl-9 text-sm text-gray-900 placeholder:text-gray-500 dark:border-gray-700 dark:bg-[#18181b] dark:text-white dark:placeholder:text-neutral-400 sm:h-10 md:text-sm lg:text-sm",
  FOCUS_RING,
);
const ACTION_BUTTON_CLASS = cn(
  "inline-flex h-9 items-center justify-center rounded-lg border border-gray-200 bg-white px-3 text-sm font-medium text-gray-700 transition-colors hover:bg-gray-50 disabled:pointer-events-none disabled:opacity-50 dark:border-gray-700 dark:bg-[#18181b] dark:text-gray-200 dark:hover:bg-white/5",
  FOCUS_RING,
);

export default function KanbanProjectsList({
  refreshKey,
}: {
  refreshKey: string;
}) {
  const [search, setSearch] = useState("");
  const query = search.trim();
  const { mounted, isDesktop } = useKanbanListLayout();
  const fetchPage = useCallback(
    (offset: number) => getKanbanProjectsPage({ query, offset }),
    [query],
  );
  const {
    items,
    isLoading,
    isFetchingNextPage,
    hasNextPage,
    hasPreviousPage,
    pageIndex,
    error,
    fetchNextPage,
    goToNextPage,
    goToPreviousPage,
    retry,
    sentinelRef,
  } = useKanbanInfiniteList<ProjectListItem>({
    scope: "kanban-projects",
    refreshKey,
    queryKey: query,
    fetchPage,
    mode: isDesktop ? "paged" : "infinite",
    enabled: mounted,
  });

  return (
    <Card
      role="region"
      aria-label="Kanban projects"
      aria-busy={!mounted || isLoading || isFetchingNextPage || undefined}
      className="overflow-hidden rounded-2xl border-gray-200/60 bg-white p-3 shadow-none dark:border-gray-800/60 dark:bg-[#0f0f12] sm:p-6"
    >
      <div className="mb-3 flex flex-col gap-3 sm:mb-4 sm:flex-row sm:items-center sm:justify-between">
        <label className="relative block w-full sm:max-w-xs">
          <span className="sr-only">Search projects</span>
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-500 dark:text-neutral-400"
          />
          <Input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search projects"
            autoComplete="off"
            className={SEARCH_INPUT_CLASS}
          />
        </label>
        {isDesktop && (isLoading || items.length > 0) ? (
          <div className="flex items-center gap-2">
            <span className="mr-1 text-xs text-gray-500 dark:text-neutral-400">
              Page {pageIndex + 1}
            </span>
            <button
              type="button"
              onClick={goToPreviousPage}
              disabled={!mounted || isLoading || !hasPreviousPage}
              aria-label="Previous page"
              className={cn(ACTION_BUTTON_CLASS, "gap-1")}
            >
              <ChevronLeft aria-hidden="true" className="h-4 w-4" />
              Previous
            </button>
            <button
              type="button"
              onClick={goToNextPage}
              disabled={!mounted || isLoading || !hasNextPage}
              aria-label="Next page"
              className={cn(ACTION_BUTTON_CLASS, "gap-1")}
            >
              Next
              <ChevronRight aria-hidden="true" className="h-4 w-4" />
            </button>
          </div>
        ) : null}
      </div>

      {!mounted || isLoading ? (
        <KanbanProjectListSkeleton />
      ) : error && items.length === 0 ? (
        <div
          role="alert"
          className="flex flex-col items-center gap-3 py-12 text-center"
        >
          <p className="text-sm text-gray-600 dark:text-neutral-400">
            {error}
          </p>
          <button
            type="button"
            onClick={retry}
            className={ACTION_BUTTON_CLASS}
          >
            Try again
          </button>
        </div>
      ) : items.length === 0 ? (
        <EmptyState
          title={query ? "No projects found" : "No projects assigned"}
          description={
            query
              ? "Try a different project name or code."
              : "Projects appear here once an admin assigns you to them."
          }
        >
          {query ? (
            <button
              type="button"
              onClick={() => setSearch("")}
              className={cn("mt-2", ACTION_BUTTON_CLASS)}
            >
              Clear search
            </button>
          ) : null}
        </EmptyState>
      ) : (
        <>
          <ul className="grid list-none grid-cols-1 gap-3 p-0 md:hidden">
            {items.map((project) => {
              const status = getProjectStatusMeta(project.status);
              const dateRange = formatDateRange(
                project.startDate,
                project.endDate,
              );

              return (
                <li key={project.id}>
                  <Link
                    href={`${pathsConfig.app.kanban}/${project.id}`}
                    className={cn(
                      "block rounded-2xl border border-gray-200/70 bg-gray-50/50 p-4 transition-colors hover:border-gray-300 hover:bg-gray-50 dark:border-gray-800/70 dark:bg-[#121216] dark:hover:border-gray-700 dark:hover:bg-white/5",
                      FOCUS_RING,
                    )}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <span className="min-w-0 break-words text-[15px] font-semibold leading-5 text-gray-900 dark:text-white">
                        {project.name}
                      </span>
                      <Badge
                        variant="outline"
                        className={cn(
                          "shrink-0 rounded-full px-3 py-1 text-xs font-medium",
                          status.className,
                        )}
                      >
                        {status.label}
                      </Badge>
                    </div>
                    <dl className="mt-3 grid grid-cols-[minmax(0,auto)_minmax(0,1fr)] gap-x-3 gap-y-2 text-xs">
                      <dt className="text-gray-500 dark:text-neutral-400">
                        Code
                      </dt>
                      <dd className="min-w-0 text-gray-700 dark:text-neutral-300">
                        {project.projectCode ? (
                          <Badge
                            variant="outline"
                            className="rounded-full border-gray-200 bg-gray-50 px-3 py-1 text-xs font-medium text-gray-600 dark:border-white/10 dark:bg-white/5 dark:text-gray-300"
                          >
                            {project.projectCode}
                          </Badge>
                        ) : (
                          EMPTY_VALUE
                        )}
                      </dd>
                      <dt className="text-gray-500 dark:text-neutral-400">
                        Dates
                      </dt>
                      <dd className="min-w-0 break-words text-gray-700 dark:text-neutral-300">
                        {dateRange ?? EMPTY_VALUE}
                      </dd>
                    </dl>
                  </Link>
                </li>
              );
            })}
          </ul>

          <div className="hidden md:block">
            <KanbanProjectsTable projects={items} />
          </div>

          {error ? (
            <div
              role="alert"
              className="flex flex-col items-center gap-3 py-6 text-center"
            >
              <p className="text-sm text-gray-600 dark:text-neutral-400">
                {error}
              </p>
              <button
                type="button"
                onClick={retry}
                className={ACTION_BUTTON_CLASS}
              >
                Try again
              </button>
            </div>
          ) : null}

          {!isDesktop && !error && hasNextPage ? (
            <div
              ref={sentinelRef}
              className="flex justify-center pt-4"
            >
              {isFetchingNextPage ? (
                <p
                  role="status"
                  className="flex items-center gap-2 py-2 text-xs leading-4 text-gray-500 dark:text-neutral-400"
                >
                  <Loader2
                    aria-hidden="true"
                    className="h-3.5 w-3.5 animate-spin"
                  />
                  Loading more projects...
                </p>
              ) : (
                <button
                  type="button"
                  onClick={() => void fetchNextPage()}
                  className={ACTION_BUTTON_CLASS}
                >
                  Load more
                </button>
              )}
            </div>
          ) : null}
        </>
      )}
    </Card>
  );
}
