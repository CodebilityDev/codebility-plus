import { Suspense } from "react";
import Link from "next/link";

import { Card } from "@codevs/ui/card";

import { ProjectsGridSkeleton } from "@/components/home/DashboardSkeletons";
import pathsConfig from "@/constants/global/paths";
import { getCurrentCodev } from "@/lib/global/current-codev";
import { getHomeProjects } from "@/lib/home/dashboard-cached";
import type { HomeProjectCard } from "@/types/home/dashboard";
import { cn } from "@/utils/global/cn";

const CARD_GRADIENTS = [
  "bg-gradient-to-br from-[#8b5cf6] via-[#7c3aed] to-[#22d3ee]",
  "bg-gradient-to-br from-[#22d3ee] via-[#0ea5e9] to-[#2563eb]",
  "bg-gradient-to-br from-[#ec4899] via-[#e11d48] to-[#be123c]",
];

const PROGRESS_THEMES = [
  "from-[#8b5cf6] to-[#d946ef]",
  "from-[#8b5cf6] to-[#a855f7]",
  "from-[#22c55e] to-[#4ade80]",
];

export function MyProjectsSection() {
  return (
    <section aria-labelledby="my-projects-heading" className="w-full">
      <div className="mb-4 flex items-center justify-between">
        <h2
          id="my-projects-heading"
          className="text-base font-semibold text-gray-900 dark:text-white"
        >
          My projects
        </h2>
        <Link
          href={pathsConfig.app.projects}
          className="text-xs font-medium text-purple-500 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-500"
        >
          View all →
        </Link>
      </div>

      <Suspense fallback={<ProjectsGridSkeleton />}>
        <ProjectsList />
      </Suspense>
    </section>
  );
}

async function ProjectsList() {
  const currentUser = await getCurrentCodev();
  const projects = currentUser ? await getHomeProjects(currentUser.id) : [];

  if (projects.length === 0) {
    return (
      <Card className="rounded-2xl border-gray-200/60 bg-white p-4 shadow-none dark:border-gray-800/60 dark:bg-[#0f0f12]">
        <p className="text-sm text-gray-500 dark:text-gray-400">
          No projects assigned yet. Projects appear here when you join one.
        </p>
      </Card>
    );
  }

  return (
    <ul
      className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3"
      role="list"
    >
      {projects.map((project, index) => (
        <li key={project.id}>
          <ProjectCard
            project={project}
            gradient={
              CARD_GRADIENTS[index % CARD_GRADIENTS.length] ?? ""
            }
            progressGradient={
              PROGRESS_THEMES[index % PROGRESS_THEMES.length] ?? ""
            }
          />
        </li>
      ))}
    </ul>
  );
}

function ProjectCard({
  project,
  gradient,
  progressGradient,
}: {
  project: HomeProjectCard;
  gradient: string;
  progressGradient: string;
}) {
  return (
    <Link
      href={`/home/projects/${project.id}`}
      className="block h-full rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-500"
    >
      <Card className="h-full overflow-hidden rounded-2xl border-gray-200/60 bg-white shadow-sm transition-shadow hover:shadow-md dark:border-gray-800/60 dark:bg-[#0f0f12]">
        <div
          className={cn(
            "relative flex h-32 items-end p-4",
            gradient,
          )}
        >
          <span className="absolute right-3 top-3 rounded-full bg-black/35 px-2 py-0.5 text-[10px] font-semibold text-white backdrop-blur-sm">
            {project.badge}
          </span>
          <h3 className="text-base font-bold text-white">{project.name}</h3>
        </div>

        <div className="p-4">
          <div className="flex items-center justify-between text-[11px] text-gray-500 dark:text-gray-400">
            <span>{project.sprint}</span>
            <span>{project.period}</span>
          </div>

          <div
            className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-gray-200 dark:bg-gray-800"
            role="progressbar"
            aria-valuenow={project.progress}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label={`${project.name} progress`}
          >
            <div
              className={cn("h-full rounded-full bg-gradient-to-r", progressGradient)}
              style={{ width: `${project.progress}%` }}
            />
          </div>
          <p className="mt-2 text-[11px] text-gray-500 dark:text-gray-400">
            {project.subtitle}
          </p>
        </div>
      </Card>
    </Link>
  );
}
