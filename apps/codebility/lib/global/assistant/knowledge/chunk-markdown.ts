import type {
  KnowledgeAudience,
  KnowledgeChunkDraft,
  KnowledgeDocumentDraft,
  KnowledgeDocumentMeta,
  ParsedKnowledgeDocument,
} from "./types";

export const MAX_CHUNK_CHARS = 2000;
export const OVERLAP_CHARS = 200;
const FRONTMATTER_DELIMITER = "---";
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const ID_PATTERN = /^[a-z0-9-]+$/;
const AUDIENCES: KnowledgeAudience[] = ["public", "member", "admin"];
const REQUIRED_FIELDS = [
  "id",
  "title",
  "audience",
  "owner",
  "updated",
  "sources",
  "tags",
] as const;

type FrontmatterValues = Record<string, string | string[]>;

interface Section {
  heading: string;
  lines: string[];
}

interface Heading {
  level: number;
  text: string;
}

function unquote(value: string): string {
  const trimmed = value.trim();

  if (
    trimmed.length >= 2 &&
    ((trimmed.startsWith("\"") && trimmed.endsWith("\"")) ||
      (trimmed.startsWith("'") && trimmed.endsWith("'")))
  ) {
    return trimmed.slice(1, -1);
  }

  return trimmed;
}

function parseFrontmatterLines(lines: string[]): FrontmatterValues {
  const values: FrontmatterValues = {};
  let listKey: string | null = null;

  for (const line of lines) {
    if (line.trim().length === 0) continue;

    if (/^\s*-\s+/.test(line)) {
      if (!listKey) {
        throw new Error("Frontmatter list item has no key");
      }

      const current = values[listKey];
      const items = Array.isArray(current) ? current : [];
      items.push(unquote(line.replace(/^\s*-\s+/, "")));
      values[listKey] = items;
      continue;
    }

    const separator = line.indexOf(":");

    if (separator <= 0) {
      throw new Error("Invalid frontmatter line: " + line);
    }

    const key = line.slice(0, separator).trim();
    const rawValue = line.slice(separator + 1).trim();

    if (rawValue.length === 0) {
      listKey = key;
      values[key] = [];
      continue;
    }

    listKey = null;
    values[key] = unquote(rawValue);
  }

  return values;
}

function readString(values: FrontmatterValues, key: string): string {
  const value = values[key];

  if (typeof value !== "string" || value.length === 0) {
    throw new Error("Frontmatter field is required: " + key);
  }

  return value;
}

function readList(values: FrontmatterValues, key: string): string[] {
  const value = values[key];

  if (!Array.isArray(value) || value.length === 0) {
    throw new Error("Frontmatter field must be a non-empty list: " + key);
  }

  return value;
}

function toAudience(value: string): KnowledgeAudience {
  if (AUDIENCES.includes(value as KnowledgeAudience)) {
    return value as KnowledgeAudience;
  }

  throw new Error("Invalid audience in frontmatter: " + value);
}

export function parseFrontmatter(raw: string): ParsedKnowledgeDocument {
  const normalized = raw.replace(/\r\n/g, "\n");

  if (!normalized.startsWith(FRONTMATTER_DELIMITER + "\n")) {
    throw new Error("Knowledge document must start with frontmatter");
  }

  const closingIndex = normalized.indexOf("\n" + FRONTMATTER_DELIMITER, FRONTMATTER_DELIMITER.length);

  if (closingIndex === -1) {
    throw new Error("Knowledge document frontmatter is not closed");
  }

  const values = parseFrontmatterLines(
    normalized.slice(FRONTMATTER_DELIMITER.length + 1, closingIndex).split("\n"),
  );

  for (const field of REQUIRED_FIELDS) {
    if (!(field in values)) {
      throw new Error("Missing frontmatter field: " + field);
    }
  }

  const id = readString(values, "id");

  if (!ID_PATTERN.test(id)) {
    throw new Error("Frontmatter id must use lowercase letters, digits and hyphens");
  }

  const updated = readString(values, "updated");

  if (!DATE_PATTERN.test(updated) || Number.isNaN(Date.parse(updated))) {
    throw new Error("Frontmatter updated must be a YYYY-MM-DD date");
  }

  const meta: KnowledgeDocumentMeta = {
    id,
    title: readString(values, "title"),
    audience: toAudience(readString(values, "audience")),
    owner: readString(values, "owner"),
    updated,
    sources: readList(values, "sources"),
    tags: readList(values, "tags"),
  };

  const remainder = normalized.slice(closingIndex + FRONTMATTER_DELIMITER.length + 1);

  return { meta, body: remainder.replace(/^\n+/, "") };
}

function splitSections(body: string, title: string): Section[] {
  const sections: Section[] = [{ heading: title, lines: [] }];
  const stack: Heading[] = [];

  for (const line of body.split("\n")) {
    const match = /^(#{1,6})\s+(.+?)\s*#*\s*$/.exec(line);

    if (match) {
      const marker = match[1] ?? "";
      const text = match[2] ?? "";

      if (marker.length === 1) continue;

      if (marker.length >= 2) {
        const level = marker.length;

        while (stack.length > 0 && (stack[stack.length - 1]?.level ?? 0) >= level) {
          stack.pop();
        }

        stack.push({ level, text });

        if (level <= 3) {
          const path = stack
            .filter((item) => item.level <= 3)
            .map((item) => item.text)
            .join(" > ");

          sections.push({ heading: path, lines: [] });
          continue;
        }
      }
    }

    sections[sections.length - 1]?.lines.push(line);
  }

  return sections.filter((section) => section.lines.join("\n").trim().length > 0);
}

function splitParagraphs(text: string): string[] {
  return text
    .split(/\n{2,}/)
    .map((paragraph) => paragraph.trim())
    .filter((paragraph) => paragraph.length > 0);
}

function splitSentences(text: string): string[] {
  const matches = text.match(/[^.!?]+[.!?]+(?:\s+|$)|[^.!?]+$/g);

  if (!matches) return [text];

  return matches.map((sentence) => sentence.trim()).filter((sentence) => sentence.length > 0);
}

function splitLongWord(word: string, maxChars: number): string[] {
  const pieces: string[] = [];

  for (let offset = 0; offset < word.length; offset += maxChars) {
    pieces.push(word.slice(offset, offset + maxChars));
  }

  return pieces;
}

function expandUnits(text: string, maxChars: number): string[] {
  const units: string[] = [];

  for (const paragraph of splitParagraphs(text)) {
    if (paragraph.length <= maxChars) {
      units.push(paragraph);
      continue;
    }

    for (const sentence of splitSentences(paragraph)) {
      if (sentence.length <= maxChars) {
        units.push(sentence);
        continue;
      }

      let buffer = "";

      for (const word of sentence.split(/\s+/)) {
        if (word.length > maxChars) {
          if (buffer) {
            units.push(buffer);
            buffer = "";
          }

          units.push(...splitLongWord(word, maxChars));
          continue;
        }

        const candidate = buffer ? buffer + " " + word : word;

        if (candidate.length > maxChars) {
          units.push(buffer);
          buffer = word;
        } else {
          buffer = candidate;
        }
      }

      if (buffer) units.push(buffer);
    }
  }

  return units;
}

function tailOverlap(text: string, maxChars: number): string {
  const sentences = splitSentences(text);
  let overlap = "";

  for (let index = sentences.length - 1; index >= 0; index--) {
    const sentence = sentences[index] ?? "";
    const candidate = overlap ? sentence + " " + overlap : sentence;

    if (candidate.length > maxChars) break;

    overlap = candidate;
  }

  if (overlap) return overlap;

  const tail = text.slice(-maxChars);
  const firstSpace = tail.indexOf(" ");
  const trimmed = firstSpace === -1 ? tail : tail.slice(firstSpace + 1);

  return trimmed.trim();
}

function packUnits(units: string[], maxChars: number, overlapChars: number): string[] {
  const chunks: string[] = [];
  let current = "";

  for (const unit of units) {
    if (unit.length === 0) continue;

    if (current.length === 0) {
      current = unit;
      continue;
    }

    const candidate = current + "\n\n" + unit;

    if (candidate.length <= maxChars) {
      current = candidate;
      continue;
    }

    chunks.push(current);

    const overlap = tailOverlap(current, overlapChars);
    const withOverlap = overlap ? overlap + "\n\n" + unit : unit;

    current = withOverlap.length <= maxChars ? withOverlap : unit;
  }

  if (current.length > 0) chunks.push(current);

  return chunks;
}

export function estimateTokens(text: string): number {
  return Math.max(1, Math.ceil(text.length / 4));
}

export function chunkMarkdown(doc: ParsedKnowledgeDocument): KnowledgeChunkDraft[] {
  const chunks: KnowledgeChunkDraft[] = [];

  for (const section of splitSections(doc.body, doc.meta.title)) {
    const content = section.lines.join("\n").trim();

    if (content.length === 0) continue;

    const pieces =
      content.length <= MAX_CHUNK_CHARS
        ? [content]
        : packUnits(expandUnits(content, MAX_CHUNK_CHARS), MAX_CHUNK_CHARS, OVERLAP_CHARS);

    for (const piece of pieces) {
      chunks.push({
        index: chunks.length,
        heading: section.heading,
        content: piece,
        tokenCount: estimateTokens(section.heading + "\n" + piece),
      });
    }
  }

  return chunks;
}

export function parseKnowledgeMarkdown(raw: string): KnowledgeDocumentDraft {
  const document = parseFrontmatter(raw);

  return { meta: document.meta, chunks: chunkMarkdown(document) };
}
