import Link from "next/link";

import { Badge } from "@codevs/ui/badge";
import { Card } from "@codevs/ui/card";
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
import { cn } from "@/utils/global/cn";
import { formatDateRange } from "@/utils/global/date";
import { getProjectStatusMeta } from "@/utils/home/kanban/project-status";

const EMPTY_VALUE = "\u2014";

export default function KanbanProjectsTable({
  projects,
}: {
  projects: ProjectListItem[];
}) {
  return (
    <Card
      role="region"
      aria-label="Kanban projects"
      className="overflow-hidden rounded-2xl border-gray-200/60 bg-white p-4 shadow-none dark:border-gray-800/60 dark:bg-[#0f0f12] sm:p-6"
    >
      <Table className="min-w-[680px] border-separate border-spacing-y-[var(--cb-space-8)]">
        <TableCaption className="sr-only">Project list</TableCaption>

        <TableHeader className="[&_tr]:border-0">
          <TableRow className="border-0 hover:bg-transparent">
            <TableHead
              scope="col"
              className="h-auto px-[var(--cb-space-16)] pb-[var(--cb-space-8)] text-xs font-medium text-gray-500 dark:text-neutral-400"
            >
              Project
            </TableHead>
            <TableHead
              scope="col"
              className="h-auto px-[var(--cb-space-16)] pb-[var(--cb-space-8)] text-xs font-medium text-gray-500 dark:text-neutral-400"
            >
              Status
            </TableHead>
            <TableHead
              scope="col"
              className="h-auto px-[var(--cb-space-16)] pb-[var(--cb-space-8)] text-xs font-medium text-gray-500 dark:text-neutral-400"
            >
              Code
            </TableHead>
            <TableHead
              scope="col"
              className="h-auto px-[var(--cb-space-16)] pb-[var(--cb-space-8)] text-xs font-medium text-gray-500 dark:text-neutral-400"
            >
              Dates
            </TableHead>
          </TableRow>
        </TableHeader>

        <TableBody>
          {projects.map((project) => {
            const status = getProjectStatusMeta(project.status);
            const dateRange = formatDateRange(
              project.startDate,
              project.endDate,
            );

            return (
              <TableRow
                key={project.id}
                className="group relative border-0 text-sm transition-colors duration-200 hover:bg-gray-50 focus-within:ring-2 focus-within:ring-[color:var(--cb-focus-ring)] motion-reduce:transition-none dark:hover:bg-white/5"
              >
                <TableCell className="rounded-l-full px-[var(--cb-space-16)] py-[var(--cb-space-12)] font-semibold text-gray-900 dark:text-white">
                  <Link
                    href={`${pathsConfig.app.kanban}/${project.id}`}
                    className="rounded-[var(--cb-radius-8)] after:absolute after:inset-0 after:content-[''] group-hover:underline focus-visible:outline-none"
                  >
                    {project.name}
                  </Link>
                </TableCell>

                <TableCell className="px-[var(--cb-space-16)] py-[var(--cb-space-12)]">
                  <Badge
                    variant="outline"
                    className={cn(
                      "rounded-full px-3 py-1 text-xs font-medium",
                      status.className,
                    )}
                  >
                    {status.label}
                  </Badge>
                </TableCell>

                <TableCell className="px-[var(--cb-space-16)] py-[var(--cb-space-12)]">
                  {project.projectCode ? (
                    <Badge
                      variant="outline"
                      className="rounded-full border-gray-200 bg-gray-50 px-3 py-1 text-xs font-medium text-gray-600 dark:border-white/10 dark:bg-white/5 dark:text-gray-300"
                    >
                      {project.projectCode}
                    </Badge>
                  ) : (
                    <span className="text-gray-500 dark:text-neutral-400">
                      {EMPTY_VALUE}
                    </span>
                  )}
                </TableCell>

                <TableCell className="rounded-r-full px-[var(--cb-space-16)] py-[var(--cb-space-12)] text-gray-600 dark:text-neutral-300">
                  {dateRange ?? EMPTY_VALUE}
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </Card>
  );
}
