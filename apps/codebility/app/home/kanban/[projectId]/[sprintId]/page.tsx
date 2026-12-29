import { Suspense } from "react";

import { redirect } from "next/navigation";

import EmptyState from "@/components/global/feedback/EmptyState";
import H1 from "@/components/global/layout/H1";
import OverlayTrigger from "@/components/global/OverlayTrigger";
import KanbanBoardPageSkeleton from "@/components/home/kanban/KanbanBoardPageSkeleton";
import KanbanBoardStage from "@/components/home/kanban/KanbanBoardStage";
import KanbanBoardSummary from "@/components/home/kanban/KanbanBoardSummary";
import KanbanBreadcrumb from "@/components/home/kanban/KanbanBreadcrumb";
import KanbanConnectionBadge from "@/components/home/kanban/KanbanConnectionBadge";
import KanbanOverlays from "@/components/home/kanban/KanbanOverlays";
import KanbanRealtimeBridge from "@/components/home/kanban/KanbanRealtimeBridge";
import { canManageTasks } from "@/constants/global/permissions";
import pathsConfig from "@/constants/global/paths";
import {
  getAccessibleProjectIds,
  getAccess,
} from "@/lib/global/permissions";
import { getBoard } from "@/lib/home/kanban/kanban-cached";
import { KanbanStoreProvider } from "@/providers/home/kanban/KanbanStoreProvider";
import type { KanbanBoardPageProps } from "@/types/home/kanban/kanban";

const MONTH_DAY_FORMAT = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  timeZone: "UTC",
});

const FULL_DATE_FORMAT = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
  timeZone: "UTC",
});

function parseSprintDate(value: string | null | undefined): Date | null {
  if (!value) return null;

  const dateOnly = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  const date = dateOnly
    ? new Date(
        Date.UTC(
          Number(dateOnly[1]),
          Number(dateOnly[2]) - 1,
          Number(dateOnly[3]),
        ),
      )
    : new Date(value);

  return Number.isNaN(date.getTime()) ? null : date;
}

function formatSprintRange(
  startAt: string | null | undefined,
  endAt: string | null | undefined,
): string | null {
  const start = parseSprintDate(startAt);
  const end = parseSprintDate(endAt);

  if (!start && !end) return null;
  if (start && !end) return FULL_DATE_FORMAT.format(start);
  if (!start && end) return FULL_DATE_FORMAT.format(end);
  if (!start || !end) return null;

  if (
    start.getUTCFullYear() === end.getUTCFullYear() &&
    start.getUTCMonth() === end.getUTCMonth() &&
    start.getUTCDate() === end.getUTCDate()
  ) {
    return FULL_DATE_FORMAT.format(start);
  }

  if (start.getUTCFullYear() === end.getUTCFullYear()) {
    return `${MONTH_DAY_FORMAT.format(start)} – ${FULL_DATE_FORMAT.format(end)}`;
  }

  return `${FULL_DATE_FORMAT.format(start)} – ${FULL_DATE_FORMAT.format(end)}`;
}

export default function KanbanBoardPage({ params }: KanbanBoardPageProps) {
  return (
    <div className="flex h-full min-h-0 flex-col">
      <Suspense fallback={<KanbanBoardPageSkeleton />}>
        <KanbanBoardContent params={params} />
      </Suspense>
    </div>
  );
}

async function KanbanBoardContent({ params }: KanbanBoardPageProps) {
  const { projectId, sprintId } = await params;
  const [accessibleProjectIds, { hasFullAccess, roleId }] = await Promise.all([
    getAccessibleProjectIds(),
    getAccess(),
  ]);

  if (!hasFullAccess && !accessibleProjectIds?.includes(projectId)) {
    redirect(pathsConfig.app.home);
  }

  const board = await getBoard(sprintId, projectId);

  if (!board) {
    return (
      <div className="mx-auto w-full max-w-screen-xl px-4 py-6">
        <EmptyState
          title="This sprint has no board"
          description="Open the sprint from the sprints list to provision one."
        />
      </div>
    );
  }

  if (!hasFullAccess && !accessibleProjectIds?.includes(board.projectId)) {
    redirect(pathsConfig.app.home);
  }

  const canManage = canManageTasks(roleId);
  const sprintName = board.sprintName ?? board.boardName;
  const range = formatSprintRange(board.sprintStartAt, board.sprintEndAt);
  const subtitle = range
    ? `${range} · Columns show points against sprint capacity.`
    : "Columns show points against sprint capacity.";

  return (
    <KanbanStoreProvider snapshot={board}>
      <KanbanRealtimeBridge boardId={board.boardId} sprintId={board.sprintId} />
      <KanbanOverlays canManage={canManage} />
      <div className="shrink-0 px-4 pt-3 pb-3">
        <KanbanBreadcrumb
          items={[
            { label: "Kanban", href: pathsConfig.app.kanban },
            {
              label: board.projectName,
              href: `${pathsConfig.app.kanban}/${board.projectId}`,
            },
            {
              label: sprintName,
              href: `${pathsConfig.app.kanban}/${board.projectId}/${board.sprintId}`,
            },
          ]}
        />
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <H1 className="mb-0 truncate text-2xl font-bold tracking-tight md:text-[28px]">
              {sprintName}
            </H1>
            <p className="mt-1.5 text-[11px] text-gray-500 dark:text-neutral-400 sm:text-xs">
              {subtitle}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2 pt-0.5">
            <KanbanConnectionBadge />
            {canManage && (
              <OverlayTrigger
                type="columnCreateDrawer"
                data={{ boardId: board.boardId }}
                className="h-8 w-auto rounded-lg px-3.5 text-xs font-medium lg:text-xs"
              >
                Add column
              </OverlayTrigger>
            )}
          </div>
        </div>
        <div className="mt-3">
          <KanbanBoardSummary />
        </div>
      </div>
      <KanbanBoardStage canManage={canManage} />
    </KanbanStoreProvider>
  );
}
