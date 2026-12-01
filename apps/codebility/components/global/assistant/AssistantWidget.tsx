"use client";

import { cn } from "@codevs/ui";
import { X } from "lucide-react";
import dynamic from "next/dynamic";
import * as React from "react";
import { createPortal } from "react-dom";

import type { AssistantVariant } from "@/components/global/assistant/assistant-copy";
import { AssistantSlime } from "@/components/global/assistant/AssistantSlime";
import { assistantTheme } from "@/components/global/assistant/assistant-theme";
import { useMenuOpen } from "@/components/global/assistant/use-menu-open";

const AssistantPanel = dynamic(
  () =>
    import("@/components/global/assistant/AssistantPanel").then(
      (module) => module.AssistantPanel,
    ),
  {
    ssr: false,
    loading: () => (
      <div className="fixed bottom-[calc(var(--cb-space-24)+var(--cb-size-56)+var(--cb-space-12))] right-[var(--cb-space-16)] z-[60] h-72 w-[min(24rem,calc(100vw-2rem))] rounded-sm border-2 border-[#22d3ee]/40 bg-[#05070c] motion-safe:animate-pulse" />
    ),
  },
);

const emptySubscribe = () => () => undefined;
const trueSnapshot = () => true;
const falseSnapshot = () => false;
const LAUNCHER_SLIME_SIZE = 52;

export interface AssistantWidgetProps {
  variant: AssistantVariant;
}

export function AssistantWidget({ variant }: AssistantWidgetProps) {
  const menuOpen = useMenuOpen();
  const mounted = React.useSyncExternalStore(
    emptySubscribe,
    trueSnapshot,
    falseSnapshot,
  );
  const [open, setOpen] = React.useState(false);
  const [hovered, setHovered] = React.useState(false);
  const restoreFocusRef = React.useRef<HTMLElement | null>(null);
  const baseId = React.useId();
  const panelId = baseId + "-panel";
  const titleId = baseId + "-title";

  React.useEffect(() => {
    if (menuOpen) setOpen(false);
  }, [menuOpen]);

  React.useEffect(() => {
    if (open) return;

    const target = restoreFocusRef.current;
    if (!target) return;

    restoreFocusRef.current = null;
    target.focus();
  }, [open]);

  if (!mounted || menuOpen) return null;

  const theme = assistantTheme[variant];
  const slimeState = open ? "open" : hovered ? "hover" : "idle";

  return createPortal(
    <>
      {open ? (
        <AssistantPanel
          variant={variant}
          panelId={panelId}
          titleId={titleId}
          onClose={() => setOpen(false)}
        />
      ) : null}
      <button
        type="button"
        aria-label={
          open ? "Close the Codebility assistant" : "Open the Codebility assistant"
        }
        aria-expanded={open}
        aria-controls={panelId}
        onPointerEnter={() => setHovered(true)}
        onPointerLeave={() => setHovered(false)}
        onFocus={() => setHovered(true)}
        onBlur={() => setHovered(false)}
        onClick={() => {
          if (open) {
            setOpen(false);
            return;
          }

          restoreFocusRef.current =
            document.activeElement instanceof HTMLElement
              ? document.activeElement
              : null;
          setOpen(true);
        }}
        className={cn(
          "fixed bottom-[var(--cb-space-24)] right-[var(--cb-space-24)] z-[60] inline-flex h-[var(--cb-size-56)] w-[var(--cb-size-56)] items-center justify-center overflow-hidden rounded-full border-2 transition-transform hover:scale-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2",
          theme.launcher,
        )}
      >
        <AssistantSlime state={slimeState} size={LAUNCHER_SLIME_SIZE} />
        {open ? (
          <>
            <span
              aria-hidden
              className={cn(
                "pointer-events-none absolute inset-0 rounded-full border-2 motion-safe:animate-pulse",
                theme.launcherHud,
              )}
            />
            <span
              aria-hidden
              className={cn(
                "pointer-events-none absolute bottom-1 right-1 inline-flex h-4 w-4 items-center justify-center rounded-full border",
                theme.closeBadge,
              )}
            >
              <X className="h-2.5 w-2.5" />
            </span>
          </>
        ) : null}
      </button>
    </>,
    document.body,
  );
}
