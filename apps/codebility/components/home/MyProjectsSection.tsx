import Link from "next/link";
import { Card } from "@codevs/ui/card";
import pathsConfig from "@/constants/global/paths";

interface ProjectCard {
  id: string;
  name: string;
  badge: string;
  sprint: string;
  period: string;
  progress: number;
  subtitle: string;
  gradient: string;
  progressGradient: string;
}

const mockProjects: ProjectCard[] = [
  {
    id: "codebility-portal",
    name: "Codebility Portal",
    badge: "CBP",
    sprint: "Sprint 3",
    period: "Nov 17 – Dec 12",
    progress: 20,
    subtitle: "20% · 2 of 10 tasks done",
    gradient: "from-[#8b5cf6] via-[#7c3aed] to-[#22d3ee]",
    progressGradient: "from-[#8b5cf6] to-[#d946ef]",
  },
  {
    id: "ui-ux",
    name: "UI / UX",
    badge: "UI/UX",
    sprint: "Second Sprint",
    period: "Nov 9 – Dec 5",
    progress: 40,
    subtitle: "40% · 4 of 10 tasks done",
    gradient: "from-[#22d3ee] via-[#0ea5e9] to-[#2563eb]",
    progressGradient: "from-[#8b5cf6] to-[#a855f7]",
  },
  {
    id: "pawmed-ai",
    name: "Pawmed AI",
    badge: "PAI",
    sprint: "Sprint 1",
    period: "Nov 10 – Dec 8",
    progress: 70,
    subtitle: "70% · Mentoring 2 interns",
    gradient: "from-[#ec4899] via-[#e11d48] to-[#be123c]",
    progressGradient: "from-[#22c55e] to-[#4ade80]",
  },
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

      <ul
        className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3"
        role="list"
      >
        {mockProjects.map((project) => (
          <li key={project.id}>
            <Card className="h-full overflow-hidden rounded-2xl border-gray-200/60 bg-white shadow-sm dark:border-gray-800/60 dark:bg-[#0f0f12]">
              <div
                className={`relative flex h-32 items-end bg-gradient-to-br ${project.gradient} p-4`}
              >
                <span className="absolute right-3 top-3 rounded-full bg-black/35 px-2 py-0.5 text-[10px] font-semibold text-white backdrop-blur-sm">
                  {project.badge}
                </span>
                <h3 className="text-base font-bold text-white">
                  {project.name}
                </h3>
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
                    className={`h-full rounded-full bg-gradient-to-r ${project.progressGradient}`}
                    style={{ width: `${project.progress}%` }}
                  />
                </div>
                <p className="mt-2 text-[11px] text-gray-500 dark:text-gray-400">
                  {project.subtitle}
                </p>
              </div>
            </Card>
          </li>
        ))}
      </ul>
    </section>
  );
}
