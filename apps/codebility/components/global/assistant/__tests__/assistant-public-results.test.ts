import { describe, expect, it } from "vitest";

import {
  readCodevSearchOutput,
  readKnowledgeOutput,
  readRecommendationOutput,
} from "@/components/global/assistant/assistant-public-results";

function envelope(data: unknown) {
  return { data, meta: { tookMs: 1, cached: false, version: 1 } };
}

describe("public assistant result parsing", () => {
  it("parses safe codev search profiles", () => {
    const profiles = readCodevSearchOutput(
      envelope({
        profiles: [
          {
            id: "codev-1",
            name: "Ada Lovelace",
            role: "Frontend Developer",
            imageUrl: "https://example.com/ada.png",
            href: "/profiles/codev-1",
            skills: ["React", "Node.js"],
            available: true,
          },
          {
            name: "Unsafe",
            role: "Developer",
            href: "javascript:alert(1)",
          },
        ],
      }),
    );

    expect(profiles).toHaveLength(1);
    expect(profiles[0]?.href).toBe("/profiles/codev-1");
  });

  it("parses recommendations", () => {
    const profiles = readRecommendationOutput(
      envelope({
        recommendations: [
          {
            name: "Grace Hopper",
            role: "Backend Developer",
            href: "/profiles/grace",
            reason: "Strong fit for Node.js.",
          },
        ],
      }),
    );

    expect(profiles[0]?.reason).toBe("Strong fit for Node.js.");
  });

  it("parses a knowledge answer with sources and a person", () => {
    const knowledge = readKnowledgeOutput(
      envelope({
        question: "Who is the founder?",
        answer: "The founder is Ada Lovelace.",
        sources: [{ label: "Team", href: "/#people" }],
        person: {
          name: "Ada Lovelace",
          role: "Founder / CEO",
          href: "/profiles/ada",
        },
      }),
    );

    expect(knowledge?.answer).toContain("Ada");
    expect(knowledge?.sources[0]?.href).toBe("/#people");
    expect(knowledge?.person?.href).toBe("/profiles/ada");
  });

  it("rejects malformed knowledge and unsafe sources", () => {
    expect(readKnowledgeOutput(null)).toBeNull();
    expect(
      readKnowledgeOutput(
        envelope({
          answer: "Answer",
          sources: [{ label: "Bad", href: "javascript:alert(1)" }],
        }),
      )?.sources,
    ).toEqual([]);
  });
});
