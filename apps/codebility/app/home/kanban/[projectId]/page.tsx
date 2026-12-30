import { Suspense } from "react";

import { redirect } from "next/navigation";

import EmptyState from "@/components/global/feedback/EmptyState";
import H1 from "@/components/global/layout/H1";
import KanbanBreadcrumb from "@/components/home/kanban/KanbanBreadcrumb";
import KanbanMobileCreateAction from "@/components/home/kanban/KanbanMobileCreateAction";
import KanbanOverlays from "@/components/home/kanban/KanbanOverlays";
import KanbanSprintCreateButton from "@/components/home/kanban/KanbanSprintCreateButton";
import KanbanSprintsPageSkeleton from "@/components/home/kanban/KanbanSprintsPageSkeleton";
import KanbanSprintsTable from "@/components/home/kanban/KanbanSprintsTable";
import { SprintSummaryStrip } from "@/components/home/kanban/SprintSummaryStrip";
import pathsConfig from "@/constants/global/paths";
import {
  getAccessibleProjectIds,
  getProjectAccess,
} from "@/lib/global/permissions";
import { getSessionIdentity } from "@/lib/global/session";
import {
  getCachedProjects,
  getCachedSprints,
  getCachedSprintSummary,
} from "@/lib/home/kanban/kanban-cached";
import type { KanbanSprintsPageProps } from "@/types/home/kanban/kanban";

export default function KanbanSprintsPage({ params }: KanbanSprintsPageProps) {
  return (
    <div className="mx-auto flex w-full max-w-screen-xl flex-col gap-6 p-4 lg:p-8">
      <KanbanBreadcrumb
        items={[{ label: "Kanban", href: pathsConfig.app.kanban }]}
      />
      <Suspense fallback={<KanbanSprintsPageSkeleton />}>
        <KanbanSprintsContent params={params} />
      </Suspense>
    </div>
  );
}

async function KanbanSprintsContent({ params }: KanbanSprintsPageProps) {
  const { projectId } = await params;
  const [accessibleProjectIds, identity] = await Promise.all([
    getAccessibleProjectIds(),
    getSessionIdentity(),
  ]);
  const hasFullAccess = identity.access.hasFullAccess;

  if (accessibleProjectIds && !accessibleProjectIds.includes(projectId)) {
    redirect(pathsConfig.app.home);
  }

  const [projectAccess, projects, sprints, summary] = await Promise.all([
    getProjectAccess(projectId),
    getCachedProjects(),
    getCachedSprints(projectId),
    getCachedSprintSummary(projectId),
  ]);

  const canCreate = hasFullAccess || projectAccess.isTeamLeader;
  const project = projects.find((item) => item.id === projectId);
  const title = project?.name ?? "Project";

  return (
    <div className="flex flex-col gap-6">
      <KanbanMobileCreateAction
        kind="sprint"
        projectId={projectId}
        enabled={canCreate}
      />
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <H1 className="mb-1 text-2xl font-bold tracking-tight">{title}</H1>
          <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">
            Sprints for {title}. Open a sprint to manage its board.
          </p>
        </div>
        <KanbanSprintCreateButton projectId={projectId} canCreate={canCreate} />
      </div>

      <SprintSummaryStrip summary={summary} />

      {sprints.length === 0 ? (
        <EmptyState
          title="No sprints yet"
          description="Create a sprint to open its board."
        />
      ) : (
        <KanbanSprintsTable projectId={projectId} sprints={sprints} />
      )}

      <KanbanOverlays canManage={canCreate} currentUserId={identity.userId} />
    </div>
  );
}
