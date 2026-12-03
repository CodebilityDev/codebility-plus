import { describe, expect, it } from "vitest";

import {
  fallbackKnowledge,
  isFounderQuestion,
  searchPublicKnowledge,
  toKnowledgeResult,
} from "@/lib/global/assistant/public-knowledge";

describe("public knowledge index", () => {
  it("finds the company overview", () => {
    const result = searchPublicKnowledge("what is codebility?");

    expect(result?.entry.id).toBe("what-is-codebility");
    expect(result?.entry.source.href).toBe("/#people");
  });

  it("finds services and hiring topics", () => {
    expect(searchPublicKnowledge("what services do you offer")?.entry.id).toBe(
      "services",
    );
    expect(searchPublicKnowledge("how do I hire a codev")?.entry.id).toBe(
      "hiring",
    );
  });

  it("finds an exact FAQ answer", () => {
    const result = searchPublicKnowledge("which time zones do you cover");

    expect(result?.entry.answer).toContain("APAC");
    expect(result?.entry.source.href).toBe("/faq");
  });

  it("detects founder and CEO questions", () => {
    expect(isFounderQuestion("Who is the founder?")).toBe(true);
    expect(isFounderQuestion("who is your ceo")).toBe(true);
    expect(isFounderQuestion("What services do you offer?")).toBe(false);
  });

  it("returns a useful fallback for unknown topics", () => {
    expect(searchPublicKnowledge("quantum flux capacitor")).toBeNull();
    expect(fallbackKnowledge().sources.map((source) => source.href)).toEqual([
      "/faq",
      "/#contact",
    ]);
  });

  it("maps an entry to a source-backed answer", () => {
    const entry = searchPublicKnowledge("what projects have you built")?.entry;

    expect(entry).toBeDefined();
    if (!entry) throw new Error("Expected a knowledge entry");
    expect(toKnowledgeResult(entry).sources[0]?.href).toBe("/services");
  });
});
