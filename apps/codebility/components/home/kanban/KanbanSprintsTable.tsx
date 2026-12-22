import Link from "next/link";

import { cn } from "@codevs/ui";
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

function formatDate(value: string) {
  return new Date(value).toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
    timeZone: "Asia/Manila",
  });
}

export default function KanbanSprintsTable({
  projectId,
  sprints,
}: {
  projectId: string;
  sprints: SprintListItem[];
}) {
  return (
    <section
      aria-label="Project sprints"
      className="overflow-x-auto rounded-[var(--cb-radius-16)] border border-[color:var(--cb-border)] bg-[color:var(--cb-surface-solid)] p-[var(--cb-space-16)] sm:p-[var(--cb-space-24)]"
    >
      <Table className="min-w-[600px] border-separate border-spacing-y-[var(--cb-space-8)]">
        <TableCaption className="sr-only">Sprints for this project</TableCaption>
        <TableHeader className="[&_tr]:border-0">
          <TableRow className="border-0 hover:bg-transparent">
            <TableHead
              scope="col"
              className="h-auto px-[var(--cb-space-16)] pb-[var(--cb-space-8)] text-[12px] font-medium text-[color:var(--cb-text-muted)]"
            >
              Name
            </TableHead>
            <TableHead
              scope="col"
              className="h-auto px-[var(--cb-space-16)] pb-[var(--cb-space-8)] text-[12px] font-medium text-[color:var(--cb-text-muted)]"
            >
              Start
            </TableHead>
            <TableHead
              scope="col"
              className="h-auto px-[var(--cb-space-16)] pb-[var(--cb-space-8)] text-[12px] font-medium text-[color:var(--cb-text-muted)]"
            >
              End
            </TableHead>
            <TableHead
              scope="col"
              className="h-auto px-[var(--cb-space-16)] pb-[var(--cb-space-8)] text-[12px] font-medium text-[color:var(--cb-text-muted)]"
            >
              Board
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {sprints.map((sprint, index) => {
            const isHighlighted = index === 0;

            return (
              <TableRow
                key={sprint.id}
                className={cn(
                  "relative cursor-pointer border-0 text-[14px] transition-colors duration-[var(--cb-motion-duration)] motion-reduce:transition-none",
                  isHighlighted
                    ? "bg-[color:var(--cb-selected-fill)] hover:bg-[color:var(--cb-selected-fill)]"
                    : "hover:bg-[color:var(--cb-surface-glass)]",
                )}
              >
                <TableCell className="rounded-l-[var(--cb-radius-full)] px-[var(--cb-space-16)] py-[var(--cb-space-12)] font-semibold text-[color:var(--cb-text)]">
                  <Link
                    href={`${pathsConfig.app.kanban}/${projectId}/${sprint.id}`}
                    className="rounded-[var(--cb-radius-8)] underline-offset-4 after:absolute after:inset-0 after:content-[''] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--cb-focus-ring)]"
                  >
                    {sprint.name ?? "Untitled sprint"}
                  </Link>
                </TableCell>
                <TableCell className="px-[var(--cb-space-16)] py-[var(--cb-space-12)] text-[color:var(--cb-text-secondary)]">
                  {formatDate(sprint.startAt)}
                </TableCell>
                <TableCell className="px-[var(--cb-space-16)] py-[var(--cb-space-12)] text-[color:var(--cb-text-secondary)]">
                  {formatDate(sprint.endAt)}
                </TableCell>
                <TableCell className="rounded-r-[var(--cb-radius-full)] px-[var(--cb-space-16)] py-[var(--cb-space-12)]">
                  <span
                    className={cn(
                      "inline-flex items-center rounded-[var(--cb-radius-full)] border px-[var(--cb-space-12)] py-[var(--cb-space-4)] text-[12px] font-medium",
                      sprint.hasBoard
                        ? "border-[color:var(--cb-pill-border)] bg-[color:var(--cb-pill-bg)] text-[color:var(--cb-pill-text)]"
                        : "border-[color:var(--cb-border)] bg-[color:var(--cb-surface-glass)] text-[color:var(--cb-text-muted)]",
                    )}
                  >
                    {sprint.hasBoard ? "Ready" : "Not created"}
                  </span>
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </section>
  );
}