"use client";

import { cn } from "@codevs/ui";
import { getToolName, isToolUIPart } from "ai";
import type { ChatStatus, DynamicToolUIPart, ToolUIPart, UIMessage } from "ai";
import { Check, Compass, Loader2, ShieldQuestion, TriangleAlert } from "lucide-react";
import Link from "next/link";

import type { AssistantVariant } from "@/components/global/assistant/assistant-copy";
import type { AssistantNavigationLink } from "@/components/global/assistant/assistant-navigation";
import { assistantTheme } from "@/components/global/assistant/assistant-theme";
import {
  AssistantProposalCard,
  readAssistantProposalPreview,
  readFastProposalData,
} from "@/components/global/assistant/AssistantProposalCard";
import { readNavigationOutput } from "@/components/global/assistant/assistant-navigation";
import { AssistantMarkdown } from "@/components/global/assistant/AssistantMarkdown";

export interface AssistantTranscriptProps {
  variant: AssistantVariant;
  messages: UIMessage[];
  status: ChatStatus;
  onApprovalResponse: (approvalId: string, approved: boolean) => void;
  onFastProposalAction: (
    messageId: string,
    partIndex: number,
    action: "approve" | "decline",
  ) => void;
}

type AssistantToolPart = ToolUIPart | DynamicToolUIPart;

const toolStateLabels: Record<ToolUIPart["state"], string> = {
  "input-streaming": "Preparing",
  "input-available": "Running",
  "approval-requested": "Needs approval",
  "approval-responded": "Approval sent",
  "output-available": "Done",
  "output-error": "Failed",
  "output-denied": "Declined",
};

export function AssistantTranscript({
  variant,
  messages,
  status,
  onApprovalResponse,
  onFastProposalAction,
}: AssistantTranscriptProps) {
  const theme = assistantTheme[variant];

  return (
    <div
      role="log"
      aria-live="polite"
      aria-relevant="additions text"
      className="flex flex-col gap-2"
    >
      {messages.map((message, messageIndex) => (
        <div
          key={message.id || messageIndex}
          className={cn(
            "flex flex-col gap-2",
            message.role === "user" ? "items-end" : "items-start",
          )}
        >
          {message.parts.map((part, index) => {
            const key = message.id + "-" + index;

            if (part.type === "text") {
              if (!part.text) return null;

              return (
                <div
                  key={key}
                  className={cn(
                    "max-w-[85%] break-words rounded-lg px-3 py-2 text-sm leading-relaxed",
                    message.role === "user"
                      ? theme.userBubble
                      : theme.assistantBubble,
                  )}
                >
                  {message.role === "user" ? (
                    <p className="whitespace-pre-wrap">{part.text}</p>
                  ) : (
                    <AssistantMarkdown text={part.text} />
                  )}
                </div>
              );
            }

            if (part.type === "data-fast-proposal") {
              const proposal = readFastProposalData(part.data);

              if (!proposal) return null;

              return (
                <AssistantProposalCard
                  key={key}
                  variant={variant}
                  proposal={proposal}
                  status={proposal.status}
                  disabled={status === "submitted" || status === "streaming"}
                  onApprove={() =>
                    onFastProposalAction(message.id, index, "approve")
                  }
                  onDecline={() =>
                    onFastProposalAction(message.id, index, "decline")
                  }
                />
              );
            }

            if (isToolUIPart(part)) {
              if (
                getToolName(part) === "openPage" &&
                part.state === "output-available"
              ) {
                const navigation = readNavigationOutput(part.output);

                if (navigation) {
                  return (
                    <AssistantNavigationCard
                      key={key}
                      variant={variant}
                      navigation={navigation}
                    />
                  );
                }
              }

              if (part.state === "approval-requested") {
                return (
                  <AssistantToolCard
                    key={key}
                    variant={variant}
                    part={part}
                    active={messageIndex === messages.length - 1}
                    onApprovalResponse={onApprovalResponse}
                  />
                );
              }

              if (part.state === "output-error") {
                return (
                  <p
                    key={key}
                    className={cn(
                      "max-w-[85%] rounded-sm border border-[#fbbf24]/40 bg-[#221a08] px-3 py-2 text-[11px] leading-relaxed text-[#fde68a]",
                    )}
                  >
                    That step could not finish. Try asking again.
                  </p>
                );
              }

              return null;
            }

            return null;
          })}
        </div>
      ))}
      {status === "submitted" || isWaitingForText(messages, status) ? (
        <AssistantTyping variant={variant} />
      ) : null}
    </div>
  );
}

function isWaitingForText(messages: UIMessage[], status: ChatStatus): boolean {
  if (status !== "streaming") return false;
  const last = messages[messages.length - 1];
  if (last?.role !== "assistant") return false;

  return !last.parts.some((part) => part.type === "text" && part.text.length > 0);
}

function AssistantToolCard({
  variant,
  part,
  active,
  onApprovalResponse,
}: {
  variant: AssistantVariant;
  part: AssistantToolPart;
  active: boolean;
  onApprovalResponse: (approvalId: string, approved: boolean) => void;
}) {
  const theme = assistantTheme[variant];
  const toolName = getToolName(part);
  const label = toolName.replace(/[_-]+/g, " ");
  const approval = part.state === "approval-requested" ? part.approval : null;

  if (approval && toolName === "executeProposal") {
    const proposal = readAssistantProposalPreview(
      approval.inputSchemaInput ?? part.input,
    );

    if (proposal) {
      if (!active) {
        return (
          <p
            className={cn(
              "w-full max-w-[92%] rounded-sm border px-3 py-2 text-[11px] leading-relaxed",
              theme.tool,
              theme.muted,
            )}
          >
            This approval is no longer active. Ask the assistant to preview the
            change again.
          </p>
        );
      }

      return (
        <AssistantProposalCard
          variant={variant}
          proposal={proposal}
          onApprove={() => onApprovalResponse(approval.id, true)}
          onDecline={() => onApprovalResponse(approval.id, false)}
        />
      );
    }
  }

  return (
    <div
      className={cn(
        "w-full max-w-[92%] rounded-sm border px-3 py-2",
        theme.tool,
      )}
    >
      <div className="flex items-center gap-2">
        {part.state === "output-error" ? (
          <TriangleAlert className="h-3.5 w-3.5 shrink-0 text-amber-500" aria-hidden />
        ) : part.state === "output-available" ? (
          <Check className="h-3.5 w-3.5 shrink-0 text-emerald-500" aria-hidden />
        ) : approval ? (
          <ShieldQuestion className="h-3.5 w-3.5 shrink-0" aria-hidden />
        ) : (
          <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" aria-hidden />
        )}
        <p
          className={cn(
            "truncate text-xs font-medium capitalize",
            theme.toolTitle,
          )}
        >
          {label}
        </p>
        <p className={cn("ml-auto shrink-0 text-[11px]", theme.muted)}>
          {toolStateLabels[part.state]}
        </p>
      </div>

      {approval ? (
        <div className="mt-2 space-y-2">
          {!active ? (
            <p className={cn("text-[11px] leading-relaxed", theme.muted)}>
              This approval is no longer active. Ask the assistant to preview the
              change again.
            </p>
          ) : null}
          <pre
            className={cn(
              "max-h-28 overflow-auto rounded-sm p-2 text-[11px] leading-relaxed",
              theme.pre,
            )}
          >
            {JSON.stringify(approval.inputSchemaInput ?? part.input, null, 2)}
          </pre>
          {approval.requestReason ? (
            <p className={cn("text-[11px] leading-relaxed", theme.muted)}>
              {approval.requestReason}
            </p>
          ) : null}
          <div className="flex gap-2">
            <button
              type="button"
              disabled={!active}
              onClick={() => onApprovalResponse(approval.id, true)}
              className={cn(
                "h-7 rounded-full px-3 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 disabled:cursor-not-allowed disabled:opacity-50",
                theme.approve,
              )}
            >
              Approve
            </button>
            <button
              type="button"
              disabled={!active}
              onClick={() => onApprovalResponse(approval.id, false)}
              className={cn(
                "h-7 rounded-full px-3 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 disabled:cursor-not-allowed disabled:opacity-50",
                theme.deny,
              )}
            >
              Decline
            </button>
          </div>
        </div>
      ) : null}

      {part.state === "output-error" ? (
        <p className={cn("mt-1 text-[11px] leading-relaxed", theme.muted)}>
          {part.errorText}
        </p>
      ) : null}

      {part.state === "output-denied" ? (
        <p className={cn("mt-1 text-[11px] leading-relaxed", theme.muted)}>
          {part.approval.reason ?? "Declined"}
        </p>
      ) : null}
    </div>
  );
}

function AssistantNavigationCard({
  variant,
  navigation,
}: {
  variant: AssistantVariant;
  navigation: AssistantNavigationLink;
}) {
  const theme = assistantTheme[variant];

  return (
    <div
      className={cn(
        "w-full max-w-[92%] rounded-sm border px-3 py-2",
        theme.tool,
      )}
    >
      <div className="flex items-center gap-2">
        <Compass className="h-3.5 w-3.5 shrink-0" aria-hidden />
        <p className={cn("text-xs font-medium", theme.toolTitle)}>Page ready</p>
        <p
          className={cn(
            "ml-auto shrink-0 text-[10px] uppercase tracking-[0.18em]",
            theme.muted,
          )}
        >
          Nav
        </p>
      </div>

      <p className={cn("mt-2 text-sm font-medium leading-relaxed", theme.title)}>
        {navigation.label}
      </p>
      <p className={cn("mt-0.5 truncate text-[11px] leading-relaxed", theme.muted)}>
        {navigation.href}
      </p>

      <Link
        href={navigation.href}
        className={cn(
          "mt-2 inline-flex h-7 items-center rounded-sm px-3 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2",
          theme.approve,
        )}
      >
        Open
      </Link>
    </div>
  );
}

function AssistantTyping({ variant }: { variant: AssistantVariant }) {
  const theme = assistantTheme[variant];

  return (
    <div
      role="status"
      aria-label="Assistant is typing"
      className={cn(
        "inline-flex items-center gap-1 rounded-lg px-3 py-2",
        theme.assistantBubble,
      )}
    >
      {[0, 1, 2].map((index) => (
        <span
          key={index}
          className="h-1.5 w-1.5 rounded-full bg-current opacity-60 motion-safe:animate-bounce"
          style={{ animationDelay: index * 120 + "ms" }}
        />
      ))}
    </div>
  );
}
