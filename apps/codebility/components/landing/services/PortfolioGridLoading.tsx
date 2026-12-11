import { Loader2 } from "lucide-react";

export function PortfolioGridLoading() {
  return (
    <div
      role="status"
      aria-label="Loading projects"
      className="flex items-center justify-center gap-[var(--cb-space-6)] text-[11px] leading-4 text-[color:var(--cb-text-muted)] opacity-80"
    >
      <Loader2
        aria-hidden
        className="h-[var(--cb-size-12)] w-[var(--cb-size-12)] animate-spin"
      />
      <span>Loading projects...</span>
    </div>
  );
}
