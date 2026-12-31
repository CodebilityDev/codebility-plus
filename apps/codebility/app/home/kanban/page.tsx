import { Suspense } from "react";
import { randomUUID } from "node:crypto";

import EmptyState from "@/components/global/feedback/EmptyState";
import H1 from "@/components/global/layout/H1";
import { KanbanStats } from "@/components/home/kanban/KanbanStats";
import KanbanProjectsSkeleton from "@/components/home/kanban/KanbanProjectsSkeleton";
import KanbanProjectsList from "@/components/home/kanban/KanbanProjectsList";
import { getAccessibleProjectIds } from "@/lib/global/permissions";
import { getSessionUser } from "@/lib/global/session";
import { getCachedProjectStats } from "@/lib/home/kanban/kanban-cached";

export default function KanbanProjectsPage() {
  return (
    <div className="mx-auto flex w-full max-w-screen-xl flex-col gap-6 p-4 lg:p-8">
      <div>
        <H1 className="mb-1 text-2xl font-bold tracking-tight">Kanban</H1>
        <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">
          All projects you have access to. Open a project to manage its sprints.
        </p>
      </div>

      <Suspense fallback={<KanbanProjectsSkeleton />}>
        <KanbanProjectsContent />
      </Suspense>
    </div>
  );
}

async function KanbanProjectsContent() {
  const [accessibleProjectIds, { user }] = await Promise.all([
    getAccessibleProjectIds(),
    getSessionUser(),
  ]);
  const stats = await getCachedProjectStats(accessibleProjectIds);
  const listVersion = `${user?.id ?? "anonymous"}:${randomUUID()}`;

  return (
    <div className="flex flex-col gap-6">
      <KanbanStats stats={stats} />

      {stats.total === 0 ? (
        <EmptyState
          title="No projects assigned"
          description="Projects appear here once an admin assigns you to them."
        />
      ) : (
        <KanbanProjectsList
          refreshKey={listVersion}
        />
      )}
    </div>
  );
}
