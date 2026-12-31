"use client";

import { useChat } from "@ai-sdk/react";
import { cn } from "@codevs/ui";
import type { PrepareSendMessagesRequest, UIMessage } from "ai";
import { DefaultChatTransport, isToolUIPart } from "ai";
import { ArrowLeft, Loader2, Lock, SendHorizontal, Trash2, X } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import * as React from "react";

import type {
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
  ASSISTANT_MOBILE_FULLSCREEN_CLASS,
  ASSISTANT_MOBILE_QUERY,
  getAssistantFocusableElements,
  isAssistantMobileModal,
} from "@/components/global/assistant/assistant-mobile-layout";
import { collectAutoOpenTargets } from "@/components/global/assistant/assistant-navigation";
import { assistantTheme } from "@/components/global/assistant/assistant-theme";
import type {
  AssistantTier,
  AssistantThread,
} from "@/components/global/assistant/assistant-thread";
import {
  clearThread,
  countHiddenMessages,
  createThread,
  normalizeThreadTiers,
  projectMessages,
  readThread,
  resolveThreadForOwner,
  withMessages,
  writeThread,
} from "@/components/global/assistant/assistant-thread";
import { readFastProposalData } from "@/components/global/assistant/AssistantProposalCard";
import { AssistantSlime } from "@/components/global/assistant/AssistantSlime";
import { AssistantTranscript } from "@/components/global/assistant/AssistantTranscript";
import { useMediaQuery } from "@/hooks/global/useMediaQuery";

const HOME_ASSISTANT_PROPOSAL_ENDPOINT =
  HOME_ASSISTANT_ENDPOINT + "/proposal";
const COMPACT_HEADER_SLIME_SIZE = 40;
const FULL_HEADER_SLIME_SIZE = 48;
const THREAD_WRITE_DELAY_MS = 350;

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
  userId: string | null;
  panelId: string;
  titleId: string;
  presentation?: "floating" | "embedded";
  showClose?: boolean;
  onClose?: () => void;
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
  userId,
  panelId,
  titleId,
  presentation = "floating",
  showClose = true,
  onClose,
  onChatStatusChange,
  onConnectionErrorsChange,
}: AssistantPanelProps) {
  const pathname = usePathname() || "/";
  const embedded = presentation === "embedded";
  const closable = !embedded && Boolean(onClose);
  const compact = useMediaQuery(ASSISTANT_MOBILE_QUERY);
  const mobileModal = isAssistantMobileModal({ compact, embedded, closable });
  const isMember = userId !== null;
  const tier: AssistantTier = isMember ? "member" : "public";
  const theme = assistantTheme[variant];
  const copy = getAssistantCopy(variant, pathname);

  const [initialThread] = React.useState<AssistantThread>(() => {
    const stored = readThread();
    const resolved = resolveThreadForOwner(stored, userId);
    const initial = normalizeThreadTiers(resolved.thread);

    if (resolved.replaced && stored) clearThread();

    writeThread(initial);

    return initial;
  });
  const [thread, setThread] = React.useState<AssistantThread>(initialThread);
  const threadRef = React.useRef(initialThread);
  const writeTimerRef = React.useRef(0);
  const pendingThreadRef = React.useRef<AssistantThread | null>(null);

  const [input, setInput] = React.useState("");
  const [unavailable, setUnavailable] = React.useState(false);
  const [clearFailed, setClearFailed] = React.useState(false);
  const inputRef = React.useRef<HTMLTextAreaElement>(null);
  const scrollRef = React.useRef<HTMLDivElement>(null);
  const panelRef = React.useRef<HTMLElement>(null);
  const backButtonRef = React.useRef<HTMLButtonElement>(null);
  const stickToBottomRef = React.useRef(true);
  const pendingApprovalRef = React.useRef<string | null>(null);
  const autoOpenedRef = React.useRef(new Set<string>());
  const navigationPrimedRef = React.useRef(false);
  const router = useRouter();

  const flushThread = React.useCallback(() => {
    window.clearTimeout(writeTimerRef.current);
    writeTimerRef.current = 0;

    const pending = pendingThreadRef.current;

    pendingThreadRef.current = null;

    if (pending) writeThread(pending);
  }, []);

  const scheduleThreadWrite = React.useCallback((next: AssistantThread) => {
    pendingThreadRef.current = next;
    window.clearTimeout(writeTimerRef.current);
    writeTimerRef.current = window.setTimeout(() => {
      writeTimerRef.current = 0;

      const pending = pendingThreadRef.current;

      pendingThreadRef.current = null;

      if (pending) writeThread(pending);
    }, THREAD_WRITE_DELAY_MS);
  }, []);

  const applyMemberConversationId = React.useCallback(
    (conversationId: string) => {
      const current = threadRef.current;

      if (current.memberConversationId === conversationId) return;

      const next = {
        ...current,
        memberConversationId: conversationId,
      };

      threadRef.current = next;
      setThread(next);
      writeThread(next);
    },
    [],
  );

  const transportFetch = React.useCallback(
    async (request: RequestInfo | URL, init?: RequestInit) => {
      const response = await fetch(request, init);

      if (response.status === 503) setUnavailable(true);

      const responseConversationId = response.headers.get(
        ASSISTANT_CONVERSATION_HEADER,
      );

      if (isMember && responseConversationId) {
        applyMemberConversationId(responseConversationId);
      }

      return response;
    },
    [applyMemberConversationId, isMember],
  );

  const prepareSendMessagesRequest = React.useCallback<
    PrepareSendMessagesRequest<UIMessage>
  >(
    ({ messages: outgoing }) => {
      const current = threadRef.current;
      const projected = isMember
        ? outgoing
        : projectMessages(outgoing, current.tiers, "public");

      return {
        body: isMember
          ? {
              messages: projected,
              conversationId: current.memberConversationId ?? undefined,
              pathname,
            }
          : {
              messages: projected,
              sessionId: current.publicSessionId,
              pathname,
            },
      };
    },
    [isMember, pathname],
  );

  const transport = React.useMemo(
    () =>
      // eslint-disable-next-line react-hooks/refs
      new DefaultChatTransport({
        api: isMember ? HOME_ASSISTANT_ENDPOINT : PUBLIC_ASSISTANT_ENDPOINT,
        fetch: transportFetch,
        prepareSendMessagesRequest,
      }),
    [isMember, prepareSendMessagesRequest, transportFetch],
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
    id: "assistant-" + (userId ?? "anonymous"),
    messages: initialThread.messages,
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

  React.useEffect(() => {
    const next = withMessages(threadRef.current, messages, tier);

    threadRef.current = next;
    setThread(next);
    scheduleThreadWrite(next);
  }, [messages, scheduleThreadWrite, tier]);

  const visibleMessages = React.useMemo(
    () => projectMessages(messages, thread.tiers, tier),
    [messages, thread.tiers, tier],
  );

  const hiddenCount = React.useMemo(
    () => countHiddenMessages(messages, thread.tiers, tier),
    [messages, thread.tiers, tier],
  );

  React.useEffect(() => {
    const onPageHide = () => flushThread();

    window.addEventListener("pagehide", onPageHide);

    return () => {
      window.removeEventListener("pagehide", onPageHide);
      flushThread();
    };
  }, [flushThread]);

  React.useEffect(() => {
    if (status === "ready") flushThread();
  }, [flushThread, status]);

  React.useEffect(() => {
    const node = scrollRef.current;
    if (!node || !stickToBottomRef.current) return;
    node.scrollTop = node.scrollHeight;
  }, [status, unavailable, visibleMessages]);

  React.useEffect(() => {
    if (!navigationPrimedRef.current) {
      navigationPrimedRef.current = true;

      for (const target of collectAutoOpenTargets(
        visibleMessages,
        autoOpenedRef.current,
      )) {
        autoOpenedRef.current.add(target.toolCallId);
      }

      return;
    }

    if (status !== "ready") return;

    const targets = collectAutoOpenTargets(
      visibleMessages,
      autoOpenedRef.current,
    );

    if (targets.length === 0) return;

    for (const target of targets) {
      autoOpenedRef.current.add(target.toolCallId);
    }

    const latest = targets.at(-1);

    if (!latest) return;

    router.push(latest.href);
  }, [router, status, visibleMessages]);

  React.useEffect(() => {
    if (embedded) return;

    if (mobileModal) {
      (backButtonRef.current ?? panelRef.current)?.focus();
      return;
    }

    inputRef.current?.focus();
  }, [embedded, mobileModal]);

  React.useEffect(() => {
    if (!mobileModal) return;

    const panel = panelRef.current;
    if (!panel) return;

    const inerted: {
      element: Element;
      hadInert: boolean;
      value: string | null;
    }[] = [];

    let node: HTMLElement = panel;

    while (node.parentElement) {
      const parent = node.parentElement;

      for (const sibling of Array.from(parent.children)) {
        if (sibling === node) continue;

        inerted.push({
          element: sibling,
          hadInert: sibling.hasAttribute("inert"),
          value: sibling.getAttribute("inert"),
        });
        sibling.setAttribute("inert", "");
      }

      if (parent === document.body) break;

      node = parent;
    }

    const previousOverflow = document.body.style.overflow;
    const previousOverscroll = document.body.style.overscrollBehavior;

    document.body.style.overflow = "hidden";
    document.body.style.overscrollBehavior = "none";

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Tab") return;

      const focusables = getAssistantFocusableElements(panel);
      const first = focusables[0];
      const last = focusables.at(-1);
      const active = document.activeElement;

      if (!first || !last) {
        event.preventDefault();
        panel.focus();
        return;
      }

      if (event.shiftKey) {
        if (active === panel || !panel.contains(active) || active === first) {
          event.preventDefault();
          last.focus();
        }
        return;
      }

      if (active === panel || !panel.contains(active) || active === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener("keydown", onKeyDown);

    return () => {
      document.removeEventListener("keydown", onKeyDown);

      for (const entry of inerted) {
        if (entry.hadInert) {
          entry.element.setAttribute("inert", entry.value ?? "");
        } else {
          entry.element.removeAttribute("inert");
        }
      }

      document.body.style.overflow = previousOverflow;
      document.body.style.overscrollBehavior = previousOverscroll;
    };
  }, [mobileModal]);

  React.useEffect(() => {
    if (!closable || !onClose) return;

    const close = onClose;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
    };

    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [closable, onClose]);

  const busy = status === "submitted" || status === "streaming";

  React.useEffect(() => {
    onChatStatusChange?.(status);
  }, [onChatStatusChange, status]);

  React.useEffect(() => {
    onConnectionErrorsChange?.({
      chat: Boolean(error),
      unavailable,
      history: false,
    });
  }, [error, onConnectionErrorsChange, unavailable]);

  const clearConversation = async () => {
    if (busy || messages.length === 0) return;
    if (!window.confirm("Clear this conversation?")) return;

    setClearFailed(false);
    window.clearTimeout(writeTimerRef.current);
    writeTimerRef.current = 0;
    pendingThreadRef.current = null;
    clearThread();

    const next = createThread(userId);

    threadRef.current = next;
    setThread(next);
    writeThread(next);
    setMessages([]);

    if (!isMember) return;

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

  const hiddenTurnsLabel =
    hiddenCount +
    " workspace " +
    (hiddenCount === 1 ? "turn" : "turns") +
    " hidden while signed out.";

  return (
    <section
      ref={panelRef}
      id={panelId}
      role={embedded ? "region" : "dialog"}
      aria-modal={mobileModal ? "true" : undefined}
      aria-labelledby={titleId}
      tabIndex={mobileModal ? -1 : undefined}
      className={cn(
        "pointer-events-auto flex flex-col overflow-hidden rounded-[26px] border",
        embedded
          ? "relative h-[min(40rem,calc(100dvh-8rem))] w-full"
          : cn(
              "fixed bottom-[calc(var(--cb-space-24)+5.5rem)] right-4 z-[60] h-[min(38rem,calc(100dvh-10rem))] w-[min(26rem,calc(100vw-1.5rem))]",
              ASSISTANT_MOBILE_FULLSCREEN_CLASS,
            ),
        theme.panel,
      )}
    >
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 z-0 h-32 bg-[radial-gradient(120%_100%_at_50%_0%,rgba(151,71,255,0.22),transparent_70%)]"
      />
      <header
        className={cn(
          "relative z-20 flex shrink-0 items-start justify-between gap-3 border-b px-4 pb-3 pt-4 mobile:gap-2 mobile:px-3 mobile:pb-2.5 mobile:pt-3",
          theme.header,
        )}
      >
        <div className="flex min-w-0 items-center gap-3 mobile:gap-2.5">
          {mobileModal && showClose ? (
            <button
              ref={backButtonRef}
              type="button"
              onClick={() => onClose?.()}
              aria-label="Back"
              className={cn(
                "hidden h-9 w-9 shrink-0 items-center justify-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 mobile:inline-flex",
                theme.close,
              )}
            >
              <ArrowLeft aria-hidden="true" className="h-4 w-4" />
            </button>
          ) : null}
          <AssistantSlime
            state="open"
            expression={busy ? "talking" : "happy"}
            size={compact ? COMPACT_HEADER_SLIME_SIZE : FULL_HEADER_SLIME_SIZE}
            className="shrink-0"
          />
          <div className="min-w-0">
            <p
              className={cn(
                "text-[10px] font-medium uppercase tracking-[0.16em]",
                theme.status,
              )}
            >
              {isMember ? "Workspace" : "Concierge"}
            </p>
            <h2
              id={titleId}
              className={cn(
                "truncate text-[15px] font-semibold leading-5 tracking-tight mobile:text-sm",
                theme.title,
              )}
            >
              MOCHI
            </h2>
            <p
              className={cn(
                "line-clamp-1 text-[11px] leading-4 mobile:text-[10px]",
                theme.muted,
              )}
            >
              {isMember
                ? "Modular Operational Companion."
                : "Codebility's public concierge."}
            </p>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {messages.length > 0 ? (
            <button
              type="button"
              onClick={() => void clearConversation()}
              aria-label="Clear conversation"
              className={cn(
                "inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2",
                theme.close,
              )}
            >
              <Trash2 className="h-4 w-4" />
            </button>
          ) : null}
          {closable && showClose && !compact ? (
            <button
              type="button"
              onClick={() => onClose?.()}
              aria-label="Close MOCHI"
              className={cn(
                "inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 mobile:hidden",
                theme.close,
              )}
            >
              <X className="h-4 w-4" />
            </button>
          ) : null}
        </div>
      </header>

      <div
        ref={scrollRef}
        className="relative z-20 min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-4 mobile:space-y-2.5 mobile:px-3 mobile:py-3"
        onScroll={(event) => {
          const node = event.currentTarget;
          stickToBottomRef.current =
            node.scrollHeight - node.scrollTop - node.clientHeight < 80;
        }}
      >
        {hiddenCount > 0 && !isMember ? (
          <div
            role="note"
            className={cn(
              "flex items-center gap-2 rounded-sm border px-3 py-2 text-[11px] leading-relaxed",
              theme.notice,
            )}
          >
            <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden />
            <span>{hiddenTurnsLabel}</span>
          </div>
        ) : null}

        {visibleMessages.length === 0 ? (
          <div className="space-y-5 py-1">
            <p className={cn("text-[15px] leading-6", theme.title)}>
              {copy.greeting}
            </p>
            <p className={cn("text-[11px] leading-5", theme.muted)}>
              {isMember
                ? "I can read your work and prepare changes. Nothing is written until you approve it."
                : "I answer from the public Codebility site. For your own tasks, open the assistant inside your dashboard."}
            </p>
          </div>
        ) : (
          <AssistantTranscript
            variant={variant}
            messages={visibleMessages}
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

      {copy.suggestions.length > 0 ? (
        <div className="relative z-20 shrink-0 border-t px-3 py-2">
          <p
            className={cn(
              "text-[10px] font-medium uppercase tracking-[0.16em]",
              theme.muted,
            )}
          >
            Quick options
          </p>
          <div className="mt-1.5 flex gap-1.5 overflow-x-auto pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {copy.suggestions.map((suggestion) => (
              <button
                key={suggestion.label}
                type="button"
                disabled={busy || unavailable}
                onClick={() => {
                  if (suggestion.inputPrefix) {
                    setInput(suggestion.inputPrefix);
                    inputRef.current?.focus();
                    return;
                  }

                  submit(suggestion.prompt);
                }}
                className={cn(
                  "shrink-0 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 disabled:cursor-not-allowed disabled:opacity-50",
                  theme.suggestion,
                )}
              >
                {suggestion.label}
              </button>
            ))}
          </div>
        </div>
      ) : null}

      <form
        onSubmit={(event) => {
          event.preventDefault();
          submit(input);
        }}
        className="relative z-20 shrink-0 px-3 pb-3 pt-1"
      >
        <div
          className={cn(
            "flex items-end gap-2 rounded-[22px] border px-3 py-2 transition-colors",
            theme.composer,
          )}
        >
          <textarea
            ref={inputRef}
            rows={1}
            value={input}
            disabled={unavailable}
            aria-label="Message MOCHI"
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
              "inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition-all focus-visible:outline-none focus-visible:ring-2 disabled:cursor-not-allowed",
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
        <p className="mt-2 text-center text-[10px] leading-4 text-white/30">
          {isMember
            ? "Approvals protect every change."
            : "Answers are limited to public Codebility info."}
        </p>
      </form>
    </section>
  );
}
