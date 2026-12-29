import { Card } from "@codevs/ui/card";

export function CalendarSection() {
  return (
    <section
      aria-labelledby="calendar-heading"
      className="flex flex-1 flex-col"
    >
      <h2
        id="calendar-heading"
        className="mb-3 text-base font-semibold text-gray-900 dark:text-white"
      >
        Calendar
      </h2>

      <Card className="flex min-h-[140px] flex-1 items-center justify-center rounded-2xl border-gray-200/60 bg-white p-4 shadow-none dark:border-gray-800/60 dark:bg-[#0f0f12]">
        <p className="text-sm text-gray-500 dark:text-gray-400">
          Coming soon
        </p>
      </Card>
    </section>
  );
}
