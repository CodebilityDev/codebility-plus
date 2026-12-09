import type { ReactNode } from "react";

import { cn } from "@codevs/ui";

import { IconTile } from "@/components/global/design-system/IconTile";

export interface MetricCardProps {
  icon: ReactNode;
  value: string;
  label: string;
  description: string;
  className?: string;
}

function MetricCard({
  icon,
  value,
  label,
  description,
  className,
}: MetricCardProps) {
  return (
    <div
      className={cn(
        "flex h-auto flex-col rounded-[20px] border border-[color:var(--cb-border)] bg-[color:var(--cb-panel)] p-4 sm:p-[var(--cb-space-24)]",
        className,
      )}
    >
      <div className="flex items-center gap-2.5 sm:gap-[var(--cb-space-12)]">
        <IconTile
          variant="glass"
          className="h-9 w-9 shrink-0 [&>svg]:h-4  [&>svg]:w-4 sm:h-[var(--cb-size-44)] sm:w-[var(--cb-size-44)] sm:[&>svg]:h-[var(--cb-size-16)] sm:[&>svg]:w-[var(--cb-size-16)]"
        >
          {icon}
        </IconTile>
        <p className="cb-metric-text whitespace-nowrap text-[22px] font-bold leading-none tracking-[-0.03em] sm:text-[48px] sm:leading-[48px]">
          {value}
        </p>
      </div>
      <p className="mt-[var(--cb-space-28)] text-sm font-semibold leading-6 text-[color:var(--cb-text)] sm-mt-[var(--cb-space-20)] sm:text-lg sm:leading-6">
        {label}
      </p>
      <p className="mt-[var(--cb-space-8)] text-xs leading-5 tracking-[-0.01em] text-[color:var(--cb-text-muted)] sm:mt-[var(--cb-space-8)] sm:text-sm sm:leading-5">
        {description}
      </p>
    </div>
  );
}

export { MetricCard };
