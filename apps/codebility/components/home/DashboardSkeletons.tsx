import { Card } from "@codevs/ui/card";
import { Skeleton } from "@codevs/ui/skeleton";

export function WelcomeHeaderSkeleton() {
  return (
    <div>
      <Skeleton className="mb-2 h-8 w-64" />
      <Skeleton className="mt-2 h-4 w-full max-w-2xl" />
    </div>
  );
}

export function ProjectsGridSkeleton() {
  return (
    <ul
      className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3"
      aria-hidden="true"
    >
      {Array.from({ length: 3 }, (_, index) => (
        <li key={index}>
          <Card className="h-full overflow-hidden rounded-2xl border-gray-200/60 bg-white shadow-sm dark:border-gray-800/60 dark:bg-[#0f0f12]">
            <Skeleton className="h-32 w-full rounded-none" />
            <div className="space-y-3 p-4">
              <div className="flex items-center justify-between">
                <Skeleton className="h-3 w-20" />
                <Skeleton className="h-3 w-24" />
              </div>
              <Skeleton className="h-1.5 w-full rounded-full" />
              <Skeleton className="h-3 w-40" />
            </div>
          </Card>
        </li>
      ))}
    </ul>
  );
}

export function TaskRowsSkeleton() {
  return (
    <div className="flex flex-col space-y-2" aria-hidden="true">
      {Array.from({ length: 4 }, (_, index) => (
        <div
          key={index}
          className="flex items-start gap-3 border-b border-gray-100 pb-3 last:border-b-0 last:pb-0 dark:border-gray-800/60"
        >
          <div className="min-w-0 flex-1 space-y-2">
            <Skeleton className="h-4 w-3/4" />
            <div className="flex items-center gap-2">
              <Skeleton className="h-4 w-20 rounded-full" />
              <Skeleton className="h-3 w-16" />
            </div>
          </div>
          <Skeleton className="h-5 w-16 shrink-0 rounded-full" />
        </div>
      ))}
    </div>
  );
}

export function ActivityRowsSkeleton() {
  return (
    <div className="space-y-3" aria-hidden="true">
      {Array.from({ length: 4 }, (_, index) => (
        <div
          key={index}
          className="flex items-start gap-3 border-b border-gray-100 pb-3 last:border-b-0 last:pb-0 dark:border-gray-800/60"
        >
          <Skeleton className="h-8 w-8 shrink-0 rounded-full" />
          <div className="min-w-0 flex-1 space-y-2">
            <Skeleton className="h-3.5 w-full" />
            <Skeleton className="h-3 w-32" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function AnnouncementBlocksSkeleton() {
  return (
    <div className="space-y-2" aria-hidden="true">
      {Array.from({ length: 2 }, (_, index) => (
        <div
          key={index}
          className="space-y-2 rounded-xl border border-purple-500/20 bg-purple-500/5 p-3"
        >
          <Skeleton className="h-4 w-2/3" />
          <Skeleton className="h-3 w-full" />
          <Skeleton className="h-2.5 w-24" />
        </div>
      ))}
    </div>
  );
}
