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
import { formatShortDate } from "@/utils/global/date";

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
          {sprints.map((sprint) => (
            <TableRow key={sprint.id} className="relative cursor-pointer">
              <TableCell>
                <Link
                  href={`${pathsConfig.app.kanban}/${projectId}/${sprint.id}`}
                  className="font-medium underline-offset-4 after:absolute after:inset-0 after:content-[''] hover:text-customBlue-100 hover:underline"
                >
                  {sprint.name ?? "Untitled sprint"}
                </Link>
              </TableCell>
              <TableCell className="text-muted-foreground">
                {formatShortDate(sprint.startAt)}
              </TableCell>
              <TableCell className="text-muted-foreground">
                {formatShortDate(sprint.endAt)}
              </TableCell>
              <TableCell className="text-muted-foreground">
                {sprint.hasBoard ? "Ready" : "Not created"}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </section>
  );
}