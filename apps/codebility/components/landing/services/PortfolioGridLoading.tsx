import {Loader2} from "lucide-react";

export function PortfolioGridLoading() {
  return (
    <div
      role="status"
      aria-label="Loading projects"
      className="flex min-h-[300px] flex-col items-center justify-center gap-2"
    >
      <Loader2
        size={24}
        className="animate-spin text-muted-foreground"
      />
      <span className="text-sm text-muted-foreground">
        Loading projects...
      </span>
    </div>
  );
}