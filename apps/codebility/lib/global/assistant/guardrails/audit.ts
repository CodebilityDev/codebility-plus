import "server-only";

import { createHash } from "node:crypto";

import type { GuardDecision } from "@/lib/global/assistant/guardrails/contracts";
import {
  getGuardMode,
  isGuardAuditEnabled,
} from "@/lib/global/assistant/guardrails/config";
import type { GuardMode } from "@/lib/global/assistant/guardrails/config";

export const GUARD_AUDIT_PREFIX = "[codebility:guard]";
export const GUARD_TEXT_HASH_LENGTH = 12;

const MAX_PATHNAME_LENGTH = 120;
const PATHNAME_PATTERN = /^\/[A-Za-z0-9._~/-]*$/;

export interface GuardAuditInput {
  decision: GuardDecision;
  text: string;
  latencyMs: number;
  enforced: boolean;
  model?: string;
  pathname?: string;
}

export interface GuardAuditEntry {
  event: "assistant.guard";
  allowed: boolean;
  category: string;
  intent: string;
  source: string;
  toolMode: string;
  confidence: number;
  mode: GuardMode;
  enforced: boolean;
  latencyMs: number;
  textLength: number;
  textHash: string;
  model?: string;
  pathname?: string;
}

export function hashGuardText(text: string): string {
  return createHash("sha256")
    .update(text, "utf8")
    .digest("hex")
    .slice(0, GUARD_TEXT_HASH_LENGTH);
}

function safePathname(pathname: string | undefined): string | undefined {
  if (!pathname) {
    return undefined;
  }

  const withoutQuery = pathname.split("?")[0] ?? "";
  const path = withoutQuery.split("#")[0] ?? "";

  if (path.length === 0 || path.length > MAX_PATHNAME_LENGTH) {
    return undefined;
  }

  return PATHNAME_PATTERN.test(path) ? path : undefined;
}

export function createGuardAuditEntry(input: GuardAuditInput): GuardAuditEntry {
  const { decision } = input;
  const pathname = safePathname(input.pathname);

  return {
    event: "assistant.guard",
    allowed: decision.allowed,
    category: decision.category,
    intent: decision.intent,
    source: decision.source,
    toolMode: decision.mode,
    confidence: Math.round(decision.confidence * 100) / 100,
    mode: getGuardMode(),
    enforced: input.enforced,
    latencyMs: Math.max(0, Math.round(input.latencyMs)),
    textLength: input.text.length,
    textHash: hashGuardText(input.text),
    ...(input.model ? { model: input.model } : {}),
    ...(pathname ? { pathname } : {}),
  };
}

export function logGuardDecision(input: GuardAuditInput): boolean {
  if (!isGuardAuditEnabled()) {
    return false;
  }

  const entry = createGuardAuditEntry(input);

  console.info(GUARD_AUDIT_PREFIX + " " + JSON.stringify(entry));

  return true;
}
