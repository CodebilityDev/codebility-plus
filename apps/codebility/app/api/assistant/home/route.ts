import type { ModelMessage } from "ai";
import {
  convertToModelMessages,
  isStepCount,
  safeValidateUIMessages,
  streamText,
} from "ai";

import type { Identity } from "@/lib/global/authorize";
import { AuthorizationError, requireIdentity } from "@/lib/global/authorize";
import {
  assertAssistantConfigured,
  getAssistantApprovalSecret,
  getAssistantModel,
} from "@/lib/global/assistant/config";
import type {
  AssistantConversation,
  AssistantRateLimitResult,
} from "@/lib/global/assistant/contracts";
import {
  HOME_ASSISTANT_ENDPOINT,
  MEMBER_APPROVAL_TOOL_NAMES,
} from "@/lib/global/assistant/contracts";
import {
  clearConversation,
  getConversationHistory,
  getOrCreateConversation,
  saveUiMessage,
} from "@/lib/global/assistant/conversations";
import { buildMemberTools } from "@/lib/global/assistant/tooling/member-tools";
import { MEMBER_SYSTEM_PROMPT } from "@/lib/global/assistant/prompt";
import { consumeMemberRateLimit } from "@/lib/global/assistant/rate-limit";
import { reportError } from "@/lib/global/error-reporting";

const BOUNDARY = "assistant-home";
const MAX_STEPS = 12;
const CONVERSATION_HEADER = "x-assistant-conversation-id";

const MEMBER_TOOL_APPROVAL = Object.fromEntries(
  MEMBER_APPROVAL_TOOL_NAMES.map(
    (toolName) => [toolName, "user-approval"] as const,
  ),
);

function jsonError(status: number, code: string, message: string): Response {
  return Response.json({ error: { code, message } }, { status });
}

function authorizationFailure(error: AuthorizationError): Response {
  return error.code === "unauthenticated"
    ? jsonError(401, "unauthenticated", "Sign in to use the assistant.")
    : jsonError(403, "forbidden", "You do not have access to the assistant.");
}

function failure(
  error: unknown,
  status: number,
  code: string,
  message: string,
): Response {
  if (error instanceof AuthorizationError) return authorizationFailure(error);

  reportError(error, {
    source: "server",
    boundary: BOUNDARY,
    route: HOME_ASSISTANT_ENDPOINT,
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

async function authenticate(): Promise<Identity | Response> {
  try {
    return await requireIdentity();
  } catch (error) {
    return failure(
      error,
      500,
      "internal-error",
      "Unable to authenticate the request.",
    );
  }
}

export async function GET(): Promise<Response> {
  const identity = await authenticate();

  if (identity instanceof Response) return identity;

  try {
    const history = await getConversationHistory(identity);

    return Response.json(history, { headers: { "cache-control": "no-store" } });
  } catch (error) {
    return failure(
      error,
      500,
      "internal-error",
      "Unable to load the conversation.",
    );
  }
}

export async function DELETE(): Promise<Response> {
  const identity = await authenticate();

  if (identity instanceof Response) return identity;

  try {
    const conversation = await getOrCreateConversation(identity);
    await clearConversation(identity, conversation.conversationId);

    return Response.json({ success: true });
  } catch (error) {
    return failure(
      error,
      500,
      "internal-error",
      "Unable to clear the conversation.",
    );
  }
}

export async function POST(request: Request): Promise<Response> {
  const identity = await authenticate();

  if (identity instanceof Response) return identity;

  try {
    assertAssistantConfigured();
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

  if (
    body.conversationId !== undefined &&
    typeof body.conversationId !== "string"
  ) {
    return jsonError(
      400,
      "invalid-conversation-id",
      "conversationId must be a string.",
    );
  }

  const validation = await safeValidateUIMessages({ messages: body.messages });

  if (!validation.success) {
    return jsonError(400, "invalid-messages", "Messages must be valid UI messages.");
  }

  const messages = validation.data;
  const userMessage = messages.at(-1);

  if (userMessage?.role !== "user") {
    return jsonError(
      400,
      "invalid-messages",
      "The last message must be from the user.",
    );
  }

  let rateLimit: AssistantRateLimitResult;

  try {
    rateLimit = await consumeMemberRateLimit(identity);
  } catch (error) {
    return failure(error, 503, "unavailable", "The assistant is unavailable.");
  }

  if (!rateLimit.ok) {
    return rateLimit.reason === "rate-limited"
      ? rateLimited(rateLimit.resetAt)
      : jsonError(503, "unavailable", "The assistant is unavailable.");
  }

  let conversation: AssistantConversation;

  try {
    conversation = await getOrCreateConversation(identity);
  } catch (error) {
    return failure(
      error,
      500,
      "internal-error",
      "Unable to open the conversation.",
    );
  }

  const tools = await buildMemberTools({
    identity,
    conversationId: conversation.conversationId,
    pathname: typeof body.pathname === "string" ? body.pathname : undefined,
  });

  let modelMessages: ModelMessage[];

  try {
    modelMessages = await convertToModelMessages(messages, { tools });
  } catch {
    return jsonError(400, "invalid-messages", "Messages could not be converted.");
  }

  try {
    await saveUiMessage(identity, conversation.conversationId, userMessage);
  } catch (error) {
    return failure(error, 500, "internal-error", "Unable to save the message.");
  }

  let approvalSecret: string;

  try {
    approvalSecret = getAssistantApprovalSecret();
  } catch (error) {
    return failure(error, 503, "unavailable", "The assistant is unavailable.");
  }

  const result = streamText({
    model: getAssistantModel(conversation.sessionId),
    system: MEMBER_SYSTEM_PROMPT,
    messages: modelMessages,
    tools,
    stopWhen: isStepCount(MAX_STEPS),
    toolApproval: MEMBER_TOOL_APPROVAL,
    experimental_toolApprovalSecret: approvalSecret,
  });

  return result.toUIMessageStreamResponse({
    headers: { [CONVERSATION_HEADER]: conversation.conversationId },
    originalMessages: messages,
    onEnd: async ({ responseMessage }) => {
      try {
        await saveUiMessage(
          identity,
          conversation.conversationId,
          responseMessage,
        );
      } catch (error) {
        reportError(error, {
          source: "server",
          boundary: BOUNDARY,
          route: HOME_ASSISTANT_ENDPOINT,
          section: "persist-response",
        });
      }
    },
  });
}
