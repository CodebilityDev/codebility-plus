import { Skeleton } from "@codevs/ui/skeleton";
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@codevs/ui/table";

const ROW_SLOTS = [0, 1, 2, 3, 4, 5];
const COLUMN_WIDTHS = ["w-24", "w-16", "w-12", "w-28"];

export default function KanbanProjectListSkeleton() {
  return (
    <div aria-busy="true">
      <div className="grid grid-cols-1 gap-3 md:hidden">
        {ROW_SLOTS.slice(0, 4).map((row) => (
          <div
            key={row}
            className="rounded-2xl border border-gray-200/60 bg-white p-4 dark:border-gray-800/60 dark:bg-[#0f0f12]"
          >
            <div className="flex items-center justify-between gap-3">
              <Skeleton className="h-4 w-40" />
              <Skeleton className="h-6 w-16 rounded-full" />
            </div>
            <div className="mt-4 grid grid-cols-2 gap-3">
              <Skeleton className="h-3 w-16" />
              <Skeleton className="h-3 w-24" />
            </div>
          </div>
        ))}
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
                  <Skeleton className={`h-3 ${width}`} />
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
                    <Skeleton className={`h-4 ${width}`} />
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
