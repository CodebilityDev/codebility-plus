import { createClientAnon } from "@/lib/global/supabase-anon";

import { embedText } from "./embeddings";
import type { KnowledgeAudience, KnowledgePassage } from "./types";

export const DEFAULT_KNOWLEDGE_MATCH_COUNT = 5;
export const DEFAULT_KNOWLEDGE_MATCH_THRESHOLD = 0.4;

export interface KnowledgeSourceLink {
  label: string;
  href: string;
}

export interface KnowledgeSearchResult {
  passages: KnowledgePassage[];
  sources: KnowledgeSourceLink[];
}

const SOURCE_LABELS: Record<string, string> = {
  "/": "Home",
  "/#contact": "Contact",
  "/#people": "Team",
  "/auth/sign-up": "Join the CoDev program",
  "/careers": "Careers",
  "/codevs": "CoDev program",
  "/faq": "FAQ",
  "/hire-a-codev": "Hire a CoDev",
  "/privacy-policy": "Privacy Policy",
  "/services": "Services",
  "/terms-and-conditions": "Terms & Conditions",
};

function labelForSource(href: string): string {
  return SOURCE_LABELS[href] ?? href;
}

export function toSourceLinks(sourceUrls: string[]): KnowledgeSourceLink[] {
  const seen = new Set<string>();
  const links: KnowledgeSourceLink[] = [];

  for (const href of sourceUrls) {
    if (seen.has(href)) continue;
    if (!href.startsWith("/") && !href.startsWith("https://")) continue;

    seen.add(href);
    links.push({ label: labelForSource(href), href });
  }

  return links;
}

export interface KnowledgeSearchOptions {
  matchCount?: number;
  threshold?: number;
  audience?: KnowledgeAudience;
}

export async function searchKnowledge(
  query: string,
  options?: KnowledgeSearchOptions,
): Promise<KnowledgeSearchResult> {
  const trimmed = query.trim();

  if (trimmed.length === 0) {
    return { passages: [], sources: [] };
  }

  const embedding = await embedText(trimmed);
  const supabase = createClientAnon();
  const { data, error } = await supabase.rpc("match_knowledge_chunks", {
    p_query_embedding: embedding,
    p_query_text: trimmed,
    p_match_count: options?.matchCount ?? DEFAULT_KNOWLEDGE_MATCH_COUNT,
    p_match_threshold:
      options?.threshold ?? DEFAULT_KNOWLEDGE_MATCH_THRESHOLD,
    p_audience: options?.audience ?? "public",
  });

  if (error) throw error;

  const passages: KnowledgePassage[] = data.map((row) => ({
    chunkId: row.chunk_id,
    documentId: row.document_id,
    documentTitle: row.document_title,
    heading: row.heading,
    content: row.content,
    similarity: row.similarity,
    keywordRank: row.keyword_rank,
    score: row.score,
    sources: row.source_urls,
  }));

  const sourceMap = new Map<string, KnowledgeSourceLink>();

  for (const passage of passages) {
    for (const link of toSourceLinks(passage.sources)) {
      if (!sourceMap.has(link.href)) sourceMap.set(link.href, link);
    }
  }

  return { passages, sources: [...sourceMap.values()] };
}
