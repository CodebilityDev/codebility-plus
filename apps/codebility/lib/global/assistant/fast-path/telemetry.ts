import type { FastPathMode } from "@/lib/global/assistant/fast-path/config";

export const FAST_PATH_LOG_PREFIX = "[codebility:fast-path]";

export type FastPathEventName = "hit" | "miss" | "fallback";
export type FastPathKind = "read" | "write";

export interface FastPathEventFields {
  event: FastPathEventName;
  mode: FastPathMode;
  kind?: FastPathKind;
  tool?: string;
  latencyMs?: number;
  textLength?: number;
  errorCode?: string;
}

const TOOL_FAILURE_CODE = /failed: ([A-Z0-9_]+)/;

function boundedInteger(value: number | undefined): number | undefined {
  if (value === undefined || !Number.isFinite(value)) return undefined;

  return Math.max(0, Math.round(value));
}

export function serializeFastPathEvent(fields: FastPathEventFields): string {
  const payload: Record<string, string | number> = {
    event: fields.event,
    mode: fields.mode,
  };

  if (fields.kind) payload.kind = fields.kind;
  if (fields.tool) payload.tool = fields.tool;

  const latencyMs = boundedInteger(fields.latencyMs);
  if (latencyMs !== undefined) payload.latencyMs = latencyMs;

  const textLength = boundedInteger(fields.textLength);
  if (textLength !== undefined) payload.textLength = textLength;

  if (fields.errorCode) payload.errorCode = fields.errorCode;

  return FAST_PATH_LOG_PREFIX + " " + JSON.stringify(payload);
}

export function logFastPathEvent(fields: FastPathEventFields): void {
  try {
    console.info(serializeFastPathEvent(fields));
  } catch {
    return;
  }
}

export function toFastPathErrorCode(error: unknown): string {
  const message = error instanceof Error ? error.message : "";
  const match = TOOL_FAILURE_CODE.exec(message);

  return match?.[1] ?? "internal";
}
