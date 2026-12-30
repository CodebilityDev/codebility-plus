import { cn } from "@codevs/ui";

import { TASK_CARD_COLORS } from "@/constants/home/kanban/card-colors";

const LABEL_WIDTHS = [
  "w-16",
  "w-36",
  "w-12",
  "w-16",
  "w-16",
  "w-24",
  "w-14",
  "w-20",
  "w-36",
  "w-32",
];

function Bar({ className }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={cn("animate-pulse rounded-md bg-[color:var(--cb-glass-hover)]", className)}
    />
  );
}

export function TaskPanelEditorSkeleton() {
  return (
    <div
      aria-hidden="true"
      className="h-[153px] overflow-hidden rounded-[var(--cb-panel-editor-radius)] border border-[color:var(--cb-panel-border-soft)]"
    >
      <div className="flex h-[49px] items-center gap-2 border-b border-[color:var(--cb-panel-border-soft)] px-3">
        <div className="h-7 w-24 animate-pulse rounded-[8px] bg-[color:var(--cb-panel-field-bg)]" />
        <div className="ml-auto flex items-center gap-2">
          <Bar className="h-4 w-4" />
          <Bar className="h-4 w-4" />
          <Bar className="h-4 w-4" />
          <Bar className="h-4 w-4" />
          <Bar className="h-4 w-4" />
        </div>
      </div>
      <div className="space-y-2 px-4 py-3.5">
        <Bar className="h-3 w-[82%]" />
        <Bar className="h-3 w-[64%]" />
        <Bar className="h-3 w-[38%]" />
      </div>
    </div>
  );
}

export function TaskPanelPickerSkeleton() {
  return (
    <div
      aria-hidden="true"
      className="h-[var(--cb-panel-avatar-size)] w-[var(--cb-panel-avatar-size)] shrink-0 animate-pulse rounded-full border border-[color:var(--cb-panel-border-soft)] bg-[color:var(--cb-panel-field-bg)]"
    />
  );
}

export default function TaskPanelSkeleton() {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-label="Loading task details"
      className="flex flex-col gap-[22px]"
    >
      <span className="sr-only">Loading task details...</span>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {LABEL_WIDTHS.map((width, index) => (
          <div key={width + index} className="flex flex-col gap-2">
            <Bar className={cn("h-4", width)} />
            {index >= 8 ? (
              <TaskPanelPickerSkeleton />
            ) : (
              <div className="h-[var(--cb-panel-field-height)] w-full animate-pulse rounded-[var(--cb-panel-radius)] border border-[color:var(--cb-panel-field-border)] bg-[color:var(--cb-panel-field-bg)]" />
            )}
          </div>
        ))}
        <div className="flex items-center gap-2 sm:col-span-2">
          <Bar className="h-4 w-16" />
          {TASK_CARD_COLORS.map((option) => (
            <Bar key={option.id} className="h-7 w-7 rounded-[9px]" />
          ))}
        </div>
      </div>
      <div className="flex flex-col gap-2">
        <Bar className="h-4 w-20" />
        <div className="flex items-start gap-2">
          <div className="h-[var(--cb-panel-field-height)] min-w-0 flex-1 animate-pulse rounded-[var(--cb-panel-radius)] border border-[color:var(--cb-panel-field-border)] bg-[color:var(--cb-panel-field-bg)]" />
          <Bar className="h-[var(--cb-panel-field-height)] w-[104px] shrink-0 rounded-[var(--cb-panel-radius)]" />
        </div>
      </div>
      <div className="flex flex-col gap-2">
        <Bar className="h-4 w-20" />
        <TaskPanelEditorSkeleton />
      </div>
      <div className="flex items-center justify-between gap-2">
        <Bar className="h-4 w-20" />
        <Bar className="h-8 w-[96px] rounded-[var(--cb-panel-radius)]" />
      </div>
    </div>
  );
}
