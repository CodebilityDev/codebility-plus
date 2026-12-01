import { tool } from "ai";
import { z } from "zod";

import type { AssistantToolSet } from "@/lib/global/assistant/contracts";
import { createClientServerComponent } from "@/lib/global/supabase-server";
import { AssistantToolError } from "@/lib/global/assistant/tooling/contracts";
import type {
  AssistantToolContext,
  ProposalDiffEntry,
  ProposalView,
} from "@/lib/global/assistant/tooling/contracts";
import {
  createProposal,
  getProposal,
  isProposalExpired,
  markProposal,
  proposalView,
  storeProposalResult,
} from "@/lib/global/assistant/tooling/proposals";
import type {
  ProposalBlastRadius,
  StoredProposal,
} from "@/lib/global/assistant/tooling/proposals";
import { runTool } from "@/lib/global/assistant/tooling/response";
import {
  assertProjectAccess,
  assertTaskManager,
  resolveMe,
} from "@/lib/global/assistant/tooling/scope";
import type { Database, Json } from "@/types/global/supabase";

const POSITION_GAP = 1000;
const BULK_LIMIT = 50;
const MAX_LABELS = 20;
const MAX_POSITION = 2_000_000;
const PRIORITY_LEVELS = ["urgent", "high", "medium", "low"] as const;
const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;
const DUE_TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

type Priority = (typeof PRIORITY_LEVELS)[number];
type ServerClient = Awaited<ReturnType<typeof createClientServerComponent>>;
type TaskUpdate = Database["public"]["Tables"]["tasks"]["Update"];
type TaskInsert = Database["public"]["Tables"]["tasks"]["Insert"];

interface TaskSnapshot {
  id: string;
  title: string;
  description: string | null;
  priority: string | null;
  assigneeId: string | null;
  dueDate: string | null;
  labels: string[];
  columnId: string | null;
  projectId: string | null;
  boardId: string | null;
  sprintId: string | null;
  position: number;
  version: number;
}

interface ColumnInfo {
  id: string;
  name: string;
  boardId: string;
  projectId: string;
}

interface BoardInfo {
  id: string;
  name: string;
  projectId: string;
}

interface SprintInfo {
  id: string;
  name: string | null;
  boardId: string | null;
  projectId: string | null;
}

interface PreferencesView {
  defaultProjectId: string | null;
  defaultSprintId: string | null;
  timezone: string;
  dueTime: string | null;
  notificationRules: Record<string, unknown>;
  verbosity: string | null;
  updatedAt: string | null;
}

interface CreateTaskValues {
  title: string;
  description: string | null;
  priority: Priority | null;
  assigneeId: string | null;
  dueDate: string | null;
  labels: string[];
  projectId: string;
  boardId: string | null;
  sprintId: string | null;
  columnId: string | null;
  position: number;
}

interface CreateTaskOperation {
  kind: "createTask";
  values: CreateTaskValues;
}

interface UpdateTaskPatch {
  title?: string;
  description?: string | null;
  priority?: Priority | null;
  assigneeId?: string | null;
  dueDate?: string | null;
  labels?: string[];
  columnId?: string;
  position?: number;
}

interface UpdateTaskOperation {
  kind: "updateTask";
  taskId: string;
  projectId: string;
  version: number;
  patch: UpdateTaskPatch;
}

interface MoveTaskOperation {
  kind: "moveTask";
  taskId: string;
  projectId: string;
  version: number;
  toColumnId: string;
  toSprintId: string | null;
  position: number;
}

interface AddCommentOperation {
  kind: "addComment";
  taskId: string;
  projectId: string;
  body: string;
}

interface AddChecklistItemOperation {
  kind: "addChecklistItem";
  taskId: string;
  projectId: string;
  label: string;
  position: number;
}

interface ToggleChecklistItemOperation {
  kind: "toggleChecklistItem";
  taskId: string;
  projectId: string;
  itemId: string;
  label: string;
  from: boolean;
  to: boolean;
}

interface SetPreferencesValues {
  defaultProjectId?: string | null;
  defaultSprintId?: string | null;
  timezone?: string | null;
  dueTime?: string | null;
  notificationRules?: Record<string, unknown>;
  verbosity?: string | null;
}

interface SetPreferencesOperation {
  kind: "setPreferences";
  values: SetPreferencesValues;
}

interface BulkApplyOperation {
  kind: "bulkApply";
  operations: WriteOperation[];
  bestEffort: boolean;
}

type WriteOperation =
  | CreateTaskOperation
  | UpdateTaskOperation
  | MoveTaskOperation
  | AddCommentOperation
  | AddChecklistItemOperation
  | ToggleChecklistItemOperation
  | SetPreferencesOperation
  | BulkApplyOperation;

interface PlannedWrite {
  operation: WriteOperation;
  summary: string;
  diff: ProposalDiffEntry[];
  blastRadius: ProposalBlastRadius;
  warnings: string[];
  projectIds: string[];
}

interface PreflightState {
  task: TaskSnapshot | null;
}

interface AppliedOperation {
  kind: WriteOperation["kind"];
  taskId?: string;
}

interface ExecutionFailure {
  index: number;
  kind: string;
  message: string;
}

export interface ProposalExecutionResult {
  proposalId: string;
  status: "executed";
  replayed: boolean;
  executedAt: string;
  applied: number;
  taskIds: string[];
  failures: ExecutionFailure[];
}

const TASK_SELECT =
  "id, title, description, priority, codev_id, due_date, labels, kanban_column_id, project_id, board_id, sprint_id, position, version, is_archive, deleted_at";

const PREFERENCE_DEFAULTS: PreferencesView = {
  defaultProjectId: null,
  defaultSprintId: null,
  timezone: "UTC",
  dueTime: null,
  notificationRules: {},
  verbosity: null,
  updatedAt: null,
};

function nowIso(): string {
  return new Date().toISOString();
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function sameValue(left: unknown, right: unknown): boolean {
  return JSON.stringify(left ?? null) === JSON.stringify(right ?? null);
}

function diffEntry(
  entity: string,
  field: string,
  from: unknown,
  to: unknown,
): ProposalDiffEntry {
  return { entity, field, from: from ?? null, to: to ?? null };
}

function normalizeDueDate(
  value: string | null | undefined,
): string | null | undefined {
  if (value === undefined) return undefined;
  if (value === null) return null;

  const trimmed = value.trim();

  if (!trimmed) return null;
  if (DATE_ONLY.test(trimmed)) return trimmed;

  const parsed = Date.parse(trimmed);

  if (Number.isNaN(parsed)) {
    throw new AssistantToolError(
      "VALIDATION_FAILED",
      "dueDate must be an ISO date.",
    );
  }

  return new Date(parsed).toISOString().slice(0, 10);
}

function normalizeLabels(labels: string[] | undefined): string[] | undefined {
  if (labels === undefined) return undefined;

  const unique = [...new Set(labels.map((label) => label.trim()).filter(Boolean))];

  return unique.slice(0, MAX_LABELS);
}

function normalizeTimezone(value: string | null): string | null {
  if (value === null) return null;

  const trimmed = value.trim();

  if (!trimmed) return null;

  try {
    new Intl.DateTimeFormat("en-US", { timeZone: trimmed });
  } catch {
    throw new AssistantToolError(
      "VALIDATION_FAILED",
      "timezone must be a valid IANA time zone.",
    );
  }

  return trimmed;
}

const prioritySchema = z.enum(PRIORITY_LEVELS);
const idempotencyKeySchema = z.string().trim().min(8).max(200).optional();
const positionSchema = z.union([
  z.enum(["start", "end"]),
  z.number().int().min(0).max(MAX_POSITION),
]);

const createTaskSpec = z.object({
  title: z.string().trim().min(1).max(200),
  description: z.string().trim().max(20000).nullish(),
  priority: prioritySchema.nullish(),
  assigneeId: z.string().trim().min(1).max(64).nullish(),
  dueDate: z.string().trim().min(4).max(40).nullish(),
  labels: z.array(z.string().trim().min(1).max(40)).max(MAX_LABELS).optional(),
  projectId: z.string().trim().min(1).optional(),
  boardId: z.string().trim().min(1).optional(),
  sprintId: z.string().trim().min(1).optional(),
  columnId: z.string().trim().min(1).optional(),
  position: positionSchema.optional(),
});

const updateTaskPatchSchema = z.object({
  title: z.string().trim().min(1).max(200).optional(),
  description: z.string().max(20000).nullable().optional(),
  priority: prioritySchema.nullable().optional(),
  assigneeId: z.string().trim().min(1).max(64).nullable().optional(),
  dueDate: z.string().trim().min(4).max(40).nullable().optional(),
  labels: z.array(z.string().trim().min(1).max(40)).max(MAX_LABELS).optional(),
  columnId: z.string().trim().min(1).optional(),
});

const updateTaskSpec = z.object({
  taskId: z.string().trim().min(1),
  version: z.number().int().min(1),
  patch: updateTaskPatchSchema,
});

const moveTaskSpec = z.object({
  taskId: z.string().trim().min(1),
  version: z.number().int().min(1),
  toColumnId: z.string().trim().min(1),
  toSprintId: z.string().trim().min(1).optional(),
  position: positionSchema.optional(),
});

const addCommentSpec = z.object({
  taskId: z.string().trim().min(1),
  body: z.string().trim().min(1).max(4000),
});

const addChecklistItemSpec = z.object({
  taskId: z.string().trim().min(1),
  label: z.string().trim().min(1).max(200),
  position: z.number().int().min(0).max(MAX_POSITION).optional(),
});

const toggleChecklistItemSpec = z.object({
  taskId: z.string().trim().min(1),
  checklistItemId: z.string().trim().min(1),
  done: z.boolean().optional(),
});

const setPreferencesSpec = z.object({
  defaultProjectId: z.string().trim().min(1).nullable().optional(),
  defaultSprintId: z.string().trim().min(1).nullable().optional(),
  timezone: z.string().trim().min(1).max(80).nullable().optional(),
  dueTime: z.string().trim().min(1).max(10).nullable().optional(),
  notificationRules: z.record(z.unknown()).optional(),
  verbosity: z.string().trim().min(1).max(20).nullable().optional(),
});

const bulkOperationSchema = z.discriminatedUnion("kind", [
  createTaskSpec.extend({ kind: z.literal("createTask") }),
  updateTaskSpec.extend({ kind: z.literal("updateTask") }),
  moveTaskSpec.extend({ kind: z.literal("moveTask") }),
  addCommentSpec.extend({ kind: z.literal("addComment") }),
  addChecklistItemSpec.extend({ kind: z.literal("addChecklistItem") }),
  toggleChecklistItemSpec.extend({ kind: z.literal("toggleChecklistItem") }),
]);

const executeProposalSpec = z.object({
  proposalId: z.string().trim().min(1),
  summary: z.string().max(500).optional(),
  diff: z
    .array(
      z.object({
        entity: z.string(),
        field: z.string(),
        from: z.unknown(),
        to: z.unknown(),
      }),
    )
    .max(100)
    .optional(),
  blastRadius: z
    .object({
      taskCount: z.number(),
      projectCount: z.number(),
    })
    .optional(),
  warnings: z.array(z.string()).max(20).optional(),
  expiresAt: z.string().optional(),
});

const createTaskForm = createTaskSpec.extend({
  idempotencyKey: idempotencyKeySchema,
});
const updateTaskForm = updateTaskSpec.extend({
  idempotencyKey: idempotencyKeySchema,
});
const moveTaskForm = moveTaskSpec.extend({
  idempotencyKey: idempotencyKeySchema,
});
const addCommentForm = addCommentSpec.extend({
  idempotencyKey: idempotencyKeySchema,
});
const addChecklistItemForm = addChecklistItemSpec.extend({
  idempotencyKey: idempotencyKeySchema,
});
const toggleChecklistItemForm = toggleChecklistItemSpec.extend({
  idempotencyKey: idempotencyKeySchema,
});
const setPreferencesForm = setPreferencesSpec.extend({
  idempotencyKey: idempotencyKeySchema,
});
const bulkApplyForm = z.object({
  operations: z.array(bulkOperationSchema).min(1).max(BULK_LIMIT),
  bestEffort: z.boolean().optional(),
  idempotencyKey: idempotencyKeySchema,
});

type CreateTaskInput = z.infer<typeof createTaskSpec>;
type UpdateTaskInput = z.infer<typeof updateTaskSpec>;
type MoveTaskInput = z.infer<typeof moveTaskSpec>;
type AddCommentInput = z.infer<typeof addCommentSpec>;
type AddChecklistItemInput = z.infer<typeof addChecklistItemSpec>;
type ToggleChecklistItemInput = z.infer<typeof toggleChecklistItemSpec>;
type SetPreferencesInput = z.infer<typeof setPreferencesSpec>;
type ExecuteProposalInput = z.infer<typeof executeProposalSpec>;
type CreateTaskFormInput = z.infer<typeof createTaskForm>;
type UpdateTaskFormInput = z.infer<typeof updateTaskForm>;
type MoveTaskFormInput = z.infer<typeof moveTaskForm>;
type AddCommentFormInput = z.infer<typeof addCommentForm>;
type AddChecklistItemFormInput = z.infer<typeof addChecklistItemForm>;
type ToggleChecklistItemFormInput = z.infer<typeof toggleChecklistItemForm>;
type SetPreferencesFormInput = z.infer<typeof setPreferencesForm>;
type BulkApplyFormInput = z.infer<typeof bulkApplyForm>;

async function loadTaskSnapshot(
  supabase: ServerClient,
  taskId: string,
): Promise<TaskSnapshot> {
  const { data, error } = await supabase
    .from("tasks")
    .select(TASK_SELECT)
    .eq("id", taskId)
    .maybeSingle();

  if (error) throw error;

  if (!data || data.is_archive || data.deleted_at) {
    throw new AssistantToolError("NOT_FOUND", "That task was not found.");
  }

  return {
    id: data.id,
    title: data.title,
    description: data.description,
    priority: data.priority,
    assigneeId: data.codev_id,
    dueDate: data.due_date,
    labels: data.labels,
    columnId: data.kanban_column_id,
    projectId: data.project_id,
    boardId: data.board_id,
    sprintId: data.sprint_id,
    position: data.position,
    version: data.version,
  };
}

function requireTaskProject(
  context: AssistantToolContext,
  task: TaskSnapshot,
): string {
  if (!task.projectId) {
    throw new AssistantToolError(
      "VALIDATION_FAILED",
      "That task is not attached to a project.",
    );
  }

  assertProjectAccess(context.scope, task.projectId);

  return task.projectId;
}

async function loadColumn(
  supabase: ServerClient,
  columnId: string,
): Promise<ColumnInfo> {
  const { data: column, error } = await supabase
    .from("kanban_columns")
    .select("id, name, board_id")
    .eq("id", columnId)
    .maybeSingle();

  if (error) throw error;

  if (!column?.board_id) {
    throw new AssistantToolError("NOT_FOUND", "That column was not found.");
  }

  const { data: board, error: boardError } = await supabase
    .from("kanban_boards")
    .select("id, project_id")
    .eq("id", column.board_id)
    .maybeSingle();

  if (boardError) throw boardError;

  if (!board?.project_id) {
    throw new AssistantToolError(
      "VALIDATION_FAILED",
      "That column is not attached to a project.",
    );
  }

  return {
    id: column.id,
    name: column.name,
    boardId: board.id,
    projectId: board.project_id,
  };
}

async function loadBoard(
  supabase: ServerClient,
  boardId: string,
): Promise<BoardInfo> {
  const { data, error } = await supabase
    .from("kanban_boards")
    .select("id, name, project_id")
    .eq("id", boardId)
    .maybeSingle();

  if (error) throw error;

  if (!data?.project_id) {
    throw new AssistantToolError("NOT_FOUND", "That board was not found.");
  }

  return { id: data.id, name: data.name, projectId: data.project_id };
}

async function loadSprint(
  supabase: ServerClient,
  sprintId: string,
): Promise<SprintInfo> {
  const { data, error } = await supabase
    .from("kanban_sprints")
    .select("id, name, board_id, project_id")
    .eq("id", sprintId)
    .maybeSingle();

  if (error) throw error;

  if (!data) {
    throw new AssistantToolError("NOT_FOUND", "That sprint was not found.");
  }

  return {
    id: data.id,
    name: data.name,
    boardId: data.board_id,
    projectId: data.project_id,
  };
}

async function currentSprintForBoard(
  supabase: ServerClient,
  boardId: string,
): Promise<string | null> {
  const { data, error } = await supabase
    .from("kanban_sprints")
    .select("id, start_at, end_at")
    .eq("board_id", boardId)
    .order("start_at", { ascending: false })
    .limit(5);

  if (error) throw error;

  const now = Date.now();
  const active = data.find(
    (sprint) =>
      Date.parse(sprint.start_at) <= now && Date.parse(sprint.end_at) >= now,
  );

  return (active ?? data[0])?.id ?? null;
}

async function rowEdgePosition(
  supabase: ServerClient,
  columnId: string,
  edge: "start" | "end",
): Promise<number> {
  const { data, error } = await supabase
    .from("tasks")
    .select("position")
    .eq("kanban_column_id", columnId)
    .eq("is_archive", false)
    .is("deleted_at", null)
    .order("position", { ascending: edge === "start" })
    .limit(1);

  if (error) throw error;

  const base = data[0]?.position ?? 0;

  return edge === "start" ? base - POSITION_GAP : base + POSITION_GAP;
}

async function resolvePosition(
  supabase: ServerClient,
  columnId: string,
  position: "start" | "end" | number | undefined,
): Promise<number> {
  if (typeof position === "number") return position;

  return rowEdgePosition(supabase, columnId, position ?? "end");
}

async function isProjectMember(
  supabase: ServerClient,
  projectId: string,
  codevId: string,
): Promise<boolean> {
  const { data, error } = await supabase
    .from("project_members")
    .select("id")
    .eq("project_id", projectId)
    .eq("codev_id", codevId)
    .maybeSingle();

  if (error) throw error;

  return Boolean(data);
}

async function assertAssigneeMember(
  supabase: ServerClient,
  projectId: string,
  assigneeId: string,
): Promise<void> {
  const member = await isProjectMember(supabase, projectId, assigneeId);

  if (!member) {
    throw new AssistantToolError(
      "VALIDATION_FAILED",
      "The assignee is not a member of this project.",
      { assigneeId, projectId },
    );
  }
}

async function loadPreferences(
  supabase: ServerClient,
  codevId: string,
): Promise<PreferencesView> {
  const { data, error } = await supabase
    .from("assistant_preferences")
    .select(
      "default_project_id, default_sprint_id, timezone, due_time, notification_rules, verbosity, updated_at",
    )
    .eq("codev_id", codevId)
    .maybeSingle();

  if (error) throw error;

  if (!data) return PREFERENCE_DEFAULTS;

  return {
    defaultProjectId: data.default_project_id,
    defaultSprintId: data.default_sprint_id,
    timezone: data.timezone ?? "UTC",
    dueTime: data.due_time,
    notificationRules: isRecord(data.notification_rules)
      ? data.notification_rules
      : {},
    verbosity: data.verbosity,
    updatedAt: data.updated_at,
  };
}

async function planCreateTask(
  context: AssistantToolContext,
  input: CreateTaskInput,
): Promise<PlannedWrite> {
  const supabase = await createClientServerComponent();
  const warnings: string[] = [];
  let projectId = input.projectId ?? null;
  let boardId = input.boardId ?? null;
  const sprintId = input.sprintId ?? null;
  const columnId = input.columnId ?? null;
  let columnName: string | null = null;

  if (columnId) {
    const column = await loadColumn(supabase, columnId);
    columnName = column.name;
    boardId = column.boardId;
    projectId = column.projectId;
  }

  if (sprintId) {
    const sprint = await loadSprint(supabase, sprintId);

    if (sprint.boardId) {
      if (boardId && sprint.boardId !== boardId) {
        throw new AssistantToolError(
          "VALIDATION_FAILED",
          "The sprint is not on the same board as the column.",
        );
      }

      boardId = sprint.boardId;
    }

    if (sprint.projectId) {
      if (projectId && sprint.projectId !== projectId) {
        throw new AssistantToolError(
          "VALIDATION_FAILED",
          "The sprint belongs to another project.",
        );
      }

      projectId = sprint.projectId;
    }
  }

  if (boardId && !projectId) {
    const board = await loadBoard(supabase, boardId);
    projectId = board.projectId;
  }

  if (!projectId) {
    const preferences = await loadPreferences(supabase, context.scope.codevId);
    projectId = preferences.defaultProjectId;
  }

  if (!projectId) {
    throw new AssistantToolError(
      "VALIDATION_FAILED",
      "A project is required. Pass projectId, boardId, sprintId or columnId.",
    );
  }

  assertProjectAccess(context.scope, projectId);

  const assigneeId =
    input.assigneeId === undefined || input.assigneeId === null
      ? null
      : (resolveMe(input.assigneeId, context) ?? null);
  const dueDate = normalizeDueDate(input.dueDate) ?? null;
  const labels = normalizeLabels(input.labels) ?? [];
  const priority = input.priority ?? null;
  const description = input.description ?? null;

  if (assigneeId) {
    await assertAssigneeMember(supabase, projectId, assigneeId);
  } else {
    warnings.push("No assignee was given, so the task will be unassigned.");
  }

  if (dueDate && Date.parse(dueDate) < Date.now()) {
    warnings.push("The due date is in the past.");
  }

  if (!columnId) {
    warnings.push(
      "No board column was given, so the task will not appear on a kanban board.",
    );
  }

  const position = columnId
    ? await resolvePosition(supabase, columnId, input.position)
    : typeof input.position === "number"
      ? input.position
      : 0;

  const entity = "new task";
  const diff: ProposalDiffEntry[] = [
    diffEntry(entity, "title", null, input.title),
    diffEntry(entity, "projectId", null, projectId),
  ];

  if (columnId) diff.push(diffEntry(entity, "column", null, columnName ?? columnId));
  if (description) diff.push(diffEntry(entity, "description", null, description));
  if (priority) diff.push(diffEntry(entity, "priority", null, priority));
  if (assigneeId) diff.push(diffEntry(entity, "assigneeId", null, assigneeId));
  if (dueDate) diff.push(diffEntry(entity, "dueDate", null, dueDate));
  if (labels.length > 0) diff.push(diffEntry(entity, "labels", null, labels));
  if (sprintId) diff.push(diffEntry(entity, "sprintId", null, sprintId));

  return {
    operation: {
      kind: "createTask",
      values: {
        title: input.title,
        description,
        priority,
        assigneeId,
        dueDate,
        labels,
        projectId,
        boardId,
        sprintId,
        columnId,
        position,
      },
    },
    summary: columnName
      ? "Create task: " + input.title + " in column " + columnName
      : "Create task: " + input.title,
    diff,
    blastRadius: { taskCount: 1, projectCount: 1 },
    warnings,
    projectIds: [projectId],
  };
}

export function assertColumnOnlyMoveStaysOnBoard(
  fromBoardId: string | null,
  toBoardId: string | null,
): void {
  if (fromBoardId && toBoardId !== fromBoardId) {
    throw new AssistantToolError(
      "VALIDATION_FAILED",
      "A column-only move must stay on the same board. Use moveTask with toSprintId to move the task to another sprint.",
      { fromBoardId, toBoardId },
    );
  }
}

async function planUpdateTask(
  context: AssistantToolContext,
  input: UpdateTaskInput,
): Promise<PlannedWrite> {
  const supabase = await createClientServerComponent();
  const task = await loadTaskSnapshot(supabase, input.taskId);
  const projectId = requireTaskProject(context, task);

  if (task.version !== input.version) {
    throw new AssistantToolError(
      "CONFLICT_VERSION",
      "That task changed since you read it. Read it again before proposing an update.",
      { expectedVersion: input.version, currentVersion: task.version },
    );
  }

  const patch = input.patch;
  const resolved: UpdateTaskPatch = {};
  const diff: ProposalDiffEntry[] = [];
  const warnings: string[] = [];
  const entity = "task";
  let targetProjectId = projectId;
  let columnName: string | null = null;

  if (patch.title !== undefined && patch.title !== task.title) {
    resolved.title = patch.title;
    diff.push(diffEntry(entity, "title", task.title, patch.title));
  }

  if ("description" in patch) {
    const description = patch.description ?? null;

    if (!sameValue(description, task.description)) {
      resolved.description = description;
      diff.push(diffEntry(entity, "description", task.description, description));
    }
  }

  if ("priority" in patch) {
    const priority = patch.priority ?? null;

    if (!sameValue(priority, task.priority)) {
      resolved.priority = priority;
      diff.push(diffEntry(entity, "priority", task.priority, priority));
    }
  }

  if ("assigneeId" in patch) {
    const assigneeId =
      patch.assigneeId === null || patch.assigneeId === undefined
        ? null
        : (resolveMe(patch.assigneeId, context) ?? null);

    if (!sameValue(assigneeId, task.assigneeId)) {
      resolved.assigneeId = assigneeId;
      diff.push(diffEntry(entity, "assigneeId", task.assigneeId, assigneeId));
    }
  }

  if ("dueDate" in patch) {
    const dueDate = normalizeDueDate(patch.dueDate) ?? null;

    if (!sameValue(dueDate, task.dueDate)) {
      resolved.dueDate = dueDate;
      diff.push(diffEntry(entity, "dueDate", task.dueDate, dueDate));
    }
  }

  if ("labels" in patch) {
    const labels = normalizeLabels(patch.labels) ?? [];

    if (!sameValue(labels, task.labels)) {
      resolved.labels = labels;
      diff.push(diffEntry(entity, "labels", task.labels, labels));
    }
  }

  if (patch.columnId && patch.columnId !== task.columnId) {
    const column = await loadColumn(supabase, patch.columnId);
    assertProjectAccess(context.scope, column.projectId);

    assertColumnOnlyMoveStaysOnBoard(task.boardId, column.boardId);

    const position = await rowEdgePosition(supabase, column.id, "end");
    targetProjectId = column.projectId;
    columnName = column.name;
    resolved.columnId = column.id;
    resolved.position = position;
    diff.push(diffEntry(entity, "column", task.columnId, column.name));
    diff.push(diffEntry(entity, "position", task.position, position));
  }

  const finalAssignee =
    resolved.assigneeId !== undefined ? resolved.assigneeId : task.assigneeId;

  if (
    finalAssignee &&
    (resolved.assigneeId !== undefined || targetProjectId !== projectId)
  ) {
    const member = await isProjectMember(
      supabase,
      targetProjectId,
      finalAssignee,
    );

    if (!member) {
      if (resolved.assigneeId !== undefined) {
        throw new AssistantToolError(
          "VALIDATION_FAILED",
          "The assignee is not a member of this project.",
        );
      }

      warnings.push(
        "The current assignee is not a member of the destination project.",
      );
    }
  }

  if (targetProjectId !== projectId) {
    warnings.push("The task moves to another project.");
  }

  if (Object.keys(resolved).length === 0) {
    throw new AssistantToolError(
      "VALIDATION_FAILED",
      "There is nothing to change in this task.",
    );
  }

  return {
    operation: {
      kind: "updateTask",
      taskId: task.id,
      projectId,
      version: task.version,
      patch: resolved,
    },
    summary: columnName
      ? "Update task: " + task.title + " and move it to column " + columnName
      : "Update task: " + task.title,
    diff,
    blastRadius: { taskCount: 1, projectCount: 1 },
    warnings,
    projectIds: [projectId, targetProjectId],
  };
}

async function planMoveTask(
  context: AssistantToolContext,
  input: MoveTaskInput,
): Promise<PlannedWrite> {
  const supabase = await createClientServerComponent();
  const task = await loadTaskSnapshot(supabase, input.taskId);
  const projectId = requireTaskProject(context, task);

  if (task.version !== input.version) {
    throw new AssistantToolError(
      "CONFLICT_VERSION",
      "That task changed since you read it. Read it again before proposing a move.",
      { expectedVersion: input.version, currentVersion: task.version },
    );
  }

  const column = await loadColumn(supabase, input.toColumnId);
  assertProjectAccess(context.scope, column.projectId);

  const warnings: string[] = [];
  let sprintId: string | null = task.sprintId;

  if (input.toSprintId) {
    const sprint = await loadSprint(supabase, input.toSprintId);

    if (sprint.boardId && sprint.boardId !== column.boardId) {
      throw new AssistantToolError(
        "VALIDATION_FAILED",
        "The destination sprint is not on the destination board.",
      );
    }

    if (sprint.projectId && sprint.projectId !== column.projectId) {
      throw new AssistantToolError(
        "VALIDATION_FAILED",
        "The destination sprint belongs to another project.",
      );
    }

    sprintId = sprint.id;
  } else if (task.boardId) {
    assertColumnOnlyMoveStaysOnBoard(task.boardId, column.boardId);
  } else {
    sprintId = await currentSprintForBoard(supabase, column.boardId);
  }

  const position = await resolvePosition(supabase, column.id, input.position);

  if (column.projectId !== projectId) {
    warnings.push("The task moves to another project.");
  }

  if (task.assigneeId) {
    const member = await isProjectMember(
      supabase,
      column.projectId,
      task.assigneeId,
    );

    if (!member) {
      warnings.push(
        "The current assignee is not a member of the destination project.",
      );
    }
  }

  const diff: ProposalDiffEntry[] = [
    diffEntry("task", "column", task.columnId, column.name),
    diffEntry("task", "position", task.position, position),
  ];

  if (sprintId !== task.sprintId) {
    diff.push(diffEntry("task", "sprintId", task.sprintId, sprintId));
  }

  return {
    operation: {
      kind: "moveTask",
      taskId: task.id,
      projectId,
      version: task.version,
      toColumnId: column.id,
      toSprintId: sprintId,
      position,
    },
    summary: "Move task: " + task.title + " to column " + column.name,
    diff,
    blastRadius: { taskCount: 1, projectCount: 1 },
    warnings,
    projectIds: [projectId, column.projectId],
  };
}

async function planAddComment(
  context: AssistantToolContext,
  input: AddCommentInput,
): Promise<PlannedWrite> {
  const supabase = await createClientServerComponent();
  const task = await loadTaskSnapshot(supabase, input.taskId);
  const projectId = requireTaskProject(context, task);

  return {
    operation: {
      kind: "addComment",
      taskId: task.id,
      projectId,
      body: input.body,
    },
    summary: "Add a comment to task: " + task.title,
    diff: [diffEntry("comment", "body", null, input.body)],
    blastRadius: { taskCount: 1, projectCount: 1 },
    warnings: [],
    projectIds: [projectId],
  };
}

async function planAddChecklistItem(
  context: AssistantToolContext,
  input: AddChecklistItemInput,
): Promise<PlannedWrite> {
  const supabase = await createClientServerComponent();
  const task = await loadTaskSnapshot(supabase, input.taskId);
  const projectId = requireTaskProject(context, task);

  let position = input.position;

  if (position === undefined) {
    const { data, error } = await supabase
      .from("task_checklist_items")
      .select("position")
      .eq("task_id", task.id)
      .order("position", { ascending: false })
      .limit(1);

    if (error) throw error;

    position = (data[0]?.position ?? 0) + 1;
  }

  return {
    operation: {
      kind: "addChecklistItem",
      taskId: task.id,
      projectId,
      label: input.label,
      position,
    },
    summary: "Add a checklist item to task: " + task.title,
    diff: [diffEntry("checklist item", "label", null, input.label)],
    blastRadius: { taskCount: 1, projectCount: 1 },
    warnings: [],
    projectIds: [projectId],
  };
}

async function planToggleChecklistItem(
  context: AssistantToolContext,
  input: ToggleChecklistItemInput,
): Promise<PlannedWrite> {
  const supabase = await createClientServerComponent();
  const task = await loadTaskSnapshot(supabase, input.taskId);
  const projectId = requireTaskProject(context, task);

  const { data: item, error } = await supabase
    .from("task_checklist_items")
    .select("id, label, done, task_id")
    .eq("id", input.checklistItemId)
    .maybeSingle();

  if (error) throw error;

  if (item?.task_id !== task.id) {
    throw new AssistantToolError(
      "NOT_FOUND",
      "That checklist item was not found on this task.",
    );
  }

  const from = item.done;
  const to = input.done ?? !from;

  if (to === from) {
    throw new AssistantToolError(
      "VALIDATION_FAILED",
      "The checklist item already has that state.",
    );
  }

  return {
    operation: {
      kind: "toggleChecklistItem",
      taskId: task.id,
      projectId,
      itemId: item.id,
      label: item.label,
      from,
      to,
    },
    summary:
      (to ? "Mark done: " : "Mark not done: ") +
      item.label +
      " on task " +
      task.title,
    diff: [diffEntry("checklist item", "done", from, to)],
    blastRadius: { taskCount: 1, projectCount: 1 },
    warnings: [],
    projectIds: [projectId],
  };
}

async function planSetPreferences(
  context: AssistantToolContext,
  input: SetPreferencesInput,
): Promise<PlannedWrite> {
  const supabase = await createClientServerComponent();
  const current = await loadPreferences(supabase, context.scope.codevId);
  const values: SetPreferencesValues = {};
  const diff: ProposalDiffEntry[] = [];
  const entity = "preferences";

  if ("defaultProjectId" in input) {
    const defaultProjectId = input.defaultProjectId ?? null;

    if (defaultProjectId) {
      assertProjectAccess(context.scope, defaultProjectId);

      const { data, error } = await supabase
        .from("projects")
        .select("id")
        .eq("id", defaultProjectId)
        .maybeSingle();

      if (error) throw error;

      if (!data) {
        throw new AssistantToolError("NOT_FOUND", "That project was not found.");
      }
    }

    if (!sameValue(defaultProjectId, current.defaultProjectId)) {
      values.defaultProjectId = defaultProjectId;
      diff.push(
        diffEntry(
          entity,
          "defaultProjectId",
          current.defaultProjectId,
          defaultProjectId,
        ),
      );
    }
  }

  if ("defaultSprintId" in input) {
    const defaultSprintId = input.defaultSprintId ?? null;

    if (defaultSprintId) {
      const sprint = await loadSprint(supabase, defaultSprintId);

      if (sprint.projectId) {
        assertProjectAccess(context.scope, sprint.projectId);
      }

      const projectId =
        values.defaultProjectId !== undefined
          ? values.defaultProjectId
          : current.defaultProjectId;

      if (projectId && sprint.projectId && projectId !== sprint.projectId) {
        throw new AssistantToolError(
          "VALIDATION_FAILED",
          "The default sprint belongs to another project.",
        );
      }
    }

    if (!sameValue(defaultSprintId, current.defaultSprintId)) {
      values.defaultSprintId = defaultSprintId;
      diff.push(
        diffEntry(
          entity,
          "defaultSprintId",
          current.defaultSprintId,
          defaultSprintId,
        ),
      );
    }
  }

  if ("timezone" in input) {
    const timezone = normalizeTimezone(input.timezone ?? null);

    if (!sameValue(timezone, current.timezone)) {
      values.timezone = timezone;
      diff.push(diffEntry(entity, "timezone", current.timezone, timezone));
    }
  }

  if ("dueTime" in input) {
    const raw = input.dueTime ?? null;
    const dueTime = raw === null ? null : raw.trim() || null;

    if (dueTime !== null && !DUE_TIME.test(dueTime)) {
      throw new AssistantToolError(
        "VALIDATION_FAILED",
        "dueTime must use HH:MM in 24-hour time.",
      );
    }

    if (!sameValue(dueTime, current.dueTime)) {
      values.dueTime = dueTime;
      diff.push(diffEntry(entity, "dueTime", current.dueTime, dueTime));
    }
  }

  if ("notificationRules" in input && input.notificationRules !== undefined) {
    const notificationRules = input.notificationRules;

    if (!sameValue(notificationRules, current.notificationRules)) {
      values.notificationRules = notificationRules;
      diff.push(
        diffEntry(
          entity,
          "notificationRules",
          current.notificationRules,
          notificationRules,
        ),
      );
    }
  }

  if ("verbosity" in input) {
    const raw = input.verbosity ?? null;
    const verbosity = raw === null ? null : raw.trim() || null;

    if (!sameValue(verbosity, current.verbosity)) {
      values.verbosity = verbosity;
      diff.push(diffEntry(entity, "verbosity", current.verbosity, verbosity));
    }
  }

  if (Object.keys(values).length === 0) {
    throw new AssistantToolError(
      "VALIDATION_FAILED",
      "There are no preference changes to propose.",
    );
  }

  return {
    operation: { kind: "setPreferences", values },
    summary: "Update assistant preferences",
    diff,
    blastRadius: {
      taskCount: 0,
      projectCount: values.defaultProjectId ? 1 : 0,
    },
    warnings: [],
    projectIds: values.defaultProjectId ? [values.defaultProjectId] : [],
  };
}

async function planBulkOperation(
  context: AssistantToolContext,
  spec: z.infer<typeof bulkOperationSchema>,
): Promise<PlannedWrite> {
  switch (spec.kind) {
    case "createTask":
      return planCreateTask(context, spec);
    case "updateTask":
      return planUpdateTask(context, spec);
    case "moveTask":
      return planMoveTask(context, spec);
    case "addComment":
      return planAddComment(context, spec);
    case "addChecklistItem":
      return planAddChecklistItem(context, spec);
    case "toggleChecklistItem":
      return planToggleChecklistItem(context, spec);
  }
}

async function planBulkApply(
  context: AssistantToolContext,
  input: { operations: z.infer<typeof bulkOperationSchema>[]; bestEffort?: boolean },
): Promise<PlannedWrite> {
  if (input.operations.length > BULK_LIMIT) {
    throw new AssistantToolError(
      "VALIDATION_FAILED",
      "A batch can contain at most " + BULK_LIMIT + " changes.",
    );
  }

  const operations: WriteOperation[] = [];
  const diff: ProposalDiffEntry[] = [];
  const warnings: string[] = [];
  const projectIds = new Set<string>();
  const counts: Record<string, number> = {};
  let taskCount = 0;

  for (const spec of input.operations) {
    const planned = await planBulkOperation(context, spec);
    operations.push(planned.operation);
    diff.push(...planned.diff);
    warnings.push(...planned.warnings);
    planned.projectIds.forEach((projectId) => projectIds.add(projectId));
    taskCount += planned.blastRadius.taskCount;
    counts[spec.kind] = (counts[spec.kind] ?? 0) + 1;
  }

  const bestEffort = input.bestEffort ?? false;

  if (bestEffort) {
    warnings.push(
      "Each change is independent; a failure does not undo the others.",
    );
  }

  const detail = Object.entries(counts)
    .map(([kind, count]) => count + " " + kind)
    .join(", ");

  return {
    operation: { kind: "bulkApply", operations, bestEffort },
    summary: "Apply " + operations.length + " changes (" + detail + ")",
    diff,
    blastRadius: { taskCount, projectCount: projectIds.size },
    warnings: [...new Set(warnings)],
    projectIds: [...projectIds],
  };
}

async function verifyTaskForWrite(
  context: AssistantToolContext,
  supabase: ServerClient,
  taskId: string,
  projectId: string,
  version?: number,
): Promise<TaskSnapshot> {
  const task = await loadTaskSnapshot(supabase, taskId);
  assertProjectAccess(context.scope, projectId);

  if (task.projectId !== projectId) {
    throw new AssistantToolError(
      "PROPOSAL_DRIFT",
      "That task moved to another project after the proposal was made.",
    );
  }

  if (version !== undefined && task.version !== version) {
    throw new AssistantToolError(
      "CONFLICT_VERSION",
      "That task changed after the proposal was made.",
      { expectedVersion: version, currentVersion: task.version },
    );
  }

  return task;
}

async function preflightOperation(
  context: AssistantToolContext,
  supabase: ServerClient,
  operation: Exclude<WriteOperation, BulkApplyOperation>,
): Promise<PreflightState> {
  switch (operation.kind) {
    case "createTask": {
      const values = operation.values;
      assertProjectAccess(context.scope, values.projectId);

      if (values.columnId) {
        const column = await loadColumn(supabase, values.columnId);

        if (column.projectId !== values.projectId) {
          throw new AssistantToolError(
            "PROPOSAL_DRIFT",
            "The destination column changed after the proposal was made.",
          );
        }

        if (values.boardId && column.boardId !== values.boardId) {
          throw new AssistantToolError(
            "PROPOSAL_DRIFT",
            "The destination board changed after the proposal was made.",
          );
        }
      }

      if (values.sprintId) {
        const sprint = await loadSprint(supabase, values.sprintId);

        if (sprint.projectId && sprint.projectId !== values.projectId) {
          throw new AssistantToolError(
            "PROPOSAL_DRIFT",
            "The destination sprint changed after the proposal was made.",
          );
        }
      }

      if (values.assigneeId) {
        await assertAssigneeMember(
          supabase,
          values.projectId,
          values.assigneeId,
        );
      }

      return { task: null };
    }

    case "updateTask": {
      const task = await verifyTaskForWrite(
        context,
        supabase,
        operation.taskId,
        operation.projectId,
        operation.version,
      );
      let targetProjectId = operation.projectId;

      if (operation.patch.columnId) {
        const column = await loadColumn(supabase, operation.patch.columnId);
        assertProjectAccess(context.scope, column.projectId);
        targetProjectId = column.projectId;
      }

      if (
        operation.patch.assigneeId !== undefined &&
        operation.patch.assigneeId !== null
      ) {
        await assertAssigneeMember(
          supabase,
          targetProjectId,
          operation.patch.assigneeId,
        );
      }

      return { task };
    }

    case "moveTask": {
      const task = await verifyTaskForWrite(
        context,
        supabase,
        operation.taskId,
        operation.projectId,
        operation.version,
      );
      const column = await loadColumn(supabase, operation.toColumnId);
      assertProjectAccess(context.scope, column.projectId);

      if (operation.toSprintId) {
        const sprint = await loadSprint(supabase, operation.toSprintId);

        if (sprint.boardId && sprint.boardId !== column.boardId) {
          throw new AssistantToolError(
            "PROPOSAL_DRIFT",
            "The destination sprint no longer matches the destination board.",
          );
        }
      }

      return { task };
    }

    case "addComment":
    case "addChecklistItem":
      return {
        task: await verifyTaskForWrite(
          context,
          supabase,
          operation.taskId,
          operation.projectId,
        ),
      };

    case "toggleChecklistItem": {
      const task = await verifyTaskForWrite(
        context,
        supabase,
        operation.taskId,
        operation.projectId,
      );

      const { data: item, error } = await supabase
        .from("task_checklist_items")
        .select("id, done, task_id")
        .eq("id", operation.itemId)
        .maybeSingle();

      if (error) throw error;

      if (item?.task_id !== operation.taskId) {
        throw new AssistantToolError(
          "PROPOSAL_DRIFT",
          "That checklist item no longer exists.",
        );
      }

      if (item.done !== operation.from) {
        throw new AssistantToolError(
          "PROPOSAL_DRIFT",
          "That checklist item changed after the proposal was made.",
        );
      }

      return { task };
    }

    case "setPreferences": {
      if (operation.values.defaultProjectId) {
        assertProjectAccess(context.scope, operation.values.defaultProjectId);
      }

      if (operation.values.defaultSprintId) {
        const sprint = await loadSprint(
          supabase,
          operation.values.defaultSprintId,
        );

        if (sprint.projectId) {
          assertProjectAccess(context.scope, sprint.projectId);
        }
      }

      return { task: null };
    }
  }
}

function snapshotValue(task: TaskSnapshot, field: string): unknown {
  switch (field) {
    case "title":
      return task.title;
    case "description":
      return task.description;
    case "priority":
      return task.priority;
    case "assigneeId":
      return task.assigneeId;
    case "dueDate":
      return task.dueDate;
    case "labels":
      return task.labels;
    case "columnId":
      return task.columnId;
    case "position":
      return task.position;
    default:
      return null;
  }
}

async function logTaskActivity(
  context: AssistantToolContext,
  supabase: ServerClient,
  entry: {
    taskId: string;
    projectId: string;
    type: string;
    oldValue?: unknown;
    newValue?: unknown;
  },
): Promise<void> {
  const { error } = await supabase.from("task_activity").insert({
    task_id: entry.taskId,
    project_id: entry.projectId,
    actor_id: context.scope.codevId,
    type: entry.type,
    old_value: (entry.oldValue ?? null) as Json,
    new_value: (entry.newValue ?? null) as Json,
  });

  if (error) throw error;
}

async function applyOperation(
  context: AssistantToolContext,
  supabase: ServerClient,
  operation: Exclude<WriteOperation, BulkApplyOperation>,
  state: PreflightState,
): Promise<AppliedOperation> {
  switch (operation.kind) {
    case "createTask": {
      const values = operation.values;
      const insert: TaskInsert = {
        title: values.title,
        description: values.description,
        priority: values.priority,
        codev_id: values.assigneeId,
        due_date: values.dueDate,
        labels: values.labels,
        position: values.position,
        project_id: values.projectId,
        board_id: values.boardId,
        sprint_id: values.sprintId,
        kanban_column_id: values.columnId,
        created_by: context.scope.codevId,
        updated_at: nowIso(),
      };

      const { data, error } = await supabase
        .from("tasks")
        .insert(insert)
        .select("id")
        .single();

      if (error) throw error;

      await logTaskActivity(context, supabase, {
        taskId: data.id,
        projectId: values.projectId,
        type: "assistant_task_created",
        newValue: {
          title: values.title,
          columnId: values.columnId,
          priority: values.priority,
          assigneeId: values.assigneeId,
          dueDate: values.dueDate,
          labels: values.labels,
        },
      });

      return { kind: operation.kind, taskId: data.id };
    }

    case "updateTask": {
      const patch = operation.patch;
      const update: TaskUpdate = { updated_at: nowIso() };
      const oldValue: Record<string, unknown> = {};
      const newValue: Record<string, unknown> = {};
      const fields = patch as unknown as Record<string, unknown>;

      for (const field of Object.keys(fields)) {
        oldValue[field] = state.task ? snapshotValue(state.task, field) : null;
        newValue[field] = fields[field];
      }

      if (patch.title !== undefined) update.title = patch.title;
      if ("description" in patch) update.description = patch.description;
      if ("priority" in patch) update.priority = patch.priority;
      if ("assigneeId" in patch) update.codev_id = patch.assigneeId;
      if ("dueDate" in patch) update.due_date = patch.dueDate;
      if ("labels" in patch) update.labels = patch.labels;

      if ("columnId" in patch) {
        update.kanban_column_id = patch.columnId;
        update.position = patch.position;
      }

      const { data, error } = await supabase
        .from("tasks")
        .update(update)
        .eq("id", operation.taskId)
        .eq("version", operation.version)
        .select("id")
        .maybeSingle();

      if (error) throw error;

      if (!data) {
        throw new AssistantToolError(
          "CONFLICT_VERSION",
          "That task changed while the proposal was being applied.",
          { expectedVersion: operation.version },
        );
      }

      await logTaskActivity(context, supabase, {
        taskId: operation.taskId,
        projectId: operation.projectId,
        type: "assistant_task_updated",
        oldValue,
        newValue,
      });

      return { kind: operation.kind, taskId: operation.taskId };
    }

    case "moveTask": {
      const update: TaskUpdate = {
        kanban_column_id: operation.toColumnId,
        position: operation.position,
        updated_at: nowIso(),
      };

      if (operation.toSprintId) update.sprint_id = operation.toSprintId;

      const { data, error } = await supabase
        .from("tasks")
        .update(update)
        .eq("id", operation.taskId)
        .eq("version", operation.version)
        .select("id")
        .maybeSingle();

      if (error) throw error;

      if (!data) {
        throw new AssistantToolError(
          "CONFLICT_VERSION",
          "That task changed while the proposal was being applied.",
          { expectedVersion: operation.version },
        );
      }

      await logTaskActivity(context, supabase, {
        taskId: operation.taskId,
        projectId: operation.projectId,
        type: "assistant_task_moved",
        oldValue: {
          columnId: state.task?.columnId ?? null,
          sprintId: state.task?.sprintId ?? null,
          position: state.task?.position ?? null,
        },
        newValue: {
          columnId: operation.toColumnId,
          sprintId: operation.toSprintId,
          position: operation.position,
        },
      });

      return { kind: operation.kind, taskId: operation.taskId };
    }

    case "addComment": {
      const { data, error } = await supabase
        .from("tasks_comments")
        .insert({
          task_id: operation.taskId,
          author_id: context.scope.codevId,
          content: operation.body,
        })
        .select("id")
        .single();

      if (error) throw error;

      await logTaskActivity(context, supabase, {
        taskId: operation.taskId,
        projectId: operation.projectId,
        type: "assistant_comment_added",
        newValue: { commentId: data.id, body: operation.body },
      });

      return { kind: operation.kind, taskId: operation.taskId };
    }

    case "addChecklistItem": {
      const { data, error } = await supabase
        .from("task_checklist_items")
        .insert({
          task_id: operation.taskId,
          label: operation.label,
          position: operation.position,
        })
        .select("id")
        .single();

      if (error) throw error;

      await logTaskActivity(context, supabase, {
        taskId: operation.taskId,
        projectId: operation.projectId,
        type: "assistant_checklist_added",
        newValue: { itemId: data.id, label: operation.label },
      });

      return { kind: operation.kind, taskId: operation.taskId };
    }

    case "toggleChecklistItem": {
      const { data, error } = await supabase
        .from("task_checklist_items")
        .update({ done: operation.to })
        .eq("id", operation.itemId)
        .eq("task_id", operation.taskId)
        .select("id")
        .maybeSingle();

      if (error) throw error;

      if (!data) {
        throw new AssistantToolError(
          "PROPOSAL_DRIFT",
          "That checklist item changed while the proposal was being applied.",
        );
      }

      await logTaskActivity(context, supabase, {
        taskId: operation.taskId,
        projectId: operation.projectId,
        type: "assistant_checklist_toggled",
        oldValue: { label: operation.label, done: operation.from },
        newValue: { label: operation.label, done: operation.to },
      });

      return { kind: operation.kind, taskId: operation.taskId };
    }

    case "setPreferences": {
      const values = operation.values;
      const insert = {
        codev_id: context.scope.codevId,
        ...(values.defaultProjectId !== undefined
          ? { default_project_id: values.defaultProjectId }
          : {}),
        ...(values.defaultSprintId !== undefined
          ? { default_sprint_id: values.defaultSprintId }
          : {}),
        ...(values.timezone !== undefined ? { timezone: values.timezone } : {}),
        ...(values.dueTime !== undefined ? { due_time: values.dueTime } : {}),
        ...(values.notificationRules !== undefined
          ? { notification_rules: values.notificationRules as Json }
          : {}),
        ...(values.verbosity !== undefined
          ? { verbosity: values.verbosity }
          : {}),
        updated_at: nowIso(),
      } as Database["public"]["Tables"]["assistant_preferences"]["Insert"];

      const { error } = await supabase
        .from("assistant_preferences")
        .upsert(insert, { onConflict: "codev_id" });

      if (error) throw error;

      return { kind: operation.kind };
    }
  }
}

function buildExecutionResult(
  proposal: StoredProposal,
  applied: AppliedOperation[],
  failures: ExecutionFailure[],
): ProposalExecutionResult {
  return {
    proposalId: proposal.id,
    status: "executed",
    replayed: false,
    executedAt: nowIso(),
    applied: applied.length,
    taskIds: applied.flatMap((entry) => (entry.taskId ? [entry.taskId] : [])),
    failures,
  };
}

async function executeStoredProposal(
  context: AssistantToolContext,
  supabase: ServerClient,
  proposal: StoredProposal,
  operation: WriteOperation,
): Promise<ProposalExecutionResult> {
  if (operation.kind === "bulkApply") {
    const states: PreflightState[] = [];

    for (const nested of operation.operations) {
      if (nested.kind === "bulkApply") {
        throw new AssistantToolError(
          "VALIDATION_FAILED",
          "A batch cannot contain another batch.",
        );
      }

      states.push(await preflightOperation(context, supabase, nested));
    }

    const applied: AppliedOperation[] = [];
    const failures: ExecutionFailure[] = [];

    for (const [index, nested] of operation.operations.entries()) {
      if (nested.kind === "bulkApply") continue;

      const state = states[index];

      if (!state) continue;

      try {
        applied.push(await applyOperation(context, supabase, nested, state));
      } catch (error) {
        if (!operation.bestEffort) throw error;

        failures.push({
          index,
          kind: nested.kind,
          message: error instanceof Error ? error.message : "Change failed",
        });
      }
    }

    return buildExecutionResult(proposal, applied, failures);
  }

  const state = await preflightOperation(context, supabase, operation);
  const applied = await applyOperation(context, supabase, operation, state);

  return buildExecutionResult(proposal, [applied], []);
}

function readOperation(proposal: StoredProposal): WriteOperation {
  const payload = proposal.payload;
  const operation = payload.operation;

  if (!isRecord(operation) || typeof operation.kind !== "string") {
    throw new AssistantToolError(
      "VALIDATION_FAILED",
      "This proposal has no executable operation.",
    );
  }

  return operation as unknown as WriteOperation;
}

function parseExecutionResult(value: unknown): ProposalExecutionResult | null {
  if (!isRecord(value) || value.status !== "executed") return null;

  const failures = Array.isArray(value.failures)
    ? value.failures.flatMap((entry) => {
        if (!isRecord(entry)) return [];
        return [
          {
            index: typeof entry.index === "number" ? entry.index : 0,
            kind: typeof entry.kind === "string" ? entry.kind : "unknown",
            message: typeof entry.message === "string" ? entry.message : "",
          },
        ];
      })
    : [];

  return {
    proposalId: typeof value.proposalId === "string" ? value.proposalId : "",
    status: "executed",
    replayed: true,
    executedAt: typeof value.executedAt === "string" ? value.executedAt : nowIso(),
    applied: typeof value.applied === "number" ? value.applied : 0,
    taskIds: Array.isArray(value.taskIds)
      ? value.taskIds.filter((id): id is string => typeof id === "string")
      : [],
    failures,
  };
}

async function proposalEnvelope(
  context: AssistantToolContext,
  toolName: string,
  planned: PlannedWrite,
  idempotencyKey?: string,
): Promise<{ data: ProposalView }> {
  const proposal = await createProposal(context, {
    tool: toolName,
    summary: planned.summary,
    diff: planned.diff,
    blastRadius: planned.blastRadius,
    payload: { operation: planned.operation },
    warnings: planned.warnings,
    idempotencyKey,
  });

  return { data: proposalView(proposal) };
}

export function buildWriteTools(context: AssistantToolContext): AssistantToolSet {
  const tools = {
    createTask: tool({
      description:
        "Preview creating a task. Validates the project, board, column and assignee, then stores a proposal with a summary, diff and blast radius. It does not create anything; the member approves executeProposal first.",
      inputSchema: createTaskForm,
      execute: async (input: CreateTaskFormInput) =>
        runTool(async () => {
          assertTaskManager(context.scope);
          const planned = await planCreateTask(context, input);
          return proposalEnvelope(
            context,
            "createTask",
            planned,
            input.idempotencyKey,
          );
        }),
    }),

    updateTask: tool({
      description:
        "Preview updating a task. Requires the task version from getTask. A patch field set to null clears it; omitted fields stay unchanged. Does not change data; returns a proposal for executeProposal.",
      inputSchema: updateTaskForm,
      execute: async (input: UpdateTaskFormInput) =>
        runTool(async () => {
          assertTaskManager(context.scope);
          const planned = await planUpdateTask(context, input);
          return proposalEnvelope(
            context,
            "updateTask",
            planned,
            input.idempotencyKey,
          );
        }),
    }),

    moveTask: tool({
      description:
        "Preview moving a task to another column, sprint or position on its board. Requires the task version from getTask. Does not change data; returns a proposal for executeProposal.",
      inputSchema: moveTaskForm,
      execute: async (input: MoveTaskFormInput) =>
        runTool(async () => {
          assertTaskManager(context.scope);
          const planned = await planMoveTask(context, input);
          return proposalEnvelope(
            context,
            "moveTask",
            planned,
            input.idempotencyKey,
          );
        }),
    }),

    addComment: tool({
      description:
        "Preview adding a comment to a task. Does not change data; returns a proposal for executeProposal.",
      inputSchema: addCommentForm,
      execute: async (input: AddCommentFormInput) =>
        runTool(async () => {
          assertTaskManager(context.scope);
          const planned = await planAddComment(context, input);
          return proposalEnvelope(
            context,
            "addComment",
            planned,
            input.idempotencyKey,
          );
        }),
    }),

    addChecklistItem: tool({
      description:
        "Preview adding a checklist item to a task. Does not change data; returns a proposal for executeProposal.",
      inputSchema: addChecklistItemForm,
      execute: async (input: AddChecklistItemFormInput) =>
        runTool(async () => {
          assertTaskManager(context.scope);
          const planned = await planAddChecklistItem(context, input);
          return proposalEnvelope(
            context,
            "addChecklistItem",
            planned,
            input.idempotencyKey,
          );
        }),
    }),

    toggleChecklistItem: tool({
      description:
        "Preview changing the done state of a task checklist item. Pass done or omit it to toggle. Does not change data; returns a proposal for executeProposal.",
      inputSchema: toggleChecklistItemForm,
      execute: async (input: ToggleChecklistItemFormInput) =>
        runTool(async () => {
          assertTaskManager(context.scope);
          const planned = await planToggleChecklistItem(context, input);
          return proposalEnvelope(
            context,
            "toggleChecklistItem",
            planned,
            input.idempotencyKey,
          );
        }),
    }),

    bulkApply: tool({
      description:
        "Preview up to " +
        BULK_LIMIT +
        " mixed task changes as one proposal with an aggregated diff. Changes apply together unless bestEffort is true. Does not change data; returns a proposal for executeProposal.",
      inputSchema: bulkApplyForm,
      execute: async (input: BulkApplyFormInput) =>
        runTool(async () => {
          assertTaskManager(context.scope);
          const planned = await planBulkApply(context, input);
          return proposalEnvelope(
            context,
            "bulkApply",
            planned,
            input.idempotencyKey,
          );
        }),
    }),

    executeProposal: tool({
      description:
        "Execute one approved proposal. This is the only write that changes data. Pass the proposalId from the preview plus its summary, diff, blastRadius, warnings and expiresAt as display-only fields; the server ignores those and reloads the stored proposal. Replaying an executed proposal returns the stored result.",
      inputSchema: executeProposalSpec,
      execute: async (input: ExecuteProposalInput) =>
        runTool(async () => {
          const proposal = await getProposal(context, input.proposalId);

          if (proposal.status === "executed") {
            const cached = parseExecutionResult(proposal.result);

            return {
              data:
                cached ??
                ({
                  proposalId: proposal.id,
                  status: "executed",
                  replayed: true,
                  executedAt: proposal.executedAt ?? nowIso(),
                  applied: 0,
                  taskIds: [],
                  failures: [],
                } satisfies ProposalExecutionResult),
            };
          }

          if (proposal.status === "cancelled") {
            throw new AssistantToolError(
              "VALIDATION_FAILED",
              "That proposal was declined. Preview the change again to retry.",
            );
          }

          if (proposal.status === "expired" || isProposalExpired(proposal)) {
            if (proposal.status === "pending") {
              await markProposal(context, proposal.id, "expired");
            }

            throw new AssistantToolError(
              "PROPOSAL_EXPIRED",
              "That proposal expired after five minutes. Preview the change again.",
            );
          }

          const operation = readOperation(proposal);

          if (operation.kind !== "setPreferences") {
            assertTaskManager(context.scope);
          }

          const supabase = await createClientServerComponent();
          const result = await executeStoredProposal(
            context,
            supabase,
            proposal,
            operation,
          );

          await storeProposalResult(context, proposal.id, result);

          return { data: result };
        }),
    }),

    getPreferences: tool({
      description:
        "Read the member's assistant preferences: default project and sprint, timezone, due time, notification rules and verbosity.",
      inputSchema: z.object({}),
      execute: async () =>
        runTool(async () => {
          const supabase = await createClientServerComponent();
          const preferences = await loadPreferences(
            supabase,
            context.scope.codevId,
          );

          return { data: preferences };
        }),
    }),

    setPreferences: tool({
      description:
        "Preview updating the member's assistant preferences. Does not change data; returns a proposal for executeProposal.",
      inputSchema: setPreferencesForm,
      execute: async (input: SetPreferencesFormInput) =>
        runTool(async () => {
          const planned = await planSetPreferences(context, input);
          return proposalEnvelope(
            context,
            "setPreferences",
            planned,
            input.idempotencyKey,
          );
        }),
    }),
  };

  return tools;
}
