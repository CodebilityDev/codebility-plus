import { Skeleton } from "@codevs/ui/skeleton";

import KanbanListSkeleton from "@/components/home/kanban/KanbanListSkeleton";
import KanbanStatsSkeleton from "@/components/home/kanban/KanbanStatsSkeleton";

export default function KanbanSprintsPageSkeleton() {
  return (
    <div aria-busy="true" className="flex flex-col gap-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <Skeleton className="h-7 w-56" />
          <Skeleton className="mt-2 h-4 w-80 max-w-full" />
        </div>
        <Skeleton className="h-10 w-28 rounded-xl" />
      </div>
      <KanbanStatsSkeleton />
      <KanbanListSkeleton />
    </div>
  );
}
