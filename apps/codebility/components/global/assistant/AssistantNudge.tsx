"use client";

import { cn } from "@codevs/ui";
import { X } from "lucide-react";

import type { AssistantVariant } from "@/components/global/assistant/assistant-copy";
import { assistantTheme } from "@/components/global/assistant/assistant-theme";

export interface AssistantNudgeProps {
  text: string;
  variant: AssistantVariant;
  offline?: boolean;
  onOpen?: () => void;
  onDismiss?: () => void;
}

export function AssistantNudge({
  text,
  variant,
  offline = false,
  onOpen,
  onDismiss,
}: AssistantNudgeProps) {
  const theme = assistantTheme[variant];

  return (
    <div
      role="status"
      aria-live="polite"
      className={cn(
        "absolute bottom-full right-0 mb-3 w-max max-w-[min(17rem,calc(100vw-2rem))] whitespace-normal",
        offline ? "pointer-events-none" : "pointer-events-auto",
      )}
    >
      <div
        className={cn(
          "relative rounded-[var(--cb-radius-16)] border text-[12px] leading-snug backdrop-blur-xl motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-bottom-1 motion-safe:duration-200",
          "shadow-[0_20px_44px_-22px_color-mix(in_srgb,var(--cb-primary)_70%,transparent)]",
          theme.launcherHud,
          "border-[color:var(--cb-pill-border)]",
        )}
      >
        {offline ? (
          <p className="px-3.5 py-2.5">{text}</p>
        ) : (
          <>
            <button
              type="button"
              onClick={onOpen}
              className="block w-full rounded-[var(--cb-radius-16)] px-3.5 py-2.5 pr-9 text-left transition-colors hover:bg-[color:var(--cb-glass-hover)] hover:text-[color:var(--cb-white)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[color:var(--cb-ring)]"
            >
              {text}
            </button>
            <button
              type="button"
              onClick={onDismiss}
              aria-label="Dismiss MOCHI tip"
              className="absolute right-1.5 top-1.5 inline-flex h-6 w-6 items-center justify-center rounded-full text-[color:var(--cb-text-decorative)] transition-colors hover:bg-[color:var(--cb-glass-hover)] hover:text-[color:var(--cb-text)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--cb-ring)]"
            >
              <X aria-hidden className="h-3.5 w-3.5" />
            </button>
          </>
        )}
        <span
          aria-hidden
          className="pointer-events-none absolute -bottom-[5px] right-8 h-2.5 w-2.5 rotate-45 border-b border-r border-[color:var(--cb-pill-border)] bg-inherit"
        />
      </div>
    </div>
  );
}
