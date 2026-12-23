"use client";

import { useState } from "react";
import Link from "next/link";

import EmptyState from "@/components/global/feedback/EmptyState";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/global/ui/select";
import pathsConfig from "@/constants/global/paths";
import {
  BANNER_THEME_CLASSES,
  PROTOTYPE_PROJECTS,
  SORT_OPTIONS,
  STATUS_BADGE_CLASSES,
  STATUS_FILTER_OPTIONS,
  STATUS_LABELS,
  STATUS_ORDER,
} from "@/constants/home/projects/prototype-projects";
import type {
  PrototypeProject,
  PrototypeProjectSort,
  PrototypeProjectStatus,
  PrototypeProjectView,
} from "@/types/home/projects/prototype-projects";

function formatMemberCount(count: number | null) {
  if (count === null) {
    return "—";
  }

  return `${count} ${count === 1 ? "member" : "members"}`;
}

function compareProjects(
  a: PrototypeProject,
  b: PrototypeProject,
  sortBy: PrototypeProjectSort,
) {
  switch (sortBy) {
    case "name_asc":
      return a.name.localeCompare(b.name);
    case "name_desc":
      return b.name.localeCompare(a.name);
    case "most_members": {
      const diff = (b.memberCount ?? -1) - (a.memberCount ?? -1);
      return diff !== 0 ? diff : a.name.localeCompare(b.name);
    }
    case "status": {
      const diff = STATUS_ORDER[a.status] - STATUS_ORDER[b.status];
      return diff !== 0 ? diff : a.name.localeCompare(b.name);
    }
    case "recently_updated":
    default:
      return b.updatedAt.localeCompare(a.updatedAt);
  }
}

export default function ProjectsBoardClient() {
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | PrototypeProjectStatus>("all");
  const [sortBy, setSortBy] = useState<PrototypeProjectSort>("recently_updated");
  const [viewMode, setViewMode] = useState<PrototypeProjectView>("board");

  const normalizedQuery = searchQuery.trim().toLowerCase();
  const filteredProjects = PROTOTYPE_PROJECTS.filter((project) => {
    if (statusFilter !== "all" && project.status !== statusFilter) {
      return false;
    }

    if (!normalizedQuery) {
      return true;
    }

    return (
      project.name.toLowerCase().includes(normalizedQuery) ||
      project.code.toLowerCase().includes(normalizedQuery) ||
      project.techStack.some((tech) =>
        tech.toLowerCase().includes(normalizedQuery),
      )
    );
  }).sort((a, b) => compareProjects(a, b, sortBy));

  const hasActiveFilters = searchQuery.trim() !== "" || statusFilter !== "all";
  const totalCount = PROTOTYPE_PROJECTS.length;
  const visibleCount = filteredProjects.length;

  function clearFilters() {
    setSearchQuery("");
    setStatusFilter("all");
  }

  return (
    <section className="relative min-h-full w-full overflow-x-clip px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-56 bg-[radial-gradient(60%_100%_at_72%_0%,rgba(124,58,237,0.16),transparent_70%)] dark:bg-[radial-gradient(60%_100%_at_72%_0%,rgba(124,58,237,0.28),transparent_70%)]"
      />

      <div className="relative mx-auto w-full max-w-[1280px] space-y-5">
        <header className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <h1 className="text-3xl font-bold tracking-tight text-zinc-900 dark:text-white">
              Projects
            </h1>
            <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
              {hasActiveFilters
                ? `${visibleCount} of ${totalCount} projects across the studio — filter, sort, and open any project board.`
                : `${totalCount} projects across the studio — filter, sort, and open any project board.`}
            </p>
          </div>

          <button
            type="button"
            className="inline-flex h-10 shrink-0 items-center justify-center self-start rounded-lg bg-[#8b3dff] px-4 text-sm font-medium text-white shadow-sm transition-colors hover:bg-[#7c2df0] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500 focus-visible:ring-offset-2 focus-visible:ring-offset-white dark:bg-[#9333ea] dark:hover:bg-[#7e22ce] dark:focus-visible:ring-offset-[#09090d] sm:self-auto"
          >
            New project
          </button>
        </header>

        <div className="rounded-2xl border border-zinc-200 bg-white/90 p-3 shadow-sm dark:border-white/10 dark:bg-[#0d0c12]/90 sm:p-4">
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-[minmax(220px,1.25fr)_minmax(190px,1fr)_minmax(190px,1fr)_auto] xl:items-end">
            <div className="space-y-1.5">
              <label
                htmlFor="projects-search"
                className="block text-xs font-medium text-zinc-500 dark:text-zinc-400"
              >
                Search
              </label>
              <input
                id="projects-search"
                type="search"
                value={searchQuery}
                onChange={(event) => setSearchQuery(event.target.value)}
                placeholder="Search project name..."
                className="h-10 w-full rounded-lg border border-zinc-300 bg-zinc-50 px-3 text-sm text-zinc-900 placeholder:text-zinc-400 transition-colors focus:border-violet-500 focus:outline-none focus:ring-2 focus:ring-violet-500/40 dark:border-white/10 dark:bg-[#17161e] dark:text-white dark:placeholder:text-zinc-500"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="projects-status"
                className="block text-xs font-medium text-zinc-500 dark:text-zinc-400"
              >
                Status
              </label>
              <Select
                value={statusFilter}
                onValueChange={(value) =>
                  setStatusFilter(value as "all" | PrototypeProjectStatus)
                }
              >
                <SelectTrigger
                  id="projects-status"
                  className="h-10 rounded-lg border-zinc-300 bg-zinc-50 px-3 text-sm font-normal text-zinc-900 focus:ring-2 focus:ring-violet-500/40 dark:border-white/10 dark:bg-[#17161e] dark:text-zinc-100 md:text-sm lg:text-sm"
                >
                  <SelectValue placeholder="All statuses" />
                </SelectTrigger>
                <SelectContent className="border-zinc-200 bg-white text-zinc-900 dark:border-white/10 dark:bg-[#17161e] dark:text-zinc-100">
                  {STATUS_FILTER_OPTIONS.map((option) => (
                    <SelectItem
                      key={option.value}
                      value={option.value}
                      className="text-sm focus:bg-violet-500/15 focus:text-violet-700 dark:focus:bg-violet-500/20 dark:focus:text-violet-200 md:text-sm lg:text-sm"
                    >
                      {option.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="projects-sort"
                className="block text-xs font-medium text-zinc-500 dark:text-zinc-400"
              >
                Sort
              </label>
              <Select
                value={sortBy}
                onValueChange={(value) =>
                  setSortBy(value as PrototypeProjectSort)
                }
              >
                <SelectTrigger
                  id="projects-sort"
                  className="h-10 rounded-lg border-zinc-300 bg-zinc-50 px-3 text-sm font-normal text-zinc-900 focus:ring-2 focus:ring-violet-500/40 dark:border-white/10 dark:bg-[#17161e] dark:text-zinc-100 md:text-sm lg:text-sm"
                >
                  <SelectValue placeholder="Recently updated" />
                </SelectTrigger>
                <SelectContent className="border-zinc-200 bg-white text-zinc-900 dark:border-white/10 dark:bg-[#17161e] dark:text-zinc-100">
                  {SORT_OPTIONS.map((option) => (
                    <SelectItem
                      key={option.value}
                      value={option.value}
                      className="text-sm focus:bg-violet-500/15 focus:text-violet-700 dark:focus:bg-violet-500/20 dark:focus:text-violet-200 md:text-sm lg:text-sm"
                    >
                      {option.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div
              role="group"
              aria-label="Project view mode"
              className="inline-flex h-10 w-full items-center rounded-lg border border-zinc-300 bg-zinc-100 p-1 dark:border-white/10 dark:bg-[#15141c] xl:w-auto"
            >
              <button
                type="button"
                aria-pressed={viewMode === "board"}
                onClick={() => setViewMode("board")}
                className={`h-8 flex-1 rounded-md px-3.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500 xl:flex-none ${
                  viewMode === "board"
                    ? "bg-violet-600/15 text-violet-700 dark:bg-violet-500/25 dark:text-violet-200"
                    : "text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white"
                }`}
              >
                Board
              </button>
              <button
                type="button"
                aria-pressed={viewMode === "list"}
                onClick={() => setViewMode("list")}
                className={`h-8 flex-1 rounded-md px-3.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500 xl:flex-none ${
                  viewMode === "list"
                    ? "bg-violet-600/15 text-violet-700 dark:bg-violet-500/25 dark:text-violet-200"
                    : "text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white"
                }`}
              >
                List
              </button>
            </div>
          </div>
        </div>

        {visibleCount === 0 ? (
          <EmptyState
            title="No matching projects"
            description="Try adjusting your search query or clearing the status filter."
          >
            <button
              type="button"
              onClick={clearFilters}
              className="mt-3 inline-flex h-9 items-center justify-center rounded-lg border border-violet-500/40 bg-violet-500/10 px-4 text-sm font-medium text-violet-700 transition-colors hover:bg-violet-500/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500 dark:text-violet-200"
            >
              Clear filters
            </button>
          </EmptyState>
        ) : viewMode === "board" ? (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {filteredProjects.map((project) => (
              <Link
                key={project.id}
                href={`${pathsConfig.app.projects}/${project.id}`}
                className="group flex h-full flex-col overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-sm transition-all hover:border-violet-400/60 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500 focus-visible:ring-offset-2 focus-visible:ring-offset-white dark:border-white/10 dark:bg-[#09090d] dark:hover:border-violet-400/45 dark:focus-visible:ring-offset-[#09090d]"
              >
                <div
                  className={`relative h-28 w-full overflow-hidden ${BANNER_THEME_CLASSES[project.bannerTheme]}`}
                >
                  <div
                    aria-hidden="true"
                    className="absolute inset-0 bg-[linear-gradient(180deg,rgba(255,255,255,0.06)_0%,rgba(0,0,0,0.08)_100%)]"
                  />
                  <span className="absolute right-3 top-3 rounded-full border border-white/25 bg-black/20 px-2.5 py-0.5 text-[11px] font-semibold tracking-wide text-white backdrop-blur-sm">
                    {project.code}
                  </span>
                </div>

                <div className="flex flex-1 flex-col p-4">
                  <h2 className="truncate text-base font-semibold text-zinc-900 transition-colors group-hover:text-violet-700 dark:text-white dark:group-hover:text-violet-300">
                    {project.name}
                  </h2>

                  <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                    <span
                      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${STATUS_BADGE_CLASSES[project.status]}`}
                    >
                      {STATUS_LABELS[project.status]}
                    </span>
                    {project.techStack.map((tech) => (
                      <span
                        key={tech}
                        className="inline-flex items-center rounded-full border border-zinc-200 bg-zinc-100 px-2.5 py-0.5 text-xs font-medium text-zinc-700 dark:border-white/10 dark:bg-[#1a1a22] dark:text-zinc-300"
                      >
                        {tech}
                      </span>
                    ))}
                  </div>

                  <div className="mt-auto flex items-center justify-between gap-2 pt-5 text-xs text-zinc-500 dark:text-zinc-400">
                    <span className="truncate">{project.sprintLabel}</span>
                    <span className="shrink-0">
                      {formatMemberCount(project.memberCount)}
                    </span>
                  </div>
                </div>
              </Link>
            ))}
          </div>
        ) : (
          <ul className="space-y-2.5">
            {filteredProjects.map((project) => (
              <li key={project.id}>
                <Link
                  href={`${pathsConfig.app.projects}/${project.id}`}
                  className="group flex flex-col gap-3 rounded-2xl border border-zinc-200 bg-white px-4 py-3.5 shadow-sm transition-all hover:border-violet-400/60 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500 focus-visible:ring-offset-2 focus-visible:ring-offset-white dark:border-white/10 dark:bg-[#09090d] dark:hover:border-violet-400/45 dark:focus-visible:ring-offset-[#09090d] md:flex-row md:items-center md:justify-between"
                >
                  <div className="flex min-w-0 flex-1 items-center gap-3.5">
                    <span
                      className={`inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-[11px] font-bold tracking-wide text-white shadow-inner ${BANNER_THEME_CLASSES[project.bannerTheme]}`}
                    >
                      {project.code}
                    </span>

                    <div className="flex min-w-0 flex-1 flex-col gap-1.5 lg:flex-row lg:items-center lg:gap-4">
                      <span className="truncate text-sm font-semibold text-zinc-900 transition-colors group-hover:text-violet-700 dark:text-white dark:group-hover:text-violet-300 lg:w-48 lg:shrink-0">
                        {project.name}
                      </span>

                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${STATUS_BADGE_CLASSES[project.status]}`}
                        >
                          {STATUS_LABELS[project.status]}
                        </span>
                        {project.techStack.map((tech) => (
                          <span
                            key={tech}
                            className="inline-flex items-center rounded-full border border-zinc-200 bg-zinc-100 px-2.5 py-0.5 text-xs font-medium text-zinc-700 dark:border-white/10 dark:bg-[#1a1a22] dark:text-zinc-300"
                          >
                            {tech}
                          </span>
                        ))}
                      </div>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center justify-between gap-4 border-t border-zinc-100 pt-2.5 text-xs text-zinc-500 dark:border-white/5 dark:text-zinc-400 md:justify-end md:border-t-0 md:pt-0">
                    <span className="whitespace-nowrap">
                      {project.sprintLabel}
                    </span>
                    <span className="min-w-[4.5rem] whitespace-nowrap text-right">
                      {formatMemberCount(project.memberCount)}
                    </span>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
