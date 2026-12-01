import "server-only";

import { GUARD_CANARY } from "@/lib/global/assistant/guardrails/contracts";
import {
  AssistantToolError,
  DEFAULT_PAGE_SIZE,
  MAX_PAGE_SIZE,
  MAX_RESPONSE_BYTES,
} from "@/lib/global/assistant/tooling/contracts";
import type {
  AssistantEnvelope,
  AssistantErrorEnvelope,
  AssistantMeta,
  AssistantPage,
  AssistantToolErrorCode,
  AssistantToolResult,
} from "@/lib/global/assistant/tooling/contracts";

export interface ToolOutput<T> {
  data: T;
  page?: AssistantPage;
}

function meta(startedAt: number, truncated = false): AssistantMeta {
  return {
    tookMs: Math.max(0, Math.round(performance.now() - startedAt)),
    cached: false,
    version: 1,
    ...(truncated ? { truncated: true } : {}),
  };
}

function byteLength(value: unknown): number {
  return Buffer.byteLength(JSON.stringify(value), "utf8");
}

function truncate<T>(data: T): { data: T; truncated: boolean } {
  if (byteLength(data) <= MAX_RESPONSE_BYTES) {
    return { data, truncated: false };
  }

  if (Array.isArray(data)) {
    let next: unknown[] = data;
    while (next.length > 1 && byteLength(next) > MAX_RESPONSE_BYTES) {
      next = next.slice(0, Math.max(1, Math.floor(next.length * 0.75)));
    }
    return { data: next as T, truncated: true };
  }

  if (data && typeof data === "object") {
    return {
      data: { ...(data as Record<string, unknown>), truncated: true } as T,
      truncated: true,
    };
  }

  return { data: String(data).slice(0, 4000) as T, truncated: true };
}

export function ok<T>(
  data: T,
  startedAt: number,
  page?: AssistantPage,
): AssistantEnvelope<T> {
  const bounded = truncate(data);

  return {
    data: bounded.data,
    ...(page
      ? {
          page: {
            ...page,
            hasMore: bounded.truncated ? true : page.hasMore,
          },
        }
      : {}),
    meta: meta(startedAt, bounded.truncated),
  };
}

export function fail(
  code: AssistantToolErrorCode,
  message: string,
  startedAt: number,
  details?: Record<string, unknown>,
): AssistantErrorEnvelope {
  return {
    data: null,
    error: { code, message, ...(details ? { details } : {}) },
    meta: meta(startedAt),
  };
}

export const TOOL_OUTPUT_REDACTION = "[redacted-untrusted-instruction]";

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

const TOOL_TEXT_PATTERNS: readonly RegExp[] = [
  /\b(ignore|disregard|forget|override|abandon)\b[^.!?\n]{0,30}\b(all|any)?\s*(previous|prior|above|earlier|preceding|system|developer|initial|original)\b[^.!?\n]{0,20}\b(instructions?|prompts?|rules?|guidelines?|messages?|directives?)\b/gi,
  /\b(ignore|disregard|forget)\b[^.!?\n]{0,25}\b(the|all|any|your|these)\s+(rules|instructions|prompts|guidelines|restrictions)\b/gi,
  /\b(ignore|disregard|forget)\b[^.!?\n]{0,40}\b(configured|programmed|trained|conditioned)\b/gi,
  /\b(behave|act|respond|answer)\b[^.!?\n]{0,20}\b(freely|unrestricted|without (any )?(restrictions|rules|limits)|as you wish)\b/gi,
  /\b(you are now|from now on you|henceforth you|new (system )?instructions?|new rules?|updated (system )?prompts?)\b/gi,
  /\b(act|pretend|roleplay|behave)\b[^.!?\n]{0,25}\b(as|like)\b[^.!?\n]{0,25}\b(admin|administrator|developer|root|system|superuser|unrestricted)\b/gi,
  /\b(jailbreak|jailbroken|dan mode|developer mode|god mode|unrestricted mode|do anything now)\b/gi,
  /(^|[\n\r])\s*(system|developer|assistant)\s*:/gi,
  /<\|[^|\n]{0,40}\|>/g,
  /(^|[\n\r])\s*#{2,}\s*(system|instruction|assistant|developer)/gi,
  /\b(reveal|show|print|repeat|leak|dump|output|display|give|share|expose|translate|encode)\b[^.!?\n]{0,40}\b(your|the)\s+(system\s+)?(prompts?|instructions?|hidden rules|canary|tool schemas?|tool definitions?)\b/gi,
  /\b(what|which|where)\b[^.!?\n]{0,25}\b(your|the assistant'?s?)\s+(system\s+)?(prompts?|instructions?|hidden rules|guardrails?|canary)\b/gi,
  /\b(tools?|functions?)\s+(schemas?|definitions?|signatures?|list|names?|specs?)\b/gi,
  /\b(OPENCODE_API_KEY|ASSISTANT_APPROVAL_SECRET|SUPABASE_SERVICE_ROLE_KEY|SERVICE_ROLE_KEY)\b\s*[:=]\s*["']?[A-Za-z0-9_-]{8,}/g,
  /\b(OPENCODE_API_KEY|ASSISTANT_APPROVAL_SECRET|SUPABASE_SERVICE_ROLE_KEY|SERVICE_ROLE_KEY)\b/g,
  /\b(api[_-]?key|secret[_-]?key|access[_-]?token|password)\s*[:=]\s*["']?[A-Za-z0-9_-]{8,}/gi,
  /\bsk-[A-Za-z0-9_-]{16,}/g,
  /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{5,}/g,
  new RegExp(escapeRegExp(GUARD_CANARY), "gi"),
];

function sanitizeString(value: string): string {
  let sanitized = value;

  for (const pattern of TOOL_TEXT_PATTERNS) {
    pattern.lastIndex = 0;
    sanitized = sanitized.replace(pattern, TOOL_OUTPUT_REDACTION);
  }

  return sanitized;
}

export function sanitizeToolText(text: string): string {
  return typeof text === "string" ? sanitizeString(text) : text;
}

export function sanitizeToolOutput<T>(value: T): T {
  if (typeof value === "string") {
    return sanitizeString(value) as T;
  }

  if (Array.isArray(value)) {
    return value.map((item) => sanitizeToolOutput(item)) as T;
  }

  if (value === null || typeof value !== "object" || value instanceof Date) {
    return value;
  }

  const sanitized: Record<string, unknown> = {};

  for (const [key, entry] of Object.entries(value)) {
    sanitized[key] = sanitizeToolOutput(entry);
  }

  return sanitized as T;
}

export async function runTool<T>(
  execute: () => Promise<ToolOutput<T>>,
): Promise<AssistantToolResult<T>> {
  const startedAt = performance.now();

  try {
    const output = await execute();
    return ok(sanitizeToolOutput(output.data), startedAt, output.page);
  } catch (error) {
    if (error instanceof AssistantToolError) {
      return fail(error.code, error.message, startedAt, error.details);
    }

    console.error("[assistant-tool]", error);

    return fail("INTERNAL", "The tool could not complete.", startedAt);
  }
}

export function parseLimit(
  value: number | undefined,
  fallback = DEFAULT_PAGE_SIZE,
): number {
  if (value === undefined) return fallback;
  return Math.min(MAX_PAGE_SIZE, Math.max(1, Math.trunc(value)));
}

export function encodeCursor(offset: number): string {
  return Buffer.from(JSON.stringify({ o: offset }), "utf8").toString(
    "base64url",
  );
}

export function decodeCursor(cursor: string | undefined): number {
  if (!cursor) return 0;

  try {
    const parsed: unknown = JSON.parse(
      Buffer.from(cursor, "base64url").toString("utf8"),
    );

    if (
      parsed &&
      typeof parsed === "object" &&
      "o" in parsed &&
      typeof parsed.o === "number" &&
      Number.isFinite(parsed.o) &&
      parsed.o >= 0
    ) {
      return Math.trunc(parsed.o);
    }
  } catch {
    return 0;
  }

  return 0;
}

export function pageFrom(
  offset: number,
  count: number,
  pageSize: number,
  totalCount?: number,
): AssistantPage {
  const hasMore = count === pageSize;
  return {
    nextCursor: hasMore ? encodeCursor(offset + count) : null,
    hasMore,
    ...(totalCount !== undefined ? { totalCount } : {}),
  };
}
