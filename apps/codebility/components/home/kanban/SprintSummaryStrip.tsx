import type { LucideIcon } from "lucide-react";
import { CheckCircle2, Columns3, ListChecks, Ticket } from "lucide-react";

import { Card } from "@codevs/ui/card";

import type { SprintSummary } from "@/types/home/kanban/kanban";

interface SummaryItem {
  id: keyof SprintSummary;
  label: string;
  icon: LucideIcon;
}

const SUMMARY_ITEMS: SummaryItem[] = [
  { id: "sprints", label: "Sprints", icon: Columns3 },
  { id: "ready", label: "Ready", icon: CheckCircle2 },
  { id: "cards", label: "Cards", icon: ListChecks },
  { id: "points", label: "Points", icon: Ticket },
];

export function SprintSummaryStrip({ summary }: { summary: SprintSummary }) {
  return (
    <section aria-label="Sprint summary metrics" className="w-full">
      <Card className="rounded-2xl border-gray-200/60 bg-white p-3 shadow-none dark:border-gray-800/60 dark:bg-[#0f0f12]">
        <ul
          className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-0 lg:divide-x lg:divide-gray-200/60 dark:lg:divide-gray-800/60"
          role="list"
        >
          {SUMMARY_ITEMS.map(({ id, label, icon: Icon }) => (
            <li
              key={id}
              className="flex items-center justify-between gap-3 px-2 sm:px-4"
            >
              <div className="min-w-0">
                <p className="text-lg font-bold text-gray-900 dark:text-white">
                  {summary[id]}
                </p>
                <p className="text-[11px] text-gray-600 dark:text-neutral-400">
                  {label}
                </p>
              </div>

              <div
                aria-hidden="true"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-gray-200/60 bg-gray-100 text-gray-500 dark:border-gray-700/60 dark:bg-[#18181b] dark:text-neutral-400"
              >
                <Icon className="h-[18px] w-[18px]" />
              </div>
            </li>
          ))}
        </ul>
      </Card>
    </section>
  );
}
