import "server-only";

import { OPENCODE_GO_BASE_URL } from "@/lib/global/assistant/config";

export type GuardMode = "off" | "shadow" | "enforce";

export type GuardClassifierScope = "always" | "writes" | "off";

export const GUARD_MODE_ENV = "ASSISTANT_GUARD_MODE";
export const GUARD_CLASSIFIER_ENV = "ASSISTANT_GUARD_CLASSIFIER";
export const GUARD_FALLBACK_ENV = "ASSISTANT_GUARD_FALLBACK";
export const GUARD_AUDIT_ENV = "ASSISTANT_GUARD_AUDIT";
export const GUARD_API_KEY_ENV = "OPENCODE_API_KEY";

export const GUARD_PRIMARY_MODEL_ID = "deepseek-v4.1-flash";
export const GUARD_FALLBACK_MODEL_ID = "beam-free";
export const GUARD_PRIMARY_TIMEOUT_MS = 5_000;
export const GUARD_FALLBACK_TIMEOUT_MS = 8_000;
export const GUARD_TIMEOUT_ENV = "ASSISTANT_GUARD_TIMEOUT_MS";
export const GUARD_CLASSIFIER_SCOPE_ENV = "ASSISTANT_GUARD_CLASSIFIER_SCOPE";
export const GUARD_CLASSIFIER_MAX_TOKENS = 1_200;
export const GUARD_CLASSIFIER_REASONING_EFFORT = "low";
export const GUARD_CLASSIFIER_PATH = "/chat/completions";
export const GUARD_SESSION_HEADER = "x-opencode-session";
export const GUARD_SESSION_FALLBACK = "codebility-guard";
export const GUARD_MAX_INPUT_CHARS = 4000;
export const GUARD_MAX_REASON_CHARS = 200;
export const GUARD_MIN_ALLOW_CONFIDENCE = 0.7;
export const GUARD_BREAKER_FAILURE_LIMIT = 3;
export const GUARD_BREAKER_COOLDOWN_MS = 30_000;

export interface GuardFeatureFlags {
  classifier: boolean;
  modelFallback: boolean;
  audit: boolean;
}

export interface GuardCredentials {
  baseUrl: string;
  apiKey: string;
}

const DISABLED_VALUES = new Set(["0", "false", "off", "no", "disabled"]);

function readBooleanFlag(name: string, fallback: boolean): boolean {
  const value = process.env[name]?.trim().toLowerCase();

  if (!value) {
    return fallback;
  }

  return !DISABLED_VALUES.has(value);
}

export function getGuardMode(): GuardMode {
  const value = process.env[GUARD_MODE_ENV]?.trim().toLowerCase();

  if (value === "off" || value === "shadow") {
    return value;
  }

  return "enforce";
}

export function getGuardFlags(): GuardFeatureFlags {
  return {
    classifier: readBooleanFlag(GUARD_CLASSIFIER_ENV, true),
    modelFallback: readBooleanFlag(GUARD_FALLBACK_ENV, true),
    audit: readBooleanFlag(GUARD_AUDIT_ENV, true),
  };
}

export function isClassifierEnabled(): boolean {
  return getGuardFlags().classifier;
}

export function getGuardClassifierScope(): GuardClassifierScope {
  const value = process.env[GUARD_CLASSIFIER_SCOPE_ENV]?.trim().toLowerCase();

  if (value === "always" || value === "off") {
    return value;
  }

  return "writes";
}

export function isModelFallbackEnabled(): boolean {
  return getGuardFlags().modelFallback;
}

export function isGuardAuditEnabled(): boolean {
  return getGuardFlags().audit;
}

export function getGuardModelTimeoutMs(modelId: string): number {
  const base =
    modelId === GUARD_FALLBACK_MODEL_ID
      ? GUARD_FALLBACK_TIMEOUT_MS
      : GUARD_PRIMARY_TIMEOUT_MS;
  const raw = process.env[GUARD_TIMEOUT_ENV]?.trim();
  const parsed = raw ? Number(raw) : Number.NaN;

  if (!Number.isFinite(parsed) || parsed < 100) {
    return base;
  }

  return Math.min(30_000, Math.floor(parsed));
}

export function resolveGuardCredentials(): GuardCredentials | null {
  const apiKey = process.env[GUARD_API_KEY_ENV]?.trim();

  if (!apiKey) {
    return null;
  }

  return { baseUrl: OPENCODE_GO_BASE_URL, apiKey };
}

export function getGuardClassifierUrl(
  baseUrl: string = OPENCODE_GO_BASE_URL,
): string {
  return baseUrl.replace(/\/+$/, "") + GUARD_CLASSIFIER_PATH;
}
