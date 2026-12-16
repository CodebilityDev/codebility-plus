import { afterEach, describe, expect, it, vi } from "vitest";

import type * as KnowledgeSearchModule from "@/lib/global/assistant/knowledge/search";

const { searchKnowledge, reportError } = vi.hoisted(() => ({
  searchKnowledge: vi.fn(),
  reportError: vi.fn(),
}));

vi.mock("@/lib/global/assistant/knowledge/search", async (importOriginal) => {
  const actual = await importOriginal<typeof KnowledgeSearchModule>();

  return { ...actual, searchKnowledge };
});

vi.mock("@/lib/global/error-reporting", () => ({
  reportError,
}));

import { buildPublicInfoTools } from "@/lib/global/assistant/public-tools";

interface InfoEnvelope {
  data: unknown;
  error?: unknown;
}

async function runInfo(query: string): Promise<InfoEnvelope> {
  const execute = buildPublicInfoTools().searchCodebilityInfo
    .execute as unknown as (input: { query: string }) => Promise<InfoEnvelope>;

  return execute({ query });
}

describe("searchCodebilityInfo RAG integration", () => {
  afterEach(() => {
    searchKnowledge.mockReset();
    reportError.mockReset();
  });

  it("returns retrieved passages, a card excerpt and source links", async () => {
    searchKnowledge.mockResolvedValue({
      passages: [
        {
          chunkId: "chunk-1",
          documentId: "public-pricing",
          documentTitle: "Pricing and Billing",
          heading: "Pricing and Billing",
          content:
            "Codebility does not publish a fixed rate card. Pricing depends on role, scope, seniority and engagement length.",
          similarity: 0.82,
          keywordRank: 0.1,
          score: 0.03,
          sources: ["/faq", "/hire-a-codev"],
        },
        {
          chunkId: "chunk-2",
          documentId: "public-hiring",
          documentTitle: "Hiring a CoDev",
          heading: "Hiring a CoDev > Engagement models",
          content:
            "- Dedicated developer: one full-time CoDev working as part of your team.",
          similarity: 0.6,
          keywordRank: 0,
          score: 0.02,
          sources: ["/hire-a-codev"],
        },
      ],
      sources: [
        { label: "FAQ", href: "/faq" },
        { label: "Hire a CoDev", href: "/hire-a-codev" },
      ],
    });

    const envelope = await runInfo("How much does a project cost?");
    const data = envelope.data as {
      question: string;
      answer: string;
      sources: { label: string; href: string }[];
      passages: { heading: string; content: string }[];
    };

    expect(envelope.error).toBeUndefined();
    expect(searchKnowledge).toHaveBeenCalledWith("How much does a project cost?");
    expect(data.question).toBe("Pricing and Billing");
    expect(data.answer).toContain("Pricing depends on role");
    expect(data.sources).toEqual([
      { label: "FAQ", href: "/faq" },
      { label: "Hire a CoDev", href: "/hire-a-codev" },
    ]);
    expect(data.passages).toHaveLength(2);
  });

  it("falls back to the keyword index when retrieval fails", async () => {
    searchKnowledge.mockRejectedValue(new Error("knowledge table missing"));

    const envelope = await runInfo("what is codebility?");
    const data = envelope.data as { answer: string };

    expect(envelope.error).toBeUndefined();
    expect(data.answer).toContain("Codebility is a community");
    expect(reportError).toHaveBeenCalledWith(expect.any(Error), {
      source: "server",
      boundary: "assistant-public-knowledge",
    });
  });

  it("uses the keyword index when retrieval finds nothing", async () => {
    searchKnowledge.mockResolvedValue({ passages: [], sources: [] });

    const envelope = await runInfo("how do I hire a codev");
    const data = envelope.data as { answer: string };

    expect(envelope.error).toBeUndefined();
    expect(data.answer).toContain("discovery call");
  });
});
