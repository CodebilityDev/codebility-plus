import { tool } from "ai";
import { z } from "zod";

import { faqDirectoryCategories } from "@/constants/global/faq-directory";
import { MarketingCardData, connectUsData } from "@/constants/global/landing-data";
import { TERMS_CONTACT_EMAIL } from "@/constants/global/terms-and-conditions";
import type { AssistantToolSet } from "@/lib/global/assistant/contracts";
import { createClientAnon } from "@/lib/global/supabase-anon";

const FAQ_RESULT_LIMIT = 6;
const PROJECT_RESULT_LIMIT = 8;
const PROFILE_RESULT_LIMIT = 6;

const faqEntries = faqDirectoryCategories.flatMap((category) =>
  category.entries.map((entry) => ({
    category: category.label,
    question: entry.question,
    answer: entry.answer,
  })),
);

const publicContactPaths = {
  contact: "/contact",
  bookCall: "/bookacall",
  services: "/services",
  faq: "/faq",
  careers: "/careers",
  codevs: "/hire-a-codev",
};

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

export function buildPublicTools() {
  const tools = {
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
        "Return the public Codebility contact email, contact page links and social links. Use when the visitor wants to reach the team.",
      inputSchema: z.object({}),
      execute: () => ({
        email: TERMS_CONTACT_EMAIL,
        paths: publicContactPaths,
        socials: connectUsData.map((social) => social.href),
      }),
    }),
  };

  return tools satisfies AssistantToolSet;
}