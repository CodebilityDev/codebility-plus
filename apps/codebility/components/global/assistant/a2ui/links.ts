import { basicCatalog } from "@a2ui/web_core/catalogs/basic/v1";
import type { ProcessableMessagePayload } from "@a2ui/web_core";

import { resolveAssistantLinkHref } from "@/lib/global/assistant/navigation/links";

export interface AssistantA2UILink {
  href: string;
  label: string;
}

export const A2UI_LINK_ACTION = "assistant.openLink";

function safeLink(link: AssistantA2UILink): AssistantA2UILink | null {
  const label = link.label.trim();
  if (!label) return null;

  const target = resolveAssistantLinkHref(link.href);
  if (!target) return null;

  return { href: target.href, label };
}

export function normalizeA2UILinks(links: AssistantA2UILink[]): AssistantA2UILink[] {
  const seen = new Set<string>();
  const normalized: AssistantA2UILink[] = [];

  for (const link of links) {
    const safe = safeLink(link);
    if (!safe || seen.has(safe.href)) continue;

    seen.add(safe.href);
    normalized.push(safe);
  }

  return normalized.slice(0, 5);
}

export function buildLinkSurfaceMessages(
  surfaceId: string,
  links: AssistantA2UILink[],
): ProcessableMessagePayload {
  const normalized = normalizeA2UILinks(links);
  const components: Record<string, unknown>[] = [
    {
      id: "root",
      component: "Column",
      children: normalized.map((_, index) => "link" + index),
    },
  ];

  normalized.forEach((link, index) => {
    const cardId = "link" + index;
    const contentId = "linkContent" + index;
    const titleId = "linkTitle" + index;
    const urlId = "linkUrl" + index;
    const buttonId = "linkButton" + index;
    const buttonLabelId = "linkButtonLabel" + index;

    components.push(
      { id: cardId, component: "Card", child: contentId },
      {
        id: contentId,
        component: "Column",
        children: [titleId, urlId, buttonId],
      },
      { id: titleId, component: "Text", text: "**" + link.label + "**" },
      { id: urlId, component: "Text", text: link.href, variant: "caption" },
      {
        id: buttonId,
        component: "Button",
        variant: "primary",
        child: buttonLabelId,
        action: {
          event: {
            name: A2UI_LINK_ACTION,
            context: { href: link.href },
          },
        },
      },
      { id: buttonLabelId, component: "Text", text: "Open" },
    );
  });

  return [
    {
      version: "1.0",
      createSurface: {
        surfaceId,
        catalogId: basicCatalog.id,
        components,
      },
    },
  ] as ProcessableMessagePayload;
}
