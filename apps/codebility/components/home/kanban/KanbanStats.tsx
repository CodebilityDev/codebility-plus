import { Folder, TrendingUp, Inbox, CheckCircle2 } from "lucide-react";

interface StatItem {
  id: string;
  label: string;
  value: number;
  icon: React.ElementType;
}

const mockStats: StatItem[] = [
  {
    id: "projects",
    label: "Projects",
    value: 10,
    icon: Folder,
  },
  {
    id: "in-progress",
    label: "In progress",
    value: 5,
    icon: TrendingUp,
  },
  {
    id: "pending",
    label: "Pending",
    value: 3,
    icon: Inbox,
  },
  {
    id: "completed",
    label: "Completed",
    value: 2,
    icon: CheckCircle2,
  },
];

export function KanbanStats() {
  return (
    <section aria-label="Project summary metrics" className="w-full">
      <ul
        className="grid grid-cols-2 gap-3 rounded-xl border border-gray-200/60 bg-white p-3 dark:border-gray-800/60 dark:bg-[#0f0f12] sm:grid-cols-4 sm:divide-x sm:divide-gray-200/60 dark:sm:divide-gray-800/60"
        role="list"
      >
        {mockStats.map((stat) => {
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
                aria-hidden
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-gray-200/60 bg-gray-100 text-gray-500 dark:border-gray-700/60 dark:bg-[#18181b] dark:text-neutral-400"
              >
                <Icon className="h-[18px] w-[18px]" />
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
