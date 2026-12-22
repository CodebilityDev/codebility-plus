import { describe, expect, it } from "vitest";

import {
  fallbackKnowledge,
  isFounderQuestion,
} from "@/lib/global/assistant/public-knowledge";

describe("public knowledge helpers", () => {
  it("detects founder and CEO questions", () => {
    expect(isFounderQuestion("Who is the founder?")).toBe(true);
    expect(isFounderQuestion("Who founded Codebility?")).toBe(true);
    expect(isFounderQuestion("who is your ceo")).toBe(true);
    expect(isFounderQuestion("What services do you offer?")).toBe(false);
    expect(isFounderQuestion("Who owns the code and design files?")).toBe(false);
  });

  it("returns sources for the not-found fallback", () => {
    const fallback = fallbackKnowledge();

    expect(fallback.answer).toContain("could not find");
    expect(fallback.sources.map((source) => source.href)).toEqual([
      "/faq",
      "/#contact",
    ]);
  });
});
