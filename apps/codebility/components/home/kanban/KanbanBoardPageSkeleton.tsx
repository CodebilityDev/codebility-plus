import { Skeleton } from "@codevs/ui/skeleton";

import KanbanBoardSkeleton from "@/components/home/kanban/KanbanBoardSkeleton";

export default function KanbanBoardPageSkeleton() {
  return (
    <div aria-busy="true" className="flex h-full min-h-0 flex-1 flex-col">
      <div className="shrink-0 px-4 pb-[22px] pt-4 lg:px-10 lg:pt-7">
        <div className="hidden lg:block">
          <Skeleton className="mb-2 h-4 w-48" />
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div className="min-w-0 flex-1">
              <Skeleton className="h-[36px] w-56 sm:h-[44px]" />
              <Skeleton className="mt-2 h-[18px] w-full max-w-md" />
            </div>
            <div className="flex shrink-0 items-center gap-[10px]">
              <Skeleton className="h-[34px] w-[74px] rounded-full" />
              <Skeleton className="h-[42px] w-[120px] rounded-[12px]" />
            </div>
          </div>
          <Skeleton className="mt-5 h-[92px] w-full rounded-[20px]" />
        </div>
        <div className="lg:hidden">
          <div className="flex items-center justify-between">
            <Skeleton className="h-4 w-20" />
            <div className="flex gap-2">
              {[0, 1, 2, 3].map((item) => (
                <Skeleton key={item} className="h-8 w-8 rounded-full" />
              ))}
            </div>
          </div>
          <div className="flex gap-2 pt-3">
            {[0, 1, 2, 3].map((item) => (
              <Skeleton key={item} className="h-9 w-24 rounded-full" />
            ))}
          </div>
        </div>
      </div>
      <div className="flex min-h-0 flex-1 px-4 pb-4 lg:px-10">
        <KanbanBoardSkeleton />
      </div>
    </div>
  );
}
