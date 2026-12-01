import { createHash } from "node:crypto";

import type { ModelMessage } from "ai";
import {
  convertToModelMessages,
  isStepCount,
  safeValidateUIMessages,
  streamText,
} from "ai";

import {
  assertPublicAssistantConfigured,
  getAssistantModel,
} from "@/lib/global/assistant/config";
import type { AssistantRateLimitResult } from "@/lib/global/assistant/contracts";
import { PUBLIC_ASSISTANT_ENDPOINT } from "@/lib/global/assistant/contracts";
import { buildPublicTools } from "@/lib/global/assistant/public-tools";
import { PUBLIC_SYSTEM_PROMPT } from "@/lib/global/assistant/prompt";
import { consumePublicRateLimit } from "@/lib/global/assistant/rate-limit";
import { reportError } from "@/lib/global/error-reporting";

const BOUNDARY = "assistant-public";
const MAX_STEPS = 8;
const SESSION_ID_PATTERN = /^[A-Za-z0-9_-]{16,128}$/;

function jsonError(status: number, code: string, message: string): Response {
  return Response.json({ error: { code, message } }, { status });
}

function failure(
  error: unknown,
  status: number,
  code: string,
  message: string,
): Response {
  reportError(error, {
    source: "server",
    boundary: BOUNDARY,
    route: PUBLIC_ASSISTANT_ENDPOINT,
  });

  return jsonError(status, code, message);
}

function rateLimited(resetAt: string): Response {
  const resetAtMs = Date.parse(resetAt);
  const retryAfter = Number.isFinite(resetAtMs)
    ? String(Math.max(0, Math.ceil((resetAtMs - Date.now()) / 1000)))
    : undefined;

  return Response.json(
    {
      error: {
        code: "rate-limited",
        message: "Too many requests. Try again shortly.",
        resetAt,
      },
    },
    {
      status: 429,
      headers: retryAfter ? { "retry-after": retryAfter } : undefined,
    },
  );
}

function identifyCaller(request: Request): string {
  const forwardedFor = request.headers
    .get("x-forwarded-for")
    ?.split(",")
    .map((entry) => entry.trim())
    .find((entry) => entry.length > 0);

  return createHash("sha256")
    .update(forwardedFor ?? "unknown")
    .digest("hex");
}

export async function POST(request: Request): Promise<Response> {
  try {
    assertPublicAssistantConfigured();
  } catch (error) {
    return failure(error, 503, "unavailable", "The assistant is unavailable.");
  }

  let payload: unknown;

  try {
    payload = await request.json();
  } catch {
    return jsonError(400, "invalid-body", "Request body must be JSON.");
  }

  if (typeof payload !== "object" || payload === null || Array.isArray(payload)) {
    return jsonError(400, "invalid-body", "Request body must be a JSON object.");
  }

  const body = payload as Record<string, unknown>;
  const sessionId = body.sessionId;

  if (typeof sessionId !== "string" || !SESSION_ID_PATTERN.test(sessionId)) {
    return jsonError(
      400,
      "invalid-session-id",
      "sessionId must be 16 to 128 characters of A-Z, a-z, 0-9, underscore or hyphen.",
    );
  }

  const validation = await safeValidateUIMessages({ messages: body.messages });

  if (!validation.success) {
    return jsonError(400, "invalid-messages", "Messages must be valid UI messages.");
  }

  const messages = validation.data;

  if (messages.at(-1)?.role !== "user") {
    return jsonError(
      400,
      "invalid-messages",
      "The last message must be from the user.",
    );
  }

  let rateLimit: AssistantRateLimitResult;

  try {
    rateLimit = await consumePublicRateLimit(identifyCaller(request));
  } catch (error) {
    return failure(error, 503, "unavailable", "The assistant is unavailable.");
  }

  if (!rateLimit.ok) {
    return rateLimit.reason === "rate-limited"
      ? rateLimited(rateLimit.resetAt)
      : jsonError(503, "unavailable", "The assistant is unavailable.");
  }

  const tools = buildPublicTools();

  let modelMessages: ModelMessage[];

  try {
    modelMessages = await convertToModelMessages(messages, { tools });
  } catch {
    return jsonError(400, "invalid-messages", "Messages could not be converted.");
  }

  const result = streamText({
    model: getAssistantModel(sessionId),
    system: PUBLIC_SYSTEM_PROMPT,
    messages: modelMessages,
    tools,
    stopWhen: isStepCount(MAX_STEPS),
  });

  return result.toUIMessageStreamResponse({ originalMessages: messages });
}
