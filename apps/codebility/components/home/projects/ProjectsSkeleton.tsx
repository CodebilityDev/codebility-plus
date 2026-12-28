import { Card } from "@codevs/ui/card";
import { Skeleton } from "@codevs/ui/skeleton";

const FIELD_SLOTS = [0, 1, 2];
const CARD_SLOTS = [0, 1, 2, 3, 4, 5];

export default function ProjectsSkeleton() {
  return (
    <div aria-busy="true" className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Skeleton className="h-4 w-28" />
        <Skeleton className="h-10 w-28 rounded-lg" />
      </div>

      <Card className="rounded-2xl border-gray-200/60 bg-white p-3 shadow-none dark:border-gray-800/60 dark:bg-[#0f0f12] sm:p-4">
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 md:items-end xl:grid-cols-[minmax(220px,1.25fr)_minmax(190px,1fr)_minmax(190px,1fr)_auto]">
          {FIELD_SLOTS.map((slot) => (
            <div key={slot} className="space-y-1.5">
              <Skeleton className="h-3 w-14" />
              <Skeleton className="h-10 w-full rounded-lg" />
            </div>
          ))}
          <Skeleton className="h-10 w-full rounded-lg xl:w-36" />
        </div>
      </Card>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
        {CARD_SLOTS.map((slot) => (
          <Card
            key={slot}
            className="overflow-hidden rounded-2xl border-gray-200/60 bg-white shadow-none dark:border-gray-800/60 dark:bg-[#0f0f12]"
          >
            <Skeleton className="h-28 w-full rounded-none" />
            <div className="flex flex-col gap-2 p-4">
              <Skeleton className="h-5 w-2/3" />
              <div className="flex flex-wrap gap-1.5">
                <Skeleton className="h-5 w-16 rounded-full" />
                <Skeleton className="h-5 w-14 rounded-full" />
                <Skeleton className="h-5 w-12 rounded-full" />
              </div>
              <div className="flex items-center justify-between gap-2 pt-3">
                <Skeleton className="h-3 w-24" />
                <Skeleton className="h-3 w-16" />
              </div>
            </div>
          </Card>
        ))}
      </div>
    </div>
  );
}
