import type { ModelMessage, UIMessage } from "ai";
import {
  convertToModelMessages,
  createUIMessageStream,
  createUIMessageStreamResponse,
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
  AssistantToolSet,
  FastProposalData,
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
import { parseFastReadCommand } from "@/lib/global/assistant/fast-path/commands";
import {
  canUseFastRead,
  canUseFastWrite,
  getFastPathMode,
} from "@/lib/global/assistant/fast-path/config";
import { executeFastReadCommand } from "@/lib/global/assistant/fast-path/execute";
import {
  logFastPathEvent,
  toFastPathErrorCode,
} from "@/lib/global/assistant/fast-path/telemetry";
import {
  executeFastWriteCommand,
  parseFastWriteCommand,
} from "@/lib/global/assistant/fast-path/write";
import { logGuardDecision } from "@/lib/global/assistant/guardrails/audit";
import type { GuardDecision } from "@/lib/global/assistant/guardrails/contracts";
import { GUARD_REFUSAL } from "@/lib/global/assistant/guardrails/contracts";
import { evaluateRequest } from "@/lib/global/assistant/guardrails/input";
import {
  auditAssistantOutput,
  createOutputGuardStats,
  createOutputGuardTransform,
  inspectAssistantOutput,
} from "@/lib/global/assistant/guardrails/output";
import {
  ASSISTANT_GUARD_BLOCKED_CODE,
  ASSISTANT_GUARD_HEADER,
  extractApprovalContinuation,
  extractLastUserText,
  isSameOriginRequest,
} from "@/lib/global/assistant/guardrails/route-policy";
import type { MemberToolMode } from "@/lib/global/assistant/tooling/member-tools";
import { buildMemberTools } from "@/lib/global/assistant/tooling/member-tools";
import { MEMBER_SYSTEM_PROMPT } from "@/lib/global/assistant/prompt";
import { consumeMemberRateLimit } from "@/lib/global/assistant/rate-limit";
import { reportError } from "@/lib/global/error-reporting";

const BOUNDARY = "assistant-home";
const MAX_STEPS = 12;
const CONVERSATION_HEADER = "x-assistant-conversation-id";
const FAST_PATH_HEADER = "x-assistant-fast-path";
const FAST_PATH_TOOL_HEADER = "x-assistant-fast-path-tool";
const FAST_PATH_READ = "read";
const FAST_PATH_WRITE = "write";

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

function crossOriginRejected(): Response {
  return jsonError(
    403,
    "cross-origin",
    "Cross-origin requests are not allowed.",
  );
}

function auditApprovalContinuation(pathname: string | undefined): void {
  try {
    logGuardDecision({
      decision: {
        allowed: true,
        intent: "write",
        category: "approval",
        confidence: 1,
        source: "system",
        mode: "full",
        reason: "approval-continuation",
      },
      text: "",
      latencyMs: 0,
      enforced: false,
      pathname,
    });
  } catch {
    return;
  }
}

async function guardRefusalResponse(
  identity: Identity,
  conversation: AssistantConversation,
  messages: UIMessage[],
): Promise<Response> {
  const userMessage = messages[messages.length - 1];

  if (userMessage?.role === "user") {
    try {
      await saveUiMessage(identity, conversation.conversationId, userMessage);
    } catch (error) {
      reportError(error, {
        source: "server",
        boundary: BOUNDARY,
        route: HOME_ASSISTANT_ENDPOINT,
        section: "persist-blocked-message",
      });
    }
  }

  const textId = crypto.randomUUID();

  const stream = createUIMessageStream<UIMessage>({
    originalMessages: messages,
    execute: ({ writer }) => {
      writer.write({ type: "start" });
      writer.write({ type: "text-start", id: textId });
      writer.write({ type: "text-delta", id: textId, delta: GUARD_REFUSAL });
      writer.write({ type: "text-end", id: textId });
      writer.write({ type: "finish", finishReason: "stop" });
    },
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
          section: "persist-refusal",
        });
      }
    },
  });

  return createUIMessageStreamResponse({
    stream,
    headers: {
      [CONVERSATION_HEADER]: conversation.conversationId,
      [ASSISTANT_GUARD_HEADER]: ASSISTANT_GUARD_BLOCKED_CODE,
      "cache-control": "no-store",
    },
  });
}

interface FastPathResponseOptions {
  text: string;
  fastPath: "read" | "write";
  toolName?: string;
  proposal?: FastProposalData;
  latencyMs?: number;
  section: string;
}

function fastPathResponse(
  identity: Identity,
  conversation: AssistantConversation,
  messages: UIMessage[],
  options: FastPathResponseOptions,
): Response {
  const messageId = crypto.randomUUID();
  const textId = crypto.randomUUID();

  const stream = createUIMessageStream<UIMessage>({
    originalMessages: messages,
    execute: ({ writer }) => {
      writer.write({ type: "start", messageId });
      writer.write({ type: "text-start", id: textId });
      writer.write({ type: "text-delta", id: textId, delta: options.text });
      writer.write({ type: "text-end", id: textId });

      if (options.proposal) {
        writer.write({ type: "data-fast-proposal", data: options.proposal });
      }

      writer.write({ type: "finish", finishReason: "stop" });
    },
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
          section: options.section,
        });
      }
    },
  });

  return createUIMessageStreamResponse({
    stream,
    headers: {
      [CONVERSATION_HEADER]: conversation.conversationId,
      [FAST_PATH_HEADER]: options.fastPath,
      ...(options.toolName
        ? { [FAST_PATH_TOOL_HEADER]: options.toolName }
        : {}),
      ...(options.latencyMs !== undefined
        ? { "server-timing": "fastpath;dur=" + options.latencyMs }
        : {}),
      "cache-control": "no-store",
    },
  });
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

export async function DELETE(request: Request): Promise<Response> {
  const identity = await authenticate();

  if (identity instanceof Response) return identity;

  if (!isSameOriginRequest(request)) return crossOriginRejected();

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
  const lastMessage = messages.at(-1);

  if (!lastMessage) {
    return jsonError(400, "invalid-messages", "Messages must not be empty.");
  }

  const approvalContinuation = extractApprovalContinuation(messages);

  if (lastMessage.role !== "user" && !approvalContinuation) {
    return jsonError(
      400,
      "invalid-messages",
      "The last message must be from the user or contain an approval response.",
    );
  }

  if (!isSameOriginRequest(request)) return crossOriginRejected();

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

  const pathname =
    typeof body.pathname === "string" ? body.pathname : undefined;

  const fastPathMode = getFastPathMode();

  if (
    fastPathMode !== "off" &&
    !approvalContinuation &&
    lastMessage.role === "user"
  ) {
    const lastUserText = extractLastUserText(messages);
    const textLength = lastUserText.length;
    let matched = false;
    const fastReadCommand = canUseFastRead(fastPathMode)
      ? parseFastReadCommand(lastUserText)
      : null;

    if (fastReadCommand) {
      matched = true;

      try {
        await saveUiMessage(identity, conversation.conversationId, lastMessage);

        const fastReadResult = await executeFastReadCommand(fastReadCommand, {
          identity,
          conversationId: conversation.conversationId,
          pathname,
        });

        logFastPathEvent({
          event: "hit",
          mode: fastPathMode,
          kind: "read",
          tool: fastReadResult.toolName,
          latencyMs: fastReadResult.latencyMs,
          textLength,
        });

        return fastPathResponse(identity, conversation, messages, {
          text: fastReadResult.text,
          fastPath: FAST_PATH_READ,
          toolName: fastReadResult.toolName,
          latencyMs: fastReadResult.latencyMs,
          section: "persist-fast-path",
        });
      } catch (error) {
        reportError(error, {
          source: "server",
          boundary: BOUNDARY,
          route: HOME_ASSISTANT_ENDPOINT,
          section: "fast-path",
        });

        logFastPathEvent({
          event: "fallback",
          mode: fastPathMode,
          kind: "read",
          textLength,
          errorCode: toFastPathErrorCode(error),
        });
      }
    }

    const fastWriteCommand = canUseFastWrite(fastPathMode)
      ? parseFastWriteCommand(lastUserText)
      : null;

    if (fastWriteCommand) {
      matched = true;

      try {
        await saveUiMessage(identity, conversation.conversationId, lastMessage);

        if (fastWriteCommand.kind === "clarification") {
          logFastPathEvent({
            event: "hit",
            mode: fastPathMode,
            kind: "write",
            textLength,
          });

          return fastPathResponse(identity, conversation, messages, {
            text: fastWriteCommand.text,
            fastPath: FAST_PATH_WRITE,
            section: "persist-fast-path-write",
          });
        }

        const fastWriteResult = await executeFastWriteCommand(
          fastWriteCommand,
          {
            identity,
            conversationId: conversation.conversationId,
            pathname,
          },
        );

        if (fastWriteResult.status === "clarification") {
          logFastPathEvent({
            event: "hit",
            mode: fastPathMode,
            kind: "write",
            latencyMs: fastWriteResult.latencyMs,
            textLength,
          });

          return fastPathResponse(identity, conversation, messages, {
            text: fastWriteResult.text,
            fastPath: FAST_PATH_WRITE,
            latencyMs: fastWriteResult.latencyMs,
            section: "persist-fast-path-write",
          });
        }

        logFastPathEvent({
          event: "hit",
          mode: fastPathMode,
          kind: "write",
          tool: "createTask",
          latencyMs: fastWriteResult.latencyMs,
          textLength,
        });

        return fastPathResponse(identity, conversation, messages, {
          text: fastWriteResult.text,
          fastPath: FAST_PATH_WRITE,
          toolName: "createTask",
          proposal: fastWriteResult.data,
          latencyMs: fastWriteResult.latencyMs,
          section: "persist-fast-path-write",
        });
      } catch (error) {
        reportError(error, {
          source: "server",
          boundary: BOUNDARY,
          route: HOME_ASSISTANT_ENDPOINT,
          section: "fast-path-write",
        });

        logFastPathEvent({
          event: "fallback",
          mode: fastPathMode,
          kind: "write",
          textLength,
          errorCode: toFastPathErrorCode(error),
        });
      }
    }

    if (!matched && lastUserText.trim()) {
      logFastPathEvent({
        event: "miss",
        mode: fastPathMode,
        textLength,
      });
    }
  }

  try {
    assertAssistantConfigured();
  } catch (error) {
    return failure(error, 503, "unavailable", "The assistant is unavailable.");
  }

  let toolMode: MemberToolMode = "full";

  let decision: GuardDecision;

  try {
    const guardInput = {
      text: extractLastUserText(messages),
      ...(pathname ? { pathname } : {}),
      sessionId: conversation.conversationId,
    };

    decision = await evaluateRequest(guardInput);
  } catch (error) {
    return failure(error, 500, "unavailable", "The assistant is unavailable.");
  }

  if (!decision.allowed) {
    return guardRefusalResponse(identity, conversation, messages);
  }

  toolMode = decision.mode;

  if (approvalContinuation) {
    auditApprovalContinuation(pathname);
  }

  let tools: AssistantToolSet;

  try {
    tools = await buildMemberTools(
      {
        identity,
        conversationId: conversation.conversationId,
        pathname,
      },
      { toolMode },
    );
  } catch (error) {
    return failure(
      error,
      500,
      "internal-error",
      "Unable to prepare the assistant.",
    );
  }

  let modelMessages: ModelMessage[];

  try {
    modelMessages = await convertToModelMessages(messages, { tools });
  } catch {
    return jsonError(400, "invalid-messages", "Messages could not be converted.");
  }

  try {
    await saveUiMessage(identity, conversation.conversationId, lastMessage);
  } catch (error) {
    return failure(
      error,
      500,
      "internal-error",
      lastMessage.role === "user"
        ? "Unable to save the message."
        : "Unable to save the approval response.",
    );
  }

  let approvalSecret: string;

  try {
    approvalSecret = getAssistantApprovalSecret();
  } catch (error) {
    return failure(error, 503, "unavailable", "The assistant is unavailable.");
  }

  const outputStats = createOutputGuardStats();

  const result = streamText({
    model: getAssistantModel(conversation.sessionId),
    system: MEMBER_SYSTEM_PROMPT,
    messages: modelMessages,
    tools,
    stopWhen: isStepCount(MAX_STEPS),
    toolApproval: MEMBER_TOOL_APPROVAL,
    experimental_toolApprovalSecret: approvalSecret,
    experimental_transform: createOutputGuardTransform(outputStats),
    onEnd: (event) => {
      try {
        auditAssistantOutput({
          stats: outputStats,
          inspection: inspectAssistantOutput(event.text),
          phase: "finish",
          conversationId: conversation.conversationId,
        });
      } catch (error) {
        reportError(error, {
          source: "server",
          boundary: BOUNDARY,
          route: HOME_ASSISTANT_ENDPOINT,
          section: "audit-output",
        });
      }
    },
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
