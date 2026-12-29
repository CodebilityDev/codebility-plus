import { Skeleton } from "@codevs/ui/skeleton";

import KanbanBoardSkeleton from "@/components/home/kanban/KanbanBoardSkeleton";

export default function KanbanBoardPageSkeleton() {
  return (
    <div aria-busy="true" className="flex h-full min-h-0 flex-1 flex-col">
      <div className="shrink-0 px-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <Skeleton className="h-8 w-56" />
          <div className="flex items-center gap-2">
            <Skeleton className="h-7 w-20 rounded-full" />
            <Skeleton className="h-8 w-24 rounded-lg" />
          </div>
        </div>
        <Skeleton className="mb-3 h-[46px] w-full rounded-2xl" />
      </div>
      <div className="flex min-h-0 flex-1 px-4 pb-4">
        <KanbanBoardSkeleton />
      </div>
    </div>
  );
}
