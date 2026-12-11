import { Loader2 } from "lucide-react";

export function PortfolioGridLoading() {
  return (
    <div
      role="status"
      aria-label="Loading projects"
      className="flex min-h-[300px] flex-col items-center justify-center gap-[var(--cb-space-8)]"
    >
      <Loader2
        aria-hidden
        className="h-[var(--cb-size-24)] w-[var(--cb-size-24)] animate-spin text-[color:var(--cb-text-muted)]"
      />
      <span className="text-sm text-[color:var(--cb-text-muted)]">
        Loading projects...
      </span>
    </div>
  );
}
