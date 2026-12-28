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
import type { SprintListItem } from "@/types/home/kanban/kanban";
import { cn } from "@/utils/global/cn";
import { formatShortDate } from "@/utils/global/date";

export default function KanbanSprintsTable({
  projectId,
  sprints,
}: {
  projectId: string;
  sprints: SprintListItem[];
}) {
  return (
    <Card
      role="region"
      aria-label="Project sprints"
      className="overflow-hidden rounded-2xl border-gray-200/60 bg-white p-4 shadow-none dark:border-gray-800/60 dark:bg-[#0f0f12] sm:p-6"
    >
      <Table className="min-w-[680px] border-separate border-spacing-y-[var(--cb-space-8)]">
        <TableCaption className="sr-only">Sprint list</TableCaption>

        <TableHeader className="[&_tr]:border-0">
          <TableRow className="border-0 hover:bg-transparent">
            {["Name", "Start", "End", "Board"].map((label) => (
              <TableHead
                key={label}
                scope="col"
                className="h-auto px-[var(--cb-space-16)] pb-[var(--cb-space-8)] text-xs font-medium text-gray-600 dark:text-neutral-400"
              >
                {label}
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>

        <TableBody>
          {sprints.map((sprint) => (
            <TableRow
              key={sprint.id}
              className="group relative border-0 text-sm transition-colors duration-200 hover:bg-gray-50 focus-within:ring-2 focus-within:ring-[color:var(--cb-focus-ring)] motion-reduce:transition-none dark:hover:bg-white/5"
            >
              <TableCell className="rounded-l-full px-[var(--cb-space-16)] py-[var(--cb-space-12)] font-semibold text-gray-900 dark:text-white">
                <Link
                  href={`${pathsConfig.app.kanban}/${projectId}/${sprint.id}`}
                  className="rounded-[var(--cb-radius-8)] after:absolute after:inset-0 after:content-[''] group-hover:underline focus-visible:outline-none"
                >
                  {sprint.name ?? "Untitled sprint"}
                </Link>
              </TableCell>

              <TableCell className="px-[var(--cb-space-16)] py-[var(--cb-space-12)] text-gray-600 dark:text-neutral-300">
                {formatShortDate(sprint.startAt)}
              </TableCell>

              <TableCell className="px-[var(--cb-space-16)] py-[var(--cb-space-12)] text-gray-600 dark:text-neutral-300">
                {formatShortDate(sprint.endAt)}
              </TableCell>

              <TableCell className="rounded-r-full px-[var(--cb-space-16)] py-[var(--cb-space-12)]">
                <Badge
                  variant="outline"
                  className={cn(
                    "rounded-full px-3 py-1 text-xs font-medium",
                    sprint.hasBoard
                      ? "border-green-200 bg-green-50 text-green-700 dark:border-green-500/30 dark:bg-green-500/15 dark:text-green-300"
                      : "border-gray-200 bg-gray-50 text-gray-600 dark:border-white/10 dark:bg-white/5 dark:text-gray-300",
                  )}
                >
                  {sprint.hasBoard ? "Ready" : "Not created"}
                </Badge>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </Card>
  );
}
