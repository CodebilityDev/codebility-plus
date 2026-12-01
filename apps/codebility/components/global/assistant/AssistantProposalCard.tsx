"use client";

import { cn } from "@codevs/ui";
import { ShieldQuestion } from "lucide-react";

import type { AssistantVariant } from "@/components/global/assistant/assistant-copy";
import { assistantTheme } from "@/components/global/assistant/assistant-theme";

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
  onApprove: () => void;
  onDecline: () => void;
}

function formatValue(value: unknown): string {
  if (value === null || value === undefined) return "None";
  if (typeof value === "string") return value;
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

export function AssistantProposalCard({
  variant,
  proposal,
  onApprove,
  onDecline,
}: AssistantProposalCardProps) {
  const theme = assistantTheme[variant];
  const expiresAt = formatExpiry(proposal.expiresAt);

  return (
    <div
      className={cn(
        "w-full max-w-[92%] rounded-2xl border px-3 py-2",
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

      {proposal.diff.length > 0 ? (
        <div className="mt-2 overflow-x-auto">
          <table className="w-full border-collapse text-left text-[11px]">
            <thead>
              <tr className={theme.muted}>
                <th className="pb-1 pr-2 font-medium">Item</th>
                <th className="pb-1 pr-2 font-medium">Field</th>
                <th className="pb-1 pr-2 font-medium">Current</th>
                <th className="pb-1 font-medium">New</th>
              </tr>
            </thead>
            <tbody>
              {proposal.diff.map((entry, index) => (
                <tr
                  key={entry.entity + "-" + entry.field + "-" + index}
                  className={cn("border-t", theme.header)}
                >
                  <td className="py-1 pr-2 align-top">{entry.entity}</td>
                  <td className="py-1 pr-2 align-top">{entry.field}</td>
                  <td
                    className={cn("py-1 pr-2 align-top", theme.muted)}
                  >
                    {formatValue(entry.from)}
                  </td>
                  <td className="py-1 align-top">{formatValue(entry.to)}</td>
                </tr>
              ))}
            </tbody>
          </table>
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

      <div className="mt-2 flex gap-2">
        <button
          type="button"
          onClick={onApprove}
          className={cn(
            "h-7 rounded-full px-3 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2",
            theme.approve,
          )}
        >
          Approve
        </button>
        <button
          type="button"
          onClick={onDecline}
          className={cn(
            "h-7 rounded-full px-3 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2",
            theme.deny,
          )}
        >
          Decline
        </button>
      </div>
    </div>
  );
}
