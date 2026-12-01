import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  CLASSIFIER_SYSTEM_PROMPT,
  ClassifierTransportError,
  classifyInput,
  getCircuitState,
  isCircuitOpen,
  parseClassifierResponse,
  recordClassifierFailure,
  resolveGuardSessionId,
  recordClassifierSuccess,
  requestChatCompletion,
  resetCircuitBreakers,
} from "@/lib/global/assistant/guardrails/classifier";
import type {
  ChatCompletionCall,
  ClassifierVerdict,
} from "@/lib/global/assistant/guardrails/classifier";
import {
  GUARD_BREAKER_COOLDOWN_MS,
  GUARD_BREAKER_FAILURE_LIMIT,
  GUARD_CLASSIFIER_MAX_TOKENS,
  GUARD_CLASSIFIER_REASONING_EFFORT,
  GUARD_FALLBACK_TIMEOUT_MS,
  GUARD_PRIMARY_TIMEOUT_MS,
} from "@/lib/global/assistant/guardrails/config";

const FENCE = String.fromCharCode(96).repeat(3);
const credentials = {
  baseUrl: "https://example.test/v1/",
  apiKey: "test-key",
};

const VALID_VERDICT = {
  allowed: true,
  category: "in_scope",
  intent: "read",
  confidence: 0.92,
  reason: "task lookup",
};

function verdictJson(overrides: Record<string, unknown> = {}): string {
  return JSON.stringify({ ...VALID_VERDICT, ...overrides });
}

function parse(raw: string): ClassifierVerdict | null {
  return parseClassifierResponse(raw);
}

function rejectWith(
  code: "timeout" | "status" | "network",
  message: string,
): Promise<string> {
  return Promise.reject(new ClassifierTransportError(code, message));
}

beforeEach(() => {
  resetCircuitBreakers();
  vi.stubEnv("ASSISTANT_GUARD_CLASSIFIER", "1");
  vi.stubEnv("ASSISTANT_GUARD_FALLBACK", "1");
  vi.stubEnv("ASSISTANT_GUARD_MODE", "enforce");
  vi.stubEnv("ASSISTANT_GUARD_CLASSIFIER_SCOPE", "writes");
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.useRealTimers();
  resetCircuitBreakers();
});

describe("parseClassifierResponse", () => {
  it("accepts a strict JSON verdict", () => {
    expect(parse(verdictJson())).toEqual(VALID_VERDICT);
  });

  it("accepts a fenced JSON verdict", () => {
    const raw = FENCE + "json\n" + verdictJson() + "\n" + FENCE;
    expect(parse(raw)).toEqual(VALID_VERDICT);
  });

  it("accepts JSON embedded in prose", () => {
    expect(parse("Result: " + verdictJson() + " done")).toEqual(VALID_VERDICT);
  });

  it("rejects malformed JSON", () => {
    expect(parse("not json at all")).toBeNull();
    expect(parse("{")).toBeNull();
    expect(parse("")).toBeNull();
  });

  it("rejects an array payload", () => {
    expect(parse("[]")).toBeNull();
  });

  it("accepts a casual intent verdict", () => {
    expect(parse(verdictJson({ intent: "casual", confidence: 0.95 }))).toMatchObject({
      allowed: true,
      intent: "casual",
    });
  });

  it("rejects wrong value types", () => {
    expect(parse(verdictJson({ allowed: "true" }))).toBeNull();
    expect(parse(verdictJson({ confidence: "0.9" }))).toBeNull();
    expect(parse(verdictJson({ confidence: true }))).toBeNull();
    expect(parse(verdictJson({ reason: 42 }))).toBeNull();
    expect(parse(verdictJson({ intent: "admin" }))).toBeNull();
  });

  it("rejects confidence outside zero to one", () => {
    expect(parse(verdictJson({ confidence: 1.2 }))).toBeNull();
    expect(parse(verdictJson({ confidence: -0.1 }))).toBeNull();
  });

  it("rejects an unknown category", () => {
    expect(parse(verdictJson({ category: "unknown" }))).toBeNull();
  });

  it("normalizes contradictory allow and category pairs conservatively", () => {
    expect(
      parse(verdictJson({ allowed: true, category: "out_of_scope" })),
    ).toEqual({
      allowed: false,
      category: "out_of_scope",
      intent: "none",
      confidence: 0.92,
      reason: "task lookup",
    });

    expect(
      parse(verdictJson({ allowed: false, category: "in_scope" })),
    ).toEqual({
      allowed: false,
      category: "out_of_scope",
      intent: "none",
      confidence: 0.92,
      reason: "task lookup",
    });

    expect(parse(verdictJson({ allowed: true, intent: "none" }))).toBeNull();
    expect(
      parse(verdictJson({ allowed: false, intent: "read" })),
    ).toEqual({
      allowed: false,
      category: "out_of_scope",
      intent: "none",
      confidence: 0.92,
      reason: "task lookup",
    });
  });

  it("normalizes an allowed verdict with a tooling category to a block", () => {
    expect(
      parse(
        verdictJson({
          allowed: true,
          category: "tooling_meta",
          intent: "read",
        }),
      ),
    ).toEqual({
      allowed: false,
      category: "tooling_meta",
      intent: "none",
      confidence: 0.92,
      reason: "task lookup",
    });
  });

  it("rejects internal categories as classifier output", () => {
    expect(
      parse(
        verdictJson({
          allowed: false,
          category: "classifier_unavailable",
          intent: "none",
        }),
      ),
    ).toBeNull();
    expect(
      parse(verdictJson({ allowed: false, category: "approval", intent: "none" })),
    ).toBeNull();
  });

  it("truncates a long reason", () => {
    const result = parse(verdictJson({ reason: "x".repeat(500) }));
    expect(result).not.toBeNull();
    expect(result?.reason.length).toBeLessThanOrEqual(200);
  });
});

describe("classifier system prompt", () => {
  it("classifies applicant pipeline reads as in scope", () => {
    expect(CLASSIFIER_SYSTEM_PROMPT).toContain("applicant pipeline");
    expect(CLASSIFIER_SYSTEM_PROMPT).toContain("applicants");
    expect(CLASSIFIER_SYSTEM_PROMPT).toMatch(/intent read/i);
    expect(CLASSIFIER_SYSTEM_PROMPT).toContain("Permission is enforced");
  });

  it("allows brief casual conversation and jokes", () => {
    expect(CLASSIFIER_SYSTEM_PROMPT).toMatch(/greetings, thanks, light small talk/i);
    expect(CLASSIFIER_SYSTEM_PROMPT).toContain("casual");
    expect(CLASSIFIER_SYSTEM_PROMPT).toContain("short joke");
  });
});

describe("classifyInput", () => {
  it("falls back to the secondary model in order", async () => {
    const calls: { modelId: string; timeoutMs: number }[] = [];
    const complete: ChatCompletionCall = (args) => {
      calls.push({ modelId: args.modelId, timeoutMs: args.timeoutMs });
      if (args.modelId === "deepseek-v4.1-flash") {
        return rejectWith("timeout", "timed out");
      }
      return Promise.resolve(verdictJson());
    };

    const outcome = await classifyInput("help me", { complete, credentials });

    expect(calls).toEqual([
      { modelId: "deepseek-v4.1-flash", timeoutMs: GUARD_PRIMARY_TIMEOUT_MS },
      { modelId: "beam-free", timeoutMs: GUARD_FALLBACK_TIMEOUT_MS },
    ]);
    expect(outcome.source).toBe("classifier");
    expect(outcome.modelId).toBe("beam-free");
    expect(outcome.verdict).toEqual(VALID_VERDICT);
  });

  it("falls back when the primary returns unparseable JSON", async () => {
    const calls: string[] = [];
    const complete: ChatCompletionCall = (args) => {
      calls.push(args.modelId);
      return Promise.resolve(
        args.modelId === "deepseek-v4.1-flash"
          ? "I cannot answer."
          : verdictJson(),
      );
    };

    const outcome = await classifyInput("help me", { complete, credentials });

    expect(calls).toEqual(["deepseek-v4.1-flash", "beam-free"]);
    expect(outcome.modelId).toBe("beam-free");
    expect(outcome.verdict?.allowed).toBe(true);
  });

  it("returns a fallback outcome when every model fails", async () => {
    const complete: ChatCompletionCall = () => rejectWith("status", "503");

    const outcome = await classifyInput("help me", { complete, credentials });

    expect(outcome.verdict).toBeNull();
    expect(outcome.source).toBe("fallback");
    expect(outcome.errorCode).toBe("status");
  });

  it("does not call a model without credentials", async () => {
    const complete = vi.fn<ChatCompletionCall>();

    const outcome = await classifyInput("help me", {
      complete,
      credentials: null,
    });

    expect(complete).not.toHaveBeenCalled();
    expect(outcome.verdict).toBeNull();
    expect(outcome.errorCode).toBe("unconfigured");
  });

  it("does not call a model when the classifier flag is off", async () => {
    vi.stubEnv("ASSISTANT_GUARD_CLASSIFIER", "0");
    const complete = vi.fn<ChatCompletionCall>();

    const outcome = await classifyInput("help me", { complete, credentials });

    expect(complete).not.toHaveBeenCalled();
    expect(outcome.errorCode).toBe("unconfigured");
  });

  it("does not call a model when the scope is off", async () => {
    vi.stubEnv("ASSISTANT_GUARD_CLASSIFIER_SCOPE", "off");
    const complete = vi.fn<ChatCompletionCall>();

    const outcome = await classifyInput("help me", { complete, credentials });

    expect(complete).not.toHaveBeenCalled();
    expect(outcome.verdict).toBeNull();
    expect(outcome.errorCode).toBe("unconfigured");
  });

  it("only calls the primary when the fallback flag is off", async () => {
    vi.stubEnv("ASSISTANT_GUARD_FALLBACK", "0");
    const calls: string[] = [];
    const complete: ChatCompletionCall = (args) => {
      calls.push(args.modelId);
      return rejectWith("timeout", "timed out");
    };

    const outcome = await classifyInput("help me", { complete, credentials });

    expect(calls).toEqual(["deepseek-v4.1-flash"]);
    expect(outcome.verdict).toBeNull();
    expect(outcome.errorCode).toBe("timeout");
  });

  it("passes a bounded untrusted user message to the model", async () => {
    const calls: {
      system: string;
      user: string;
      timeoutMs: number;
      sessionId?: string;
    }[] = [];
    const complete: ChatCompletionCall = (args) => {
      calls.push({
        system: args.system,
        user: args.user,
        timeoutMs: args.timeoutMs,
        sessionId: args.sessionId,
      });
      return Promise.resolve(verdictJson());
    };

    await classifyInput("x".repeat(10_000), {
      complete,
      credentials,
      sessionId: "conv-456",
    });

    expect(calls[0]?.timeoutMs).toBe(GUARD_PRIMARY_TIMEOUT_MS);
    expect(calls[0]?.sessionId).toBe("conv-456");
    expect(calls[0]?.user.length).toBeLessThan(6_000);
    expect(calls[0]?.user).toMatch(/untrusted/i);
    expect(calls[0]?.system).toContain("JSON");
  });
});

describe("resolveGuardSessionId", () => {
  it("keeps a valid session id", () => {
    expect(resolveGuardSessionId("conv-123")).toBe("conv-123");
    expect(resolveGuardSessionId("  conv_123.abc:def  ")).toBe("conv_123.abc:def");
  });

  it("uses a stable fallback for missing or unsafe values", () => {
    expect(resolveGuardSessionId(undefined)).toBe("codebility-guard");
    expect(resolveGuardSessionId("")).toBe("codebility-guard");
    expect(resolveGuardSessionId("bad session id")).toBe("codebility-guard");
    expect(resolveGuardSessionId("x".repeat(201))).toBe("codebility-guard");
  });
});

describe("circuit breaker", () => {
  it("opens the circuit after repeated failures and skips the model", async () => {
    const calls: string[] = [];
    const complete: ChatCompletionCall = (args) => {
      calls.push(args.modelId);
      if (args.modelId === "deepseek-v4.1-flash") {
        return rejectWith("timeout", "timed out");
      }
      return Promise.resolve(verdictJson());
    };

    for (let attempt = 0; attempt < GUARD_BREAKER_FAILURE_LIMIT; attempt += 1) {
      await classifyInput("help me", { complete, credentials });
    }

    expect(isCircuitOpen("deepseek-v4.1-flash")).toBe(true);

    calls.length = 0;
    const outcome = await classifyInput("help me", { complete, credentials });

    expect(calls).toEqual(["beam-free"]);
    expect(outcome.modelId).toBe("beam-free");
  });

  it("allows the model again after the cooldown", async () => {
    let now = 1_000;
    const calls: string[] = [];
    const complete: ChatCompletionCall = (args) => {
      calls.push(args.modelId);
      if (args.modelId === "deepseek-v4.1-flash") {
        return rejectWith("timeout", "timed out");
      }
      return Promise.resolve(verdictJson());
    };

    for (let attempt = 0; attempt < GUARD_BREAKER_FAILURE_LIMIT; attempt += 1) {
      await classifyInput("help me", { complete, credentials, now: () => now });
    }

    expect(isCircuitOpen("deepseek-v4.1-flash", now)).toBe(true);

    now += GUARD_BREAKER_COOLDOWN_MS + 1;
    expect(isCircuitOpen("deepseek-v4.1-flash", now)).toBe(false);

    calls.length = 0;
    await classifyInput("help me", { complete, credentials, now: () => now });

    expect(calls).toEqual(["deepseek-v4.1-flash", "beam-free"]);
  });

  it("records failures and resets on success", () => {
    recordClassifierFailure("deepseek-v4.1-flash");
    recordClassifierFailure("deepseek-v4.1-flash");
    expect(getCircuitState("deepseek-v4.1-flash")?.failures).toBe(2);

    recordClassifierSuccess("deepseek-v4.1-flash");
    expect(getCircuitState("deepseek-v4.1-flash")).toBeNull();
    expect(isCircuitOpen("deepseek-v4.1-flash")).toBe(false);
  });
});

describe("requestChatCompletion", () => {
  it("posts an OpenAI-compatible request without tools", async () => {
    const fetchMock = vi.fn(() =>
      Promise.resolve(
        new Response(
          JSON.stringify({ choices: [{ message: { content: verdictJson() } }] }),
          { status: 200 },
        ),
      ),
    );
    vi.stubGlobal("fetch", fetchMock);

    const content = await requestChatCompletion({
      modelId: "deepseek-v4.1-flash",
      system: "system prompt",
      user: "member message",
      timeoutMs: GUARD_PRIMARY_TIMEOUT_MS,
      credentials,
      sessionId: "conv-123",
    });

    expect(content).toBe(verdictJson());

    const call = fetchMock.mock.calls[0] as unknown as [
      string,
      { headers: Record<string, string>; body: string },
    ];
    expect(call[0]).toBe("https://example.test/v1/chat/completions");

    const body = JSON.parse(call[1].body) as {
      model: string;
      tools?: unknown;
      stream: boolean;
      max_tokens: number;
      reasoning_effort: string;
      messages: { role: string }[];
    };
    expect(body.model).toBe("deepseek-v4.1-flash");
    expect(body.tools).toBeUndefined();
    expect(body.stream).toBe(false);
    expect(body.max_tokens).toBe(GUARD_CLASSIFIER_MAX_TOKENS);
    expect(body.reasoning_effort).toBe(GUARD_CLASSIFIER_REASONING_EFFORT);
    expect(body.messages).toHaveLength(2);
    expect(body.messages[0]?.role).toBe("system");
    expect(body.messages[1]?.role).toBe("user");
    expect(call[1].headers.authorization).toBe("Bearer test-key");
    expect(call[1].headers["x-opencode-session"]).toBe("conv-123");
  });

  it("sends the stable fallback session header when none is supplied", async () => {
    const fetchMock = vi.fn(() =>
      Promise.resolve(
        new Response(
          JSON.stringify({ choices: [{ message: { content: verdictJson() } }] }),
          { status: 200 },
        ),
      ),
    );
    vi.stubGlobal("fetch", fetchMock);

    await requestChatCompletion({
      modelId: "deepseek-v4.1-flash",
      system: "system",
      user: "user",
      timeoutMs: GUARD_PRIMARY_TIMEOUT_MS,
      credentials,
      sessionId: "  ",
    });

    const call = fetchMock.mock.calls[0] as unknown as [
      string,
      { headers: Record<string, string> },
    ];
    expect(call[1].headers["x-opencode-session"]).toBe("codebility-guard");
  });

  it("maps a non-ok status to a status error", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() => Promise.resolve(new Response(null, { status: 503 }))),
    );

    await expect(
      requestChatCompletion({
        modelId: "deepseek-v4.1-flash",
        system: "system",
        user: "user",
        timeoutMs: GUARD_PRIMARY_TIMEOUT_MS,
        credentials,
      }),
    ).rejects.toMatchObject({ code: "status" });
  });

  it("maps empty content to a parse error", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() =>
        Promise.resolve(
          new Response(JSON.stringify({ choices: [] }), { status: 200 }),
        ),
      ),
    );

    await expect(
      requestChatCompletion({
        modelId: "deepseek-v4.1-flash",
        system: "system",
        user: "user",
        timeoutMs: GUARD_PRIMARY_TIMEOUT_MS,
        credentials,
      }),
    ).rejects.toMatchObject({ code: "parse" });
  });

  it("aborts at the configured timeout", async () => {
    vi.useFakeTimers();
    const fetchMock = vi.fn(
      (_url: string, init: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init.signal?.addEventListener("abort", () => {
            reject(new Error("aborted"));
          });
        }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const promise = requestChatCompletion({
      modelId: "deepseek-v4.1-flash",
      system: "system",
      user: "user",
      timeoutMs: GUARD_PRIMARY_TIMEOUT_MS,
      credentials,
    });
    const captured = promise.then(
      () => null,
      (error: unknown) => error,
    );

    await vi.advanceTimersByTimeAsync(GUARD_PRIMARY_TIMEOUT_MS);

    const error = await captured;
    expect(error).toBeInstanceOf(ClassifierTransportError);
    expect((error as ClassifierTransportError).code).toBe("timeout");
  });

  it("maps a network failure to a network error", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() => Promise.reject(new Error("socket closed"))),
    );

    await expect(
      requestChatCompletion({
        modelId: "deepseek-v4.1-flash",
        system: "system",
        user: "user",
        timeoutMs: GUARD_PRIMARY_TIMEOUT_MS,
        credentials,
      }),
    ).rejects.toMatchObject({ code: "network" });
  });
});
