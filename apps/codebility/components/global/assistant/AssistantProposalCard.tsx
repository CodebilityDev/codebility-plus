"use client";

import { cn } from "@codevs/ui";
import { ShieldQuestion } from "lucide-react";

import type { AssistantVariant } from "@/components/global/assistant/assistant-copy";
import { assistantTheme } from "@/components/global/assistant/assistant-theme";
import type {
  FastProposalData,
  FastProposalStatus,
} from "@/lib/global/assistant/contracts";

export interface AssistantProposalDiffEntry {
  entity: string;
  field: string;
  from: unknown;
  to: unknown;
}

export interface AssistantProposalBlastRadius {
  taskCount: number;
  projectCount: number;
}

export interface AssistantProposalPreview {
  proposalId: string;
  summary: string;
  diff: AssistantProposalDiffEntry[];
  blastRadius: AssistantProposalBlastRadius;
  warnings: string[];
  expiresAt?: string;
}

export interface AssistantProposalCardProps {
  variant: AssistantVariant;
  proposal: AssistantProposalPreview;
  status?: FastProposalStatus;
  disabled?: boolean;
  onApprove: () => void;
  onDecline: () => void;
}

const PROPOSAL_STATUS_LABELS: Record<FastProposalStatus, string | null> = {
  pending: null,
  executing: "Executing...",
  executed: "Applied.",
  declined: "Declined.",
  failed: "Failed.",
};

const HIDDEN_DIFF_FIELDS = new Set([
  "projectId",
  "sprintId",
  "boardId",
  "columnId",
  "assigneeId",
  "taskId",
  "codevId",
]);

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function formatValue(value: unknown): string {
  if (value === null || value === undefined) return "None";
  if (typeof value === "string") {
    if (UUID_PATTERN.test(value)) return value.slice(0, 8);
    if (value.length > 80) return value.slice(0, 77) + "...";
    return value;
  }
  if (typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }

  try {
    return JSON.stringify(value);
  } catch {
    return "[unserializable]";
  }
}

function formatExpiry(expiresAt: string | undefined): string | null {
  if (!expiresAt) return null;

  const date = new Date(expiresAt);

  if (Number.isNaN(date.getTime())) return null;

  return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

function readDiff(value: unknown): AssistantProposalDiffEntry[] {
  if (!Array.isArray(value)) return [];

  return value.flatMap((entry) => {
    if (typeof entry !== "object" || entry === null || Array.isArray(entry)) {
      return [];
    }

    const record = entry as Record<string, unknown>;

    if (typeof record.entity !== "string" || typeof record.field !== "string") {
      return [];
    }

    return [
      {
        entity: record.entity,
        field: record.field,
        from: record.from ?? null,
        to: record.to ?? null,
      },
    ];
  });
}

function readBlastRadius(value: unknown): AssistantProposalBlastRadius {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return { taskCount: 0, projectCount: 0 };
  }

  const record = value as Record<string, unknown>;

  return {
    taskCount: typeof record.taskCount === "number" ? record.taskCount : 0,
    projectCount:
      typeof record.projectCount === "number" ? record.projectCount : 0,
  };
}

function readWarnings(value: unknown): string[] {
  if (!Array.isArray(value)) return [];

  return value.filter((warning): warning is string => typeof warning === "string");
}

export function readAssistantProposalPreview(
  value: unknown,
): AssistantProposalPreview | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return null;
  }

  const record = value as Record<string, unknown>;

  if (typeof record.proposalId !== "string" || typeof record.summary !== "string") {
    return null;
  }

  if (!record.proposalId.trim() || !record.summary.trim()) return null;

  return {
    proposalId: record.proposalId,
    summary: record.summary,
    diff: readDiff(record.diff),
    blastRadius: readBlastRadius(record.blastRadius),
    warnings: readWarnings(record.warnings),
    expiresAt: typeof record.expiresAt === "string" ? record.expiresAt : undefined,
  };
}

function readStatus(value: unknown): FastProposalStatus {
  return value === "executing" ||
    value === "executed" ||
    value === "declined" ||
    value === "failed"
    ? value
    : "pending";
}

export function readFastProposalData(value: unknown): FastProposalData | null {
  const preview = readAssistantProposalPreview(value);

  if (!preview?.expiresAt) return null;

  return {
    ...preview,
    expiresAt: preview.expiresAt,
    status: readStatus(
      typeof value === "object" && value !== null && !Array.isArray(value)
        ? (value as Record<string, unknown>).status
        : undefined,
    ),
  };
}

export function AssistantProposalCard({
  variant,
  proposal,
  status = "pending",
  disabled = false,
  onApprove,
  onDecline,
}: AssistantProposalCardProps) {
  const theme = assistantTheme[variant];
  const expiresAt = formatExpiry(proposal.expiresAt);
  const visibleDiff = proposal.diff.filter(
    (entry) => !HIDDEN_DIFF_FIELDS.has(entry.field),
  );
  const interactive = status === "pending" && !disabled;
  const statusLabel = PROPOSAL_STATUS_LABELS[status];

  return (
    <div
      className={cn(
        "w-full max-w-[92%] rounded-sm border px-3 py-2",
        theme.tool,
      )}
    >
      <div className="flex items-center gap-2">
        <ShieldQuestion className="h-3.5 w-3.5 shrink-0" aria-hidden />
        <p className={cn("text-xs font-medium", theme.toolTitle)}>
          Approval needed
        </p>
      </div>

      <p className={cn("mt-2 text-sm leading-relaxed", theme.title)}>
        {proposal.summary}
      </p>

      {visibleDiff.length > 0 ? (
        <div className="mt-2 max-h-56 space-y-1.5 overflow-y-auto pr-1">
          {visibleDiff.map((entry, index) => (
            <div
              key={entry.entity + "-" + entry.field + "-" + index}
              className={cn("rounded-sm px-2 py-1.5", theme.pre)}
            >
              <p className={cn("text-[10px] uppercase tracking-wide", theme.muted)}>
                {entry.entity} · {entry.field}
              </p>
              <p className="mt-0.5 break-words text-xs leading-relaxed">
                <span className={cn("line-through", theme.muted)}>
                  {formatValue(entry.from)}
                </span>{" "}
                <span className={cn("mx-0.5", theme.muted)}>→</span>{" "}
                <span>{formatValue(entry.to)}</span>
              </p>
            </div>
          ))}
        </div>
      ) : null}

      <div
        className={cn(
          "mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px]",
          theme.muted,
        )}
      >
        <span>
          {proposal.blastRadius.taskCount} task
          {proposal.blastRadius.taskCount === 1 ? "" : "s"}
        </span>
        <span>
          {proposal.blastRadius.projectCount} project
          {proposal.blastRadius.projectCount === 1 ? "" : "s"}
        </span>
        {expiresAt ? <span>Expires at {expiresAt}</span> : null}
      </div>

      {proposal.warnings.length > 0 ? (
        <ul
          className={cn(
            "mt-2 list-disc space-y-1 pl-4 text-[11px] leading-relaxed",
            theme.muted,
          )}
        >
          {proposal.warnings.map((warning, index) => (
            <li key={warning + "-" + index}>{warning}</li>
          ))}
        </ul>
      ) : null}

      <div className="mt-2 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={onApprove}
          disabled={!interactive}
          className={cn(
            "h-7 rounded-full px-3 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 disabled:cursor-not-allowed disabled:opacity-50",
            theme.approve,
          )}
        >
          Approve
        </button>
        <button
          type="button"
          onClick={onDecline}
          disabled={!interactive}
          className={cn(
            "h-7 rounded-full px-3 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 disabled:cursor-not-allowed disabled:opacity-50",
            theme.deny,
          )}
        >
          Decline
        </button>
      </div>

      {statusLabel ? (
        <p className={cn("mt-2 text-[11px] leading-relaxed", theme.muted)}>
          {statusLabel}
        </p>
      ) : null}
    </div>
  );
}
