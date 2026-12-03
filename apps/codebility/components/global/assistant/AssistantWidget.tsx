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
import { useAssistantIdentity } from "@/hooks/global/useAssistantIdentity";
import { useMediaQuery } from "@/hooks/global/useMediaQuery";

const AssistantPanel = dynamic(
  () =>
    import("@/components/global/assistant/AssistantPanel").then(
      (module) => module.AssistantPanel,
    ),
  {
    ssr: false,
    loading: () => (
      <div className="fixed bottom-[calc(var(--cb-space-24)+5.5rem)] right-4 z-[60] h-[min(38rem,calc(100dvh-10rem))] w-[min(26rem,calc(100vw-1.5rem))] rounded-[26px] border border-white/10 bg-[#0b0813]/90 motion-safe:animate-pulse mobile:bottom-[calc(5rem+env(safe-area-inset-bottom))] mobile:left-2 mobile:right-auto mobile:h-[min(32rem,calc(100dvh-7rem))] mobile:w-[calc(100vw-1rem)]" />
    ),
  },
);

const emptySubscribe = () => () => undefined;
const trueSnapshot = () => true;
const falseSnapshot = () => false;
const LAUNCHER_SLIME_SIZE = 88;
const COMPACT_LAUNCHER_SLIME_SIZE = 72;
const MOBILE_QUERY = "(min-width: 300px) and (max-width: 639px)";
const BUBBLE_SPACE_QUERY = "(min-height: 13rem)";
const BUBBLE_FIRST_DELAY_MS = 12_000;
const BUBBLE_VISIBLE_MS = 7_000;
const BUBBLE_INTERVAL_MS = 45_000;
const OFFLINE_BUBBLE = "Signal lost. Reconnecting...";
const PEEK_RETURN_MS = 1_600;
const SLIME_HIT_ALPHA = 16;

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

function slimeAlphaAt(
  canvas: HTMLCanvasElement,
  clientX: number,
  clientY: number,
): number | null {
  const bounds = canvas.getBoundingClientRect();
  if (bounds.width <= 0 || bounds.height <= 0) return null;

  const x = (clientX - bounds.left) / bounds.width;
  const y = (clientY - bounds.top) / bounds.height;

  if (x < 0 || x > 1 || y < 0 || y > 1) return 0;

  const context = canvas.getContext("2d");
  if (!context) return null;

  const px = Math.min(
    canvas.width - 1,
    Math.max(0, Math.floor(x * canvas.width)),
  );
  const py = Math.min(
    canvas.height - 1,
    Math.max(0, Math.floor(y * canvas.height)),
  );

  return context.getImageData(px, py, 1, 1).data[3] ?? 0;
}

function isSlimeClick(event: React.MouseEvent<HTMLButtonElement>): boolean {
  if (event.detail === 0) return true;

  const canvas = event.currentTarget.querySelector("canvas");
  if (!canvas) return true;

  const alpha = slimeAlphaAt(canvas, event.clientX, event.clientY);

  return alpha === null || alpha > SLIME_HIT_ALPHA;
}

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

export function AssistantWidget() {
  const { userId } = useAssistantIdentity();
  const mode: AssistantVariant = userId ? "member" : "public";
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
  const hoveredRef = React.useRef(false);
  const pointerFrameRef = React.useRef(0);
  const pendingPointerRef = React.useRef<{
    button: HTMLButtonElement;
    clientX: number;
    clientY: number;
  } | null>(null);
  const baseId = React.useId();
  const panelId = baseId + "-panel";
  const titleId = baseId + "-title";
  const theme = assistantTheme[mode];
  const attentionLines = ATTENTION_LINES[mode];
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

  React.useEffect(() => {
    return () => window.cancelAnimationFrame(pointerFrameRef.current);
  }, []);

  const updateHovered = (next: boolean) => {
    if (next === hoveredRef.current) return;
    hoveredRef.current = next;
    setHovered(next);
  };

  const handlePointerMove = (event: React.PointerEvent<HTMLButtonElement>) => {
    pendingPointerRef.current = {
      button: event.currentTarget,
      clientX: event.clientX,
      clientY: event.clientY,
    };

    if (pointerFrameRef.current !== 0) return;

    pointerFrameRef.current = window.requestAnimationFrame(() => {
      pointerFrameRef.current = 0;
      const pending = pendingPointerRef.current;

      if (!pending) return;

      const canvas = pending.button.querySelector("canvas");
      const alpha = canvas
        ? slimeAlphaAt(canvas, pending.clientX, pending.clientY)
        : null;

      updateHovered(alpha !== null && alpha > SLIME_HIT_ALPHA);
    });
  };

  const handlePointerLeave = () => {
    pendingPointerRef.current = null;
    updateHovered(false);
  };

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
          key={userId ?? "anonymous"}
          variant={mode}
          userId={userId}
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
              "pointer-events-none absolute bottom-full right-0 mb-3 w-max max-w-[min(18rem,calc(100vw-2rem))] whitespace-normal rounded-2xl rounded-br-md border px-3 py-2 text-[11px] leading-snug shadow-[0_12px_36px_-12px_rgba(0,0,0,0.9)] backdrop-blur-xl",
              theme.launcherHud,
            )}
          >
            {bubbleText}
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
          onPointerMove={handlePointerMove}
          onPointerLeave={handlePointerLeave}
          onPointerDown={() => setFocused(false)}
          onFocus={(event) =>
            setFocused(event.currentTarget.matches(":focus-visible"))
          }
          onBlur={() => setFocused(false)}
          onClick={(event) => {
            if (open) {
              setOpen(false);
              return;
            }

            if (!isSlimeClick(event)) return;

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
            "relative flex h-24 w-24 items-center justify-center bg-transparent p-0 transition-transform duration-300 focus-visible:outline-none forced-colors:focus-visible:outline forced-colors:focus-visible:outline-2 forced-colors:focus-visible:outline-offset-4 mobile:h-20 mobile:w-20",
            hovered && "scale-105",
            theme.status,
          )}
          style={{
            cursor: hovered ? "pointer" : "default",
            filter:
              mode === "member"
                ? "drop-shadow(0 18px 30px rgba(34,211,238,0.22))"
                : "drop-shadow(0 18px 30px rgba(151,71,255,0.26))",
          }}
        >
          <AssistantSlime
            state={slimeState}
            expression={slimeExpression}
            disconnected={disconnected}
            focused={focused}
            peeked={peeked}
            size={compact ? COMPACT_LAUNCHER_SLIME_SIZE : LAUNCHER_SLIME_SIZE}
            className="relative"
          />
        </button>
      </div>
    </>,
    document.body,
  );
}
