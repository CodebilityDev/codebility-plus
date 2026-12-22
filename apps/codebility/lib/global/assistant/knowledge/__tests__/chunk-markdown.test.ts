import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import {
  chunkMarkdown,
  MAX_CHUNK_CHARS,
  parseFrontmatter,
  parseKnowledgeMarkdown,
} from "@/lib/global/assistant/knowledge/chunk-markdown";

const SAMPLE = [
  "---",
  "id: test-doc",
  "title: Test Document",
  "audience: public",
  "owner: marketing",
  "updated: 2026-12-16",
  "sources:",
  "  - /services",
  "tags:",
  "  - test",
  "---",
  "",
  "# Test Document",
  "",
  "Intro paragraph before the first section.",
  "",
  "## First section",
  "",
  "Content for the first section.",
  "",
  "### Nested section",
  "",
  "Content for the nested section.",
  "",
  "## Second section",
  "",
  "Content for the second section.",
  "",
].join("\n");

describe("knowledge markdown parsing", () => {
  it("parses frontmatter and leaves the body", () => {
    const document = parseFrontmatter(SAMPLE);

    expect(document.meta).toEqual({
      id: "test-doc",
      title: "Test Document",
      audience: "public",
      owner: "marketing",
      updated: "2026-12-16",
      sources: ["/services"],
      tags: ["test"],
    });
    expect(document.body).toContain("# Test Document");
    expect(document.body).not.toContain("id: test-doc");
  });

  it("rejects missing required fields and invalid values", () => {
    expect(() =>
      parseFrontmatter(SAMPLE.replace("title: Test Document\n", "")),
    ).toThrow("title");
    expect(() =>
      parseFrontmatter(SAMPLE.replace("audience: public", "audience: secret")),
    ).toThrow("audience");
    expect(() =>
      parseFrontmatter(SAMPLE.replace("updated: 2026-12-16", "updated: December")),
    ).toThrow("updated");
    expect(() => parseFrontmatter("# No frontmatter")).toThrow("frontmatter");
  });

  it("chunks by heading path and keeps the intro under the document title", () => {
    const chunks = chunkMarkdown(parseFrontmatter(SAMPLE));

    expect(chunks.map((chunk) => chunk.heading)).toEqual([
      "Test Document",
      "First section",
      "First section > Nested section",
      "Second section",
    ]);
    expect(chunks.map((chunk) => chunk.index)).toEqual([0, 1, 2, 3]);
    expect(chunks[0]?.content).toBe("Intro paragraph before the first section.");
    expect(chunks[2]?.content).toBe("Content for the nested section.");
  });

  it("splits a long section into bounded chunks with overlap", () => {
    const sentences = Array.from(
      { length: 40 },
      (_, index) =>
        "Sentence number " + (index + 1) + " adds enough detail to push the section over the limit.",
    );
    const raw = [
      "---",
      "id: long-doc",
      "title: Long Document",
      "audience: public",
      "owner: marketing",
      "updated: 2026-12-16",
      "sources:",
      "  - /faq",
      "tags:",
      "  - test",
      "---",
      "",
      "## Long section",
      "",
      sentences.join(" "),
      "",
    ].join("\n");

    const chunks = chunkMarkdown(parseFrontmatter(raw));

    expect(chunks.length).toBeGreaterThan(1);
    for (const chunk of chunks) {
      expect(chunk.heading).toBe("Long section");
      expect(chunk.content.length).toBeLessThanOrEqual(MAX_CHUNK_CHARS);
      expect(chunk.tokenCount).toBeGreaterThan(0);
    }
    expect(chunks[0]?.content).toContain("Sentence number 1");
    const firstChunkTail = chunks[0]?.content.split(" ").slice(-4).join(" ") ?? "";
    expect(chunks[1]?.content).toContain(firstChunkTail);
  });

  it("exposes a combined parse and chunk helper", () => {
    const draft = parseKnowledgeMarkdown(SAMPLE);

    expect(draft.meta.id).toBe("test-doc");
    expect(draft.chunks).toHaveLength(4);
  });
});

describe("seed knowledge documents", () => {
  it("parses every public document into valid chunks", () => {
    const directory = join(process.cwd(), "docs", "knowledge", "public");
    const files = readdirSync(directory).filter((name) => name.endsWith(".md"));
    const ids = new Set<string>();

    expect(files.length).toBeGreaterThan(0);

    for (const file of files) {
      const raw = readFileSync(join(directory, file), "utf8");
      const draft = parseKnowledgeMarkdown(raw);

      expect(draft.meta.audience).toBe("public");
      expect(ids.has(draft.meta.id)).toBe(false);
      ids.add(draft.meta.id);
      expect(draft.chunks.length).toBeGreaterThan(0);

      for (const chunk of draft.chunks) {
        expect(chunk.content.length).toBeLessThanOrEqual(MAX_CHUNK_CHARS);
        expect(chunk.heading.length).toBeGreaterThan(0);
        expect(chunk.tokenCount).toBeGreaterThan(0);
      }
    }
  });
});
