import type { ElementType } from "react";
import { CheckCircle2, Folder, Inbox, TrendingUp } from "lucide-react";

import { Card } from "@codevs/ui/card";

import type { ProjectListItem } from "@/types/home/kanban/kanban";
import {
  getProjectStatusCounts,
  PROJECT_STATUS_LABELS,
} from "@/utils/home/kanban/project-status";

interface StatItem {
  id: string;
  label: string;
  value: number;
  icon: ElementType;
}

export function KanbanStats({ projects }: { projects: ProjectListItem[] }) {
  const counts = getProjectStatusCounts(projects);
  const stats: StatItem[] = [
    {
      id: "projects",
      label: "Projects",
      value: projects.length,
      icon: Folder,
    },
    {
      id: "in-progress",
      label: PROJECT_STATUS_LABELS.in_progress,
      value: counts.in_progress,
      icon: TrendingUp,
    },
    {
      id: "pending",
      label: PROJECT_STATUS_LABELS.pending,
      value: counts.pending,
      icon: Inbox,
    },
    {
      id: "completed",
      label: PROJECT_STATUS_LABELS.completed,
      value: counts.completed,
      icon: CheckCircle2,
    },
  ];

  return (
    <section aria-label="Project summary metrics" className="w-full">
      <Card className="rounded-2xl border-gray-200/60 bg-white p-3 shadow-none dark:border-gray-800/60 dark:bg-[#0f0f12]">
        <ul
          className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-0 lg:divide-x lg:divide-gray-200/60 dark:lg:divide-gray-800/60"
          role="list"
        >
          {stats.map((stat) => {
            const Icon = stat.icon;

            return (
              <li
                key={stat.id}
                className="flex items-center justify-between gap-3 px-2 sm:px-4"
              >
                <div className="min-w-0">
                  <p className="text-lg font-bold text-gray-900 dark:text-white">
                    {stat.value}
                  </p>
                  <p className="text-[11px] text-gray-500 dark:text-neutral-400">
                    {stat.label}
                  </p>
                </div>

                <div
                  aria-hidden="true"
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-gray-200/60 bg-gray-100 text-gray-500 dark:border-gray-700/60 dark:bg-[#18181b] dark:text-neutral-400"
                >
                  <Icon className="h-[18px] w-[18px]" />
                </div>
              </li>
            );
          })}
        </ul>
      </Card>
    </section>
  );
}
