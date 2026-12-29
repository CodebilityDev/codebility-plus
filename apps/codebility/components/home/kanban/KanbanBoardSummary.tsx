"use client";

import { Flame, ListChecks, Sparkles } from "lucide-react";

import { isCompletedColumnName } from "@/components/home/kanban/kanban-column-meta";
import { useKanbanStore } from "@/providers/home/kanban/KanbanStoreProvider";

export default function KanbanBoardSummary() {
  const columnsById = useKanbanStore((state) => state.columnsById);
  const columnOrder = useKanbanStore((state) => state.columnOrder);
  const taskIdsByColumn = useKanbanStore((state) => state.taskIdsByColumn);
  const tasksById = useKanbanStore((state) => state.tasksById);

  let totalCards = 0;
  let totalPoints = 0;
  let doneCards = 0;
  let donePoints = 0;

  for (const columnId of columnOrder) {
    const column = columnsById[columnId];
    if (!column) continue;

    const isDone = isCompletedColumnName(column.name);

    for (const taskId of taskIdsByColumn[columnId] ?? []) {
      const task = tasksById[taskId];
      if (!task) continue;

      const points = task.points ?? 0;

      totalCards += 1;
      totalPoints += points;

      if (isDone) {
        doneCards += 1;
        donePoints += points;
      }
    }
  }

  const burned =
    totalPoints > 0
      ? Math.round((donePoints / totalPoints) * 100)
      : totalCards > 0
        ? Math.round((doneCards / totalCards) * 100)
        : 0;

  return (
    <section
      aria-label="Board summary"
      className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-2xl border border-white/10 bg-gradient-to-r from-[#241b4e] via-[#171430] to-[#101019] px-3.5 py-2.5 text-white shadow-[0_12px_30px_-20px_rgba(76,49,190,0.75)] backdrop-blur-xl sm:gap-x-6"
    >
      <div className="flex items-center gap-2">
        <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-violet-500/25 text-violet-200">
          <Flame aria-hidden="true" className="h-3.5 w-3.5" />
        </span>
        <span className="text-[11px] font-medium uppercase tracking-[0.14em] text-white/60">
          Burned
        </span>
        <span className="text-base font-semibold tabular-nums">
          {burned}%
        </span>
      </div>
      <div
        role="progressbar"
        aria-label="Burned percentage"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={burned}
        className="h-1.5 min-w-[6rem] flex-1 overflow-hidden rounded-full bg-white/10 sm:max-w-[10rem]"
      >
        <div
          className="h-full rounded-full bg-gradient-to-r from-violet-400 to-fuchsia-400 transition-[width] duration-500 motion-reduce:transition-none"
          style={{ width: `${burned}%` }}
        />
      </div>
      <div className="flex items-center gap-x-4 gap-y-1 text-[11px] text-white/65 sm:gap-x-5">
        <span className="flex items-center gap-1.5">
          <ListChecks aria-hidden="true" className="h-3.5 w-3.5 text-white/45" />
          <span className="font-semibold tabular-nums text-white">{totalCards}</span>
          cards
        </span>
        <span className="flex items-center gap-1.5">
          <Sparkles aria-hidden="true" className="h-3.5 w-3.5 text-white/45" />
          <span className="font-semibold tabular-nums text-white">{totalPoints}</span>
          pts
        </span>
      </div>
    </section>
  );
}
