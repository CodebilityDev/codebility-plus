import type { LucideIcon } from "lucide-react";
import { CheckCircle2, Columns3, ListChecks, Ticket } from "lucide-react";

interface MetricItem {
  id: string;
  label: string;
  value: number;
  icon: LucideIcon;
}

const SUMMARY_METRICS: MetricItem[] = [
  { id: "sprints", label: "Sprints", value: 2, icon: Columns3 },
  { id: "ready", label: "Ready", value: 2, icon: CheckCircle2 },
  { id: "cards", label: "Cards", value: 11, icon: ListChecks },
  { id: "points", label: "Points", value: 47, icon: Ticket },
];

export function SprintsSummaryStrip() {
  return (
    <section
      aria-label="Sprint summary metrics"
      className="grid grid-cols-2 divide-y divide-[color:var(--cb-border-section-divider)] rounded-[var(--cb-radius-16)] border border-[color:var(--cb-border)] bg-[color:var(--cb-surface-solid)] sm:grid-cols-4 sm:divide-x sm:divide-y-0"
    >
      {SUMMARY_METRICS.map(({ id, label, value, icon: Icon }) => (
        <div
          key={id}
          className="flex items-center justify-between gap-[var(--cb-space-16)] px-[var(--cb-space-24)] py-[var(--cb-space-20)]"
        >
          <div className="flex flex-col gap-[var(--cb-space-4)]">
            <span className="text-[24px] font-bold leading-none text-[color:var(--cb-text)]">
              {value}
            </span>
            <span className="text-[12px] font-medium text-[color:var(--cb-text-muted)]">
              {label}
            </span>
          </div>

          <span className="inline-flex h-[var(--cb-size-36)] w-[var(--cb-size-36)] shrink-0 items-center justify-center rounded-[var(--cb-radius-12)] border border-[color:var(--cb-border)] bg-[color:var(--cb-surface-glass)] text-[color:var(--cb-text-secondary)]">
            <Icon
              aria-hidden
              className="h-[var(--cb-size-16)] w-[var(--cb-size-16)]"
            />
          </span>
        </div>
      ))}
    </section>
  );
}