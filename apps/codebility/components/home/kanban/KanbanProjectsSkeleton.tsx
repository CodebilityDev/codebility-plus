import { Card } from "@codevs/ui/card";
import { Skeleton } from "@codevs/ui/skeleton";

import KanbanProjectListSkeleton from "@/components/home/kanban/KanbanProjectListSkeleton";
import KanbanStatsSkeleton from "@/components/home/kanban/KanbanStatsSkeleton";

export default function KanbanProjectsSkeleton() {
  return (
    <div aria-busy="true" className="flex flex-col gap-3 sm:gap-6">
      <KanbanStatsSkeleton />
      <Card className="overflow-hidden rounded-2xl border-gray-200/60 bg-white p-3 shadow-none dark:border-gray-800/60 dark:bg-[#0f0f12] sm:p-6">
        <div className="mb-3 sm:mb-4">
          <Skeleton className="h-9 w-full rounded-lg sm:h-10 sm:max-w-xs" />
        </div>
        <KanbanProjectListSkeleton />
      </Card>
    </div>
  );
}
