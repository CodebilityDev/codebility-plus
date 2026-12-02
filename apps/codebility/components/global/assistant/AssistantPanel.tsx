"use client";

import { useChat } from "@ai-sdk/react";
import { cn } from "@codevs/ui";
import { DefaultChatTransport, isToolUIPart } from "ai";
import { Loader2, SendHorizontal, Trash2, X } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import * as React from "react";

import type {
  AssistantHistory,
  FastProposalExecutionResult,
  FastProposalStatus,
} from "@/lib/global/assistant/contracts";
import {
  ASSISTANT_CONVERSATION_HEADER,
  HOME_ASSISTANT_ENDPOINT,
  PUBLIC_ASSISTANT_ENDPOINT,
} from "@/lib/global/assistant/contracts";

import type { AssistantVariant } from "@/components/global/assistant/assistant-copy";
import { getAssistantCopy } from "@/components/global/assistant/assistant-copy";
import {
  clearAssistantMessages,
  clearMemberMessages,
  readAssistantMessages,
  readAssistantSessionId,
  readMemberConversationId,
  readMemberMessages,
  writeAssistantMessages,
  writeMemberConversationId,
  writeMemberMessages,
} from "@/components/global/assistant/assistant-session";
import { collectAutoOpenTargets } from "@/components/global/assistant/assistant-navigation";
import { assistantTheme } from "@/components/global/assistant/assistant-theme";
import { readFastProposalData } from "@/components/global/assistant/AssistantProposalCard";
import { AssistantSlime } from "@/components/global/assistant/AssistantSlime";
import { AssistantTranscript } from "@/components/global/assistant/AssistantTranscript";
import { useMediaQuery } from "@/hooks/global/useMediaQuery";

const HOME_ASSISTANT_PROPOSAL_ENDPOINT =
  HOME_ASSISTANT_ENDPOINT + "/proposal";
const MOBILE_QUERY = "(min-width: 300px) and (max-width: 639px)";
const COMPACT_HEADER_SLIME_SIZE = 40;
const FULL_HEADER_SLIME_SIZE = 64;

export type AssistantChatStatus =
  | "ready"
  | "submitted"
  | "streaming"
  | "error";

export interface AssistantConnectionErrors {
  chat: boolean;
  unavailable: boolean;
  history: boolean;
}

export interface AssistantPanelProps {
  variant: AssistantVariant;
  panelId: string;
  titleId: string;
  onClose: () => void;
  onChatStatusChange?: (status: AssistantChatStatus) => void;
  onConnectionErrorsChange?: (errors: AssistantConnectionErrors) => void;
}

function resizeInput(target: HTMLTextAreaElement) {
  target.style.height = "auto";
  target.style.height = Math.min(target.scrollHeight, 96) + "px";
}

function formatFastProposalExecution(
  result: FastProposalExecutionResult,
): string {
  if (result.failures.length > 0) {
    return (
      "Applied " +
      result.applied +
      " change" +
      (result.applied === 1 ? "" : "s") +
      "; " +
      result.failures.length +
      " failed: " +
      result.failures.map((failure) => failure.message).join(" ")
    );
  }

  return result.applied === 1
    ? "Done. 1 change applied."
    : "Done. " + result.applied + " changes applied.";
}

export function AssistantPanel({
  variant,
  panelId,
  titleId,
  onClose,
  onChatStatusChange,
  onConnectionErrorsChange,
}: AssistantPanelProps) {
  const pathname = usePathname() || "/";
  const compact = useMediaQuery(MOBILE_QUERY);
  const isMember = variant === "member";
  const theme = assistantTheme[variant];
  const copy = getAssistantCopy(variant, pathname);

  const [cachedMember] = React.useState(() => {
    if (!isMember) return null;

    const conversationId = readMemberConversationId();

    return conversationId
      ? { conversationId, messages: readMemberMessages(conversationId) }
      : null;
  });
  const [input, setInput] = React.useState("");
  const [hydrated, setHydrated] = React.useState(
    () => !isMember || cachedMember !== null,
  );
  const [unavailable, setUnavailable] = React.useState(false);
  const [historyError, setHistoryError] = React.useState(false);
  const [clearFailed, setClearFailed] = React.useState(false);
  const conversationIdRef = React.useRef<string | null>(
    cachedMember?.conversationId ?? null,
  );
  const sessionIdRef = React.useRef("");
  const loadedRef = React.useRef(false);
  const inputRef = React.useRef<HTMLTextAreaElement>(null);
  const scrollRef = React.useRef<HTMLDivElement>(null);
  const stickToBottomRef = React.useRef(true);
  const pendingApprovalRef = React.useRef<string | null>(null);
  const autoOpenedRef = React.useRef(new Set<string>());
  const navigationPrimedRef = React.useRef(false);
  const router = useRouter();

  const transport = React.useMemo(
    () =>
      new DefaultChatTransport({
        api: isMember ? HOME_ASSISTANT_ENDPOINT : PUBLIC_ASSISTANT_ENDPOINT,
        fetch: async (request: RequestInfo | URL, init?: RequestInit) => {
          const response = await fetch(request, init);
          if (response.status === 503) setUnavailable(true);
          const responseConversationId = response.headers.get(
            ASSISTANT_CONVERSATION_HEADER,
          );
          if (responseConversationId) {
            conversationIdRef.current = responseConversationId;
            if (isMember) writeMemberConversationId(responseConversationId);
          }
          return response;
        },
        prepareSendMessagesRequest: ({ messages: outgoing }) => ({
          body: isMember
            ? {
                messages: outgoing,
                conversationId: conversationIdRef.current ?? undefined,
                pathname,
              }
            : {
                messages: outgoing,
                sessionId: sessionIdRef.current,
                pathname,
              },
        }),
      }),
    [isMember, pathname],
  );

  const {
    messages,
    status,
    error,
    sendMessage,
    setMessages,
    addToolApprovalResponse,
    clearError,
  } = useChat({
    id: variant + "-assistant",
    messages: cachedMember?.messages ?? [],
    transport,
    sendAutomaticallyWhen: ({ messages: current }) => {
      const pending = pendingApprovalRef.current;

      if (!pending) return false;

      const last = current[current.length - 1];

      if (last?.role !== "assistant") return false;

      const matched = last.parts.some(
        (part) =>
          isToolUIPart(part) &&
          part.state === "approval-responded" &&
          part.approval.id === pending,
      );

      if (matched) pendingApprovalRef.current = null;

      return matched;
    },
  });

  const messagesRef = React.useRef(messages);

  React.useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);

  React.useEffect(() => {
    if (loadedRef.current) return;
    loadedRef.current = true;

    if (!isMember) {
      sessionIdRef.current = readAssistantSessionId();
      setMessages(readAssistantMessages());
      setHydrated(true);
      return;
    }

    if (conversationIdRef.current) return;

    const loadHistory = async () => {
      try {
        const response = await fetch(HOME_ASSISTANT_ENDPOINT, {
          cache: "no-store",
        });

        if (response.status === 503) {
          setUnavailable(true);
          return;
        }

        if (!response.ok) {
          setHistoryError(true);
          return;
        }

        const history = (await response.json()) as AssistantHistory;
        conversationIdRef.current = history.conversationId;
        writeMemberConversationId(history.conversationId);

        if (messagesRef.current.length === 0) {
          setMessages(readMemberMessages(history.conversationId));
        }
      } catch {
        setHistoryError(true);
      } finally {
        setHydrated(true);
      }
    };

    void loadHistory();
  }, [isMember, setMessages]);

  React.useEffect(() => {
    if (!hydrated) return;

    if (!isMember) {
      writeAssistantMessages(messages);
      return;
    }

    const conversationId = conversationIdRef.current;

    if (!conversationId) return;

    writeMemberMessages(conversationId, messages);
  }, [hydrated, isMember, messages]);

  React.useEffect(() => {
    const node = scrollRef.current;
    if (!node || !stickToBottomRef.current) return;
    node.scrollTop = node.scrollHeight;
  }, [messages, status, unavailable, historyError]);

  React.useEffect(() => {
    if (!hydrated) return;

    if (!navigationPrimedRef.current) {
      navigationPrimedRef.current = true;

      for (const target of collectAutoOpenTargets(
        messages,
        autoOpenedRef.current,
      )) {
        autoOpenedRef.current.add(target.toolCallId);
      }

      return;
    }

    if (status !== "ready") return;

    const targets = collectAutoOpenTargets(messages, autoOpenedRef.current);

    if (targets.length === 0) return;

    for (const target of targets) {
      autoOpenedRef.current.add(target.toolCallId);
    }

    const latest = targets.at(-1);

    if (!latest) return;

    router.push(latest.href);
  }, [hydrated, messages, router, status]);

  React.useEffect(() => {
    inputRef.current?.focus();
  }, []);

  React.useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };

    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  const busy = status === "submitted" || status === "streaming";

  React.useEffect(() => {
    onChatStatusChange?.(status);
  }, [onChatStatusChange, status]);

  React.useEffect(() => {
    onConnectionErrorsChange?.({
      chat: Boolean(error),
      unavailable,
      history: historyError,
    });
  }, [error, historyError, onConnectionErrorsChange, unavailable]);

  const clearConversation = async () => {
    if (busy || messages.length === 0) return;
    if (!window.confirm("Clear this conversation?")) return;

    setClearFailed(false);

    if (!isMember) {
      clearAssistantMessages();
      setMessages([]);
      return;
    }

    const conversationId = conversationIdRef.current;

    if (conversationId) clearMemberMessages(conversationId);

    setMessages([]);
    clearError();

    try {
      const response = await fetch(HOME_ASSISTANT_ENDPOINT, {
        method: "DELETE",
      });

      if (!response.ok) setClearFailed(true);
    } catch {
      setClearFailed(true);
    }
  };

  const submit = (value: string) => {
    const text = value.trim();
    if (!text || busy || unavailable) return;

    setInput("");
    stickToBottomRef.current = true;
    if (inputRef.current) inputRef.current.style.height = "auto";
    void sendMessage({ text });
  };

  const handleApprovalResponse = (approvalId: string, approved: boolean) => {
    pendingApprovalRef.current = approvalId;
    void addToolApprovalResponse({ id: approvalId, approved });
  };

  const updateFastProposalStatus = React.useCallback(
    (messageId: string, partIndex: number, status: FastProposalStatus) => {
      setMessages((current) =>
        current.map((message) => {
          if (message.id !== messageId) return message;

          return {
            ...message,
            parts: message.parts.map((part, index) => {
              if (index !== partIndex || part.type !== "data-fast-proposal") {
                return part;
              }

              const data = readFastProposalData(part.data);

              if (!data) return part;

              return { ...part, data: { ...data, status } };
            }),
          };
        }),
      );
    },
    [setMessages],
  );

  const appendFastProposalResult = React.useCallback(
    (messageId: string, text: string) => {
      setMessages((current) =>
        current.map((message) =>
          message.id === messageId
            ? {
                ...message,
                parts: [...message.parts, { type: "text" as const, text }],
              }
            : message,
        ),
      );
    },
    [setMessages],
  );

  const executeApprovedProposal = React.useCallback(
    async (messageId: string, partIndex: number, proposalId: string) => {
      try {
        const response = await fetch(HOME_ASSISTANT_PROPOSAL_ENDPOINT, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ proposalId }),
        });
        const payload = (await response.json().catch(() => null)) as
          | {
              data?: FastProposalExecutionResult;
              error?: { code?: string; message?: string };
            }
          | null;

        if (!response.ok || !payload?.data) {
          updateFastProposalStatus(messageId, partIndex, "failed");
          appendFastProposalResult(
            messageId,
            payload?.error?.message ??
              "The change could not be applied. Try again.",
          );
          return;
        }

        updateFastProposalStatus(messageId, partIndex, "executed");
        appendFastProposalResult(
          messageId,
          formatFastProposalExecution(payload.data),
        );
      } catch {
        updateFastProposalStatus(messageId, partIndex, "failed");
        appendFastProposalResult(
          messageId,
          "The change could not be applied. Check your connection and try again.",
        );
      }
    },
    [appendFastProposalResult, updateFastProposalStatus],
  );

  const handleFastProposalAction = (
    messageId: string,
    partIndex: number,
    action: "approve" | "decline",
  ) => {
    const message = messages.find((entry) => entry.id === messageId);
    const part = message?.parts[partIndex];

    if (part?.type !== "data-fast-proposal") return;

    const proposal = readFastProposalData(part.data);

    if (proposal?.status !== "pending") return;

    if (action === "decline") {
      updateFastProposalStatus(messageId, partIndex, "declined");
      return;
    }

    updateFastProposalStatus(messageId, partIndex, "executing");
    void executeApprovedProposal(messageId, partIndex, proposal.proposalId);
  };

  return (
    <section
      id={panelId}
      role="dialog"
      aria-labelledby={titleId}
      className={cn(
        "pointer-events-auto fixed bottom-[calc(var(--cb-space-24)+6rem+var(--cb-space-12))] right-4 z-[60] flex h-[min(34rem,calc(100dvh-11rem))] w-[min(24rem,calc(100vw-1.5rem))] flex-col overflow-hidden rounded-sm border-2 mobile:bottom-[calc(6rem+env(safe-area-inset-bottom))] mobile:left-2 mobile:right-auto mobile:h-[min(30rem,calc(100dvh-7rem))] mobile:w-[calc(100vw-1rem)]",
        theme.panel,
      )}
    >
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 z-40 opacity-70 [background-image:repeating-linear-gradient(to_bottom,rgba(226,246,255,0.07)_0px,rgba(226,246,255,0.07)_1px,transparent_1px,transparent_3px)]"
      />
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 z-40 [background-image:radial-gradient(ellipse_at_center,transparent_62%,rgba(0,0,0,0.35)_100%)]"
      />
      <span
        aria-hidden
        className={cn(
          "pointer-events-none absolute left-0 top-0 z-50 h-3.5 w-3.5 border-l-2 border-t-2",
          theme.cornerPrimary,
        )}
      />
      <span
        aria-hidden
        className={cn(
          "pointer-events-none absolute right-0 top-0 z-50 h-3.5 w-3.5 border-r-2 border-t-2",
          theme.cornerSecondary,
        )}
      />
      <span
        aria-hidden
        className={cn(
          "pointer-events-none absolute bottom-0 left-0 z-50 h-3.5 w-3.5 border-b-2 border-l-2",
          theme.cornerSecondary,
        )}
      />
      <span
        aria-hidden
        className={cn(
          "pointer-events-none absolute bottom-0 right-0 z-50 h-3.5 w-3.5 border-b-2 border-r-2",
          theme.cornerPrimary,
        )}
      />
      <header
        className={cn(
          "relative z-20 flex shrink-0 items-start justify-between gap-2 border-b px-3 py-2.5 mobile:gap-1.5 mobile:px-2 mobile:py-2",
          theme.header,
        )}
      >
        <div className="flex min-w-0 items-center gap-2.5 mobile:gap-2">
          <AssistantSlime
            state="open"
            expression={busy ? "talking" : "happy"}
            size={compact ? COMPACT_HEADER_SLIME_SIZE : FULL_HEADER_SLIME_SIZE}
            className="shrink-0"
          />
          <div className="min-w-0">
            <p
              className={cn(
                "text-[9px] font-medium uppercase tracking-[0.2em] mobile:truncate mobile:text-[8px] mobile:tracking-[0.15em]",
                theme.status,
              )}
            >
              <span className="motion-safe:animate-pulse" aria-hidden>
                ●
              </span>{" "}
              {isMember ? "SYS-01 // MEMBER LINK" : "SYS-02 // PUBLIC LINK"}
            </p>
            <h2
              id={titleId}
              className={cn(
                "truncate text-sm font-semibold tracking-wide mobile:text-xs",
                theme.title,
              )}
            >
              Codebility Assistant
            </h2>
            <p
              className={cn(
                "line-clamp-2 text-[10px] leading-relaxed mobile:line-clamp-1 mobile:text-[9px]",
                theme.muted,
              )}
            >
              {isMember
                ? "Your account thread. Changes wait for your approval."
                : "Answers about Codebility. Kept in this tab only."}
            </p>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1 mobile:gap-0.5">
          {messages.length > 0 ? (
            <button
              type="button"
              onClick={() => void clearConversation()}
              aria-label="Clear conversation"
              className={cn(
                "inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-sm transition-colors focus-visible:outline-none focus-visible:ring-2",
                theme.close,
              )}
            >
              <Trash2 className="h-4 w-4" />
            </button>
          ) : null}
          <button
            type="button"
            onClick={onClose}
            aria-label="Close assistant"
            className={cn(
              "inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-sm transition-colors focus-visible:outline-none focus-visible:ring-2",
              theme.close,
            )}
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </header>

      <div
        ref={scrollRef}
        className="relative z-20 min-h-0 flex-1 space-y-3 overflow-y-auto px-3 py-3 mobile:space-y-2 mobile:px-2 mobile:py-2"
        onScroll={(event) => {
          const node = event.currentTarget;
          stickToBottomRef.current =
            node.scrollHeight - node.scrollTop - node.clientHeight < 80;
        }}
      >
        {!hydrated ? (
          <p className={cn("flex items-center gap-2 text-xs", theme.muted)}>
            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
            Loading conversation
          </p>
        ) : messages.length === 0 ? (
          <div className="space-y-3">
            <p className={cn("text-sm leading-relaxed", theme.title)}>
              {copy.greeting}
            </p>
            <div className="space-y-1.5">
              <p
                className={cn(
                  "text-[9px] font-medium uppercase tracking-[0.2em]",
                  theme.status,
                )}
              >
                Quick commands
              </p>
              <div className="flex flex-wrap gap-2 mobile:flex-nowrap mobile:gap-1.5 mobile:overflow-x-auto mobile:pb-1">
                {copy.suggestions.map((suggestion) => (
                  <button
                    key={suggestion.label}
                    type="button"
                    onClick={() => submit(suggestion.prompt)}
                    className={cn(
                      "rounded-sm border px-3 py-1 text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 mobile:shrink-0",
                      theme.suggestion,
                    )}
                  >
                    {suggestion.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        ) : (
          <AssistantTranscript
            variant={variant}
            messages={messages}
            status={status}
            onApprovalResponse={handleApprovalResponse}
            onFastProposalAction={handleFastProposalAction}
          />
        )}

        {unavailable ? (
          <p className={cn("rounded-sm border px-3 py-2 text-xs", theme.notice)}>
            The assistant is unavailable right now. It is not configured on this
            environment yet, so your message was not sent.
          </p>
        ) : null}

        {clearFailed ? (
          <p className={cn("rounded-sm border px-3 py-2 text-xs", theme.notice)}>
            Could not clear the saved conversation. Please try again.
          </p>
        ) : null}

        {historyError ? (
          <p className={cn("rounded-sm border px-3 py-2 text-xs", theme.notice)}>
            Could not load your saved conversation. You can still ask a new
            question.
          </p>
        ) : null}

        {error && !unavailable ? (
          <div
            className={cn("rounded-sm border px-3 py-2 text-xs", theme.error)}
          >
            <p>{error.message || "The assistant ran into a problem."}</p>
            <button
              type="button"
              onClick={() => clearError()}
              className="mt-1 underline underline-offset-2"
            >
              Dismiss
            </button>
          </div>
        ) : null}
      </div>

      <form
        onSubmit={(event) => {
          event.preventDefault();
          submit(input);
        }}
        className={cn(
          "relative z-20 shrink-0 border-t px-3 py-2.5 mobile:px-2 mobile:py-2",
          theme.header,
        )}
      >
        <div
          className={cn(
            "flex items-end gap-2 rounded-sm border px-2 py-1.5",
            theme.composer,
          )}
        >
          <textarea
            ref={inputRef}
            rows={1}
            value={input}
            disabled={unavailable}
            aria-label="Message the assistant"
            placeholder={
              isMember ? "Ask about your work..." : "Ask about Codebility..."
            }
            onChange={(event) => {
              setInput(event.target.value);
              resizeInput(event.currentTarget);
            }}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey) {
                event.preventDefault();
                submit(input);
              }
            }}
            className={cn(
              "max-h-24 min-h-8 flex-1 resize-none bg-transparent py-1 text-sm leading-relaxed outline-none disabled:cursor-not-allowed",
              theme.input,
            )}
          />
          <button
            type="submit"
            aria-label="Send message"
            disabled={!input.trim() || busy || unavailable}
            className={cn(
              "inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-sm transition-colors focus-visible:outline-none focus-visible:ring-2 disabled:cursor-not-allowed",
              theme.send,
            )}
          >
            {busy ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
            ) : (
              <SendHorizontal className="h-4 w-4" aria-hidden />
            )}
          </button>
        </div>
      </form>
    </section>
  );
}