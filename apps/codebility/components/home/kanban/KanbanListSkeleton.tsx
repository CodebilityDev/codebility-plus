import { Card } from "@codevs/ui/card";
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
const COLUMN_WIDTHS = ["w-28", "w-20", "w-20", "w-16"];

export default function KanbanListSkeleton() {
  return (
    <Card className="overflow-hidden rounded-2xl border-gray-200/60 bg-white p-4 shadow-none dark:border-gray-800/60 dark:bg-[#0f0f12] sm:p-6">
      <Table className="min-w-[680px] border-separate border-spacing-y-[var(--cb-space-8)]">
        <TableCaption className="sr-only">Loading sprint list</TableCaption>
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
    </Card>
  );
}
