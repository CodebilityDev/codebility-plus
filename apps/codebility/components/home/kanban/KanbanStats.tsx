import type { ElementType } from "react";
import { CheckCircle2, Folder, Inbox, TrendingUp } from "lucide-react";

import { Card } from "@codevs/ui/card";

import type { KanbanProjectStats } from "@/types/home/kanban/kanban";
import { PROJECT_STATUS_LABELS } from "@/utils/global/project-status";

interface StatItem {
  id: string;
  label: string;
  value: number;
  icon: ElementType;
}

export function KanbanStats({ stats: projectStats }: { stats: KanbanProjectStats }) {
  const stats: StatItem[] = [
    {
      id: "projects",
      label: "Projects",
      value: projectStats.total,
      icon: Folder,
    },
    {
      id: "in-progress",
      label: PROJECT_STATUS_LABELS.in_progress,
      value: projectStats.in_progress,
      icon: TrendingUp,
    },
    {
      id: "pending",
      label: PROJECT_STATUS_LABELS.pending,
      value: projectStats.pending,
      icon: Inbox,
    },
    {
      id: "completed",
      label: PROJECT_STATUS_LABELS.completed,
      value: projectStats.completed,
      icon: CheckCircle2,
    },
  ];

  return (
    <section aria-label="Project summary metrics" className="w-full">
      <Card className="rounded-2xl border-gray-200/60 bg-white p-2 shadow-none dark:border-gray-800/60 dark:bg-[#0f0f12] sm:p-3">
        <ul
          className="grid grid-cols-4 gap-1 sm:grid-cols-2 sm:gap-3 lg:grid-cols-4 lg:gap-0 lg:divide-x lg:divide-gray-200/60 dark:lg:divide-gray-800/60"
          role="list"
        >
          {stats.map((stat) => {
            const Icon = stat.icon;

            return (
              <li
                key={stat.id}
                className="flex flex-col items-center gap-0.5 px-1 py-0.5 text-center sm:flex-row sm:items-center sm:justify-between sm:gap-3 sm:px-4 sm:py-0 sm:text-left"
              >
                <div className="min-w-0">
                  <p className="text-base font-bold leading-5 text-gray-900 dark:text-white sm:text-lg">
                    {stat.value}
                  </p>
                  <p className="text-[10px] leading-3 text-gray-600 dark:text-neutral-400 sm:text-[11px] sm:leading-4">
                    {stat.label}
                  </p>
                </div>

                <div
                  aria-hidden="true"
                  className="hidden h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-gray-200/60 bg-gray-100 text-gray-500 dark:border-gray-700/60 dark:bg-[#18181b] dark:text-neutral-400 sm:flex"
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
