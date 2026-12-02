"use client";

import Link from "next/link";
import type { ReactNode } from "react";

import { resolveAssistantLinkHref } from "@/lib/global/assistant/navigation/links";
import type { AssistantLinkTarget } from "@/lib/global/assistant/navigation/links";

interface AssistantMarkdownProps {
  text: string;
}

const CONTROL_MARKUP_PATTERN = /<\|[^>]*>?/g;
const CONTROL_WORD_PATTERN = /\bDSML\b/gi;

function sanitizeControlMarkup(text: string): string {
  return text
    .replace(CONTROL_MARKUP_PATTERN, "")
    .replace(CONTROL_WORD_PATTERN, "");
}

const LINK_PATTERN = /\[([^\]]+)\]\(([^)]+)\)/;
const INLINE_PATTERN =
  /(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\([^)]+\)|https?:\/\/[^\s)]+)/g;

function renderLink(
  key: string,
  target: AssistantLinkTarget,
  label: string,
): ReactNode {
  if (target.kind === "internal") {
    return (
      <Link key={key} href={target.href}>
        {label}
      </Link>
    );
  }

  return (
    <a key={key} href={target.href} rel="noreferrer noopener" target="_blank">
      {label}
    </a>
  );
}

function renderInline(text: string, keyPrefix: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  let cursor = 0;
  let index = 0;

  for (const match of text.matchAll(INLINE_PATTERN)) {
    const raw = match[0];
    const start = match.index;

    if (start > cursor) {
      nodes.push(text.slice(cursor, start));
    }

    const key = keyPrefix + "-" + index;
    index += 1;

    if (raw.startsWith("**") && raw.endsWith("**")) {
      nodes.push(<strong key={key}>{raw.slice(2, -2)}</strong>);
    } else if (raw.startsWith("`") && raw.endsWith("`")) {
      nodes.push(<code key={key}>{raw.slice(1, -1)}</code>);
    } else {
      const link = LINK_PATTERN.exec(raw);
      const target = link?.[2] ? resolveAssistantLinkHref(link[2]) : null;

      if (link && target) {
        nodes.push(renderLink(key, target, link[1] ?? ""));
      } else if (raw.startsWith("https://")) {
        const urlTarget = resolveAssistantLinkHref(raw);

        nodes.push(urlTarget ? renderLink(key, urlTarget, raw) : raw);
      } else {
        nodes.push(raw);
      }
    }

    cursor = start + raw.length;
  }

  if (cursor < text.length) {
    nodes.push(text.slice(cursor));
  }

  return nodes.length > 0 ? nodes : [text];
}

function isListItem(line: string): boolean {
  return /^\s*([-*]|\d+\.)\s+/.test(line);
}

function renderBlocks(text: string): ReactNode[] {
  const lines = text.split(/\r?\n/);
  const blocks: ReactNode[] = [];
  let index = 0;

  while (index < lines.length) {
    const line = lines[index] ?? "";

    if (line.trim() === "") {
      index += 1;
      continue;
    }

    if (line.trim().startsWith("```")) {
      const code: string[] = [];
      index += 1;

      while (index < lines.length && !(lines[index] ?? "").trim().startsWith("```")) {
        code.push(lines[index] ?? "");
        index += 1;
      }

      if (index < lines.length) index += 1;

      blocks.push(
        <pre key={"code-" + blocks.length}>
          <code>{code.join("\n")}</code>
        </pre>,
      );
      continue;
    }

    const heading = /^(#{1,3})\s+(.+)$/.exec(line);

    if (heading) {
      blocks.push(
        <p key={"heading-" + blocks.length} className="font-semibold">
          {renderInline(heading[2] ?? "", "heading-" + blocks.length)}
        </p>,
      );
      index += 1;
      continue;
    }

    if (isListItem(line)) {
      const ordered = /^\s*\d+\.\s+/.test(line);
      const items: string[] = [];

      while (index < lines.length && isListItem(lines[index] ?? "")) {
        items.push((lines[index] ?? "").replace(/^\s*([-*]|\d+\.)\s+/, ""));
        index += 1;
      }

      const children = items.map((item, itemIndex) => (
        <li key={"item-" + blocks.length + "-" + itemIndex}>
          {renderInline(item, "item-" + blocks.length + "-" + itemIndex)}
        </li>
      ));

      blocks.push(
        ordered ? (
          <ol key={"list-" + blocks.length}>{children}</ol>
        ) : (
          <ul key={"list-" + blocks.length}>{children}</ul>
        ),
      );
      continue;
    }

    const paragraph: string[] = [];

    while (
      index < lines.length &&
      (lines[index] ?? "").trim() !== "" &&
      !isListItem(lines[index] ?? "") &&
      !(lines[index] ?? "").trim().startsWith("```") &&
      !/^(#{1,3})\s+/.test(lines[index] ?? "")
    ) {
      paragraph.push(lines[index] ?? "");
      index += 1;
    }

    blocks.push(
      <p key={"paragraph-" + blocks.length}>
        {renderInline(paragraph.join(" "), "paragraph-" + blocks.length)}
      </p>,
    );
  }

  return blocks;
}

export function AssistantMarkdown({ text }: AssistantMarkdownProps) {
  const displayText = sanitizeControlMarkup(text);

  return (
    <div className="space-y-2 [&_a]:underline [&_a]:underline-offset-2 [&_code]:rounded [&_code]:bg-black/10 [&_code]:px-1 [&_code]:py-0.5 [&_code]:text-[0.85em] dark:[&_code]:bg-white/10 [&_li]:ml-4 [&_ol]:list-decimal [&_ol]:pl-5 [&_pre]:overflow-x-auto [&_pre]:rounded-lg [&_pre]:bg-black/10 [&_pre]:p-2 [&_pre]:text-[11px] dark:[&_pre]:bg-white/10 [&_strong]:font-semibold [&_ul]:list-disc [&_ul]:pl-5">
      {renderBlocks(displayText)}
    </div>
  );
}
