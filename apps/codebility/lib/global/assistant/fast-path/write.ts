import "server-only";

import type { ModelMessage } from "ai";
import type { Identity } from "@/lib/global/authorize";
import type {
  AssistantToolSet,
  FastProposalBlastRadius,
  FastProposalData,
  FastProposalDiffEntry,
} from "@/lib/global/assistant/contracts";
import type { AssistantEnvelope } from "@/lib/global/assistant/tooling/contracts";
import { buildMemberTools } from "@/lib/global/assistant/tooling/member-tools";

export const FAST_PATH_LOG_PREFIX = "[codebility:fast-path]";

export const CREATE_TASK_CLARIFICATION =
  'Tell me the full command, for example: create a task titled "Fix login" in the Alpha project in the To do column.';

const CREATE_PREFIX = /^create\s+(?:a\s+)?task\s+titled\b\s*/i;
const QUOTED_COMMAND =
  /^["'](.+?)["']\s+in\s+(?:the\s+)?(.+?)\s+project\s+in\s+(?:the\s+)?(.+?)\s+column[.!?]*$/i;
const PLAIN_COMMAND =
  /^(.+?)\s+in\s+(?:the\s+)?(.+?)\s+project\s+in\s+(?:the\s+)?(.+?)\s+column[.!?]*$/i;
const TITLE_MAX_LENGTH = 200;

export interface FastCreateTaskCommand {
  kind: "create-task";
  title: string;
  projectName: string;
  columnName: string;
}

export interface FastWriteClarification {
  kind: "clarification";
  text: string;
}

export type FastWriteParseResult =
  | FastCreateTaskCommand
  | FastWriteClarification
  | null;

export interface FastWriteContext {
  identity: Identity;
  conversationId: string;
  pathname?: string;
}

export interface FastWriteDependencies {
  buildTools?: (context: FastWriteContext) => Promise<AssistantToolSet>;
  idempotencyKey?: () => string;
}

export interface FastWriteProposalResult {
  status: "proposal";
  data: FastProposalData;
  text: string;
  latencyMs: number;
}

export interface FastWriteClarificationResult {
  status: "clarification";
  text: string;
  latencyMs: number;
}

export type FastWriteResult =
  | FastWriteProposalResult
  | FastWriteClarificationResult;

export interface CreateTaskTarget {
  projectId: string;
  projectName: string;
  sprintId: string;
  boardId: string;
  columnId: string;
  columnName: string;
}

export type CreateTaskResolution =
  | { kind: "resolved"; target: CreateTaskTarget }
  | { kind: "clarification"; text: string };

interface ExecutableTool {
  execute?: (
    input: unknown,
    options: { toolCallId: string; messages: ModelMessage[] },
  ) => unknown;
}

interface ProjectEntry {
  projectId: string;
  name: string;
}

interface SprintEntry {
  sprintId: string;
  name: string;
  boardId: string | null;
  status: string;
}

interface ColumnEntry {
  columnId: string;
  name: string;
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function asText(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function normalizeName(value: string): string {
  return value.replace(/\s+/g, " ").trim().toLowerCase();
}

function singleMatch<T>(values: T[]): T | null {
  return values.length === 1 ? (values[0] ?? null) : null;
}

function unquote(value: string): string {
  if (value.length < 2) return value;

  const first = value[0];
  const last = value[value.length - 1];

  if ((first === '"' || first === "'") && first === last) {
    return value.slice(1, -1).trim();
  }

  return value;
}

function isErrorEnvelope(value: unknown): value is {
  data: null;
  error: { code: string; message: string };
} {
  if (!value || typeof value !== "object") return false;

  const record = value as { data?: unknown; error?: unknown };

  return record.data === null && typeof record.error === "object";
}

function readProjects(value: unknown): ProjectEntry[] {
  return asArray(asRecord(value).projects).flatMap((entry) => {
    const project = asRecord(entry);
    const projectId = asText(project.projectId);
    const name = asText(project.name);

    return projectId && name ? [{ projectId, name }] : [];
  });
}

function readSprints(value: unknown): SprintEntry[] {
  return asArray(asRecord(value).sprints).flatMap((entry) => {
    const sprint = asRecord(entry);
    const sprintId = asText(sprint.sprintId);
    const status = asText(sprint.status);

    if (!sprintId || !status) return [];

    return [
      {
        sprintId,
        name: asText(sprint.name) ?? sprintId,
        boardId: asText(sprint.boardId),
        status,
      },
    ];
  });
}

function readColumns(value: unknown): ColumnEntry[] {
  return asArray(asRecord(value).columns).flatMap((entry) => {
    const column = asRecord(entry);
    const columnId = asText(column.columnId);
    const name = asText(column.name);

    return columnId && name ? [{ columnId, name }] : [];
  });
}

function readDiff(value: unknown): FastProposalDiffEntry[] {
  return asArray(value).flatMap((entry) => {
    const diff = asRecord(entry);
    const entity = asText(diff.entity);
    const field = asText(diff.field);

    if (!entity || !field) return [];

    return [{ entity, field, from: diff.from ?? null, to: diff.to ?? null }];
  });
}

function readBlastRadius(value: unknown): FastProposalBlastRadius {
  const blastRadius = asRecord(value);

  return {
    taskCount:
      typeof blastRadius.taskCount === "number" ? blastRadius.taskCount : 0,
    projectCount:
      typeof blastRadius.projectCount === "number"
        ? blastRadius.projectCount
        : 0,
  };
}

function readWarnings(value: unknown): string[] {
  return asArray(value).filter(
    (warning): warning is string => typeof warning === "string",
  );
}

async function callTool(
  tools: AssistantToolSet,
  toolName: string,
  input: Record<string, unknown>,
): Promise<unknown> {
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

  if (!envelope || typeof envelope !== "object") {
    throw new Error("Fast-path tool returned no envelope: " + toolName);
  }

  return (envelope as AssistantEnvelope<unknown>).data;
}

function logFastPath(
  toolName: string,
  latencyMs: number,
  ok: boolean,
  code?: string,
): void {
  try {
    console.info(
      FAST_PATH_LOG_PREFIX +
        " " +
        JSON.stringify({
          event: "assistant.fast_path",
          toolName,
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
  context: FastWriteContext,
): Promise<AssistantToolSet> {
  return buildMemberTools({
    identity: context.identity,
    conversationId: context.conversationId,
    pathname: context.pathname,
  });
}

export function parseFastWriteCommand(text: string): FastWriteParseResult {
  if (typeof text !== "string") return null;

  const normalized = text.replace(/\s+/g, " ").trim();
  if (!normalized) return null;

  const prefix = CREATE_PREFIX.exec(normalized);
  if (!prefix) return null;

  const rest = normalized.slice(prefix[0].length);
  const match = QUOTED_COMMAND.exec(rest) ?? PLAIN_COMMAND.exec(rest);

  if (!match) {
    return { kind: "clarification", text: CREATE_TASK_CLARIFICATION };
  }

  const title = unquote((match[1] ?? "").trim());
  const projectName = (match[2] ?? "").trim();
  const columnName = (match[3] ?? "").trim();

  if (
    !title ||
    !projectName ||
    !columnName ||
    title.length > TITLE_MAX_LENGTH
  ) {
    return { kind: "clarification", text: CREATE_TASK_CLARIFICATION };
  }

  return { kind: "create-task", title, projectName, columnName };
}

export async function resolveCreateTaskTarget(
  tools: AssistantToolSet,
  command: FastCreateTaskCommand,
): Promise<CreateTaskResolution> {
  const projects = readProjects(
    await callTool(tools, "listProjects", { limit: 100 }),
  );
  const wantedProject = normalizeName(command.projectName);
  const projectMatches = projects.filter(
    (project) => normalizeName(project.name) === wantedProject,
  );
  const project = singleMatch(projectMatches);

  if (!project) {
    if (projectMatches.length === 0) {
      if (projects.length === 0) {
        return {
          kind: "clarification",
          text: "You do not have access to any projects.",
        };
      }

      return {
        kind: "clarification",
        text:
          'No project named "' +
          command.projectName +
          '" matched exactly. Your projects: ' +
          projects.map((entry) => entry.name).join(", ") +
          ".",
      };
    }

    return {
      kind: "clarification",
      text:
        'More than one project is named "' +
        command.projectName +
        '": ' +
        projectMatches
          .map((entry) => entry.name + " (" + entry.projectId + ")")
          .join(", ") +
        ".",
    };
  }
  const sprints = readSprints(
    await callTool(tools, "listSprints", {
      projectId: project.projectId,
      status: "active",
      limit: 100,
    }),
  );
  const sprint = sprints.find(
    (entry) => entry.status === "active" && entry.boardId !== null,
  );

  if (!sprint?.boardId) {
    return {
      kind: "clarification",
      text:
        'The project "' +
        project.name +
        '" has no active sprint with a board. Start a sprint, then try again.',
    };
  }

  const columns = readColumns(
    await callTool(tools, "getBoard", {
      projectId: project.projectId,
      sprintId: sprint.sprintId,
      include: "none",
    }),
  );
  const wantedColumn = normalizeName(command.columnName);
  const columnMatches = columns.filter(
    (column) => normalizeName(column.name) === wantedColumn,
  );
  const column = singleMatch(columnMatches);

  if (!column) {
    if (columnMatches.length === 0) {
      if (columns.length === 0) {
        return {
          kind: "clarification",
          text: "The active sprint board has no columns.",
        };
      }

      return {
        kind: "clarification",
        text:
          'No column named "' +
          command.columnName +
          '" matched exactly on the active sprint board. Available columns: ' +
          columns.map((entry) => entry.name).join(", ") +
          ".",
      };
    }

    return {
      kind: "clarification",
      text:
        'More than one column is named "' +
        command.columnName +
        '": ' +
        columnMatches
          .map((entry) => entry.name + " (" + entry.columnId + ")")
          .join(", ") +
        ".",
    };
  }

  return {
    kind: "resolved",
    target: {
      projectId: project.projectId,
      projectName: project.name,
      sprintId: sprint.sprintId,
      boardId: sprint.boardId,
      columnId: column.columnId,
      columnName: column.name,
    },
  };
}

export function mapFastProposal(value: unknown): FastProposalData | null {
  const record = asRecord(value);
  const proposalId = asText(record.proposalId);
  const summary = asText(record.summary);
  const expiresAt = asText(record.expiresAt);

  if (!proposalId || !summary || !expiresAt) return null;

  return {
    proposalId,
    summary,
    diff: readDiff(record.diff),
    blastRadius: readBlastRadius(record.blastRadius),
    warnings: readWarnings(record.warnings),
    expiresAt,
    status: "pending",
  };
}

export function formatFastProposalText(
  command: FastCreateTaskCommand,
  target: CreateTaskTarget,
  proposal: FastProposalData,
): string {
  const lines = [
    'I prepared a proposal to create "' +
      command.title +
      '" in ' +
      target.projectName +
      " / " +
      target.columnName +
      ". Approve it below to create the task.",
  ];

  if (proposal.warnings.length > 0) {
    lines.push("Warnings: " + proposal.warnings.join(" "));
  }

  return lines.join("\n");
}

export async function executeFastWriteCommand(
  command: FastCreateTaskCommand,
  context: FastWriteContext,
  dependencies: FastWriteDependencies = {},
): Promise<FastWriteResult> {
  const startedAt = performance.now();
  const elapsed = () => Math.max(0, Math.round(performance.now() - startedAt));

  try {
    const tools = await (dependencies.buildTools ?? defaultBuildTools)(context);
    const resolution = await resolveCreateTaskTarget(tools, command);

    if (resolution.kind === "clarification") {
      const latencyMs = elapsed();
      logFastPath("resolve", latencyMs, true);
      return { status: "clarification", text: resolution.text, latencyMs };
    }

    const target = resolution.target;
    const idempotencyKey = (
      dependencies.idempotencyKey ?? (() => crypto.randomUUID())
    )();
    const preview = await callTool(tools, "createTask", {
      title: command.title,
      projectId: target.projectId,
      boardId: target.boardId,
      sprintId: target.sprintId,
      columnId: target.columnId,
      idempotencyKey,
    });
    const data = mapFastProposal(preview);

    if (!data) {
      throw new Error("Fast-path proposal payload was invalid.");
    }

    const latencyMs = elapsed();
    logFastPath("createTask", latencyMs, true);

    return {
      status: "proposal",
      data,
      text: formatFastProposalText(command, target, data),
      latencyMs,
    };
  } catch (error) {
    logFastPath("createTask", elapsed(), false);
    throw error;
  }
}
