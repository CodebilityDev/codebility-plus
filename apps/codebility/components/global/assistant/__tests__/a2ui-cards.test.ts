import { basicCatalog } from "@a2ui/web_core/catalogs/basic/v1";
import { MessageProcessor } from "@a2ui/web_core";
import type { ReactCatalogComponent } from "@a2ui/react";
import { describe, expect, it } from "vitest";

import {
  buildKnowledgeSurfaceMessages,
  buildProfileSurfaceMessages,
} from "@/components/global/assistant/a2ui/cards";

function surfaceCount(messages: unknown): number {
  const processor = new MessageProcessor<ReactCatalogComponent>([basicCatalog]);
  processor.processMessages(messages as never);

  return processor.getSurfaces().size;
}

describe("assistant A2UI cards", () => {
  it("builds a valid profile surface", () => {
    const messages = buildProfileSurfaceMessages("profiles-1", [
      {
        name: "Ada Lovelace",
        role: "Frontend Developer",
        href: "/profiles/ada",
        skills: ["React", "Next.js"],
        available: true,
      },
      {
        name: "Grace Hopper",
        role: "Backend Developer",
        href: "/profiles/grace",
        reason: "Strong fit for Node.js.",
      },
    ]);

    expect(surfaceCount(messages)).toBe(1);
    const serialized = JSON.stringify(messages);
    expect(serialized).toContain("View profile");
    expect(serialized).toContain("/profiles/ada");
    expect(serialized).toContain("data:image/svg+xml");
    expect(serialized).toContain("AL");
  });

  it("builds a valid knowledge surface with a person", () => {
    const messages = buildKnowledgeSurfaceMessages("knowledge-1", {
      question: "Who is the founder?",
      answer: "The founder is Ada Lovelace.",
      sources: [{ label: "Team", href: "/#people" }],
      person: {
        name: "Ada Lovelace",
        role: "Founder / CEO",
        href: "/profiles/ada",
      },
    });

    expect(surfaceCount(messages)).toBe(1);
    const serialized = JSON.stringify(messages);
    expect(serialized).toContain("Who is the founder?");
    expect(serialized).toContain("/profiles/ada");
  });

  it("drops unsafe profile links", () => {
    const messages = buildProfileSurfaceMessages("profiles-2", [
      {
        name: "Unsafe",
        role: "Developer",
        href: "javascript:alert(1)",
      },
    ]);

    expect(surfaceCount(messages)).toBe(1);
    expect(JSON.stringify(messages)).not.toContain("javascript:");
  });
});
