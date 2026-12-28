import { Suspense } from "react";

import EmptyState from "@/components/global/feedback/EmptyState";
import OverlayTrigger from "@/components/global/OverlayTrigger";
import H1 from "@/components/global/layout/H1";
import ProjectOverlays from "@/components/home/projects/ProjectOverlays";
import ProjectsBoardClient from "@/components/home/projects/ProjectsBoardClient";
import ProjectsSkeleton from "@/components/home/projects/ProjectsSkeleton";
import { PROJECT_CREATE_BUTTON_CLASSES } from "@/constants/home/projects/projects";
import { getAccessibleProjectIds, getAccess } from "@/lib/global/permissions";
import {
  getCachedProjectMemberCounts,
  getCachedProjectSprintLabels,
  getCachedProjects,
} from "@/lib/home/projects/projects-cached";
import type { ProjectBoardItem } from "@/types/home/projects/projects";
import { getProjectStatusMeta } from "@/utils/global/project-status";

export default function ProjectsPage() {
  return (
    <div className="mx-auto flex w-full max-w-screen-xl flex-col gap-6 p-4 lg:p-8">
      <div>
        <H1 className="mb-1 text-2xl font-bold tracking-tight">Projects</H1>
        <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">
          Search, filter, and open any project board.
        </p>
      </div>
      <Suspense fallback={<ProjectsSkeleton />}>
        <ProjectsContent />
      </Suspense>
      <ProjectOverlays />
    </div>
  );
}

async function ProjectsContent() {
  const [projects, accessibleProjectIds, { hasFullAccess }] = await Promise.all([
    getCachedProjects(),
    getAccessibleProjectIds(),
    getAccess(),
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
      >
        {hasFullAccess && (
          <OverlayTrigger
            type="projectCreateDrawer"
            className={`${PROJECT_CREATE_BUTTON_CLASSES} mt-3`}
          >
            New project
          </OverlayTrigger>
        )}
      </EmptyState>
    );
  }

  const projectIds = visibleProjects.map((project) => project.id);
  const [memberCounts, sprintLabels] = await Promise.all([
    getCachedProjectMemberCounts(),
    getCachedProjectSprintLabels(projectIds),
  ]);

  const boardProjects: ProjectBoardItem[] = visibleProjects.map((project) => {
    const fallbackLabel =
      getProjectStatusMeta(project.status).bucket === "completed"
        ? "No active sprint"
        : "No sprint yet";

    return {
      ...project,
      memberCount: memberCounts[project.id] ?? 0,
      sprintLabel: sprintLabels[project.id] ?? fallbackLabel,
    };
  });

  return (
    <ProjectsBoardClient projects={boardProjects} canCreate={hasFullAccess} />
  );
}
