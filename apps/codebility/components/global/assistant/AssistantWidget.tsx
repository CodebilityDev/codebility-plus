"use client";

import { cn } from "@codevs/ui";
import dynamic from "next/dynamic";
import * as React from "react";
import { createPortal } from "react-dom";

import type { AssistantVariant } from "@/components/global/assistant/assistant-copy";
import type {
  AssistantChatStatus,
  AssistantConnectionErrors,
} from "@/components/global/assistant/AssistantPanel";
import { AssistantSlime } from "@/components/global/assistant/AssistantSlime";
import type {
  AssistantSlimeExpression,
  AssistantSlimeState,
} from "@/components/global/assistant/AssistantSlime";
import { assistantTheme } from "@/components/global/assistant/assistant-theme";
import { useMenuOpen } from "@/components/global/assistant/use-menu-open";
import { useMediaQuery } from "@/hooks/global/useMediaQuery";

const AssistantPanel = dynamic(
  () =>
    import("@/components/global/assistant/AssistantPanel").then(
      (module) => module.AssistantPanel,
    ),
  {
    ssr: false,
    loading: () => (
      <div className="fixed bottom-[calc(var(--cb-space-24)+6rem+var(--cb-space-12))] right-[var(--cb-space-16)] z-[60] h-72 w-[min(24rem,calc(100vw-2rem))] rounded-sm border-2 border-[#22d3ee]/40 bg-[#05070c] motion-safe:animate-pulse mobile:bottom-[calc(6rem+env(safe-area-inset-bottom))] mobile:left-2 mobile:right-auto mobile:h-[min(30rem,calc(100dvh-7rem))] mobile:w-[calc(100vw-1rem)]" />
    ),
  },
);

const emptySubscribe = () => () => undefined;
const trueSnapshot = () => true;
const falseSnapshot = () => false;
const LAUNCHER_SLIME_SIZE = 96;
const COMPACT_LAUNCHER_SLIME_SIZE = 80;
const MOBILE_QUERY = "(min-width: 300px) and (max-width: 639px)";
const BUBBLE_SPACE_QUERY = "(min-height: 13rem)";
const BUBBLE_FIRST_DELAY_MS = 12_000;
const BUBBLE_VISIBLE_MS = 7_000;
const BUBBLE_INTERVAL_MS = 45_000;
const OFFLINE_BUBBLE = "Signal lost. Reconnecting...";
const PEEK_RETURN_MS = 1_600;

const ATTENTION_LINES: Record<AssistantVariant, readonly string[]> = {
  member: [
    "Need a hand?",
    "Ask me about your tasks.",
    "I can open pages for you.",
    "Try: my tasks",
  ],
  public: [
    "Need a hand?",
    "Ask about Codebility.",
    "I can answer questions.",
    "Try: services",
  ],
};

function subscribeOnline(onChange: () => void) {
  window.addEventListener("online", onChange);
  window.addEventListener("offline", onChange);

  return () => {
    window.removeEventListener("online", onChange);
    window.removeEventListener("offline", onChange);
  };
}

function getOnlineSnapshot() {
  return navigator.onLine;
}

function getServerOnlineSnapshot() {
  return true;
}

export interface AssistantWidgetProps {
  variant: AssistantVariant;
}

export function AssistantWidget({ variant }: AssistantWidgetProps) {
  const menuOpen = useMenuOpen();
  const compact = useMediaQuery(MOBILE_QUERY);
  const bubbleHasSpace = useMediaQuery(BUBBLE_SPACE_QUERY);
  const mounted = React.useSyncExternalStore(
    emptySubscribe,
    trueSnapshot,
    falseSnapshot,
  );
  const online = React.useSyncExternalStore(
    subscribeOnline,
    getOnlineSnapshot,
    getServerOnlineSnapshot,
  );
  const [open, setOpen] = React.useState(false);
  const [hovered, setHovered] = React.useState(false);
  const [focused, setFocused] = React.useState(false);
  const [chatStatus, setChatStatus] =
    React.useState<AssistantChatStatus>("ready");
  const [chatError, setChatError] = React.useState(false);
  const [unavailable, setUnavailable] = React.useState(false);
  const [historyError, setHistoryError] = React.useState(false);
  const [bubble, setBubble] = React.useState<string | null>(null);
  const [peeked, setPeeked] = React.useState(true);
  const restoreFocusRef = React.useRef<HTMLElement | null>(null);
  const peekTimerRef = React.useRef(0);
  const bubbleIndexRef = React.useRef(0);
  const baseId = React.useId();
  const panelId = baseId + "-panel";
  const titleId = baseId + "-title";
  const theme = assistantTheme[variant];
  const attentionLines = ATTENTION_LINES[variant];
  const interacting = hovered || focused;

  React.useEffect(() => {
    if (menuOpen) setOpen(false);
  }, [menuOpen]);

  React.useEffect(() => {
    window.clearTimeout(peekTimerRef.current);

    if (open) {
      setPeeked(false);
      return;
    }

    if (peeked) return;

    peekTimerRef.current = window.setTimeout(
      () => setPeeked(true),
      PEEK_RETURN_MS,
    );

    return () => window.clearTimeout(peekTimerRef.current);
  }, [open, peeked]);

  React.useEffect(() => {
    if (open) return;

    const target = restoreFocusRef.current;
    if (!target) return;

    restoreFocusRef.current = null;
    target.focus();
  }, [open]);

  React.useEffect(() => {
    setBubble(null);

    if (open || interacting || !online || peeked) return;

    let hideTimer = 0;
    let cycleTimer = 0;

    const show = () => {
      const index = bubbleIndexRef.current % attentionLines.length;
      bubbleIndexRef.current += 1;
      setBubble(attentionLines[index] ?? null);
      hideTimer = window.setTimeout(() => setBubble(null), BUBBLE_VISIBLE_MS);
      cycleTimer = window.setTimeout(show, BUBBLE_INTERVAL_MS);
    };

    const firstTimer = window.setTimeout(show, BUBBLE_FIRST_DELAY_MS);

    return () => {
      window.clearTimeout(firstTimer);
      window.clearTimeout(hideTimer);
      window.clearTimeout(cycleTimer);
    };
  }, [attentionLines, interacting, online, open, peeked]);

  const handleChatStatusChange = React.useCallback(
    (status: AssistantChatStatus) => setChatStatus(status),
    [],
  );

  const handleConnectionErrorsChange = React.useCallback(
    (errors: AssistantConnectionErrors) => {
      setChatError(errors.chat);
      setUnavailable(errors.unavailable);
      setHistoryError(errors.history);
    },
    [],
  );

  const closePanel = React.useCallback(() => setOpen(false), []);

  if (!mounted || menuOpen) return null;

  const busy = chatStatus === "submitted" || chatStatus === "streaming";
  const disconnected = !online;
  const troubled =
    chatError || unavailable || historyError || chatStatus === "error";
  const slimeState: AssistantSlimeState = open
    ? "open"
    : interacting
      ? "hover"
      : "idle";
  const slimeExpression: AssistantSlimeExpression = disconnected
    ? "melted"
    : open
      ? troubled
        ? "confused"
        : busy
          ? "talking"
          : "happy"
      : interacting
        ? "curious"
        : "neutral";
  const bubbleText =
    open || interacting || peeked
      ? null
      : disconnected
        ? OFFLINE_BUBBLE
        : bubble;

  return createPortal(
    <>
      {open ? (
        <AssistantPanel
          variant={variant}
          panelId={panelId}
          titleId={titleId}
          onClose={closePanel}
          onChatStatusChange={handleChatStatusChange}
          onConnectionErrorsChange={handleConnectionErrorsChange}
        />
      ) : null}
      <div
        className={cn(
          "fixed bottom-[var(--cb-space-24)] right-0 z-[60] mobile:bottom-[calc(0.5rem+env(safe-area-inset-bottom))] mobile:right-0",
          theme.status,
        )}
      >
        {bubbleText && bubbleHasSpace ? (
          <div
            role="status"
            aria-live="polite"
            className={cn(
              "pointer-events-none absolute bottom-full right-0 mb-3 w-max max-w-[min(18rem,calc(100vw-2rem))] whitespace-normal border-2 border-current bg-[#05070c] px-2.5 py-1.5 font-mono text-[10px] uppercase leading-snug tracking-[0.15em] shadow-[0_0_18px_rgba(0,0,0,0.65)]",
              theme.status,
            )}
          >
            {bubbleText}
            <span
              aria-hidden
              className="absolute bottom-[-5px] right-[42px] box-border h-2 w-2 rotate-45 border-b-2 border-r-2 border-current bg-[#05070c] mobile:right-[34px]"
            />
          </div>
        ) : null}
        <button
          type="button"
          aria-label={
            open
              ? "Close the Codebility assistant"
              : "Open the Codebility assistant"
          }
          aria-expanded={open}
          aria-controls={panelId}
          onPointerEnter={() => setHovered(true)}
          onPointerLeave={() => setHovered(false)}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          onClick={() => {
            if (open) {
              setOpen(false);
              return;
            }

            setPeeked(false);
            setChatStatus("ready");
            setChatError(false);
            setUnavailable(false);
            setHistoryError(false);
            restoreFocusRef.current =
              document.activeElement instanceof HTMLElement
                ? document.activeElement
                : null;
            setOpen(true);
          }}
          className={cn(
            "flex h-24 w-24 items-center justify-center bg-transparent p-0 transition-transform hover:scale-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-current mobile:h-20 mobile:w-20",
            theme.status,
          )}
        >
          <AssistantSlime
            state={slimeState}
            expression={slimeExpression}
            disconnected={disconnected}
            peeked={peeked}
            size={compact ? COMPACT_LAUNCHER_SLIME_SIZE : LAUNCHER_SLIME_SIZE}
          />
        </button>
      </div>
    </>,
    document.body,
  );
}
