import "server-only";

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

export async function runTool<T>(
  execute: () => Promise<ToolOutput<T>>,
): Promise<AssistantToolResult<T>> {
  const startedAt = performance.now();

  try {
    const output = await execute();
    return ok(output.data, startedAt, output.page);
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
