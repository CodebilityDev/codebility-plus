import { afterEach, describe, expect, it, vi } from "vitest";

const { rpc, embedText } = vi.hoisted(() => ({
  rpc: vi.fn(),
  embedText: vi.fn(),
}));

vi.mock("@/lib/global/supabase-anon", () => ({
  createClientAnon: () => ({ rpc }),
}));

vi.mock("@/lib/global/assistant/knowledge/embeddings", () => ({
  embedText,
}));

import {
  searchKnowledge,
  toSourceLinks,
} from "@/lib/global/assistant/knowledge/search";

describe("knowledge search", () => {
  afterEach(() => {
    rpc.mockReset();
    embedText.mockReset();
  });

  it("maps source paths to labels and rejects unsafe schemes", () => {
    const links = toSourceLinks([
      "/services",
      "/services",
      "/#contact",
      "javascript:alert(1)",
      "https://example.com/doc",
    ]);

    expect(links).toEqual([
      { label: "Services", href: "/services" },
      { label: "Contact", href: "/#contact" },
      { label: "https://example.com/doc", href: "https://example.com/doc" },
    ]);
  });

  it("embeds the query and returns mapped passages with deduplicated sources", async () => {
    embedText.mockResolvedValue([0.1, 0.2]);
    rpc.mockResolvedValue({
      data: [
        {
          chunk_id: "chunk-1",
          document_id: "public-services",
          document_title: "Services",
          heading: "Services > Web applications",
          content: "Web apps are built with React.",
          similarity: 0.72,
          keyword_rank: 0.4,
          score: 0.03,
          source_urls: ["/services", "/hire-a-codev"],
        },
        {
          chunk_id: "chunk-2",
          document_id: "public-hiring",
          document_title: "Hiring a CoDev",
          heading: "Hiring a CoDev",
          content: "Book a call to start.",
          similarity: 0.6,
          keyword_rank: 0,
          score: 0.02,
          source_urls: ["/hire-a-codev"],
        },
      ],
      error: null,
    });

    const result = await searchKnowledge("  How do I hire?  ");

    expect(embedText).toHaveBeenCalledWith("How do I hire?");
    expect(rpc).toHaveBeenCalledWith("match_knowledge_chunks", {
      p_query_embedding: [0.1, 0.2],
      p_query_text: "How do I hire?",
      p_match_count: 5,
      p_match_threshold: 0.4,
      p_audience: "public",
    });
    expect(result.passages).toHaveLength(2);
    expect(result.passages[0]?.documentTitle).toBe("Services");
    expect(result.sources).toEqual([
      { label: "Services", href: "/services" },
      { label: "Hire a CoDev", href: "/hire-a-codev" },
    ]);
  });

  it("returns empty results for blank queries and surfaces RPC errors", async () => {
    await expect(searchKnowledge("  ")).resolves.toEqual({
      passages: [],
      sources: [],
    });
    expect(embedText).not.toHaveBeenCalled();

    embedText.mockResolvedValue([0.1]);
    rpc.mockResolvedValue({ data: null, error: { message: "relation missing" } });
    await expect(searchKnowledge("pricing")).rejects.toMatchObject({
      message: "relation missing",
    });
  });
});
