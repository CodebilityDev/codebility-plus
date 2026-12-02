"use client";

import { A2uiSurface } from "@a2ui/react";
import type { ReactCatalogComponent } from "@a2ui/react";
import type { ActionPayload } from "@a2ui/web_core";
import type { SurfaceModel } from "@a2ui/web_core";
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
import { assistantTheme } from "@/components/global/assistant/assistant-theme";
import {
  A2UI_LINK_ACTION,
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

type A2UISurfaceModel = SurfaceModel<ReactCatalogComponent>;

const SURFACE_STYLE = {
  "--a2ui-color-background": "#05070c",
  "--a2ui-color-on-background": "#d7f8ff",
  "--a2ui-color-surface": "#071018",
  "--a2ui-color-on-surface": "#d7f8ff",
  "--a2ui-color-primary": "#22d3ee",
  "--a2ui-color-on-primary": "#041018",
  "--a2ui-color-secondary": "#111827",
  "--a2ui-color-on-secondary": "#d7f8ff",
  "--a2ui-color-border": "#164e63",
  "--a2ui-color-input": "#071018",
  "--a2ui-color-on-input": "#d7f8ff",
  "--a2ui-border-radius": "0.125rem",
} as React.CSSProperties;

export function AssistantA2UILinkCard({
  links,
  variant,
  className,
}: AssistantA2UILinkCardProps) {
  const router = useRouter();
  const theme = assistantTheme[variant];
  const normalized = normalizeA2UILinks(links);
  const linksKey = JSON.stringify(normalized);
  const surfaceId = React.useId().replace(/[^A-Za-z0-9_-]/g, "");
  const [surfaces, setSurfaces] = React.useState<A2UISurfaceModel[]>([]);
  const [failed, setFailed] = React.useState(false);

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

  React.useEffect(() => {
    injectBasicCatalogStyles();
    setMarkdownRenderer(renderMarkdown);
  }, []);

  React.useEffect(() => {
    const messages = buildLinkSurfaceMessages(
      surfaceId,
      JSON.parse(linksKey) as AssistantA2UILink[],
    );
    const sync = () =>
      setSurfaces(Array.from(processor.getSurfaces().values()));
    const created = processor.onSurfaceCreated(sync);
    const deleted = processor.onSurfaceDeleted(sync);

    try {
      if (!processor.getSurfaces().has(surfaceId)) {
        processor.processMessages(messages);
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
  }, [linksKey, processor, surfaceId]);

  if (normalized.length === 0) return null;

  if (failed || surfaces.length === 0) {
    return (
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
  }

  return (
    <div
      className={cn("a2ui-dark w-full max-w-[92%] space-y-2", className)}
      style={SURFACE_STYLE}
    >
      {surfaces.map((surface) => (
        <A2uiSurface key={surface.id} surface={surface} />
      ))}
    </div>
  );
}
