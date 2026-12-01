import type { Identity } from "@/lib/global/authorize";
import { AuthorizationError, requireIdentity } from "@/lib/global/authorize";
import type {
  AssistantConversation,
  AssistantRateLimitResult,
} from "@/lib/global/assistant/contracts";
import { HOME_ASSISTANT_ENDPOINT } from "@/lib/global/assistant/contracts";
import { getOrCreateConversation } from "@/lib/global/assistant/conversations";
import { executeFastProposal } from "@/lib/global/assistant/fast-path/proposal";
import { isSameOriginRequest } from "@/lib/global/assistant/guardrails/route-policy";
import { consumeMemberRateLimit } from "@/lib/global/assistant/rate-limit";
import type { AssistantToolErrorCode } from "@/lib/global/assistant/tooling/contracts";
import { reportError } from "@/lib/global/error-reporting";

const BOUNDARY = "assistant-home-proposal";
const PROPOSAL_ENDPOINT = HOME_ASSISTANT_ENDPOINT + "/proposal";
const PROPOSAL_ID_MAX_LENGTH = 100;

function jsonError(status: number, code: string, message: string): Response {
  return Response.json({ error: { code, message } }, { status });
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

function proposalErrorStatus(code: AssistantToolErrorCode): number {
  switch (code) {
    case "UNAUTHENTICATED":
      return 401;
    case "FORBIDDEN_PROJECT":
    case "FORBIDDEN_ROLE":
      return 403;
    case "NOT_FOUND":
      return 404;
    case "VALIDATION_FAILED":
      return 400;
    case "CONFLICT_VERSION":
    case "PROPOSAL_DRIFT":
    case "IDEMPOTENT_REPLAY":
      return 409;
    case "PROPOSAL_EXPIRED":
      return 410;
    case "RATE_LIMITED":
      return 429;
    case "PAYLOAD_TOO_LARGE":
      return 413;
    case "NOT_IMPLEMENTED":
      return 501;
    default:
      return 500;
  }
}

async function authenticate(): Promise<Identity | Response> {
  try {
    return await requireIdentity();
  } catch (error) {
    if (error instanceof AuthorizationError) {
      return error.code === "unauthenticated"
        ? jsonError(401, "unauthenticated", "Sign in to use the assistant.")
        : jsonError(
            403,
            "forbidden",
            "You do not have access to the assistant.",
          );
    }

    reportError(error, {
      source: "server",
      boundary: BOUNDARY,
      route: PROPOSAL_ENDPOINT,
      section: "authenticate",
    });

    return jsonError(
      500,
      "internal-error",
      "Unable to authenticate the request.",
    );
  }
}

export async function POST(request: Request): Promise<Response> {
  const identity = await authenticate();

  if (identity instanceof Response) return identity;

  if (!isSameOriginRequest(request)) return crossOriginRejected();

  let rateLimit: AssistantRateLimitResult;

  try {
    rateLimit = await consumeMemberRateLimit(identity);
  } catch {
    return jsonError(503, "unavailable", "The assistant is unavailable.");
  }

  if (!rateLimit.ok) {
    return rateLimit.reason === "rate-limited"
      ? rateLimited(rateLimit.resetAt)
      : jsonError(503, "unavailable", "The assistant is unavailable.");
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

  const proposalId = (payload as Record<string, unknown>).proposalId;

  if (
    typeof proposalId !== "string" ||
    !proposalId.trim() ||
    proposalId.trim().length > PROPOSAL_ID_MAX_LENGTH
  ) {
    return jsonError(
      400,
      "invalid-proposal-id",
      "proposalId must be a non-empty string.",
    );
  }

  let conversation: AssistantConversation;

  try {
    conversation = await getOrCreateConversation(identity);
  } catch (error) {
    reportError(error, {
      source: "server",
      boundary: BOUNDARY,
      route: PROPOSAL_ENDPOINT,
      section: "conversation",
    });

    return jsonError(
      500,
      "internal-error",
      "Unable to open the conversation.",
    );
  }

  const outcome = await executeFastProposal(proposalId.trim(), {
    identity,
    conversationId: conversation.conversationId,
  });

  if (outcome.status === "failed") {
    const status = proposalErrorStatus(outcome.code);

    if (status >= 500) {
      reportError(new Error("Proposal execution failed: " + outcome.code), {
        source: "server",
        boundary: BOUNDARY,
        route: PROPOSAL_ENDPOINT,
        section: "execute",
      });
    }

    return jsonError(status, outcome.code, outcome.message);
  }

  return Response.json(
    { data: outcome.result },
    { headers: { "cache-control": "no-store" } },
  );
}
