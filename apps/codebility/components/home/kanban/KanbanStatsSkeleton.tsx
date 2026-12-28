import { Card } from "@codevs/ui/card";
import { Skeleton } from "@codevs/ui/skeleton";

const STAT_SLOTS = [0, 1, 2, 3];

export default function KanbanStatsSkeleton() {
  return (
    <Card
      aria-hidden="true"
      className="rounded-2xl border-gray-200/60 bg-white p-3 shadow-none dark:border-gray-800/60 dark:bg-[#0f0f12]"
    >
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-0 lg:divide-x lg:divide-gray-200/60 dark:lg:divide-gray-800/60">
        {STAT_SLOTS.map((slot) => (
          <div
            key={slot}
            className="flex items-center justify-between gap-3 px-2 sm:px-4"
          >
            <div className="min-w-0">
              <Skeleton className="h-6 w-8" />
              <Skeleton className="mt-1 h-3 w-16" />
            </div>
            <Skeleton className="h-9 w-9 shrink-0 rounded-lg" />
          </div>
        ))}
      </div>
    </Card>
  );
}
