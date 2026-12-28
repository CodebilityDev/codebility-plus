import { setTimeout as delay } from "node:timers/promises";
import type { Pool } from "pg";
import {
  KANBAN_COMMAND_QUEUE,
  kanbanCommandMessageSchema,
} from "./commands";
import type { KanbanCommandMessage } from "./commands";
import { getKanbanPool } from "./db";
import {
  processKanbanCommand,
  recordKanbanCommandFailure,
} from "./processor";
import type { KanbanCommandOutcome } from "./processor";

export interface KanbanWorkerLogger {
  info: (...args: unknown[]) => void;
  warn: (...args: unknown[]) => void;
  error: (...args: unknown[]) => void;
}

export interface KanbanWorkerOptions {
  pollIntervalMs?: number;
  visibilityTimeoutSeconds?: number;
  maxReadCount?: number;
  signal?: AbortSignal;
  logger?: KanbanWorkerLogger;
}

export interface KanbanQueueMessage {
  msgId: string;
  readCt: number;
  message: unknown;
}

export type QueuedCommandParseResult =
  | { ok: true; message: KanbanCommandMessage }
  | { ok: false; error: string };

const DEFAULT_POLL_INTERVAL_MS = 500;
const DEFAULT_VISIBILITY_TIMEOUT_SECONDS = 60;
const DEFAULT_MAX_READ_COUNT = 5;

export function parseQueuedKanbanMessage(
  raw: unknown,
): QueuedCommandParseResult {
  let candidate = raw;

  if (typeof candidate === "string") {
    try {
      candidate = JSON.parse(candidate);
    } catch {
      return { ok: false, error: "Message is not valid JSON." };
    }
  }

  const parsed = kanbanCommandMessageSchema.safeParse(candidate);

  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues
        .map(
          (issue) =>
            `${issue.path.join(".") || "message"}: ${issue.message}`,
        )
        .join("; "),
    };
  }

  return { ok: true, message: parsed.data };
}

function describeError(error: unknown): string {
  if (error instanceof Error && error.message) return error.message;

  const text = String(error);

  return text || "Unknown error";
}

function logOutcome(
  logger: KanbanWorkerLogger,
  message: KanbanCommandMessage,
  outcome: KanbanCommandOutcome,
): void {
  if (outcome.status === "applied") {
    logger.info(
      `[kanban-worker] applied ${message.type} ${message.commandId} to board ${message.boardId} at revision ${outcome.revision}`,
    );
    return;
  }

  if (outcome.status === "failed") {
    logger.warn(
      `[kanban-worker] rejected ${message.type} ${message.commandId} on board ${message.boardId} at revision ${outcome.revision}: ${outcome.error}`,
    );
    return;
  }

  if (outcome.status === "duplicate") {
    logger.info(
      `[kanban-worker] skipped duplicate command ${message.commandId}`,
    );
    return;
  }

  logger.warn(
    `[kanban-worker] dropped command ${message.commandId}: board ${message.boardId} was not found`,
  );
}

export async function readKanbanQueueMessages(
  pool: Pool,
  visibilityTimeoutSeconds: number,
  quantity: number,
): Promise<KanbanQueueMessage[]> {
  const result = await pool.query<{
    msg_id: string;
    read_ct: number;
    message: unknown;
  }>(
    "select msg_id, read_ct, message from pgmq.read($1::text, $2::integer, $3::integer)",
    [KANBAN_COMMAND_QUEUE, visibilityTimeoutSeconds, quantity],
  );

  return result.rows.map((row) => ({
    msgId: String(row.msg_id),
    readCt: Number(row.read_ct),
    message: row.message,
  }));
}

export async function deleteKanbanQueueMessage(
  pool: Pool,
  msgId: string,
): Promise<void> {
  await pool.query("select pgmq.delete($1::text, $2::bigint)", [
    KANBAN_COMMAND_QUEUE,
    msgId,
  ]);
}

async function handleQueueMessage(
  pool: Pool,
  queued: KanbanQueueMessage,
  maxReadCount: number,
  logger: KanbanWorkerLogger,
): Promise<void> {
  const parsed = parseQueuedKanbanMessage(queued.message);

  if (!parsed.ok) {
    logger.error(
      `[kanban-worker] invalid command message ${queued.msgId}: ${parsed.error}`,
      queued.message,
    );
    await deleteKanbanQueueMessage(pool, queued.msgId).catch((error) => {
      logger.error(
        `[kanban-worker] failed to acknowledge invalid message ${queued.msgId}`,
        error,
      );
    });
    return;
  }

  const message = parsed.message;

  try {
    const outcome = await processKanbanCommand(pool, message);

    logOutcome(logger, message, outcome);
    await deleteKanbanQueueMessage(pool, queued.msgId);
  } catch (error) {
    logger.error(
      `[kanban-worker] command ${message.commandId} (${message.type}) failed on attempt ${queued.readCt}/${maxReadCount}`,
      error,
    );

    if (queued.readCt < maxReadCount) return;

    try {
      const outcome = await recordKanbanCommandFailure(
        pool,
        message,
        describeError(error),
      );

      logger.error(
        `[kanban-worker] recorded failure for command ${message.commandId}: ${outcome.status}`,
      );
    } catch (recordError) {
      logger.error(
        `[kanban-worker] could not record failure for command ${message.commandId}; leaving it queued for retry`,
        recordError,
      );
      return;
    }

    await deleteKanbanQueueMessage(pool, queued.msgId).catch((ackError) => {
      logger.error(
        `[kanban-worker] could not acknowledge exhausted message ${queued.msgId}`,
        ackError,
      );
    });
  }
}

async function pause(ms: number, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) return;

  try {
    await delay(ms, undefined, signal ? { signal } : undefined);
  } catch (error) {
    if (!signal?.aborted) throw error;
  }
}

export async function runKanbanWorker(
  options: KanbanWorkerOptions = {},
): Promise<void> {
  const pollIntervalMs = options.pollIntervalMs ?? DEFAULT_POLL_INTERVAL_MS;
  const visibilityTimeoutSeconds =
    options.visibilityTimeoutSeconds ?? DEFAULT_VISIBILITY_TIMEOUT_SECONDS;
  const maxReadCount = options.maxReadCount ?? DEFAULT_MAX_READ_COUNT;
  const logger = options.logger ?? console;
  const signal = options.signal;
  const pool = getKanbanPool();

  while (!signal?.aborted) {
    let queued: KanbanQueueMessage | null = null;

    try {
      const messages = await readKanbanQueueMessages(
        pool,
        visibilityTimeoutSeconds,
        1,
      );

      queued = messages[0] ?? null;
    } catch (error) {
      logger.error("[kanban-worker] failed to read kanban_commands", error);
    }

    if (queued) {
      await handleQueueMessage(pool, queued, maxReadCount, logger);
      continue;
    }

    await pause(pollIntervalMs, signal);
  }
}
