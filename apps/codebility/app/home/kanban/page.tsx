import { Suspense } from "react";

import EmptyState from "@/components/global/feedback/EmptyState";
import H1 from "@/components/global/layout/H1";
import { KanbanStats } from "@/components/home/kanban/KanbanStats";
import KanbanListSkeleton from "@/components/home/kanban/KanbanListSkeleton";
import KanbanProjectsTable from "@/components/home/kanban/KanbanProjectsTable";
import { getAccessibleProjectIds } from "@/lib/global/permissions";
import { getCachedProjects } from "@/lib/home/kanban/kanban-cached";

export default function KanbanProjectsPage() {
  return (
    <div className="mx-auto w-full max-w-screen-xl px-4 py-6">
      <H1>Kanban</H1>
      <p className="mt-1 text-[14px] text-[color:var(--cb-text-muted)]">
        Every project with an active board - open a project to manage its sprints.
      </p>

      {/* Stats component at the top of the table */}
      <div className="mb-6 mt-4">
        <KanbanStats />
      </div>

      {/* Projects table / EmptyState with top margin for clear separation */}
      <div className="mt-6">
        <Suspense fallback={<KanbanListSkeleton />}>
          <KanbanProjectsContent />
        </Suspense>
      </div>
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

  if (visibleProjects.length === 0) {
    return (
      <EmptyState
        title="No projects assigned"
        description="Projects appear here once an admin assigns you to them."
      />
    );
  }

  return <KanbanProjectsTable projects={visibleProjects} />;
}
