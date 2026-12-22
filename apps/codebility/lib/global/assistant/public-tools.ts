import { tool } from "ai";
import { z } from "zod";

import { faqDirectoryCategories } from "@/constants/global/faq-directory";
import { MarketingCardData, connectUsData } from "@/constants/global/landing-data";
import { strategyCallTimes } from "@/constants/global/strategy-call";
import { TERMS_CONTACT_EMAIL } from "@/constants/global/terms-and-conditions";
import type { AssistantToolSet } from "@/lib/global/assistant/contracts";
import { AssistantToolError } from "@/lib/global/assistant/tooling/contracts";
import {
  bookPublicCall,
  listPublicCallSlots,
} from "@/lib/global/assistant/public-booking";
import type {
  PublicCallBooking,
  PublicCallDay,
} from "@/lib/global/assistant/public-booking";
import {
  getPublicFounder,
  recommendPublicCodevs,
  searchPublicCodevs,
} from "@/lib/global/assistant/public-codevs";
import type { PublicCodev } from "@/lib/global/assistant/public-codevs";
import {
  searchKnowledge,
  toSourceLinks,
} from "@/lib/global/assistant/knowledge/search";
import {
  fallbackKnowledge,
  isFounderQuestion,
} from "@/lib/global/assistant/public-knowledge";
import type {
  PublicKnowledgePassage,
  PublicKnowledgeResult,
} from "@/lib/global/assistant/public-knowledge";
import { runTool } from "@/lib/global/assistant/tooling/response";
import { reportError } from "@/lib/global/error-reporting";
import { createClientAnon } from "@/lib/global/supabase-anon";

const FAQ_RESULT_LIMIT = 6;
const PROJECT_RESULT_LIMIT = 8;
const PROFILE_RESULT_LIMIT = 6;
const PUBLIC_CONTACT_EMAIL = "hello@codebility.tech";

const faqEntries = faqDirectoryCategories.flatMap((category) =>
  category.entries.map((entry) => ({
    category: category.label,
    question: entry.question,
    answer: entry.answer,
  })),
);

const publicContactPaths = {
  contact: "/#contact",
  bookCall: "/#contact",
  services: "/services",
  faq: "/faq",
  careers: "/careers",
  codevs: "/hire-a-codev",
};

const PUBLIC_PAGE_KEYS = [
  "home",
  "services",
  "codevs",
  "profile",
  "hire-a-codev",
  "careers",
  "faq",
  "bookacall",
  "contact",
  "proposal",
  "privacy-policy",
  "terms-and-conditions",
] as const;

type PublicPageKey = (typeof PUBLIC_PAGE_KEYS)[number];

const PUBLIC_PAGES: Record<
  Exclude<PublicPageKey, "profile">,
  { href: string; label: string }
> = {
  home: { href: "/", label: "Home" },
  services: { href: "/services", label: "Services" },
  codevs: { href: "/codevs", label: "CoDev program" },
  "hire-a-codev": { href: "/hire-a-codev", label: "Hire a CoDev" },
  careers: { href: "/careers", label: "Careers" },
  faq: { href: "/faq", label: "FAQ" },
  bookacall: { href: "/#contact", label: "Book a call" },
  contact: { href: "/#contact", label: "Contact" },
  proposal: { href: "/proposal", label: "Services proposal" },
  "privacy-policy": { href: "/privacy-policy", label: "Privacy policy" },
  "terms-and-conditions": {
    href: "/terms-and-conditions",
    label: "Terms and conditions",
  },
};

const PROFILE_ID_PATTERN = /^[A-Za-z0-9_-]{1,100}$/;

function tokenize(value: string): string[] {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9\s]+/g, " ")
    .split(/\s+/)
    .filter((token) => token.length > 2);
}

function escapeLike(value: string): string {
  return value.replace(/[%_\\]/g, (match) => `\\${match}`);
}

const MAX_KNOWLEDGE_EXCERPT_CHARS = 320;

function knowledgeExcerpt(content: string, maxChars: number): string {
  const normalized = content.replace(/\s+/g, " ").trim();

  if (normalized.length <= maxChars) return normalized;

  const cut = normalized.slice(0, maxChars);
  const lastSpace = cut.lastIndexOf(" ");
  const excerpt = lastSpace > 0 ? cut.slice(0, lastSpace) : cut;

  return excerpt.trimEnd() + "...";
}

const PREFERRED_EXCERPT_PATTERN = /^\s*(?:[-*]|\d+\.)\s/;

function dedupeSources(
  sources: PublicKnowledgeResult["sources"],
): PublicKnowledgeResult["sources"] {
  const seen = new Set<string>();
  const deduped: PublicKnowledgeResult["sources"] = [];

  for (const source of sources) {
    if (seen.has(source.href)) continue;

    seen.add(source.href);
    deduped.push(source);
  }

  return deduped;
}

function toRagKnowledgeResult(
  passages: PublicKnowledgePassage[],
  fallbackSources: PublicKnowledgeResult["sources"],
): PublicKnowledgeResult | null {
  const top = passages[0];

  if (!top) return null;

  const preferred =
    passages.find((passage) => !PREFERRED_EXCERPT_PATTERN.test(passage.content)) ?? top;
  const sources = dedupeSources([
    ...passages.slice(0, 2).flatMap((passage) => passage.sources),
    ...fallbackSources,
  ]);

  return {
    question: top.title,
    answer: knowledgeExcerpt(preferred.content, MAX_KNOWLEDGE_EXCERPT_CHARS),
    sources,
    passages,
  };
}

export function buildPublicInfoTools() {
  const navigatePublicPage = tool({
    description:
      "Return an allowlisted public Codebility page for the visitor to open. Use only when the visitor explicitly asks to open, go to, or be taken to a page. For a specific public profile, pass page 'profile' with the profile id returned by searchCodevs or recommendCodevs. Never pass a URL.",
    inputSchema: z.object({
      page: z.enum(PUBLIC_PAGE_KEYS),
      id: z
        .string()
        .trim()
        .min(1)
        .max(100)
        .optional()
        .describe("Profile id for page 'profile'. Omit for other pages."),
    }),
    execute: ({ page, id }: { page: PublicPageKey; id?: string }) =>
      runTool<{ href: string; label: string; autoOpen: boolean }>(() => {
        if (page === "profile") {
          const profileId = id?.trim() ?? "";

          if (!profileId || !PROFILE_ID_PATTERN.test(profileId)) {
            throw new AssistantToolError(
              "VALIDATION_FAILED",
              "A valid profile id is required to open a profile.",
            );
          }

          return Promise.resolve({
            data: {
              href: "/profiles/" + profileId,
              label: "View profile",
              autoOpen: false,
            },
          });
        }

        const target = PUBLIC_PAGES[page];

        return Promise.resolve({
          data: { href: target.href, label: target.label, autoOpen: false },
        });
      }),
  });

  const searchCodevs = tool({
    description:
      "Search public CoDev profiles by name, role, technology, or skill. Returns the profile id and public profile link. Use this for a named person, mentor, role, or skill. Do not use it for founder or CEO questions; searchCodebilityInfo returns the founder profile. For one named person, pass limit 1 so the UI shows a single profile card; leave the default only when the visitor wants a group or a list. Never invent a profile.",
    inputSchema: z.object({
      query: z
        .string()
        .trim()
        .max(120)
        .optional()
        .describe("Name, role, skill, technology, or person description."),
      role: z
        .string()
        .trim()
        .max(60)
        .optional()
        .describe("Optional role filter, for example Frontend Developer."),
      skills: z
        .array(z.string().trim().min(1).max(40))
        .max(5)
        .optional()
        .describe("Optional technologies or skills to match."),
      limit: z.number().int().min(1).max(5).optional(),
    }),
    execute: (input: {
      query?: string;
      role?: string;
      skills?: string[];
      limit?: number;
    }) =>
      runTool<{ profiles: PublicCodev[] }>(async () => {
        const profiles = await searchPublicCodevs(input);
        return { data: { profiles } };
      }),
  });

  const recommendCodevs = tool({
    description:
      "Recommend available CoDevs for a client's needs. Filters by role and stack, then ranks by the existing engagement rank used on the public site. Use when the visitor describes a project, team gap, or technical need.",
    inputSchema: z.object({
      needs: z
        .string()
        .trim()
        .min(3)
        .max(300)
        .describe("The client's project or hiring need in plain language."),
      role: z
        .string()
        .trim()
        .max(60)
        .optional()
        .describe("Optional role filter."),
      skills: z
        .array(z.string().trim().min(1).max(40))
        .max(5)
        .optional()
        .describe("Technologies or skills the CoDev should have."),
      limit: z.number().int().min(1).max(5).optional(),
    }),
    execute: (input: {
      needs: string;
      role?: string;
      skills?: string[];
      limit?: number;
    }) =>
      runTool<{ recommendations: PublicCodev[] }>(async () => {
        const recommendations = await recommendPublicCodevs(input);
        return { data: { recommendations } };
      }),
  });

  const searchCodebilityInfo = tool({
    description:
      "Search the public Codebility knowledge base for facts about the company, program, services, hiring, careers, pricing, projects, policies, and team. Returns the most relevant passages with headings, similarity scores and source pages. The visitor sees your reply, not the tool output, so state the answer directly in your own words and cite the source pages. If the passages are empty or do not cover the question, say you do not know. For founder or CEO questions, also returns the founder's public profile, which the UI shows as a single profile card; do not call searchCodevs for those questions.",
    inputSchema: z.object({
      query: z
        .string()
        .trim()
        .min(2)
        .max(200)
        .describe("The public question or topic to look up."),
    }),
    execute: ({ query }: { query: string }) =>
      runTool<{
        question: string;
        answer: string;
        sources: { label: string; href: string }[];
        person?: PublicCodev;
      }>(async () => {
        if (isFounderQuestion(query)) {
          const founder = await getPublicFounder();

          if (founder) {
            return {
              data: {
                question: "Who founded Codebility?",
                answer:
                  "The founder and CEO of Codebility is " +
                  founder.name +
                  ". You can view the public profile for more background.",
                sources: [
                  { label: "Team", href: "/#people" },
                  { label: "CoDev program", href: "/codevs" },
                ],
                person: founder,
              },
            };
          }
        }

        try {
          const retrieval = await searchKnowledge(query);
          const passages: PublicKnowledgePassage[] = retrieval.passages.map(
            (passage) => ({
              documentId: passage.documentId,
              title: passage.documentTitle,
              heading: passage.heading,
              content: passage.content,
              similarity: passage.similarity,
              sources: toSourceLinks(passage.sources),
            }),
          );
          const ragResult = toRagKnowledgeResult(passages, retrieval.sources);

          if (ragResult) {
            return { data: ragResult };
          }

          return { data: fallbackKnowledge() };
        } catch (error) {
          reportError(error, {
            source: "server",
            boundary: "assistant-public-knowledge",
          });

          return { data: fallbackKnowledge() };
        }
      }),
  });

  const checkCallAvailability = tool({
    description:
      "List open slots for a free 30-minute strategy call, in Philippine time (PHT). Omit date to get the next five weekdays. Pass a date to get that day's open times. Use this before booking so you never invent availability.",
    inputSchema: z.object({
      date: z
        .string()
        .regex(/^\d{4}-\d{2}-\d{2}$/)
        .optional()
        .describe("ISO date, for example 2026-12-05. Omit for the next weekdays."),
    }),
    execute: ({ date }: { date?: string }) =>
      runTool<{ days: PublicCallDay[] }>(async () => ({
        data: { days: await listPublicCallSlots(date) },
      })),
  });

  const bookCall = tool({
    description:
      "Book a free 30-minute strategy call. Call only when the visitor has given a date, a time, their full name and their email. Returns the confirmed meeting link. Never claim a booking without a successful result.",
    inputSchema: z.object({
      name: z.string().trim().min(1).max(100),
      email: z.string().trim().email().max(254),
      date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      time: z.enum(strategyCallTimes),
      details: z
        .string()
        .trim()
        .max(1000)
        .optional()
        .describe("Optional short context about the project or goal."),
    }),
    execute: (input: {
      name: string;
      email: string;
      date: string;
      time: (typeof strategyCallTimes)[number];
      details?: string;
    }) =>
      runTool<{ booking: PublicCallBooking }>(async () => ({
        data: { booking: await bookPublicCall(input) },
      })),
  });

  return {
    navigatePublicPage,
    searchCodevs,
    recommendCodevs,
    searchCodebilityInfo,
    checkCallAvailability,
    bookCall,
  } satisfies AssistantToolSet;
}

export function buildPublicTools() {
  const tools = {
    ...buildPublicInfoTools(),

    search_faq: tool({
      description:
        "Search the Codebility FAQ by question and answer. Use for questions about hiring, pricing, process, CoDevs and the community.",
      inputSchema: z.object({
          query: z
            .string()
            .trim()
            .min(2)
            .max(200)
            .describe("Words to look for in the FAQ questions and answers."),
      }),
      execute: ({ query }: { query: string }) => {
        const tokens = tokenize(query);

        if (tokens.length === 0) return { results: [] };

        const scored = faqEntries.flatMap((entry) => {
          const haystack = `${entry.question} ${entry.answer}`.toLowerCase();
          const score = tokens.filter((token) => haystack.includes(token)).length;

          return score > 0 ? [{ entry, score }] : [];
        });

        scored.sort(
          (left, right) =>
            right.score - left.score ||
            left.entry.question.localeCompare(right.entry.question),
        );

        return {
          results: scored.slice(0, FAQ_RESULT_LIMIT).map(({ entry }) => ({
            category: entry.category,
            question: entry.question,
            answer: entry.answer,
          })),
        };
      },
    }),

    list_services: tool({
      description:
        "List the services Codebility offers with a short description and the public page for each.",
      inputSchema: z.object({}),
      execute: () => ({
        services: MarketingCardData.map((service) => ({
          name: service.title,
          description: service.description,
          link: service.url,
        })),
      }),
    }),

    list_public_projects: tool({
      description:
        "List the projects Codebility has published on its public site, with name, tagline, status, tech stack and image.",
      inputSchema: z.object({}),
      execute: async () => {
        const { data, error } = await createClientAnon()
          .from("projects")
          .select("id, name, tagline, status, tech_stack, main_image")
          .eq("public_display", true)
          .order("name", { ascending: true })
          .limit(PROJECT_RESULT_LIMIT);

        if (error) throw error;

        return {
          projects: data.map((project) => ({
            name: project.name,
            tagline: project.tagline,
            status: project.status,
            techStack: project.tech_stack ?? [],
            image: project.main_image,
          })),
        };
      },
    }),

    find_public_profiles: tool({
      description:
        "Find public Codebility profiles by role. Returns the name, role and portfolio link only.",
      inputSchema: z.object({
          role: z
            .string()
            .trim()
            .min(2)
            .max(60)
            .optional()
            .describe(
              'Role or position to filter by, for example "Frontend Developer". Omit to list any profiles.',
            ),
      }),
      execute: async ({ role }: { role?: string }) => {
        let query = createClientAnon()
          .from("codev")
          .select("id, first_name, last_name, display_position, portfolio_website")
          .eq("application_status", "passed")
          .eq("availability_status", true)
          .order("first_name", { ascending: true })
          .limit(PROFILE_RESULT_LIMIT);

        if (role) {
          query = query.ilike("display_position", `%${escapeLike(role)}%`);
        }

        const { data, error } = await query;

        if (error) throw error;

        return {
          profiles: data.map((profile) => ({
            name: [profile.first_name, profile.last_name]
              .filter(Boolean)
              .join(" "),
            role: profile.display_position,
            portfolio: profile.portfolio_website,
          })),
        };
      },
    }),

    get_contact_details: tool({
      description:
        "Return Codebility's public contact routes: the general inquiry email, the legal and privacy email, contact page links and social links. Use when the visitor wants to reach the team.",
      inputSchema: z.object({}),
      execute: () => ({
        email: PUBLIC_CONTACT_EMAIL,
        legalEmail: TERMS_CONTACT_EMAIL,
        paths: publicContactPaths,
        socials: connectUsData.map((social) => social.href),
      }),
    }),
  };

  return tools satisfies AssistantToolSet;
}
