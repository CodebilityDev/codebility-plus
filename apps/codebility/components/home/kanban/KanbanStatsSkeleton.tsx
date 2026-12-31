import { Card } from "@codevs/ui/card";
import { Skeleton } from "@codevs/ui/skeleton";

const STAT_SLOTS = [0, 1, 2, 3];

export default function KanbanStatsSkeleton() {
  return (
    <Card
      aria-hidden="true"
      className="rounded-2xl border-gray-200/60 bg-white p-2 shadow-none dark:border-gray-800/60 dark:bg-[#0f0f12] sm:p-3"
    >
      <div className="grid grid-cols-4 gap-1 sm:grid-cols-2 sm:gap-3 lg:grid-cols-4 lg:gap-0 lg:divide-x lg:divide-gray-200/60 dark:lg:divide-gray-800/60">
        {STAT_SLOTS.map((slot) => (
          <div
            key={slot}
            className="flex flex-col items-center gap-1 px-1 sm:flex-row sm:items-center sm:justify-between sm:gap-3 sm:px-4"
          >
            <div className="flex flex-col items-center sm:items-start">
              <Skeleton className="h-5 w-6 sm:h-6 sm:w-8" />
              <Skeleton className="mt-1 h-2.5 w-12 sm:h-3 sm:w-16" />
            </div>
            <Skeleton className="hidden h-9 w-9 shrink-0 rounded-lg sm:block" />
          </div>
        ))}
      </div>
    </Card>
  );
}
