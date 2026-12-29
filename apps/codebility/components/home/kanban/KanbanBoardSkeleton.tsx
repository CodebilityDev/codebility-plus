import { Card } from "@codevs/ui/card";
import { Skeleton } from "@codevs/ui/skeleton";

const COLUMN_CARDS = [3, 2, 4, 1];

export default function KanbanBoardSkeleton() {
  return (
    <div
      aria-busy="true"
      aria-label="Loading board"
      className="flex h-full min-h-0 w-full items-stretch gap-4 overflow-hidden"
    >
      {COLUMN_CARDS.map((cards, columnIndex) => (
        <Card
          key={columnIndex}
          className="flex h-full w-72 shrink-0 flex-col overflow-hidden rounded-2xl border border-black/[0.06] bg-[#f0eef8] shadow-none dark:border-white/[0.07] dark:bg-[#121019]"
        >
          <div className="flex shrink-0 items-center justify-between gap-2 px-3 py-2.5">
            <div className="flex items-center gap-2">
              <Skeleton className="h-2 w-2 rounded-full" />
              <Skeleton className="h-3.5 w-24" />
              <Skeleton className="h-4 w-5 rounded-full" />
            </div>
            <div className="flex items-center gap-1">
              <Skeleton className="h-6 w-6 rounded-md" />
              <Skeleton className="h-6 w-6 rounded-md" />
              <Skeleton className="h-6 w-6 rounded-md" />
            </div>
          </div>
          <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-hidden p-2 pt-0">
            {Array.from({ length: cards }, (_, cardIndex) => (
              <div
                key={cardIndex}
                className="rounded-xl border border-white/10 bg-gradient-to-br from-[#4d37c4]/45 via-[#3b2aa0]/40 to-[#281b70]/40 p-2.5"
              >
                <div className="flex items-center justify-between">
                  <Skeleton className="h-2.5 w-10 bg-white/25" />
                  <Skeleton className="h-2 w-2 rounded-full bg-white/25" />
                </div>
                <Skeleton className="mt-2 h-3.5 w-4/5 bg-white/30" />
                <div className="mt-2 flex items-center justify-between">
                  <Skeleton className="h-4 w-7 rounded bg-white/25" />
                  <Skeleton className="h-5 w-5 rounded-full bg-white/30" />
                </div>
              </div>
            ))}
          </div>
        </Card>
      ))}
    </div>
  );
}
