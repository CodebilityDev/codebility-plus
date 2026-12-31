"use client";

import { Fragment } from "react";
import type { LucideIcon } from "lucide-react";
import { CheckCircle2, ListTodo, Ticket, TrendingUp } from "lucide-react";

import { cn } from "@codevs/ui";

import { isCompletedColumnName } from "@/components/home/kanban/kanban-column-meta";
import { useKanbanStore } from "@/providers/home/kanban/KanbanStoreProvider";

interface BoardMetric {
  id: string;
  value: string | number;
  caption: string;
  icon: LucideIcon;
}

export default function KanbanBoardSummary({
  compact = false,
}: {
  compact?: boolean;
}) {
  const columnsById = useKanbanStore((state) => state.columnsById);
  const columnOrder = useKanbanStore((state) => state.columnOrder);
  const taskTotalsByColumn = useKanbanStore(
    (state) => state.taskTotalsByColumn,
  );

  let committed = 0;
  let accepted = 0;

  for (const columnId of columnOrder) {
    const column = columnsById[columnId];
    if (!column) continue;

    const isDone = isCompletedColumnName(column.name);
    const points = taskTotalsByColumn[columnId]?.points ?? 0;

    committed += points;
    if (isDone) accepted += points;
  }

  const remaining = Math.max(0, committed - accepted);
  const burned = committed > 0 ? Math.round((accepted / committed) * 100) : 0;
  const metrics: BoardMetric[] = [
    { id: "committed", value: committed, caption: "Committed", icon: Ticket },
    { id: "accepted", value: accepted, caption: "Accepted", icon: CheckCircle2 },
    { id: "remaining", value: remaining, caption: "Remaining", icon: ListTodo },
    { id: "burned", value: `${burned}%`, caption: "Burned", icon: TrendingUp },
  ];

  return (
    <section
      aria-label="Board summary"
      className={cn(
        "w-full rounded-[var(--cb-board-stats-radius)] border border-black/[0.08] bg-[linear-gradient(135deg,rgba(0,0,0,0.04)_0%,rgba(0,0,0,0.01)_100%)] shadow-none dark:border-[color:var(--cb-border)] dark:bg-[image:var(--cb-board-stats-gradient)]",
        compact ? "px-3 py-2.5" : "p-4 sm:p-[21px_27px]",
      )}
    >
      {compact ? (
        <div className="grid grid-cols-4">
          {metrics.map((metric, index) => (
            <div
              key={metric.id}
              className={cn(
                "flex min-w-0 flex-col items-start gap-0.5",
                index > 0 &&
                  "border-l border-black/[0.08] pl-2 dark:border-[color:var(--cb-border)]",
              )}
            >
              <span className="text-[17px] font-semibold leading-5 tabular-nums text-gray-900 dark:text-[color:var(--cb-white)]">
                {metric.value}
              </span>
              <span className="text-[11px] font-normal leading-4 text-gray-500 dark:text-[color:var(--cb-w60)]">
                {metric.caption}
              </span>
            </div>
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-x-4 gap-y-5 lg:flex lg:items-center lg:gap-5">
          {metrics.map((metric, index) => {
            const Icon = metric.icon;

            return (
              <Fragment key={metric.id}>
                {index > 0 ? (
                  <span
                    aria-hidden="true"
                    className="hidden h-[50px] w-px shrink-0 bg-[color:var(--cb-glass-hover)] lg:block"
                  />
                ) : null}
                <div className="flex min-w-0 flex-1 items-center justify-between gap-3">
                  <div className="flex flex-col items-start gap-0.5">
                    <span className="text-[24px] font-semibold leading-[30px] tabular-nums text-gray-900 dark:text-[color:var(--cb-white)]">
                      {metric.value}
                    </span>
                    <span className="text-[13px] font-normal leading-[18px] text-gray-500 dark:text-[color:var(--cb-w40)]">
                      {metric.caption}
                    </span>
                  </div>
                  <span
                    aria-hidden="true"
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] border border-black/[0.08] bg-black/[0.04] text-gray-500 dark:border-[color:var(--cb-glass-b)] dark:bg-[color:var(--cb-board-icon-bg)] dark:text-[color:var(--cb-w60)]"
                  >
                    <Icon className="h-[18px] w-[18px]" strokeWidth={1.5} />
                  </span>
                </div>
              </Fragment>
            );
          })}
        </div>
      )}
    </section>
  );
}
