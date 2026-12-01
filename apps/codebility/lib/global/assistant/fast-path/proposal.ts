import "server-only";

import type { ModelMessage } from "ai";
import type { Identity } from "@/lib/global/authorize";
import type {
  AssistantToolSet,
  FastProposalExecutionFailure,
  FastProposalExecutionResult,
} from "@/lib/global/assistant/contracts";
import type { AssistantToolErrorCode } from "@/lib/global/assistant/tooling/contracts";
import { buildMemberTools } from "@/lib/global/assistant/tooling/member-tools";

export const PROPOSAL_LOG_PREFIX = "[codebility:fast-path]";

export interface FastProposalContext {
  identity: Identity;
  conversationId: string;
  pathname?: string;
}

export interface FastProposalDependencies {
  buildTools?: (context: FastProposalContext) => Promise<AssistantToolSet>;
}

export type FastProposalExecutionOutcome =
  | { status: "executed"; result: FastProposalExecutionResult; latencyMs: number }
  | {
      status: "failed";
      code: AssistantToolErrorCode;
      message: string;
      latencyMs: number;
    };

interface ExecutableTool {
  execute?: (
    input: unknown,
    options: { toolCallId: string; messages: ModelMessage[] },
  ) => unknown;
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function asText(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function isErrorEnvelope(value: unknown): value is {
  data: null;
  error: { code: AssistantToolErrorCode; message: string };
} {
  if (!value || typeof value !== "object") return false;

  const record = value as { data?: unknown; error?: unknown };
  const error = asRecord(record.error);

  return (
    record.data === null &&
    typeof record.error === "object" &&
    record.error !== null &&
    typeof error.code === "string" &&
    typeof error.message === "string"
  );
}

function readFailures(value: unknown): FastProposalExecutionFailure[] {
  if (!Array.isArray(value)) return [];

  return value.flatMap((entry) => {
    const failure = asRecord(entry);

    return [
      {
        index: typeof failure.index === "number" ? failure.index : 0,
        kind: typeof failure.kind === "string" ? failure.kind : "unknown",
        message: typeof failure.message === "string" ? failure.message : "",
      },
    ];
  });
}

function readExecutionResult(value: unknown): FastProposalExecutionResult | null {
  const record = asRecord(value);

  if (record.status !== "executed") return null;

  const proposalId = asText(record.proposalId);
  const executedAt = asText(record.executedAt);

  if (!proposalId || !executedAt) return null;

  return {
    proposalId,
    status: "executed",
    replayed: record.replayed === true,
    executedAt,
    applied: typeof record.applied === "number" ? record.applied : 0,
    taskIds: Array.isArray(record.taskIds)
      ? record.taskIds.filter((id): id is string => typeof id === "string")
      : [],
    failures: readFailures(record.failures),
  };
}

function logFastProposal(
  ok: boolean,
  latencyMs: number,
  code?: AssistantToolErrorCode,
): void {
  try {
    console.info(
      PROPOSAL_LOG_PREFIX +
        " " +
        JSON.stringify({
          event: "assistant.fast_proposal",
          latencyMs,
          ok,
          ...(code ? { code } : {}),
        }),
    );
  } catch {
    return;
  }
}

async function defaultBuildTools(
  context: FastProposalContext,
): Promise<AssistantToolSet> {
  return buildMemberTools({
    identity: context.identity,
    conversationId: context.conversationId,
    pathname: context.pathname,
  });
}

export async function executeFastProposal(
  proposalId: string,
  context: FastProposalContext,
  dependencies: FastProposalDependencies = {},
): Promise<FastProposalExecutionOutcome> {
  const startedAt = performance.now();
  const elapsed = () => Math.max(0, Math.round(performance.now() - startedAt));

  try {
    const tools = await (dependencies.buildTools ?? defaultBuildTools)(context);
    const tool = tools.executeProposal as unknown as ExecutableTool | undefined;

    if (!tool || typeof tool.execute !== "function") {
      const latencyMs = elapsed();
      logFastProposal(false, latencyMs, "NOT_IMPLEMENTED");

      return {
        status: "failed",
        code: "NOT_IMPLEMENTED",
        message: "The proposal cannot be executed.",
        latencyMs,
      };
    }

    const envelope = await tool.execute(
      { proposalId },
      { toolCallId: crypto.randomUUID(), messages: [] },
    );

    if (isErrorEnvelope(envelope)) {
      const latencyMs = elapsed();
      logFastProposal(false, latencyMs, envelope.error.code);

      return {
        status: "failed",
        code: envelope.error.code,
        message: envelope.error.message,
        latencyMs,
      };
    }

    const result = readExecutionResult(
      envelope && typeof envelope === "object"
        ? (envelope as { data?: unknown }).data
        : envelope,
    );
    const latencyMs = elapsed();

    if (!result) {
      logFastProposal(false, latencyMs, "INTERNAL");

      return {
        status: "failed",
        code: "INTERNAL",
        message: "The proposal could not be executed.",
        latencyMs,
      };
    }

    logFastProposal(true, latencyMs);

    return { status: "executed", result, latencyMs };
  } catch {
    const latencyMs = elapsed();
    logFastProposal(false, latencyMs, "INTERNAL");

    return {
      status: "failed",
      code: "INTERNAL",
      message: "The proposal could not be executed.",
      latencyMs,
    };
  }
}
