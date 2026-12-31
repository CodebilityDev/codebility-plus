import { Suspense } from "react";

import { redirect } from "next/navigation";

import EmptyState from "@/components/global/feedback/EmptyState";
import H1 from "@/components/global/layout/H1";
import OverlayTrigger from "@/components/global/OverlayTrigger";
import KanbanBoardPageSkeleton from "@/components/home/kanban/KanbanBoardPageSkeleton";
import KanbanBoardStage from "@/components/home/kanban/KanbanBoardStage";
import KanbanBoardSummary from "@/components/home/kanban/KanbanBoardSummary";
import KanbanBreadcrumb from "@/components/home/kanban/KanbanBreadcrumb";
import KanbanMobileCreateAction from "@/components/home/kanban/KanbanMobileCreateAction";
import KanbanConnectionBadge from "@/components/home/kanban/KanbanConnectionBadge";
import KanbanFiltersButton from "@/components/home/kanban/KanbanFiltersButton";
import KanbanOverlays from "@/components/home/kanban/KanbanOverlays";
import KanbanRealtimeBridge from "@/components/home/kanban/KanbanRealtimeBridge";
import KanbanSearchButton from "@/components/home/kanban/KanbanSearchButton";
import pathsConfig from "@/constants/global/paths";
import {
  getAccessibleProjectIds,
  getProjectAccess,
} from "@/lib/global/permissions";
import { getSessionIdentity } from "@/lib/global/session";
import { readProxyAccess } from "@/lib/global/read-proxy-access";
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
    <div className="kanban-mobile-board-page relative isolate flex min-h-0 flex-col overflow-hidden lg:h-full">
      <Suspense fallback={<KanbanBoardPageSkeleton />}>
        <KanbanBoardContent params={params} />
      </Suspense>
    </div>
  );
}

async function KanbanBoardContent({ params }: KanbanBoardPageProps) {
  const { projectId, sprintId } = await params;
  const homeAccess = await readProxyAccess();
  const earlyBoard = homeAccess?.hasFullAccess
    ? getBoard(sprintId, projectId)
    : null;
  const [accessibleProjectIds, identity] = await Promise.all([
    getAccessibleProjectIds(),
    getSessionIdentity(),
  ]);
  const hasFullAccess = identity.access.hasFullAccess;

  if (!hasFullAccess && !accessibleProjectIds?.includes(projectId)) {
    redirect(pathsConfig.app.home);
  }

  const [projectAccess, board] = await Promise.all([
    hasFullAccess
      ? Promise.resolve({ isMember: true, role: null, isTeamLeader: false })
      : getProjectAccess(projectId),
    earlyBoard ?? getBoard(sprintId, projectId),
  ]);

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

  const canManage = hasFullAccess || projectAccess.isTeamLeader;
  const sprintName = board.sprintName ?? board.boardName;
  const range = formatSprintRange(board.sprintStartAt, board.sprintEndAt);
  const subtitle = range
    ? `${range} · Columns show points against sprint capacity.`
    : "Columns show points against sprint capacity.";

  return (
    <KanbanStoreProvider snapshot={board} userId={identity.userId}>
      <KanbanMobileCreateAction kind="board" enabled={canManage} />
      <KanbanRealtimeBridge boardId={board.boardId} sprintId={board.sprintId} />
      <KanbanOverlays
        canManage={canManage}
        currentUserId={identity.userId}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute left-[542px] top-[-470px] z-0 hidden h-[800px] w-[800px] rounded-full bg-[image:var(--cb-board-ambient)] dark:block"
      />
      <div className="relative z-[1] hidden shrink-0 px-4 pb-[22px] pt-4 lg:block lg:px-10 lg:pt-7">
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
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="min-w-[280px] flex-1">
            <H1 className="mb-0 truncate text-[30px] font-bold leading-[36px] tracking-tight text-gray-900 dark:text-[color:var(--cb-white)] sm:text-[36px] sm:leading-[44px]">
              {sprintName}
            </H1>
            <p className="mt-1.5 text-[13px] font-normal leading-[18px] text-gray-600 dark:text-[color:var(--cb-w60)] sm:text-[15px] sm:leading-[23px]">
              {subtitle}
            </p>
          </div>
          <div className="ml-auto flex shrink-0 items-center gap-[10px]">
            <KanbanSearchButton />
            <KanbanFiltersButton variant="labeled" />
            <KanbanConnectionBadge />
            {canManage && (
              <OverlayTrigger
                type="columnCreateDrawer"
                data={{ boardId: board.boardId }}
                className="h-[42px] w-[120px] rounded-[12px] bg-[color:var(--cb-violet)] px-0 py-0 text-[14px] font-medium leading-5 text-white hover:bg-[color:var(--cb-violet-hover)] lg:text-[14px]"
              >
                Add column
              </OverlayTrigger>
            )}
          </div>
        </div>
        <div className="mt-5">
          <KanbanBoardSummary />
        </div>
      </div>
      <div className="relative z-[2] flex min-h-0 flex-1 flex-col">
        <KanbanBoardStage
          canManage={canManage}
          currentUserId={identity.userId}
        />
      </div>
    </KanbanStoreProvider>
  );
}
