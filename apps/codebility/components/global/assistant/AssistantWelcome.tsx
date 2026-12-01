"use client";

import { cn } from "@codevs/ui";
import { X } from "lucide-react";
import Link from "next/link";
import * as React from "react";
import { createPortal } from "react-dom";

import { AssistantSlime } from "@/components/global/assistant/AssistantSlime";
import {
  getWelcomeStorage,
  hasSeenWelcome,
  hasWelcomeContent,
  localDayKey,
  markWelcomeSeen,
  parseWelcomeBrief,
} from "@/components/global/assistant/assistant-welcome";
import pathsConfig from "@/constants/global/paths";
import { HOME_ASSISTANT_ENDPOINT } from "@/lib/global/assistant/contracts";
import { resolveAssistantLinkHref } from "@/lib/global/assistant/navigation/links";
import type {
  WelcomeBrief,
  WelcomeNotificationItem,
  WelcomeProposalItem,
  WelcomeTaskItem,
} from "@/lib/global/assistant/welcome";

const WELCOME_ENDPOINT = "/api/assistant/welcome";
const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
const SCANLINE_BACKGROUND =
  "repeating-linear-gradient(0deg, rgba(34,211,238,0.08) 0px, rgba(34,211,238,0.08) 1px, transparent 1px, transparent 3px)";

const TASK_STATUS_LABEL: Record<WelcomeTaskItem["status"], string> = {
  open: "open",
  overdue: "late",
  "due-today": "today",
  upcoming: "soon",
};

const TASK_STATUS_TONE: Record<WelcomeTaskItem["status"], string> = {
  open: "border-slate-500/60 text-slate-300",
  overdue: "border-fuchsia-400/70 text-fuchsia-300",
  "due-today": "border-amber-300/70 text-amber-200",
  upcoming: "border-cyan-400/50 text-cyan-200",
};

let conversationRequest: Promise<string | null> | null = null;

const briefRequests = new Map<string, Promise<WelcomeBrief | null>>();

async function fetchConversationId(): Promise<string | null> {
  try {
    const response = await fetch(HOME_ASSISTANT_ENDPOINT, {
      cache: "no-store",
      headers: { accept: "application/json" },
    });

    if (!response.ok) return null;

    const data: unknown = await response.json();

    if (typeof data !== "object" || data === null) return null;
    if (!("conversationId" in data)) return null;

    const conversationId = data.conversationId;

    return typeof conversationId === "string" && conversationId.trim()
      ? conversationId
      : null;
  } catch {
    return null;
  }
}

function loadConversationId(): Promise<string | null> {
  conversationRequest ??= fetchConversationId();

  return conversationRequest;
}

async function fetchBrief(conversationId: string): Promise<WelcomeBrief | null> {
  const day = localDayKey(new Date());
  const storage = getWelcomeStorage();

  if (hasSeenWelcome(storage, conversationId, day)) return null;

  try {
    const response = await fetch(WELCOME_ENDPOINT, {
      cache: "no-store",
      headers: { accept: "application/json" },
    });

    if (!response.ok) return null;

    const brief = parseWelcomeBrief(await response.json());

    if (!brief) return null;

    markWelcomeSeen(storage, conversationId, day);

    return brief;
  } catch {
    return null;
  }
}

function loadBrief(conversationId: string): Promise<WelcomeBrief | null> {
  const existing = briefRequests.get(conversationId);

  if (existing) return existing;

  const request = fetchBrief(conversationId);

  briefRequests.set(conversationId, request);

  return request;
}

async function loadWelcome(): Promise<{
  conversationId: string;
  brief: WelcomeBrief;
} | null> {
  const conversationId = await loadConversationId();

  if (!conversationId) return null;

  const brief = await loadBrief(conversationId);

  return brief ? { conversationId, brief } : null;
}

function requestDisableWelcome(): void {
  void fetch(WELCOME_ENDPOINT, {
    method: "PATCH",
    cache: "no-store",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ enabled: false }),
  }).catch(() => undefined);
}

function formatProposalExpiry(seconds: number): string {
  if (seconds < 60) return "expires <1m";

  return "expires " + Math.ceil(seconds / 60) + "m";
}

interface WelcomeLinkProps {
  href: string | null;
  children: React.ReactNode;
  className?: string;
}

function WelcomeLink({ href, children, className }: WelcomeLinkProps) {
  const target = href ? resolveAssistantLinkHref(href) : null;

  if (target?.kind !== "internal") {
    return <span className={className}>{children}</span>;
  }

  return (
    <Link href={target.href} className={className}>
      {children}
    </Link>
  );
}

interface WelcomeSectionProps {
  title: string;
  meta: string;
  children: React.ReactNode;
}

function WelcomeSection({ title, meta, children }: WelcomeSectionProps) {
  return (
    <section className="border border-cyan-400/20 bg-black/30 px-3 py-2.5">
      <header className="mb-2 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h3 className="font-mono text-[10px] uppercase tracking-[0.3em] text-cyan-300">
          {title}
        </h3>
        <span className="font-mono text-[9px] uppercase tracking-[0.2em] text-fuchsia-300/80">
          {meta}
        </span>
      </header>
      {children}
    </section>
  );
}

function NotificationList({ items }: { items: WelcomeNotificationItem[] }) {
  if (items.length === 0) {
    return <p className="text-[11px] text-cyan-200/60">Nothing new in the inbox.</p>;
  }

  return (
    <ul className="space-y-2">
      {items.map((item) => (
        <li key={item.id} className="text-xs leading-relaxed">
          <WelcomeLink
            href={item.actionUrl}
            className="text-cyan-100 underline decoration-cyan-400/40 underline-offset-2 hover:decoration-cyan-200"
          >
            {item.title}
          </WelcomeLink>
          {item.message ? (
            <span className="mt-0.5 block text-[11px] leading-snug text-cyan-200/60">
              {item.message}
            </span>
          ) : null}
        </li>
      ))}
    </ul>
  );
}

function TaskList({ items }: { items: WelcomeTaskItem[] }) {
  if (items.length === 0) {
    return <p className="text-[11px] text-cyan-200/60">No tasks are queued.</p>;
  }

  return (
    <ul className="space-y-2">
      {items.map((task) => (
        <li key={task.id} className="flex items-start gap-2 text-xs leading-relaxed">
          <span
            className={cn(
              "mt-0.5 shrink-0 border px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-[0.2em]",
              TASK_STATUS_TONE[task.status],
            )}
          >
            {TASK_STATUS_LABEL[task.status]}
          </span>
          <span className="min-w-0 flex-1">
            <WelcomeLink
              href={task.href}
              className="text-cyan-100 hover:text-cyan-50"
            >
              {task.title}
            </WelcomeLink>
            {task.dueDate ? (
              <span className="ml-2 font-mono text-[10px] text-cyan-200/50">
                {task.dueDate}
              </span>
            ) : null}
          </span>
        </li>
      ))}
    </ul>
  );
}

function ProposalList({ items }: { items: WelcomeProposalItem[] }) {
  if (items.length === 0) {
    return <p className="text-[11px] text-cyan-200/60">No proposals are waiting.</p>;
  }

  return (
    <ul className="space-y-2">
      {items.map((proposal) => (
        <li
          key={proposal.proposalId}
          className="text-xs leading-relaxed text-cyan-100/90"
        >
          {proposal.summary}
          <span className="ml-2 font-mono text-[10px] uppercase tracking-[0.15em] text-fuchsia-300/80">
            {formatProposalExpiry(proposal.expiresInSeconds)}
          </span>
        </li>
      ))}
    </ul>
  );
}

export function AssistantWelcome() {
  const [brief, setBrief] = React.useState<WelcomeBrief | null>(null);
  const [open, setOpen] = React.useState(false);
  const conversationIdRef = React.useRef<string | null>(null);
  const dialogRef = React.useRef<HTMLDivElement>(null);
  const closeRef = React.useRef<HTMLButtonElement>(null);
  const baseId = React.useId();
  const titleId = baseId + "-title";
  const descriptionId = baseId + "-description";

  React.useEffect(() => {
    let active = true;

    void loadWelcome().then((result) => {
      if (!active || !result) return;

      conversationIdRef.current = result.conversationId;
      setBrief(result.brief);
      setOpen(true);
    });

    return () => {
      active = false;
    };
  }, []);

  const close = React.useCallback(() => {
    setOpen(false);
  }, []);

  const disableWelcome = React.useCallback(() => {
    setOpen(false);

    const conversationId = conversationIdRef.current;

    if (conversationId) {
      markWelcomeSeen(getWelcomeStorage(), conversationId, localDayKey(new Date()));
    }

    requestDisableWelcome();
  }, []);

  React.useEffect(() => {
    if (!open) return;

    const previous =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;

    closeRef.current?.focus();

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        close();
        return;
      }

      if (event.key !== "Tab") return;

      const dialog = dialogRef.current;

      if (!dialog) return;

      const focusable = Array.from(
        dialog.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR),
      );

      if (focusable.length === 0) {
        event.preventDefault();
        dialog.focus();
        return;
      }

      const first = focusable[0];
      const last = focusable[focusable.length - 1];

      if (!first || !last) {
        event.preventDefault();
        dialog.focus();
        return;
      }

      const current = document.activeElement;

      if (event.shiftKey) {
        if (current === first || !dialog.contains(current)) {
          event.preventDefault();
          last.focus();
        }
        return;
      }

      if (current === last || !dialog.contains(current)) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener("keydown", onKeyDown);

    return () => {
      document.removeEventListener("keydown", onKeyDown);
      previous?.focus();
    };
  }, [open, close]);

  if (!open || !brief) return null;

  const content = hasWelcomeContent(brief);

  return createPortal(
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center overflow-y-auto p-3 sm:p-6"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) close();
      }}
    >
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 bg-[#02030a]/85 backdrop-blur-sm"
      />
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descriptionId}
        tabIndex={-1}
        className="relative z-10 w-full max-w-[36rem] overflow-hidden border border-cyan-400/60 bg-[#04060e] text-cyan-50 shadow-[0_0_0_1px_rgba(255,43,214,0.35),0_0_60px_rgba(34,211,238,0.18)] outline-none motion-safe:animate-fade-in-up"
      >
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-0 opacity-50"
          style={{ backgroundImage: SCANLINE_BACKGROUND }}
        />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute left-0 top-0 z-20 h-3 w-3 border-l-2 border-t-2 border-fuchsia-400"
        />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute right-0 top-0 z-20 h-3 w-3 border-r-2 border-t-2 border-fuchsia-400"
        />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute bottom-0 left-0 z-20 h-3 w-3 border-b-2 border-l-2 border-fuchsia-400"
        />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute bottom-0 right-0 z-20 h-3 w-3 border-b-2 border-r-2 border-fuchsia-400"
        />

        <header className="relative z-10 flex items-center gap-3 border-b border-cyan-400/25 px-4 py-3">
          <div className="shrink-0 border border-cyan-400/40 bg-black/60 p-1.5">
            <AssistantSlime state="welcome" size={56} />
          </div>
          <div className="min-w-0 flex-1">
            <p className="flex items-center gap-2 font-mono text-[9px] uppercase tracking-[0.35em] text-fuchsia-400">
              <span className="inline-block h-1.5 w-1.5 bg-fuchsia-400 motion-safe:animate-pulse" />
              sys.welcome
            </p>
            <h2
              id={titleId}
              className="mt-1 font-mono text-sm font-semibold uppercase tracking-[0.2em] text-cyan-100"
            >
              Daily briefing
            </h2>
          </div>
          <button
            ref={closeRef}
            type="button"
            onClick={close}
            aria-label="Close the daily briefing"
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center border border-cyan-400/40 text-cyan-200 transition-colors hover:bg-cyan-400/10 hover:text-cyan-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </header>

        <div className="relative z-10 max-h-[min(58dvh,30rem)] overflow-y-auto px-4 py-4">
          <p
            id={descriptionId}
            className="text-sm leading-relaxed text-cyan-50/90"
          >
            {brief.greeting}
          </p>
          <div className="mt-4 space-y-3">
            {content ? (
              <>
                {brief.notifications.unread > 0 ? (
                  <WelcomeSection
                    title="Inbox"
                    meta={brief.notifications.unread + " unread"}
                  >
                    <NotificationList items={brief.notifications.items} />
                  </WelcomeSection>
                ) : null}
                {brief.tasks.open > 0 ? (
                  <WelcomeSection
                    title="Tasks"
                    meta={
                      "open " +
                      brief.tasks.open +
                      " · late " +
                      brief.tasks.overdue +
                      " · today " +
                      brief.tasks.dueToday +
                      " · 7d " +
                      brief.tasks.upcoming
                    }
                  >
                    <TaskList items={brief.tasks.items} />
                    <div className="mt-2">
                      <Link
                        href={pathsConfig.app.kanban}
                        className="font-mono text-[10px] uppercase tracking-[0.2em] text-cyan-300 underline-offset-2 hover:text-cyan-200 hover:underline"
                      >
                        open board
                      </Link>
                    </div>
                  </WelcomeSection>
                ) : null}
                {brief.proposals.pending > 0 ? (
                  <WelcomeSection
                    title="Approvals"
                    meta={
                      brief.proposals.pending +
                      " pending · " +
                      brief.proposals.expiringSoon +
                      " expiring"
                    }
                  >
                    <ProposalList items={brief.proposals.items} />
                  </WelcomeSection>
                ) : null}
              </>
            ) : (
              <p className="border border-cyan-400/20 bg-black/30 px-3 py-2 font-mono text-[10px] uppercase tracking-[0.25em] text-cyan-200/70">
                all clear // no pending signals
              </p>
            )}
          </div>
        </div>

        <footer className="relative z-10 flex flex-wrap items-center justify-between gap-2 border-t border-cyan-400/25 px-4 py-3">
          <button
            type="button"
            onClick={disableWelcome}
            className="font-mono text-[10px] uppercase tracking-[0.2em] text-cyan-200/60 underline-offset-4 transition-colors hover:text-cyan-100 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
          >
            disable daily welcome
          </button>
          <button
            type="button"
            onClick={close}
            className="border border-cyan-400/60 bg-cyan-400/10 px-4 py-1.5 font-mono text-[11px] uppercase tracking-[0.3em] text-cyan-100 transition-colors hover:bg-cyan-400/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
          >
            close
          </button>
        </footer>
      </div>
    </div>,
    document.body,
  );
}
