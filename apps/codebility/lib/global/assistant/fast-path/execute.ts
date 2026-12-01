import "server-only";

import type { ModelMessage } from "ai";
import type { Identity } from "@/lib/global/authorize";
import type { AssistantToolSet } from "@/lib/global/assistant/contracts";
import type {
  FastReadCommand,
  FastReadToolName,
} from "@/lib/global/assistant/fast-path/commands";
import { toFastReadToolCall } from "@/lib/global/assistant/fast-path/commands";
import { formatFastReadResult } from "@/lib/global/assistant/fast-path/format";
import type { AssistantErrorEnvelope } from "@/lib/global/assistant/tooling/contracts";
import { buildMemberTools } from "@/lib/global/assistant/tooling/member-tools";

export const FAST_PATH_LOG_PREFIX = "[codebility:fast-path]";

export interface FastReadContext {
  identity: Identity;
  conversationId: string;
  pathname?: string;
}

export interface FastReadDependencies {
  buildTools?: (context: FastReadContext) => Promise<AssistantToolSet>;
}

export interface FastReadResult {
  toolName: FastReadToolName;
  text: string;
  latencyMs: number;
}

interface ExecutableTool {
  execute?: (
    input: unknown,
    options: { toolCallId: string; messages: ModelMessage[] },
  ) => unknown;
}

async function defaultBuildTools(
  context: FastReadContext,
): Promise<AssistantToolSet> {
  return buildMemberTools(
    {
      identity: context.identity,
      conversationId: context.conversationId,
      pathname: context.pathname,
    },
    { toolMode: "read_only" },
  );
}

function isErrorEnvelope(value: unknown): value is AssistantErrorEnvelope {
  if (!value || typeof value !== "object") return false;

  const record = value as { data?: unknown; error?: unknown };

  return record.data === null && typeof record.error === "object";
}

function logFastPath(
  toolName: FastReadToolName,
  latencyMs: number,
  ok: boolean,
): void {
  try {
    console.info(
      FAST_PATH_LOG_PREFIX +
        " " +
        JSON.stringify({ event: "assistant.fast_path", toolName, latencyMs, ok }),
    );
  } catch {
    return;
  }
}

export async function executeFastReadCommand(
  command: FastReadCommand,
  context: FastReadContext,
  dependencies: FastReadDependencies = {},
): Promise<FastReadResult> {
  const startedAt = performance.now();
  const { toolName, input } = toFastReadToolCall(command);
  const elapsed = () => Math.max(0, Math.round(performance.now() - startedAt));

  try {
    const tools = await (dependencies.buildTools ?? defaultBuildTools)(context);
    const tool = tools[toolName] as unknown as ExecutableTool | undefined;

    if (!tool || typeof tool.execute !== "function") {
      throw new Error("Fast-path tool is unavailable: " + toolName);
    }

    const envelope = await tool.execute(input, {
      toolCallId: crypto.randomUUID(),
      messages: [],
    });

    if (isErrorEnvelope(envelope)) {
      throw new Error("Fast-path tool failed: " + envelope.error.code);
    }

    const text = formatFastReadResult(
      command,
      envelope as Parameters<typeof formatFastReadResult>[1],
    );
    const latencyMs = elapsed();

    logFastPath(toolName, latencyMs, true);

    return { toolName, text, latencyMs };
  } catch (error) {
    logFastPath(toolName, elapsed(), false);
    throw error;
  }
}
