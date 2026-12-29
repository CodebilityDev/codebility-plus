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

export default function KanbanBoardPage({ params }: KanbanBoardPageProps) {
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="shrink-0 px-4 pt-6">
        <KanbanBreadcrumb
          items={[{ label: "Kanban", href: pathsConfig.app.kanban }]}
        />
      </div>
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

  return (
    <KanbanStoreProvider snapshot={board}>
      <KanbanRealtimeBridge boardId={board.boardId} sprintId={board.sprintId} />
      <KanbanOverlays canManage={canManage} />
      <div className="shrink-0 px-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0 flex-1">
            <H1 className="mb-0 truncate text-xl font-semibold md:text-2xl">
              {board.sprintName ?? board.boardName}
            </H1>
          </div>
          <div className="flex shrink-0 items-center gap-2">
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
        <KanbanBoardSummary />
      </div>
      <KanbanBoardStage canManage={canManage} />
    </KanbanStoreProvider>
  );
}
