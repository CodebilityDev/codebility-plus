import { Card } from "@codevs/ui/card";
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
      <Card className="overflow-hidden rounded-2xl border-gray-200/60 bg-white p-4 shadow-none dark:border-gray-800/60 dark:bg-[#0f0f12] sm:p-6">
        <div className="mb-4">
          <Skeleton className="h-10 w-full rounded-lg sm:max-w-xs" />
        </div>
        <KanbanListSkeleton />
      </Card>
    </div>
  );
}
