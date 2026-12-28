"use client";

import { useState } from "react";
import Link from "next/link";

import { Badge } from "@codevs/ui/badge";
import { Card } from "@codevs/ui/card";
import { Input } from "@codevs/ui/input";

import OverlayTrigger from "@/components/global/OverlayTrigger";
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
  PROJECT_BANNER_THEMES,
  PROJECT_BOARD_SORT_OPTIONS,
  PROJECT_CREATE_BUTTON_CLASSES,
  PROJECT_TECH_LABELS,
} from "@/constants/home/projects/projects";
import type {
  ProjectBoardItem,
  ProjectBoardSort,
} from "@/types/home/projects/projects";
import { cn } from "@/utils/global/cn";
import {
  getProjectStatusMeta,
  PROJECT_STATUS_LABELS,
  PROJECT_STATUS_ORDER,
} from "@/utils/global/project-status";
import type { ProjectStatusBucket, ProjectStatusMeta } from "@/utils/global/project-status";

type ProjectBoardView = "board" | "list";
type StatusFilter = "all" | ProjectStatusBucket;

interface DecoratedProject extends ProjectBoardItem {
  badgeCode: string;
  bannerTheme: string;
  statusMeta: ProjectStatusMeta;
  techLabels: string[];
  searchText: string;
}

const STATUS_FILTER_OPTIONS: { value: StatusFilter; label: string }[] = [
  { value: "all", label: "All statuses" },
  { value: "in_progress", label: PROJECT_STATUS_LABELS.in_progress },
  { value: "pending", label: PROJECT_STATUS_LABELS.pending },
  { value: "completed", label: PROJECT_STATUS_LABELS.completed },
];

const FOCUS_RING =
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--cb-focus-ring)] focus-visible:ring-offset-2 focus-visible:ring-offset-white dark:focus-visible:ring-offset-[#020617]";

const SELECT_TRIGGER_CLASSES = cn(
  "h-10 rounded-lg border-gray-200 bg-white px-3 text-sm font-normal text-gray-900 focus:ring-0 md:text-sm lg:text-sm dark:border-gray-700 dark:bg-[#18181b] dark:text-white",
  FOCUS_RING,
);

const SELECT_CONTENT_CLASSES =
  "border-gray-200 bg-white text-gray-900 dark:border-gray-800/60 dark:bg-[#0f0f12] dark:text-gray-100";

const SELECT_ITEM_CLASSES =
  "text-sm focus:bg-violet-500/15 focus:text-violet-700 dark:focus:bg-violet-500/20 dark:focus:text-violet-200 md:text-sm lg:text-sm";

const TECH_BADGE_CLASSES =
  "rounded-full border-gray-200 bg-gray-100 px-2.5 py-0.5 text-xs font-medium text-gray-700 dark:border-white/10 dark:bg-white/5 dark:text-gray-300";

function formatMemberCount(count: number) {
  return `${count} ${count === 1 ? "member" : "members"}`;
}

function formatTechLabel(tech: string) {
  const key = tech.toLowerCase().replace(/[\s._-]+/g, "");
  const known = PROJECT_TECH_LABELS[key];
  if (known) return known;
  return tech.replace(/\b\w/g, (character) => character.toUpperCase());
}

function getProjectBadgeCode(project: ProjectBoardItem) {
  if (project.projectCode) return project.projectCode;
  const words = project.name
    .trim()
    .split(/\s+/)
    .filter((word) => /[A-Za-z0-9]/.test(word));
  if (words.length === 0) return "PRJ";
  if (words.length === 1) {
    const compact = (words[0] ?? "").replace(/[^A-Za-z0-9]/g, "");
    return compact.slice(0, 3).toUpperCase() || "PRJ";
  }
  const initials = words
    .map((word) => word.replace(/[^A-Za-z0-9]/g, "")[0] ?? "")
    .join("");
  return initials.slice(0, 3).toUpperCase() || "PRJ";
}

function normalizeSearch(value: string) {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, "");
}

function getBannerTheme(id: string) {
  let hash = 0;
  for (let index = 0; index < id.length; index += 1) {
    hash = (hash * 31 + id.charCodeAt(index)) >>> 0;
  }
  return (
    PROJECT_BANNER_THEMES[hash % PROJECT_BANNER_THEMES.length] ??
    PROJECT_BANNER_THEMES[0]
  );
}

function compareProjects(
  a: DecoratedProject,
  b: DecoratedProject,
  sortBy: ProjectBoardSort,
) {
  switch (sortBy) {
    case "name_asc":
      return a.name.localeCompare(b.name);
    case "name_desc":
      return b.name.localeCompare(a.name);
    case "most_members": {
      const diff = b.memberCount - a.memberCount;
      return diff !== 0 ? diff : a.name.localeCompare(b.name);
    }
    case "status": {
      const diff =
        PROJECT_STATUS_ORDER[a.statusMeta.bucket] -
        PROJECT_STATUS_ORDER[b.statusMeta.bucket];
      return diff !== 0 ? diff : a.name.localeCompare(b.name);
    }
    case "recently_updated":
    default: {
      const diff = (b.updatedAt ?? "").localeCompare(a.updatedAt ?? "");
      return diff !== 0 ? diff : a.name.localeCompare(b.name);
    }
  }
}

function ProjectBadges({ project }: { project: DecoratedProject }) {
  return (
    <>
      <Badge
        variant="outline"
        className={cn(
          "rounded-full px-2.5 py-0.5 text-xs font-medium",
          project.statusMeta.className,
        )}
      >
        {project.statusMeta.label}
      </Badge>
      {project.techLabels.map((label, index) => (
        <Badge
          key={`${label}-${index}`}
          variant="outline"
          className={TECH_BADGE_CLASSES}
        >
          {label}
        </Badge>
      ))}
    </>
  );
}

export default function ProjectsBoardClient({
  projects,
  canCreate,
}: {
  projects: ProjectBoardItem[];
  canCreate: boolean;
}) {
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [sortBy, setSortBy] = useState<ProjectBoardSort>("recently_updated");
  const [viewMode, setViewMode] = useState<ProjectBoardView>("board");

  const decoratedProjects: DecoratedProject[] = projects.map((project) => {
    const statusMeta = getProjectStatusMeta(project.status);
    const rawTechStack = project.techStack ?? [];
    const techLabels = rawTechStack.map(formatTechLabel);
    const badgeCode = getProjectBadgeCode(project);
    return {
      ...project,
      badgeCode,
      bannerTheme: getBannerTheme(project.id),
      statusMeta,
      techLabels,
      searchText: normalizeSearch(
        [
          project.name,
          project.projectCode ?? "",
          badgeCode,
          ...rawTechStack,
          ...techLabels,
        ].join(" "),
      ),
    };
  });

  const normalizedQuery = normalizeSearch(searchQuery);
  const filteredProjects = decoratedProjects
    .filter((project) => {
      if (
        statusFilter !== "all" &&
        project.statusMeta.bucket !== statusFilter
      ) {
        return false;
      }
      if (!normalizedQuery) return true;
      return project.searchText.includes(normalizedQuery);
    })
    .sort((a, b) => compareProjects(a, b, sortBy));

  const totalCount = decoratedProjects.length;
  const visibleCount = filteredProjects.length;
  const hasActiveFilters = normalizedQuery !== "" || statusFilter !== "all";

  function clearFilters() {
    setSearchQuery("");
    setStatusFilter("all");
  }

  if (totalCount === 0) {
    return (
      <EmptyState
        title="No projects assigned"
        description="Projects appear here once an admin assigns you to them."
      />
    );
  }

  return (
    <section aria-label="Project board" className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p
          role="status"
          aria-live="polite"
          className="text-sm text-gray-600 dark:text-gray-400"
        >
          {hasActiveFilters
            ? `${visibleCount} of ${totalCount} projects`
            : `${totalCount} ${totalCount === 1 ? "project" : "projects"}`}
        </p>
        {canCreate && (
          <OverlayTrigger
            type="projectCreateDrawer"
            className={PROJECT_CREATE_BUTTON_CLASSES}
          >
            New project
          </OverlayTrigger>
        )}
      </div>

      <Card className="rounded-2xl border-gray-200/60 bg-white p-3 shadow-none dark:border-gray-800/60 dark:bg-[#0f0f12] sm:p-4">
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 md:items-end xl:grid-cols-[minmax(220px,1.25fr)_minmax(190px,1fr)_minmax(190px,1fr)_auto]">
          <div className="space-y-1.5">
            <label
              htmlFor="projects-search"
              className="block text-xs font-medium text-gray-600 dark:text-gray-400"
            >
              Search
            </label>
            <Input
              id="projects-search"
              type="search"
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
              placeholder="Name, code, or tech"
              autoComplete="off"
              className={cn(
                "h-10 rounded-lg border border-gray-200 bg-white px-3 text-sm text-gray-900 placeholder:text-gray-600 md:text-sm lg:text-sm dark:border-gray-700 dark:bg-[#18181b] dark:text-white dark:placeholder:text-neutral-400",
                FOCUS_RING,
              )}
            />
          </div>

          <div className="space-y-1.5">
            <span
              id="projects-status-label"
              className="block text-xs font-medium text-gray-600 dark:text-gray-400"
            >
              Status
            </span>
            <Select
              value={statusFilter}
              onValueChange={(value) => setStatusFilter(value as StatusFilter)}
            >
              <SelectTrigger
                aria-labelledby="projects-status-label"
                className={SELECT_TRIGGER_CLASSES}
              >
                <SelectValue placeholder="All statuses" />
              </SelectTrigger>
              <SelectContent className={SELECT_CONTENT_CLASSES}>
                {STATUS_FILTER_OPTIONS.map((option) => (
                  <SelectItem
                    key={option.value}
                    value={option.value}
                    className={SELECT_ITEM_CLASSES}
                  >
                    {option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1.5">
            <span
              id="projects-sort-label"
              className="block text-xs font-medium text-gray-600 dark:text-gray-400"
            >
              Sort
            </span>
            <Select
              value={sortBy}
              onValueChange={(value) => setSortBy(value as ProjectBoardSort)}
            >
              <SelectTrigger
                aria-labelledby="projects-sort-label"
                className={SELECT_TRIGGER_CLASSES}
              >
                <SelectValue placeholder="Recently updated" />
              </SelectTrigger>
              <SelectContent className={SELECT_CONTENT_CLASSES}>
                {PROJECT_BOARD_SORT_OPTIONS.map((option) => (
                  <SelectItem
                    key={option.value}
                    value={option.value}
                    className={SELECT_ITEM_CLASSES}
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
            className="inline-flex h-10 w-full items-center rounded-lg border border-gray-200 bg-gray-100 p-1 dark:border-gray-700 dark:bg-[#18181b] xl:w-auto"
          >
            <button
              type="button"
              aria-pressed={viewMode === "board"}
              onClick={() => setViewMode("board")}
              className={cn(
                "h-8 flex-1 rounded-md px-3.5 text-sm font-medium transition-colors motion-reduce:transition-none xl:flex-none",
                FOCUS_RING,
                viewMode === "board"
                  ? "bg-violet-600/15 text-violet-700 dark:bg-violet-500/25 dark:text-violet-200"
                  : "text-gray-600 hover:text-gray-900 dark:text-gray-400 dark:hover:text-white",
              )}
            >
              Board
            </button>
            <button
              type="button"
              aria-pressed={viewMode === "list"}
              onClick={() => setViewMode("list")}
              className={cn(
                "h-8 flex-1 rounded-md px-3.5 text-sm font-medium transition-colors motion-reduce:transition-none xl:flex-none",
                FOCUS_RING,
                viewMode === "list"
                  ? "bg-violet-600/15 text-violet-700 dark:bg-violet-500/25 dark:text-violet-200"
                  : "text-gray-600 hover:text-gray-900 dark:text-gray-400 dark:hover:text-white",
              )}
            >
              List
            </button>
          </div>
        </div>
      </Card>

      {visibleCount === 0 ? (
        <EmptyState
          title="No matching projects"
          description="Try adjusting your search query or clearing the status filter."
        >
          <button
            type="button"
            onClick={clearFilters}
            className={cn(
              "mt-3 inline-flex h-9 items-center justify-center rounded-lg border border-violet-500/40 bg-violet-500/10 px-4 text-sm font-medium text-violet-700 transition-colors hover:bg-violet-500/20 dark:text-violet-200",
              FOCUS_RING,
            )}
          >
            Clear filters
          </button>
        </EmptyState>
      ) : viewMode === "board" ? (
        <ul role="list" className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filteredProjects.map((project) => (
            <li key={project.id}>
              <Link
                href={`${pathsConfig.app.projects}/${project.id}`}
                className={cn("group block h-full rounded-2xl", FOCUS_RING)}
              >
                <Card className="flex h-full flex-col overflow-hidden rounded-2xl border-gray-200/60 bg-white shadow-sm transition-all group-hover:border-violet-400/60 group-hover:shadow-md motion-reduce:transition-none dark:border-gray-800/60 dark:bg-[#0f0f12] dark:group-hover:border-violet-400/45">
                  <div
                    className={cn(
                      "relative h-28 w-full overflow-hidden",
                      project.bannerTheme,
                    )}
                  >
                    <span
                      aria-hidden="true"
                      className="absolute inset-0 bg-gradient-to-t from-[#00000059] via-transparent to-[#0000001A]"
                    />
                    <span className="absolute right-3 top-3 rounded-full border border-[#FFFFFF33] bg-[#000000B3] px-2.5 py-0.5 text-[11px] font-semibold tracking-wide text-white backdrop-blur-sm">
                      {project.badgeCode}
                    </span>
                  </div>

                  <div className="flex flex-1 flex-col p-4">
                    <h2
                      title={project.name}
                      className="truncate text-base font-semibold text-gray-900 transition-colors group-hover:text-violet-700 dark:text-white dark:group-hover:text-violet-300"
                    >
                      {project.name}
                    </h2>

                    <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                      <ProjectBadges project={project} />
                    </div>

                    <div className="mt-auto flex items-center justify-between gap-2 pt-5 text-xs text-gray-600 dark:text-gray-400">
                      <span className="truncate">{project.sprintLabel}</span>
                      <span className="shrink-0">
                        {formatMemberCount(project.memberCount)}
                      </span>
                    </div>
                  </div>
                </Card>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <ul role="list" className="space-y-2.5">
          {filteredProjects.map((project) => (
            <li key={project.id}>
              <Link
                href={`${pathsConfig.app.projects}/${project.id}`}
                className={cn("group block rounded-2xl", FOCUS_RING)}
              >
                <Card className="flex flex-col gap-3 rounded-2xl border-gray-200/60 bg-white px-4 py-3.5 shadow-sm transition-all group-hover:border-violet-400/60 group-hover:shadow-md motion-reduce:transition-none dark:border-gray-800/60 dark:bg-[#0f0f12] dark:group-hover:border-violet-400/45 md:flex-row md:items-center md:justify-between">
                  <div className="flex min-w-0 flex-1 items-center gap-3.5">
                    <span className="relative inline-flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-xl">
                      <span
                        aria-hidden="true"
                        className={cn("absolute inset-0", project.bannerTheme)}
                      />
                      <span
                        aria-hidden="true"
                        className="absolute inset-0 bg-[#00000099]"
                      />
                      <span className="relative text-[11px] font-bold tracking-wide text-white">
                        {project.badgeCode}
                      </span>
                    </span>

                    <div className="flex min-w-0 flex-1 flex-col gap-1.5 lg:flex-row lg:items-center lg:gap-4">
                      <h2
                        title={project.name}
                        className="truncate text-sm font-semibold text-gray-900 transition-colors group-hover:text-violet-700 dark:text-white dark:group-hover:text-violet-300 lg:w-48 lg:shrink-0"
                      >
                        {project.name}
                      </h2>

                      <div className="flex flex-wrap items-center gap-1.5">
                        <ProjectBadges project={project} />
                      </div>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center justify-between gap-4 border-t border-gray-100 pt-2.5 text-xs text-gray-600 dark:border-white/5 dark:text-gray-400 md:justify-end md:border-t-0 md:pt-0">
                    <span className="whitespace-nowrap">
                      {project.sprintLabel}
                    </span>
                    <span className="min-w-[4.5rem] whitespace-nowrap text-right">
                      {formatMemberCount(project.memberCount)}
                    </span>
                  </div>
                </Card>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
