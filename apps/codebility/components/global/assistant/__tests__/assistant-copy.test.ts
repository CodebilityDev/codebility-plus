import { describe, expect, it } from "vitest";

import { getAssistantCopy } from "@/components/global/assistant/assistant-copy";
import { parseFastReadCommand } from "@/lib/global/assistant/fast-path/commands";

describe("member assistant suggestions", () => {
  it("all submit deterministic fast-path commands", () => {
    const { suggestions } = getAssistantCopy("member", "/home");
    const labels = new Set<string>();

    for (const suggestion of suggestions) {
      expect(labels.has(suggestion.label)).toBe(false);
      labels.add(suggestion.label);

      const prompt = suggestion.inputPrefix
        ? suggestion.inputPrefix + "release"
        : suggestion.prompt;

      expect(parseFastReadCommand(prompt)).not.toBeNull();
    }
  });
});
