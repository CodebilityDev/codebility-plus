import { Skeleton } from "@codevs/ui/skeleton";

const COLUMN_CARDS = [3, 2, 4, 1];

export default function KanbanBoardSkeleton() {
  return (
    <div
      aria-busy="true"
      aria-label="Loading board"
      className="flex h-full min-h-0 w-full items-stretch gap-[var(--cb-board-column-gap)] overflow-hidden"
    >
      {COLUMN_CARDS.map((cards, columnIndex) => (
        <div
          key={columnIndex}
          className="flex h-full w-full shrink-0 flex-col overflow-hidden rounded-[var(--cb-board-column-radius)] border border-black/[0.06] bg-[#f4f2fb] px-[13px] pb-[23px] pt-[13px] dark:border-[color:var(--cb-section-divider)] dark:bg-[color:var(--cb-panel)] lg:w-[var(--cb-board-column-width)]"
        >
          <div className="flex h-10 shrink-0 items-center justify-between gap-[10px] px-[6px] pb-3 pt-0.5">
            <div className="flex items-center gap-2">
              <Skeleton className="h-2 w-2 rounded-full" />
              <Skeleton className="h-4 w-20" />
              <Skeleton className="h-[17px] w-6 rounded-full" />
            </div>
            <div className="flex items-center gap-0.5">
              <Skeleton className="h-[26px] w-[26px] rounded-md" />
              <Skeleton className="h-[26px] w-[26px] rounded-md" />
              <Skeleton className="h-[26px] w-[26px] rounded-md" />
            </div>
          </div>
          <div className="flex min-h-0 flex-1 flex-col gap-[10px] overflow-hidden">
            {Array.from({ length: cards }, (_, cardIndex) => (
              <div
                key={cardIndex}
                className="rounded-[var(--cb-board-card-radius)] border border-[color:var(--cb-board-card-border)] bg-[image:var(--cb-board-card-gradient)] px-[17px] py-[15px] opacity-45"
              >
                <div className="flex items-center justify-between">
                  <Skeleton className="h-[10px] w-12 bg-white/25" />
                  <Skeleton className="h-2 w-2 rounded-full bg-white/25" />
                </div>
                <div className="pb-[10px] pt-2">
                  <Skeleton className="h-[18px] w-4/5 bg-white/30" />
                </div>
                <div className="flex h-[22px] items-center justify-between">
                  <Skeleton className="h-[18px] w-7 rounded-[6px] bg-white/25" />
                  <Skeleton className="h-[22px] w-[22px] rounded-full bg-white/30" />
                </div>
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
