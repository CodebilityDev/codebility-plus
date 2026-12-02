import type { UIMessage } from "ai";

import { resolveAssistantLinkHref } from "@/lib/global/assistant/navigation/links";

export interface AssistantNavigationLink {
  href: string;
  label: string;
  autoOpen: boolean;
}

export interface AssistantAutoOpenTarget {
  toolCallId: string;
  href: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function readNavigationOutput(
  output: unknown,
): AssistantNavigationLink | null {
  if (!isRecord(output) || !isRecord(output.data)) return null;

  const { href, label, autoOpen } = output.data;

  if (typeof href !== "string" || typeof label !== "string") return null;

  const trimmedLabel = label.trim();

  if (!trimmedLabel) return null;

  const target = resolveAssistantLinkHref(href);

  if (!target) return null;

  if (target.kind !== "internal") return null;

  return { href: target.href, label: trimmedLabel, autoOpen: autoOpen === true };
}

function openPageOutput(
  part: unknown,
): { toolCallId: string; output: unknown } | null {
  if (!isRecord(part)) return null;

  const name =
    part.type === "dynamic-tool"
      ? part.toolName
      : typeof part.type === "string" && part.type.startsWith("tool-")
        ? part.type.slice(5)
        : null;

  if (name !== "openPage") return null;
  if (part.state !== "output-available") return null;
  if (typeof part.toolCallId !== "string" || !part.toolCallId) return null;

  return { toolCallId: part.toolCallId, output: part.output };
}

export interface AssistantLinksOutput {
  links: { href: string; label: string }[];
}

export function readLinksOutput(output: unknown): AssistantLinksOutput | null {
  if (!isRecord(output) || !isRecord(output.data)) return null;

  const raw = output.data.links;
  if (!Array.isArray(raw) || raw.length === 0) return null;

  const links: { href: string; label: string }[] = [];

  for (const entry of raw) {
    if (!isRecord(entry)) continue;

    const label = typeof entry.label === "string" ? entry.label.trim() : "";
    const href = typeof entry.href === "string" ? entry.href.trim() : "";
    if (!label || !href) continue;

    const target = resolveAssistantLinkHref(href);
    if (!target) continue;

    links.push({ href: target.href, label });
  }

  return links.length > 0 ? { links: links.slice(0, 5) } : null;
}

export function collectAutoOpenTargets(
  messages: UIMessage[],
  opened: ReadonlySet<string>,
): AssistantAutoOpenTarget[] {
  const targets: AssistantAutoOpenTarget[] = [];
  const seen = new Set<string>();

  for (const message of messages) {
    for (const part of message.parts) {
      const entry = openPageOutput(part);

      if (
        !entry ||
        opened.has(entry.toolCallId) ||
        seen.has(entry.toolCallId)
      ) {
        continue;
      }

      const navigation = readNavigationOutput(entry.output);

      if (!navigation?.autoOpen) continue;

      seen.add(entry.toolCallId);
      targets.push({ toolCallId: entry.toolCallId, href: navigation.href });
    }
  }

  return targets;
}
