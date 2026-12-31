"use client";

import { cn } from "@codevs/ui";
import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
import * as React from "react";
import { createPortal } from "react-dom";

import { AssistantNudge } from "@/components/global/assistant/AssistantNudge";
import type { AssistantVariant } from "@/components/global/assistant/assistant-copy";
import type {
  NudgeState,
  NudgeStorage,
} from "@/components/global/assistant/assistant-nudge";
import {
  canShowNudge,
  dismissNudgeForSession,
  getNudgeStorage,
  markNudgeShown,
  nextNudgeDelayMs,
  NUDGE_INTERVAL_MS,
  NUDGE_VISIBLE_MS,
  nudgePhrase,
  readNudgeState,
} from "@/components/global/assistant/assistant-nudge";
import type {
  AssistantChatStatus,
  AssistantConnectionErrors,
} from "@/components/global/assistant/AssistantPanel";
import { AssistantSlime } from "@/components/global/assistant/AssistantSlime";
import type {
  AssistantSlimeExpression,
  AssistantSlimeState,
} from "@/components/global/assistant/AssistantSlime";
import { getAssistantLauncherPositionClass } from "@/components/global/assistant/assistant-launcher-position";
import {
  ASSISTANT_MOBILE_FULLSCREEN_CLASS,
  ASSISTANT_MOBILE_QUERY,
  shouldShowAssistantLauncher,
} from "@/components/global/assistant/assistant-mobile-layout";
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
      <div
        className={cn(
          "fixed bottom-[calc(var(--cb-space-24)+5.5rem)] right-4 z-[60] h-[min(38rem,calc(100dvh-10rem))] w-[min(26rem,calc(100vw-1.5rem))] rounded-[26px] border border-white/10 bg-[#0b0813]/90 motion-safe:animate-pulse mobile:bg-[#0b0813]",
          ASSISTANT_MOBILE_FULLSCREEN_CLASS,
        )}
      />
    ),
  },
);

const emptySubscribe = () => () => undefined;
const trueSnapshot = () => true;
const falseSnapshot = () => false;
const LAUNCHER_SLIME_SIZE = 88;
const COMPACT_LAUNCHER_SLIME_SIZE = 72;
const BUBBLE_SPACE_QUERY = "(min-height: 13rem)";
const OFFLINE_BUBBLE = "Signal lost. Reconnecting...";
const PEEK_RETURN_MS = 1_600;
const SLIME_HIT_ALPHA = 16;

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

export function AssistantWidget({
  mobileBottomOffset = false,
}: {
  mobileBottomOffset?: boolean;
} = {}) {
  const { userId } = useAssistantIdentity();
  const pathname = usePathname();
  const mode: AssistantVariant = userId ? "member" : "public";
  const baseId = React.useId();
  const panelId = baseId + "-panel";
  const titleId = baseId + "-title";
  const menuOpen = useMenuOpen(panelId);
  const compact = useMediaQuery(ASSISTANT_MOBILE_QUERY);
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
  const [initialNudge] = React.useState(() => {
    const storage = getNudgeStorage();
    return { storage, state: readNudgeState(storage) };
  });
  const [nudge, setNudge] = React.useState<string | null>(null);
  const [nudgeDismissed, setNudgeDismissed] = React.useState(
    initialNudge.state.dismissed,
  );
  const [launcherHovered, setLauncherHovered] = React.useState(false);
  const [peeked, setPeeked] = React.useState(true);
  const restoreFocusRef = React.useRef<HTMLElement | null>(null);
  const launcherRef = React.useRef<HTMLButtonElement>(null);
  const peekTimerRef = React.useRef(0);
  const nudgeStorageRef = React.useRef<NudgeStorage | null>(
    initialNudge.storage,
  );
  const nudgeStateRef = React.useRef<NudgeState>(initialNudge.state);
  const nudgeIndexRef = React.useRef(0);
  const nudgeShownRef = React.useRef(initialNudge.state.count);
  const hoveredRef = React.useRef(false);
  const pointerFrameRef = React.useRef(0);
  const pendingPointerRef = React.useRef<{
    button: HTMLButtonElement;
    clientX: number;
    clientY: number;
  } | null>(null);
  const theme = assistantTheme[mode];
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

    if (
      target !== document.body &&
      target !== document.documentElement &&
      target.isConnected
    ) {
      target.focus();
      return;
    }

    launcherRef.current?.focus();
  }, [open]);

  React.useEffect(() => {
    setNudge(null);

    if (
      nudgeDismissed ||
      open ||
      hovered ||
      focused ||
      launcherHovered ||
      menuOpen ||
      !online ||
      !bubbleHasSpace
    ) {
      return;
    }

    if (!canShowNudge(nudgeStateRef.current)) return;

    let showTimer = 0;
    let hideTimer = 0;
    let cycleTimer = 0;

    const show = () => {
      const current = nudgeStateRef.current;

      if (!canShowNudge(current)) return;

      setNudge(nudgePhrase(mode, nudgeIndexRef.current));
      nudgeIndexRef.current += 1;
      nudgeShownRef.current += 1;
      nudgeStateRef.current = markNudgeShown(
        nudgeStorageRef.current,
        current,
      );
      hideTimer = window.setTimeout(() => setNudge(null), NUDGE_VISIBLE_MS);

      if (canShowNudge(nudgeStateRef.current)) {
        cycleTimer = window.setTimeout(show, NUDGE_INTERVAL_MS);
      }
    };

    showTimer = window.setTimeout(show, nextNudgeDelayMs(nudgeShownRef.current));

    return () => {
      window.clearTimeout(showTimer);
      window.clearTimeout(hideTimer);
      window.clearTimeout(cycleTimer);
    };
  }, [
    bubbleHasSpace,
    focused,
    hovered,
    launcherHovered,
    menuOpen,
    mode,
    nudgeDismissed,
    online,
    open,
  ]);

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

  const closePanel = React.useCallback(() => setOpen(false), [setOpen]);

  const openAssistant = React.useCallback(
    (restoreFocus: HTMLElement | null) => {
      setPeeked(false);
      setChatStatus("ready");
      setChatError(false);
      setUnavailable(false);
      setHistoryError(false);
      restoreFocusRef.current = restoreFocus;
      setOpen(true);
    },
    [setOpen],
  );

  const handleNudgeOpen = React.useCallback(() => {
    openAssistant(launcherRef.current);
  }, [openAssistant]);

  const handleNudgeDismiss = React.useCallback(() => {
    nudgeStateRef.current = dismissNudgeForSession(
      nudgeStorageRef.current,
      nudgeStateRef.current,
    );
    setNudgeDismissed(true);
    setNudge(null);
    launcherRef.current?.focus();
  }, []);

  const setLauncherNode = React.useCallback(
    (node: HTMLButtonElement | null) => {
      launcherRef.current = node;

      if (!node) {
        window.cancelAnimationFrame(pointerFrameRef.current);
      }
    },
    [],
  );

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
    setLauncherHovered(false);
    updateHovered(false);
  };

  if (!mounted || menuOpen || pathname.startsWith("/mochi")) return null;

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
  const connectionNotice =
    !open && !interacting && disconnected && bubbleHasSpace && peeked
      ? OFFLINE_BUBBLE
      : null;
  const showLauncher = shouldShowAssistantLauncher({ compact, open });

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
      {showLauncher ? (
        <div
          className={cn(
            "fixed bottom-[var(--cb-space-24)] right-0 z-[60] mobile:right-0",
            getAssistantLauncherPositionClass(mobileBottomOffset),
            theme.status,
          )}
        >
        {connectionNotice ? (
          <AssistantNudge text={connectionNotice} variant={mode} offline />
        ) : nudge && bubbleHasSpace ? (
          <AssistantNudge
            text={nudge}
            variant={mode}
            onOpen={handleNudgeOpen}
            onDismiss={handleNudgeDismiss}
          />
        ) : null}
        <button
          ref={setLauncherNode}
          type="button"
          aria-label={open ? "Close MOCHI" : "Open MOCHI"}
          aria-expanded={open}
          aria-controls={panelId}
          onPointerEnter={() => setLauncherHovered(true)}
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

            openAssistant(
              document.activeElement instanceof HTMLElement
                ? document.activeElement
                : null,
            );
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
      ) : null}
    </>,
    document.body,
  );
}
