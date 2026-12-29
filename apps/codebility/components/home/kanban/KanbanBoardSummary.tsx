"use client";

import type { LucideIcon } from "lucide-react";
import { CheckCircle2, ListTodo, Ticket, TrendingUp } from "lucide-react";

import { cn } from "@codevs/ui";

import { isCompletedColumnName } from "@/components/home/kanban/kanban-column-meta";
import { useKanbanStore } from "@/providers/home/kanban/KanbanStoreProvider";

interface BoardMetric {
  id: string;
  label: string;
  value: string | number;
  icon: LucideIcon;
}

export default function KanbanBoardSummary() {
  const columnsById = useKanbanStore((state) => state.columnsById);
  const columnOrder = useKanbanStore((state) => state.columnOrder);
  const taskIdsByColumn = useKanbanStore((state) => state.taskIdsByColumn);
  const tasksById = useKanbanStore((state) => state.tasksById);

  let committed = 0;
  let accepted = 0;

  for (const columnId of columnOrder) {
    const column = columnsById[columnId];
    if (!column) continue;

    const isDone = isCompletedColumnName(column.name);

    for (const taskId of taskIdsByColumn[columnId] ?? []) {
      const task = tasksById[taskId];
      if (!task) continue;

      const points = task.points ?? 0;
      committed += points;
      if (isDone) accepted += points;
    }
  }

  const remaining = Math.max(0, committed - accepted);
  const burned = committed > 0 ? Math.round((accepted / committed) * 100) : 0;
  const metrics: BoardMetric[] = [
    { id: "committed", label: "Committed", value: committed, icon: Ticket },
    { id: "accepted", label: "Accepted", value: accepted, icon: CheckCircle2 },
    { id: "remaining", label: "Remaining", value: remaining, icon: ListTodo },
    { id: "burned", label: "Burned", value: `${burned}%`, icon: TrendingUp },
  ];

  return (
    <section
      aria-label="Board summary"
      className="relative overflow-hidden rounded-2xl border border-white/10 bg-[#111014] text-white shadow-[0_16px_40px_-30px_rgba(124,58,237,0.9)]"
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-0 left-0 w-3/5 bg-[radial-gradient(ellipse_at_left,rgba(124,58,237,0.16),transparent_72%)]"
      />
      <dl className="relative grid grid-cols-2 lg:grid-cols-4">
        {metrics.map((metric, index) => {
          const Icon = metric.icon;

          return (
            <div
              key={metric.id}
              className={cn(
                "flex items-center justify-between gap-3 px-4 py-3.5",
                index === 1 && "border-l border-white/[0.07]",
                index === 2 && "border-t border-white/[0.07] lg:border-l lg:border-t-0",
                index === 3 && "border-l border-t border-white/[0.07] lg:border-t-0",
              )}
            >
              <div className="min-w-0">
                <dt className="text-[11px] font-medium text-white/55">
                  {metric.label}
                </dt>
                <dd className="mt-1 text-[22px] font-semibold leading-none tracking-tight tabular-nums">
                  {metric.value}
                </dd>
              </div>
              <span
                aria-hidden="true"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-white/[0.04] text-white/55"
              >
                <Icon className="h-4 w-4" />
              </span>
            </div>
          );
        })}
      </dl>
    </section>
  );
}
