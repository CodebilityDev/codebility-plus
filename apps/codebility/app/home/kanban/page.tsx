import { Suspense } from "react";

import EmptyState from "@/components/global/feedback/EmptyState";
import H1 from "@/components/global/layout/H1";
import { KanbanStats } from "@/components/home/kanban/KanbanStats";
import KanbanProjectsSkeleton from "@/components/home/kanban/KanbanProjectsSkeleton";
import KanbanProjectsTable from "@/components/home/kanban/KanbanProjectsTable";
import { getAccessibleProjectIds } from "@/lib/global/permissions";
import { getCachedProjects } from "@/lib/home/kanban/kanban-cached";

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
  const [projects, accessibleProjectIds] = await Promise.all([
    getCachedProjects(),
    getAccessibleProjectIds(),
  ]);

  const visibleProjects =
    accessibleProjectIds === null
      ? projects
      : projects.filter((project) => accessibleProjectIds.includes(project.id));

  return (
    <div className="flex flex-col gap-6">
      <KanbanStats projects={visibleProjects} />

      {visibleProjects.length === 0 ? (
        <EmptyState
          title="No projects assigned"
          description="Projects appear here once an admin assigns you to them."
        />
      ) : (
        <KanbanProjectsTable projects={visibleProjects} />
      )}
    </div>
  );
}
