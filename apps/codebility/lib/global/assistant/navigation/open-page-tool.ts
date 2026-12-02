import { tool } from "ai";
import { z } from "zod";

import {
  NAVIGATION_PAGES,
  resolveNavigation,
} from "@/lib/global/assistant/navigation/registry";
import type { NavigationFailureCode } from "@/lib/global/assistant/navigation/registry";
import { resolveAssistantLinkHref } from "@/lib/global/assistant/navigation/links";
import { AssistantToolError } from "@/lib/global/assistant/tooling/contracts";
import type {
  AssistantToolContext,
  AssistantToolErrorCode,
} from "@/lib/global/assistant/tooling/contracts";
import { runTool } from "@/lib/global/assistant/tooling/response";

const FAILURE_CODES: Record<NavigationFailureCode, AssistantToolErrorCode> = {
  UNKNOWN_PAGE: "VALIDATION_FAILED",
  MISSING_ID: "VALIDATION_FAILED",
  INVALID_ID: "VALIDATION_FAILED",
  FORBIDDEN_ROLE: "FORBIDDEN_ROLE",
  FORBIDDEN_PROJECT: "FORBIDDEN_PROJECT",
};

const openPageSchema = z.object({
  page: z
    .enum(NAVIGATION_PAGES)
    .describe("The page to open. Never pass a URL."),
  id: z
    .string()
    .trim()
    .min(1)
    .max(100)
    .optional()
    .describe("Profile id, or the single id a page needs."),
  projectId: z
    .string()
    .trim()
    .min(1)
    .max(100)
    .optional()
    .describe("Project id for a project page or a kanban page."),
  sprintId: z
    .string()
    .trim()
    .min(1)
    .max(100)
    .optional()
    .describe("Sprint id for a sprint board page."),
  autoOpen: z
    .boolean()
    .optional()
    .describe(
      "True only when the member explicitly asks to open, go to or be taken to the page.",
    ),
});

const presentLinksSchema = z.object({
  links: z
    .array(
      z.object({
        label: z.string().trim().min(1).max(80),
        href: z.string().trim().min(1).max(500),
      }),
    )
    .min(1)
    .max(5),
});

export function buildNavigationTools(context: AssistantToolContext) {
  const scope = context.scope;

  const openPage = tool({
    description:
      "Open one Codebility page for the member. Use it only when the member explicitly asks to open, go to or be taken to a page. Pass the ids you already know and never build or pass a URL. Returns the page link and label.",
    inputSchema: openPageSchema,
    execute: (input: z.infer<typeof openPageSchema>) =>
      runTool<{ href: string; label: string; autoOpen: boolean }>(() => {
        const resolution = resolveNavigation(input, scope);

        if (!resolution.ok) {
          throw new AssistantToolError(
            FAILURE_CODES[resolution.code],
            resolution.message,
          );
        }

        return Promise.resolve({
          data: {
            href: resolution.href,
            label: resolution.label,
            autoOpen: resolution.autoOpen,
          },
        });
      }),
  });

  const presentLinks = tool({
    description:
      "Present up to 5 links to the member as interactive A2UI link cards. Use this instead of writing raw URLs or Markdown links. Every href must be an existing Codebility page path or an https URL.",
    inputSchema: presentLinksSchema,
    execute: (input: z.infer<typeof presentLinksSchema>) =>
      runTool<{ links: { href: string; label: string }[] }>(() => {
        const links: { href: string; label: string }[] = [];

        for (const link of input.links) {
          const target = resolveAssistantLinkHref(link.href);

          if (!target) {
            throw new AssistantToolError(
              "VALIDATION_FAILED",
              "One of the links is not allowed.",
            );
          }

          links.push({ href: target.href, label: link.label });
        }

        return Promise.resolve({ data: { links } });
      }),
  });

  return { openPage, presentLinks };
}
