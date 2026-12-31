import { Skeleton } from "@codevs/ui/skeleton";
import { KANBAN_LIST_PAGE_SIZE } from "@/constants/home/kanban/kanban";
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@codevs/ui/table";

const ROW_SLOTS = Array.from(
  { length: KANBAN_LIST_PAGE_SIZE },
  (_, index) => index,
);
const COLUMN_WIDTHS = ["w-24", "w-16", "w-12", "w-28"];

export default function KanbanProjectListSkeleton() {
  return (
    <div aria-busy="true">
      <div className="grid grid-cols-1 gap-3 md:hidden">
        {ROW_SLOTS.map((row) => (
          <div
            key={row}
            className="rounded-2xl border border-gray-200/60 bg-white p-4 dark:border-gray-800/60 dark:bg-[#0f0f12]"
          >
            <div className="flex items-center justify-between gap-3">
              <Skeleton className="h-4 w-40" />
              <Skeleton className="h-6 w-16 rounded-full" />
            </div>
            <div className="mt-3 space-y-2">
              <Skeleton className="h-5 w-28" />
              <Skeleton className="h-4 w-36" />
            </div>
          </div>
        ))}
      </div>
      <div className="flex justify-center pt-4 md:hidden">
        <Skeleton className="h-9 w-24 rounded-lg" />
      </div>
      <div className="hidden md:block">
        <Table className="min-w-[680px] border-separate border-spacing-y-[var(--cb-space-8)]">
          <TableCaption className="sr-only">Loading project list</TableCaption>
          <TableHeader className="[&_tr]:border-0">
            <TableRow className="border-0 hover:bg-transparent">
              {COLUMN_WIDTHS.map((width, index) => (
                <TableHead
                  key={index}
                  scope="col"
                  className="h-auto px-[var(--cb-space-16)] pb-[var(--cb-space-8)]"
                >
                  <Skeleton className={`h-4 ${width}`} />
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {ROW_SLOTS.map((row) => (
              <TableRow key={row} className="border-0 hover:bg-transparent">
                {COLUMN_WIDTHS.map((width, index) => (
                  <TableCell
                    key={index}
                    className="px-[var(--cb-space-16)] py-[var(--cb-space-12)]"
                  >
                    <Skeleton className={`h-[26px] ${width}`} />
                  </TableCell>
                ))}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
