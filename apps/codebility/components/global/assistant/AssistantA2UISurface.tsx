"use client";

import { A2uiSurface } from "@a2ui/react";
import type { ReactCatalogComponent } from "@a2ui/react";
import type { ActionPayload } from "@a2ui/web_core";
import type { ProcessableMessagePayload, SurfaceModel } from "@a2ui/web_core";
import { MessageProcessor } from "@a2ui/web_core";
import {
  basicCatalog,
  injectBasicCatalogStyles,
  setMarkdownRenderer,
} from "@a2ui/web_core/catalogs/basic/v1";
import { renderMarkdown } from "@a2ui/markdown-it";
import { cn } from "@codevs/ui";
import { useRouter } from "next/navigation";
import * as React from "react";

import type { AssistantVariant } from "@/components/global/assistant/assistant-copy";
import { A2UI_LINK_ACTION } from "@/components/global/assistant/a2ui/links";
import { resolveAssistantLinkHref } from "@/lib/global/assistant/navigation/links";

export interface AssistantA2UISurfaceProps {
  surfaceId: string;
  messages: ProcessableMessagePayload;
  variant: AssistantVariant;
  fallback: React.ReactNode;
  className?: string;
}

type A2UISurfaceModel = SurfaceModel<ReactCatalogComponent>;

const SURFACE_BASE = {
  "--a2ui-color-background": "transparent",
  "--a2ui-color-surface": "rgba(255,255,255,0.045)",
  "--a2ui-color-secondary": "rgba(255,255,255,0.08)",
  "--a2ui-color-secondary-hover": "rgba(255,255,255,0.14)",
  "--a2ui-color-on-secondary": "#f6f2ff",
  "--a2ui-color-border": "rgba(255,255,255,0.09)",
  "--a2ui-color-input": "rgba(255,255,255,0.05)",
  "--a2ui-color-on-input": "#f6f2ff",
  "--a2ui-border-radius": "1rem",
  "--a2ui-font-family-title": "inherit",
  "--a2ui-font-size": "13px",
  "--a2ui-font-size-m": "13px",
  "--a2ui-font-size-s": "12px",
  "--a2ui-font-size-xs": "11px",
  "--a2ui-font-size-l": "15px",
  "--a2ui-line-height-body": "1.5",
  "--a2ui-spacing-m": "10px",
  "--a2ui-spacing-l": "14px",
  "--a2ui-spacing-s": "8px",
  "--a2ui-row-gap": "10px",
  "--a2ui-column-gap": "6px",
  "--a2ui-card-padding": "12px",
  "--a2ui-card-margin": "0",
  "--a2ui-card-border-radius": "1rem",
  "--a2ui-card-background": "rgba(255,255,255,0.045)",
  "--a2ui-card-border": "1px solid rgba(255,255,255,0.09)",
  "--a2ui-card-box-shadow": "0 18px 40px -32px rgba(0,0,0,0.85)",
  "--a2ui-button-padding": "7px 14px",
  "--a2ui-button-margin": "0",
  "--a2ui-button-border-radius": "999px",
  "--a2ui-button-background": "rgba(255,255,255,0.08)",
  "--a2ui-button-font-weight": "500",
  "--a2ui-text-color-text": "rgba(255,255,255,0.86)",
  "--a2ui-text-caption-color": "rgba(255,255,255,0.48)",
  "--a2ui-image-avatar-size": "40px",
  "--a2ui-image-border-radius": "999px",
} as React.CSSProperties;

if (typeof document !== "undefined") {
  injectBasicCatalogStyles();
  setMarkdownRenderer(renderMarkdown);
}

const SURFACE_STYLES = {
  public: {
    ...SURFACE_BASE,
    "--a2ui-color-on-background": "#f6f2ff",
    "--a2ui-color-on-surface": "#f6f2ff",
    "--a2ui-color-primary": "#a78bfa",
    "--a2ui-color-primary-hover": "#c4b5fd",
    "--a2ui-color-on-primary": "#120a26",
    "--a2ui-card-border": "1px solid rgba(167,139,250,0.16)",
  },
  member: {
    ...SURFACE_BASE,
    "--a2ui-color-on-background": "#ecfdff",
    "--a2ui-color-on-surface": "#ecfdff",
    "--a2ui-color-primary": "#22d3ee",
    "--a2ui-color-primary-hover": "#67e8f9",
    "--a2ui-color-on-primary": "#031215",
    "--a2ui-card-border": "1px solid rgba(34,211,238,0.16)",
  },
} as Record<AssistantVariant, React.CSSProperties>;

export function AssistantA2UISurface({
  surfaceId,
  messages,
  variant,
  fallback,
  className,
}: AssistantA2UISurfaceProps) {
  const router = useRouter();
  const messagesKey = JSON.stringify(messages);

  const [processor] = React.useState(
    () =>
      new MessageProcessor<ReactCatalogComponent>(
        [basicCatalog],
        (action: ActionPayload) => {
          if (action.name !== A2UI_LINK_ACTION) return;

          const href = action.context.href;
          if (typeof href !== "string") return;

          const target = resolveAssistantLinkHref(href);
          if (!target) return;

          if (target.kind === "internal") {
            router.push(target.href);
            return;
          }

          window.open(target.href, "_blank", "noopener,noreferrer");
        },
      ),
  );

  const [initial] = React.useState(() => {
    try {
      processor.processMessages(
        JSON.parse(messagesKey) as ProcessableMessagePayload,
      );

      return {
        surfaces: Array.from(processor.getSurfaces().values()),
        failed: false,
      };
    } catch {
      return { surfaces: [] as A2UISurfaceModel[], failed: true };
    }
  });

  const [surfaces, setSurfaces] =
    React.useState<A2UISurfaceModel[]>(initial.surfaces);
  const [failed, setFailed] = React.useState(initial.failed);

  React.useEffect(() => {
    const parsed = JSON.parse(messagesKey) as ProcessableMessagePayload;
    const sync = () =>
      setSurfaces(Array.from(processor.getSurfaces().values()));
    const created = processor.onSurfaceCreated(sync);
    const deleted = processor.onSurfaceDeleted(sync);

    try {
      if (!processor.getSurfaces().has(surfaceId)) {
        processor.processMessages(parsed);
      }
      setFailed(false);
    } catch {
      setFailed(true);
    }

    sync();

    return () => {
      created.unsubscribe();
      deleted.unsubscribe();
    };
  }, [messagesKey, processor, surfaceId]);

  if (failed || surfaces.length === 0) {
    return <>{fallback}</>;
  }

  return (
    <div
      className={cn("a2ui-dark w-full max-w-[92%] space-y-2", className)}
      style={SURFACE_STYLES[variant]}
      data-assistant-a2ui={variant}
    >
      {surfaces.map((surface) => (
        <A2uiSurface key={surface.id} surface={surface} />
      ))}
    </div>
  );
}
