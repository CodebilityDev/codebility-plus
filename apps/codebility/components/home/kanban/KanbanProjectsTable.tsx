import Link from "next/link";
import { cn } from "@/utils/global/cn";

import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@codevs/ui/table";

import pathsConfig from "@/constants/global/paths";
import type { ProjectListItem } from "@/types/home/kanban/kanban";

const EM_DASH = "\u2014";

function formatDate(value: string | null) {
  if (!value) return EM_DASH;
  return new Date(value).toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
    timeZone: "Asia/Manila",
  });
}

function getStatusBadgeClasses(status: string | null) {
  const normalized = status?.trim().toLowerCase().replace(/[\s-]+/g, "_");

  switch (normalized) {
    case "in_progress":
      case "active":
        return {
          label: "In progress",
          className: 
            "border-[color:var(--cb-selected-border)] bg-[color:var(--cb-primary-subtle)] text-[color:var(--cb-p200)]",
        };
        case "pending":
          return {
            label: "Pending",
            className: 
              "border-[color:var(--cb-border)] bg-[color:var(--cb-surface-glass)] text-[color:var(--cb-text-secondary)]",
          };
        case "completed":
        case "done":
          return {
            label: "Completed",
            className: 
              "border-[color:var(--cb-success-bg)] bg-[color:var(--cb-success-bg)] text-[color:var(--cb-success-text)]",
          };
        default: 
          return {
            label: status?.trim() ?? EM_DASH,
            className: 
               "border-[color:var(--cb-border)] bg-[color:var(--cb-surface-glass)] text-[color:var(--cb-text-muted)]",
          };
  }
}

interface KanbanProjectsTableProps {
  projects: ProjectListItem[];
  highlightedProjectId?: string;
  emptyMessage?: string;
}

export default function KanbanProjectsTable({
  projects,
  highlightedProjectId = "ui-ux",
  emptyMessage = "No projects with an active board yet.",
}: KanbanProjectsTableProps) {
  return (
    <section
      aria-label="Kanban projects"
      className="overflow-x-auto rounded-[var(--cb-radius-16)] border border-[color:var(--cb-border)] bg-[color:var(--cb-surface-solid)] p-[var(--cb-space-16)] sm:p-[var(--cb-space-24)]"
    >
      <Table className="min-w-[680px] border-separate border-spacing-y-[var(--cb-space-8)]">
        <TableCaption className="sr-only">Kanban projects</TableCaption>

        <TableHeader className="[&_tr]:border-0">
          <TableRow className="border-0 hover:bg-transparent">
            <TableHead
              scope="col"
              className="h-auto px-[var(--cb-space-16)] pb-[var(--cb-space-8)] text-[12px] font-medium text-[color:var(--cb-text-muted)]"
            >
              Project
            </TableHead>
            <TableHead
              scope="col"
              className="h-auto px-[var(--cb-space-16)] pb-[var(--cb-space-8)] text-[12px] font-medium text-[color:var(--cb-text-muted)]"
            >
              Status
            </TableHead>
            <TableHead
              scope="col"
              className="h-auto px-[var(--cb-space-16)] pb-[var(--cb-space-8)] text-[12px] font-medium text-[color:var(--cb-text-muted)]"
            >
              Code
            </TableHead>
            <TableHead
              scope="col"
              className="h-auto px-[var(--cb-space-16)] pb-[var(--cb-space-8)] text-[12px] font-medium text-[color:var(--cb-text-muted)]"
            >
              Dates
            </TableHead>
          </TableRow>
        </TableHeader>

        <TableBody>
          {projects.length === 0 ? (
            <TableRow className="border-0 hover:bg-transparent">
              <TableCell
                colSpan={4}
                className="px-[var(--cb-space-16)] py-[var(--cb-space-24)] text-center text-[14px] text-[color:var(--cb-text-muted)]"
              >
                {emptyMessage}
              </TableCell>
            </TableRow>
          ) : (
            projects.map((project) => {
              const isHighlighted = project.id === highlightedProjectId;
              const statusMeta = getStatusBadgeClasses(project.status);

              return (
                <TableRow
                  key={project.id}
                  className={cn(
                    "group relative border-0 text-[14px] transition-colors duration-[var(--cb-motion-duration)] motion-reduce:transition-none",
                    isHighlighted
                      ? "bg-[color:var(--cb-selected-fill)] hover:bg-[color:var(--cb-selected-fill)]"
                      : "hover:bg-[color:var(--cb-surface-hover)]",
                  )}
                >
                  <TableCell className="rounded-l-[var(--cb-radius-full)] px-[var(--cb-space-16)] py-[var(--cb-space-12)] font-semibold text-[color:var(--cb-text)]">
                    <Link
                      href={`${pathsConfig.app.kanban}/${project.id}`}
                      className="rounded-[var(--cb-radius-8)] after:absolute after:inset-0 after:content-[''] group-hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--cb-focus-ring)]"
                    >
                      {project.name}
                    </Link>
                  </TableCell>

                  <TableCell className="px-[var(--cb-space-16)] py-[var(--cb-space-12)]">
                    {project.status ? (
                      <span
                        className={cn(
                          "inline-flex items-center rounded-[var(--cb-radius-full)] border px-[var(--cb-space-12)] py-[var(--cb-space-4)] text-[12px] font-medium",
                          statusMeta.className,
                        )}
                      >
                        {statusMeta.label}
                      </span>
                    ) : (
                      <span className="text-[color:var(--cb-text-muted)]">
                        {EM_DASH}
                      </span>
                    )}
                  </TableCell>

                  <TableCell className="px-[var(--cb-space-16)] py-[var(--cb-space-12)]">
                    {project.projectCode ? (
                      <span className="inline-flex items-center rounded-[var(--cb-radius-full)] border border-[color:var(--cb-border)] bg-[color:var(--cb-surface-glass)] px-[var(--cb-space-12)] py-[var(--cb-space-4)] text-[12px] font-medium text-[color:var(--cb-text-secondary)]">
                        {project.projectCode}
                      </span>
                    ) : (
                      <span className="text-[color:var(--cb-text-muted)]">
                        {EM_DASH}
                      </span>
                    )}
                  </TableCell>

                  <TableCell className="rounded-r-[var(--cb-radius-full)] px-[var(--cb-space-16)] py-[var(--cb-space-12)] text-[color:var(--cb-text-secondary)]">
                    {formatDate(project.startDate)} {"\u2013"}{" "}
                    {formatDate(project.endDate)}
                  </TableCell>
                </TableRow>
              );
            })
          )}
        </TableBody>
      </Table>
    </section>
  );
}
