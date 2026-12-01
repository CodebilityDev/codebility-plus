import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  GUARD_CLASSIFIER_MAX_TOKENS,
  GUARD_CLASSIFIER_REASONING_EFFORT,
  GUARD_FALLBACK_MODEL_ID,
  GUARD_FALLBACK_TIMEOUT_MS,
  GUARD_PRIMARY_MODEL_ID,
  GUARD_PRIMARY_TIMEOUT_MS,
  getGuardClassifierScope,
  getGuardClassifierUrl,
  getGuardFlags,
  getGuardMode,
  getGuardModelTimeoutMs,
  resolveGuardCredentials,
} from "@/lib/global/assistant/guardrails/config";

beforeEach(() => {
  vi.stubEnv("ASSISTANT_GUARD_MODE", "");
  vi.stubEnv("ASSISTANT_GUARD_CLASSIFIER", "");
  vi.stubEnv("ASSISTANT_GUARD_FALLBACK", "");
  vi.stubEnv("ASSISTANT_GUARD_AUDIT", "");
  vi.stubEnv("ASSISTANT_GUARD_CLASSIFIER_SCOPE", "");
  vi.stubEnv("ASSISTANT_GUARD_TIMEOUT_MS", "");
  vi.stubEnv("OPENCODE_API_KEY", "");
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("guard config", () => {
  it("defaults to enforce mode with all features on", () => {
    expect(getGuardMode()).toBe("enforce");
    expect(getGuardFlags()).toEqual({
      classifier: true,
      modelFallback: true,
      audit: true,
    });
  });

  it("parses explicit modes", () => {
    vi.stubEnv("ASSISTANT_GUARD_MODE", "shadow");
    expect(getGuardMode()).toBe("shadow");
    vi.stubEnv("ASSISTANT_GUARD_MODE", "OFF");
    expect(getGuardMode()).toBe("off");
    vi.stubEnv("ASSISTANT_GUARD_MODE", "nonsense");
    expect(getGuardMode()).toBe("enforce");
  });

  it("parses feature flags", () => {
    vi.stubEnv("ASSISTANT_GUARD_CLASSIFIER", "0");
    vi.stubEnv("ASSISTANT_GUARD_FALLBACK", "false");
    vi.stubEnv("ASSISTANT_GUARD_AUDIT", "off");

    expect(getGuardFlags()).toEqual({
      classifier: false,
      modelFallback: false,
      audit: false,
    });
  });

  it("pins the classifier models and output settings", () => {
    expect(GUARD_PRIMARY_MODEL_ID).toBe("deepseek-v4.1-flash");
    expect(GUARD_FALLBACK_MODEL_ID).toBe("beam-free");
    expect(GUARD_CLASSIFIER_MAX_TOKENS).toBe(1_200);
    expect(GUARD_CLASSIFIER_REASONING_EFFORT).toBe("low");
  });

  it("defaults the classifier scope to writes", () => {
    expect(getGuardClassifierScope()).toBe("writes");

    vi.stubEnv("ASSISTANT_GUARD_CLASSIFIER_SCOPE", "always");
    expect(getGuardClassifierScope()).toBe("always");

    vi.stubEnv("ASSISTANT_GUARD_CLASSIFIER_SCOPE", "OFF");
    expect(getGuardClassifierScope()).toBe("off");

    vi.stubEnv("ASSISTANT_GUARD_CLASSIFIER_SCOPE", "nonsense");
    expect(getGuardClassifierScope()).toBe("writes");
  });

  it("uses per-model timeouts", () => {
    expect(GUARD_PRIMARY_TIMEOUT_MS).toBe(5_000);
    expect(GUARD_FALLBACK_TIMEOUT_MS).toBe(8_000);
    expect(getGuardModelTimeoutMs(GUARD_PRIMARY_MODEL_ID)).toBe(5_000);
    expect(getGuardModelTimeoutMs(GUARD_FALLBACK_MODEL_ID)).toBe(8_000);
  });

  it("allows a bounded timeout override", () => {
    vi.stubEnv("ASSISTANT_GUARD_TIMEOUT_MS", "4000");
    expect(getGuardModelTimeoutMs(GUARD_PRIMARY_MODEL_ID)).toBe(4_000);
    expect(getGuardModelTimeoutMs(GUARD_FALLBACK_MODEL_ID)).toBe(4_000);

    vi.stubEnv("ASSISTANT_GUARD_TIMEOUT_MS", "nonsense");
    expect(getGuardModelTimeoutMs(GUARD_PRIMARY_MODEL_ID)).toBe(5_000);

    vi.stubEnv("ASSISTANT_GUARD_TIMEOUT_MS", "50");
    expect(getGuardModelTimeoutMs(GUARD_PRIMARY_MODEL_ID)).toBe(5_000);

    vi.stubEnv("ASSISTANT_GUARD_TIMEOUT_MS", "999999");
    expect(getGuardModelTimeoutMs(GUARD_PRIMARY_MODEL_ID)).toBe(30_000);
  });

  it("builds the chat completions URL from the shared base URL", () => {
    expect(getGuardClassifierUrl("https://example.test/v1/")).toBe(
      "https://example.test/v1/chat/completions",
    );
    expect(getGuardClassifierUrl()).toContain(
      "opencode.ai/inference/go/openai/v1/chat/completions",
    );
  });

  it("resolves credentials only when the key exists", () => {
    expect(resolveGuardCredentials()).toBeNull();

    vi.stubEnv("OPENCODE_API_KEY", "test-key");
    expect(resolveGuardCredentials()).toEqual({
      baseUrl: "https://opencode.ai/inference/go/openai/v1",
      apiKey: "test-key",
    });
  });
});
