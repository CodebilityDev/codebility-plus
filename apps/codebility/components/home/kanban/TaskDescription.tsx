"use client";

import { useEffect, useState } from "react";

import { renderMarkdown } from "@a2ui/markdown-it";
import { cn } from "@codevs/ui";

import {
  isHtmlDescription,
  sanitizeLegacyHtml,
} from "@/utils/home/kanban/task-description";

const DESCRIPTION_CLASSES = [
  "min-w-0 max-w-full break-words text-sm leading-6 text-foreground",
  "[&_>*:first-child]:mt-0 [&_>*:last-child]:mb-0",
  "[&_p]:my-2",
  "[&_h1]:mb-2 [&_h1]:mt-4 [&_h1]:text-xl [&_h1]:font-semibold [&_h1]:leading-tight [&_h1]:tracking-tight",
  "[&_h2]:mb-2 [&_h2]:mt-4 [&_h2]:text-lg [&_h2]:font-semibold [&_h2]:leading-tight",
  "[&_h3]:mb-1.5 [&_h3]:mt-3 [&_h3]:text-base [&_h3]:font-semibold",
  "[&_h4]:mb-1.5 [&_h4]:mt-3 [&_h4]:text-sm [&_h4]:font-semibold",
  "[&_h5]:mb-1 [&_h5]:mt-2 [&_h5]:text-sm [&_h5]:font-semibold",
  "[&_h6]:mb-1 [&_h6]:mt-2 [&_h6]:text-xs [&_h6]:font-semibold [&_h6]:uppercase [&_h6]:tracking-wide [&_h6]:text-muted-foreground",
  "[&_strong]:font-semibold [&_b]:font-semibold [&_em]:italic [&_i]:italic [&_del]:line-through [&_s]:line-through",
  "[&_a]:font-medium [&_a]:text-sky-700 [&_a]:underline [&_a]:underline-offset-2 dark:[&_a]:text-cyan-300",
  "[&_ul]:my-2 [&_ul]:list-disc [&_ul]:space-y-1 [&_ul]:pl-5",
  "[&_ol]:my-2 [&_ol]:list-decimal [&_ol]:space-y-1 [&_ol]:pl-5",
  "[&_li>p]:my-1 [&_li>ul]:my-1 [&_li>ol]:my-1",
  "[&_blockquote]:my-3 [&_blockquote]:border-l-2 [&_blockquote]:border-border [&_blockquote]:pl-3 [&_blockquote]:text-muted-foreground",
  "[&_blockquote_p]:my-1",
  "[&_code]:rounded [&_code]:bg-muted [&_code]:px-1 [&_code]:py-0.5 [&_code]:font-mono [&_code]:text-[0.85em] [&_code]:text-foreground",
  "[&_pre]:my-3 [&_pre]:overflow-x-auto [&_pre]:rounded-md [&_pre]:border [&_pre]:border-border [&_pre]:bg-muted/60 [&_pre]:p-3 [&_pre]:text-xs [&_pre]:leading-relaxed [&_pre]:text-foreground",
  "[&_pre_code]:bg-transparent [&_pre_code]:p-0 [&_pre_code]:text-inherit",
  "[&_img]:my-2 [&_img]:inline-block [&_img]:h-auto [&_img]:max-w-full [&_img]:rounded-md [&_img]:border [&_img]:border-border [&_img]:align-middle",
  "[&_hr]:my-4 [&_hr]:border-border",
  "[&_table]:my-3 [&_table]:block [&_table]:max-w-full [&_table]:overflow-x-auto [&_table]:border-collapse [&_table]:text-left [&_table]:text-xs",
  "[&_th]:border [&_th]:border-border [&_th]:bg-muted/60 [&_th]:px-2 [&_th]:py-1 [&_th]:font-semibold",
  "[&_td]:border [&_td]:border-border [&_td]:px-2 [&_td]:py-1",
  "[&_sup]:text-[0.75em] [&_sub]:text-[0.75em]",
].join(" ");

interface RenderState {
  source: string;
  html: string | null;
}

function addSafeLinkAttributes(html: string): string {
  return html.replace(/<a(\s[^>]*)?>/gi, (_match, attrs?: string) => {
    const attributes = attrs ?? "";
    const target = /\btarget\s*=/i.test(attributes) ? "" : ' target="_blank"';
    return `<a${target} rel="noopener noreferrer nofollow"${attributes}>`;
  });
}

export interface TaskDescriptionProps {
  content: string | null | undefined;
  className?: string;
}

export default function TaskDescription({
  content,
  className,
}: TaskDescriptionProps) {
  const text = content ?? "";
  const hasContent = text.trim().length > 0;
  const htmlMode = hasContent && isHtmlDescription(text);
  const sanitizedHtml = htmlMode ? sanitizeLegacyHtml(text) : "";
  const [rendered, setRendered] = useState<RenderState | null>(null);

  useEffect(() => {
    if (!hasContent || htmlMode) return;

    let cancelled = false;

    renderMarkdown(text)
      .then((html) => {
        if (!cancelled) {
          setRendered({ source: text, html: addSafeLinkAttributes(html) });
        }
      })
      .catch(() => {
        if (!cancelled) setRendered({ source: text, html: null });
      });

    return () => {
      cancelled = true;
    };
  }, [text, hasContent, htmlMode]);

  if (!hasContent) return null;

  if (htmlMode) {
    if (!sanitizedHtml) return null;

    return (
      <div
        dir="auto"
        className={cn(DESCRIPTION_CLASSES, className)}
        dangerouslySetInnerHTML={{ __html: sanitizedHtml }}
      />
    );
  }

  const ready = rendered?.source === text;

  if (ready && rendered.html === null) {
    return (
      <p className={cn(DESCRIPTION_CLASSES, "whitespace-pre-wrap", className)}>
        {text}
      </p>
    );
  }

  return (
    <div
      dir="auto"
      aria-busy={!ready}
      className={cn(DESCRIPTION_CLASSES, !ready && "min-h-5", className)}
      dangerouslySetInnerHTML={
        ready && rendered.html ? { __html: rendered.html } : undefined
      }
    />
  );
}
