"use client";

import { cn } from "@codevs/ui";
import * as React from "react";

import { AssistantA2UISurface } from "@/components/global/assistant/AssistantA2UISurface";
import type { AssistantVariant } from "@/components/global/assistant/assistant-copy";
import { assistantTheme } from "@/components/global/assistant/assistant-theme";
import {
  buildLinkSurfaceMessages,
  normalizeA2UILinks,
} from "@/components/global/assistant/a2ui/links";
import type { AssistantA2UILink } from "@/components/global/assistant/a2ui/links";
import { resolveAssistantLinkHref } from "@/lib/global/assistant/navigation/links";

export interface AssistantA2UILinkCardProps {
  links: AssistantA2UILink[];
  variant: AssistantVariant;
  className?: string;
}

export function AssistantA2UILinkCard({
  links,
  variant,
  className,
}: AssistantA2UILinkCardProps) {
  const theme = assistantTheme[variant];
  const normalized = normalizeA2UILinks(links);
  const surfaceId = React.useId().replace(/[^A-Za-z0-9_-]/g, "");
  const messages = buildLinkSurfaceMessages(surfaceId, normalized);

  if (normalized.length === 0) return null;

  const fallback = (
    <div
      className={cn(
        "w-full max-w-[92%] space-y-1 rounded-sm border px-3 py-2",
        theme.tool,
        className,
      )}
    >
      {normalized.map((link) => {
        const target = resolveAssistantLinkHref(link.href);
        if (!target) return null;

        return (
          <a
            key={link.href}
            href={target.href}
            className="block text-xs underline underline-offset-2"
            target={target.kind === "external" ? "_blank" : undefined}
            rel={target.kind === "external" ? "noreferrer noopener" : undefined}
          >
            {link.label}
          </a>
        );
      })}
    </div>
  );

  return (
    <AssistantA2UISurface
      surfaceId={surfaceId}
      messages={messages}
      variant={variant}
      fallback={fallback}
      className={className}
    />
  );
}
