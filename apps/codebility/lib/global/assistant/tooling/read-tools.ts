import { tool } from "ai";
import { z } from "zod";

import { canManageTasks } from "@/constants/global/permissions";
import { AssistantToolError } from "@/lib/global/assistant/tooling/contracts";
import type {
  AssistantScope,
  AssistantToolContext,
  CompactTask,
} from "@/lib/global/assistant/tooling/contracts";
import {
  decodeCursor,
  pageFrom,
  parseLimit,
  runTool,
} from "@/lib/global/assistant/tooling/response";
import {
  assertPermission,
  assertProjectAccess,
  canReadProjectTasks,
  resolveMe,
} from "@/lib/global/assistant/tooling/scope";
import { createClientServerComponent } from "@/lib/global/supabase-server";

const PRIORITIES = ["urgent", "high", "medium", "low"] as const;

const PRIORITY_ORDER: Record<string, number> = {
  urgent: 0,
  high: 1,
  medium: 2,
  low: 3,
};

const ORDER_BY: Record<
  "dueDate" | "updatedAt" | "createdAt" | "position",
  { column: string; ascending: boolean }
> = {
  dueDate: { column: "due_date", ascending: true },
  updatedAt: { column: "updated_at", ascending: false },
  createdAt: { column: "created_at", ascending: false },
  position: { column: "position", ascending: true },
};

const TASK_COLUMNS =
  "id, title, project_id, sprint_id, kanban_column_id, codev_id, priority, due_date, updated_at, version";

const TASK_DETAIL_COLUMNS =
  "id, title, description, project_id, sprint_id, board_id, kanban_column_id, codev_id, created_by, priority, type, difficulty, points, due_date, labels, is_archive, created_at, updated_at, version, pr_link, sidekick_ids, skill_category_id, approved_at, position, deadline";

const PROJECT_COLUMNS =
  "id, name, tagline, status, project_code, tech_stack, start_date, end_date, updated_at";

const SPRINT_COLUMNS = "id, name, start_at, end_at, board_id, project_id";

const MAX_COUNT_ROWS = 5000;
const MAX_AGGREGATE_ROWS = 1000;
const MAX_MY_WORK_ROWS = 2000;
const MAX_CONTEXT_PROJECTS = 25;
const MAX_CONTEXT_SPRINTS = 200;
const MAX_CONTEXT_BOARDS = 75;
const MAX_CONTEXT_COLUMNS = 500;
const MAX_CONTEXT_TASKS = 10000;
const MAX_SPRINTS_PER_PROJECT = 5;
const MAX_BOARDS_PER_PROJECT = 3;
const MAX_BOARD_COLUMNS = 50;
const MAX_TASK_COMMENTS = 50;
const MAX_TASK_CHECKLIST = 100;
const MAX_TASK_ACTIVITY = 50;
const MAX_SPRINT_TASK_ROWS = 5000;
const DEFAULT_PROJECT_LIMIT = 25;
const DEFAULT_TASK_LIMIT = 25;
const DEFAULT_MY_WORK_LIMIT = 10;
const DEFAULT_HORIZON_DAYS = 30;
const MAX_HORIZON_DAYS = 365;
const APPLICANT_STATUS_VALUES = [
  "applying",
  "testing",
  "onboarding",
  "waitlist",
  "denied",
] as const;
const ACTIVE_APPLICANT_STATUS_VALUES: readonly ApplicantStatusValue[] = [
  "applying",
  "testing",
  "onboarding",
  "waitlist",
];
const DEFAULT_APPLICANT_LIMIT = 10;
const MAX_APPLICANT_LIMIT = 25;
const MAX_APPLICANT_SEARCH = 80;
const APPLICANT_CODEV_COLUMNS =
  "id, first_name, last_name, email_address, display_position, tech_stacks, years_of_experience, date_applied, application_status, portfolio_website";
const APPLICANT_DETAIL_COLUMNS =
  "codev_id, test_taken, quiz_score, quiz_total, quiz_passed, commitment_signed_at, can_do_mobile, updated_at";

type ApplicantStatusValue = (typeof APPLICANT_STATUS_VALUES)[number];

type MemberSupabase = Awaited<
  ReturnType<typeof createClientServerComponent>
>;

interface TaskRow {
  id: string;
  title: string;
  project_id: string | null;
  sprint_id: string | null;
  kanban_column_id: string | null;
  codev_id: string | null;
  priority: string | null;
  due_date: string | null;
  updated_at: string | null;
  version: number;
}

interface ApplicantDetailRow {
  codev_id: string | null;
  test_taken: string | null;
  quiz_score: number | null;
  quiz_total: number | null;
  quiz_passed: boolean | null;
  commitment_signed_at: string | null;
  can_do_mobile: boolean | null;
  updated_at: string;
}

interface TaskFilters {
  projectIds?: string[];
  sprintIds?: string[];
  columnIds?: string[];
  assigneeIds?: string[];
  priorities?: string[];
  dueBefore?: string;
  dueAfter?: string;
  updatedSince?: string;
  text?: string;
}

const cursorSchema = z.string().min(1).max(200).optional();
const limitSchema = z.number().int().min(1).max(100).optional();
const fieldsSchema = z
  .array(z.string().trim().min(1).max(40))
  .min(1)
  .max(30)
  .optional();
const dateSchema = z.string().trim().min(1).max(40);
const idSchema = z.string().trim().min(1).max(100);
const idsSchema = z.array(idSchema).min(1).max(50);

function assertProjectRead(scope: AssistantScope): void {
  if (!scope.permissions.projects) assertPermission(scope, "kanban");
}

function assertTaskProject(
  scope: AssistantScope,
  projectId: string | null,
): void {
  if (projectId) {
    assertProjectAccess(scope, projectId);
    return;
  }

  if (!scope.hasFullAccess) {
    throw new AssistantToolError(
      "FORBIDDEN_PROJECT",
      "You do not have access to this task.",
    );
  }
}

function sanitizeText(value: string): string {
  return value
    .replace(/[^a-zA-Z0-9\s@.-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function isoDate(value: Date): string {
  return value.toISOString().slice(0, 10);
}

function addDays(value: Date, days: number): Date {
  const next = new Date(value);
  next.setUTCDate(next.getUTCDate() + days);
  return next;
}

function sprintStatus(
  startAt: string,
  endAt: string,
  now: number,
): "upcoming" | "active" | "past" {
  if (Date.parse(startAt) > now) return "upcoming";
  if (Date.parse(endAt) < now) return "past";
  return "active";
}

function priorityRank(priority: string | null): number {
  if (!priority) return 4;
  const rank = PRIORITY_ORDER[priority];
  return rank ?? 4;
}

function pickFields<T extends object>(
  row: T,
  fields: string[] | undefined,
): Partial<T> {
  if (!fields || fields.length === 0) return row;
  const wanted = new Set(fields);
  return Object.fromEntries(
    Object.entries(row).filter(([key]) => wanted.has(key)),
  ) as Partial<T>;
}

function taskRecord(row: TaskRow): CompactTask {
  return {
    taskId: row.id,
    title: row.title,
    projectId: row.project_id,
    sprintId: row.sprint_id,
    columnId: row.kanban_column_id,
    assigneeId: row.codev_id,
    priority: row.priority,
    dueDate: row.due_date,
    updatedAt: row.updated_at,
    version: row.version,
  };
}

function compareMyTasks(
  left: TaskRow,
  right: TaskRow,
  todayIso: string,
): number {
  const leftOverdue = left.due_date !== null && left.due_date < todayIso;
  const rightOverdue = right.due_date !== null && right.due_date < todayIso;

  if (leftOverdue !== rightOverdue) return leftOverdue ? -1 : 1;

  const rank = priorityRank(left.priority) - priorityRank(right.priority);
  if (rank !== 0) return rank;

  const leftDue = left.due_date ?? "9999-12-31";
  const rightDue = right.due_date ?? "9999-12-31";
  if (leftDue !== rightDue) return leftDue < rightDue ? -1 : 1;

  return (right.updated_at ?? "").localeCompare(left.updated_at ?? "");
}

function buildMyWorkSuggestions(counts: {
  total: number;
  overdue: number;
  dueToday: number;
  dueThisWeek: number;
  byPriority: Record<string, number>;
  hasMore: boolean;
}): string[] {
  if (counts.total === 0) {
    return ["No open tasks are assigned to you in this scope."];
  }

  const suggestions: string[] = [];

  if (counts.overdue > 0) {
    suggestions.push(
      counts.overdue + " task(s) are overdue and should be handled first.",
    );
  } else if (counts.dueToday > 0) {
    suggestions.push(counts.dueToday + " task(s) are due today.");
  }

  const laterThisWeek = counts.dueThisWeek - counts.dueToday;
  if (laterThisWeek > 0) {
    suggestions.push(
      laterThisWeek + " task(s) are due in the next seven days.",
    );
  }

  const urgent = counts.byPriority.urgent ?? 0;
  if (urgent > 0) {
    suggestions.push(urgent + " urgent task(s) are open.");
  }

  if (counts.hasMore) {
    suggestions.push(
      "More tasks match than shown; narrow projectIds or sprintIds to focus.",
    );
  }

  if (suggestions.length === 0) {
    suggestions.push(
      "Nothing is overdue; keep working through the top tasks in priority order.",
    );
  }

  return suggestions;
}

async function fetchTasks(
  supabase: MemberSupabase,
  filters: TaskFilters,
  limit: number,
  offset: number,
  order: { column: string; ascending: boolean },
): Promise<{ rows: TaskRow[]; totalCount: number | null }> {
  const build = (mode: "fts" | "ilike") => {
    let query = supabase
      .from("tasks")
      .select(TASK_COLUMNS, { count: "exact" })
      .eq("is_archive", false)
      .is("deleted_at", null);

    if (filters.projectIds?.length) {
      query = query.in("project_id", filters.projectIds);
    }
    if (filters.sprintIds?.length) {
      query = query.in("sprint_id", filters.sprintIds);
    }
    if (filters.columnIds?.length) {
      query = query.in("kanban_column_id", filters.columnIds);
    }
    if (filters.assigneeIds?.length) {
      query = query.in("codev_id", filters.assigneeIds);
    }
    if (filters.priorities?.length) {
      query = query.in("priority", filters.priorities);
    }
    if (filters.dueBefore) {
      query = query.lte("due_date", filters.dueBefore);
    }
    if (filters.dueAfter) {
      query = query.gte("due_date", filters.dueAfter);
    }
    if (filters.updatedSince) {
      query = query.gte("updated_at", filters.updatedSince);
    }

    if (filters.text) {
      if (mode === "fts") {
        query = query.textSearch("search_vector", filters.text, {
          type: "websearch",
        });
      } else {
        const safe = sanitizeText(filters.text);
        if (safe) {
          query = query.or(
            "title.ilike.%" + safe + "%,description.ilike.%" + safe + "%",
          );
        }
      }
    }

    return query
      .order(order.column, { ascending: order.ascending })
      .order("id", { ascending: true })
      .range(offset, offset + Math.max(0, limit - 1));
  };

  const primary = await build("fts");

  if (!primary.error) {
    return { rows: primary.data, totalCount: primary.count };
  }

  if (!filters.text) throw primary.error;

  const fallback = await build("ilike");
  if (fallback.error) throw fallback.error;

  return { rows: fallback.data, totalCount: fallback.count };
}

async function countProjectMembers(
  supabase: MemberSupabase,
  projectIds: string[],
): Promise<Map<string, number>> {
  const counts = new Map<string, number>();
  if (projectIds.length === 0) return counts;

  const { data, error } = await supabase
    .from("project_members")
    .select("project_id")
    .in("project_id", projectIds)
    .limit(MAX_COUNT_ROWS);

  if (error) throw error;

  for (const row of data) {
    if (!row.project_id) continue;
    counts.set(row.project_id, (counts.get(row.project_id) ?? 0) + 1);
  }

  return counts;
}

async function countProjectSprints(
  supabase: MemberSupabase,
  projectIds: string[],
): Promise<Map<string, number>> {
  const counts = new Map<string, number>();
  if (projectIds.length === 0) return counts;

  const { data, error } = await supabase
    .from("kanban_sprints")
    .select("project_id")
    .in("project_id", projectIds)
    .limit(MAX_COUNT_ROWS);

  if (error) throw error;

  for (const row of data) {
    if (!row.project_id) continue;
    counts.set(row.project_id, (counts.get(row.project_id) ?? 0) + 1);
  }

  return counts;
}

async function loadApplicantStatusCounts(
  supabase: MemberSupabase,
): Promise<Record<ApplicantStatusValue, number>> {
  const entries = await Promise.all(
    APPLICANT_STATUS_VALUES.map(async (status) => {
      const { count, error } = await supabase
        .from("codev")
        .select("id", { count: "exact", head: true })
        .eq("application_status", status);

      if (error) throw error;

      return [status, count ?? 0] as const;
    }),
  );

  return Object.fromEntries(entries) as Record<ApplicantStatusValue, number>;
}

async function loadApplicantDetails(
  supabase: MemberSupabase,
  codevIds: string[],
): Promise<Map<string | null, ApplicantDetailRow>> {
  const details = new Map<string | null, ApplicantDetailRow>();

  if (codevIds.length === 0) return details;

  const { data, error } = await supabase
    .from("applicant")
    .select(APPLICANT_DETAIL_COLUMNS)
    .in("codev_id", codevIds);

  if (error) throw error;

  for (const row of data) {
    details.set(row.codev_id, row);
  }

  return details;
}

async function loadTaskProject(
  supabase: MemberSupabase,
  taskId: string,
): Promise<string | null> {
  const { data, error } = await supabase
    .from("tasks")
    .select("project_id")
    .eq("id", taskId)
    .is("deleted_at", null)
    .maybeSingle();

  if (error) throw error;
  if (!data) {
    throw new AssistantToolError("NOT_FOUND", "Task not found.", { taskId });
  }

  return data.project_id;
}

export function buildReadTools(context: AssistantToolContext) {
  const scope = context.scope;

  const whoami = tool({
    description:
      "Report the signed-in member's identity and scope: codev id, display name, email, role, granted permissions, full-access flag, team project ids, accessible project ids (null means every project), task-management capability and timezone.",
    inputSchema: z.object({}),
    execute: async () =>
      runTool<Record<string, unknown>>(async () => {
        let timezone = "UTC";

        try {
          const supabase = await createClientServerComponent();
          const { data } = await supabase
            .from("assistant_preferences")
            .select("timezone")
            .eq("codev_id", scope.codevId)
            .maybeSingle();

          if (data?.timezone) timezone = data.timezone;
        } catch {
          timezone = "UTC";
        }

        return {
          data: {
            codevId: scope.codevId,
            displayName: scope.displayName,
            email: scope.email,
            roleId: scope.roleId,
            roleName: scope.roleName,
            permissions: Object.entries(scope.permissions).flatMap(
              ([key, granted]) => (granted ? [key] : []),
            ),
            hasFullAccess: scope.hasFullAccess,
            teamIds: scope.teamIds,
            projectIds: scope.projectIds,
            canManageTasks: canManageTasks(scope.roleId),
            timezone,
          },
        };
      }),
  });

  const listProjectsSchema = z.object({
    query: z.string().trim().min(1).max(120).optional(),
    status: z.string().trim().min(1).max(60).optional(),
    techStack: z.string().trim().min(1).max(60).optional(),
    fields: fieldsSchema,
    cursor: cursorSchema,
    limit: limitSchema,
  });

  const listProjects = tool({
    description:
      "List the projects the member can open as compact rows with member and sprint counts. Filter by text query, status or tech stack. Paginated.",
    inputSchema: listProjectsSchema,
    execute: async (input: z.infer<typeof listProjectsSchema>) =>
      runTool<Record<string, unknown>>(async () => {
        assertProjectRead(scope);

        const limit = parseLimit(input.limit, DEFAULT_PROJECT_LIMIT);
        const offset = decodeCursor(input.cursor);
        const accessible = scope.projectIds;

        if (accessible !== null && accessible.length === 0) {
          return { data: { projects: [] }, page: pageFrom(0, 0, limit, 0) };
        }

        const supabase = await createClientServerComponent();

        let query = supabase.from("projects").select(PROJECT_COLUMNS);

        if (accessible !== null) {
          query = query.in("id", accessible);
        }

        const safeQuery = input.query ? sanitizeText(input.query) : "";

        if (safeQuery) {
          query = query.or(
            "name.ilike.%" +
              safeQuery +
              "%,tagline.ilike.%" +
              safeQuery +
              "%",
          );
        }

        if (input.status) {
          query = query.eq("status", input.status);
        }

        if (input.techStack) {
          query = query.contains("tech_stack", [input.techStack]);
        }

        const { data, error } = await query
          .order("name", { ascending: true })
          .range(offset, offset + limit - 1);

        if (error) throw error;

        const projectIds = data.map((project) => project.id);
        const memberCounts = await countProjectMembers(supabase, projectIds);
        const sprintCounts = await countProjectSprints(supabase, projectIds);

        const projects = data.map((project) =>
          pickFields(
            {
              projectId: project.id,
              name: project.name,
              tagline: project.tagline,
              status: project.status,
              projectCode: project.project_code,
              techStack: project.tech_stack ?? [],
              startDate: project.start_date,
              endDate: project.end_date,
              updatedAt: project.updated_at,
              memberCount: memberCounts.get(project.id) ?? 0,
              sprintCount: sprintCounts.get(project.id) ?? 0,
              myRole: scope.projectRoles[project.id] ?? null,
            },
            input.fields,
          ),
        );

        return {
          data: { projects },
          page: pageFrom(offset, data.length, limit),
        };
      }),
  });

  const getProjectContextSchema = z.object({
    projectIds: z.array(idSchema).min(1).max(MAX_CONTEXT_PROJECTS),
  });

  const getProjectContext = tool({
    description:
      "Read compact context for up to 25 projects at once: project summary, recent sprints, board metadata, the member's project role and permissions. Use instead of chaining project, sprint and board reads.",
    inputSchema: getProjectContextSchema,
    execute: async (input: z.infer<typeof getProjectContextSchema>) =>
      runTool<Record<string, unknown>>(async () => {
        assertProjectRead(scope);

        const projectIds = Array.from(new Set(input.projectIds));

        for (const projectId of projectIds) {
          assertProjectAccess(scope, projectId);
        }

        const supabase = await createClientServerComponent();

        const { data: projects, error } = await supabase
          .from("projects")
          .select(PROJECT_COLUMNS)
          .in("id", projectIds)
          .order("name", { ascending: true })
          .limit(projectIds.length);

        if (error) throw error;

        if (projects.length === 0) {
          throw new AssistantToolError(
            "NOT_FOUND",
            "No projects were found.",
            { projectIds },
          );
        }

        const foundIds = projects.map((project) => project.id);

        const { data: sprints, error: sprintError } = await supabase
          .from("kanban_sprints")
          .select(SPRINT_COLUMNS)
          .in("project_id", foundIds)
          .order("start_at", { ascending: false })
          .limit(MAX_CONTEXT_SPRINTS);

        if (sprintError) throw sprintError;

        const { data: boards, error: boardError } = await supabase
          .from("kanban_boards")
          .select("id, name, project_id")
          .in("project_id", foundIds)
          .limit(MAX_CONTEXT_BOARDS);

        if (boardError) throw boardError;

        const boardIds = boards.map((board) => board.id);
        let columns: { id: string; board_id: string | null }[] = [];

        if (boardIds.length > 0) {
          const { data: columnRows, error: columnError } = await supabase
            .from("kanban_columns")
            .select("id, board_id")
            .in("board_id", boardIds)
            .limit(MAX_CONTEXT_COLUMNS);

          if (columnError) throw columnError;

          columns = columnRows;
        }

        const sprintsByProject = new Map<string, typeof sprints>();
        for (const sprint of sprints) {
          if (!sprint.project_id) continue;
          const list = sprintsByProject.get(sprint.project_id) ?? [];
          list.push(sprint);
          sprintsByProject.set(sprint.project_id, list);
        }

        const boardsByProject = new Map<string, typeof boards>();
        for (const board of boards) {
          if (!board.project_id) continue;
          const list = boardsByProject.get(board.project_id) ?? [];
          list.push(board);
          boardsByProject.set(board.project_id, list);
        }

        const columnCounts = new Map<string, number>();
        for (const column of columns) {
          if (!column.board_id) continue;
          columnCounts.set(
            column.board_id,
            (columnCounts.get(column.board_id) ?? 0) + 1,
          );
        }

        const taskCounts = new Map<string, number>();

        if (boardIds.length > 0) {
          const { data: taskRows, error: taskCountError } = await supabase
            .from("tasks")
            .select("board_id")
            .in("board_id", boardIds)
            .eq("is_archive", false)
            .is("deleted_at", null)
            .limit(MAX_CONTEXT_TASKS);

          if (taskCountError) throw taskCountError;

          for (const task of taskRows) {
            if (!task.board_id) continue;
            taskCounts.set(
              task.board_id,
              (taskCounts.get(task.board_id) ?? 0) + 1,
            );
          }
        }

        const now = Date.now();

        const contextProjects = projects.map((project) => {
          const role = scope.projectRoles[project.id] ?? null;

          const projectSprints = (sprintsByProject.get(project.id) ?? [])
            .slice(0, MAX_SPRINTS_PER_PROJECT)
            .map((sprint) => ({
              sprintId: sprint.id,
              name: sprint.name,
              startAt: sprint.start_at,
              endAt: sprint.end_at,
              status: sprintStatus(sprint.start_at, sprint.end_at, now),
              hasBoard: sprint.board_id !== null,
            }));

          const projectBoards = (boardsByProject.get(project.id) ?? [])
            .slice(0, MAX_BOARDS_PER_PROJECT)
            .map((board) => ({
              boardId: board.id,
              name: board.name,
              columnCount: columnCounts.get(board.id) ?? 0,
              taskCount: taskCounts.get(board.id) ?? 0,
            }));

          return {
            project: {
              projectId: project.id,
              name: project.name,
              tagline: project.tagline,
              status: project.status,
              projectCode: project.project_code,
              techStack: project.tech_stack ?? [],
              startDate: project.start_date,
              endDate: project.end_date,
              updatedAt: project.updated_at,
            },
            myRole: role,
            myPermissions: {
              kanban: scope.permissions.kanban,
              projects: scope.permissions.projects,
              canReadTasks: canReadProjectTasks(scope),
              canManageTasks: canManageTasks(scope.roleId),
              isTeamLeader: role === "team_leader",
            },
            sprints: projectSprints,
            boards: projectBoards,
          };
        });

        return { data: { projects: contextProjects } };
      }),
  });

  const listSprintsSchema = z.object({
    projectId: idSchema,
    status: z.enum(["all", "active", "upcoming", "past"]).optional(),
    fields: fieldsSchema,
    cursor: cursorSchema,
    limit: limitSchema,
  });

  const listSprints = tool({
    description:
      "List a project's sprints newest first with status, board availability and open task counts. Filter by status. Paginated.",
    inputSchema: listSprintsSchema,
    execute: async (input: z.infer<typeof listSprintsSchema>) =>
      runTool<Record<string, unknown>>(async () => {
        assertProjectRead(scope);
        assertProjectAccess(scope, input.projectId);

        const limit = parseLimit(input.limit, DEFAULT_PROJECT_LIMIT);
        const offset = decodeCursor(input.cursor);
        const supabase = await createClientServerComponent();
        const nowIso = new Date().toISOString();

        let query = supabase
          .from("kanban_sprints")
          .select(SPRINT_COLUMNS)
          .eq("project_id", input.projectId);

        if (input.status === "active") {
          query = query.lte("start_at", nowIso).gte("end_at", nowIso);
        } else if (input.status === "upcoming") {
          query = query.gt("start_at", nowIso);
        } else if (input.status === "past") {
          query = query.lt("end_at", nowIso);
        }

        const { data, error } = await query
          .order("start_at", { ascending: false })
          .range(offset, offset + limit - 1);

        if (error) throw error;

        const sprintIds = data.map((sprint) => sprint.id);
        const taskCounts = new Map<string, number>();
        const myTaskCounts = new Map<string, number>();

        if (sprintIds.length > 0) {
          const { data: tasks, error: taskError } = await supabase
            .from("tasks")
            .select("sprint_id, codev_id")
            .in("sprint_id", sprintIds)
            .eq("is_archive", false)
            .is("deleted_at", null)
            .limit(MAX_SPRINT_TASK_ROWS);

          if (taskError) throw taskError;

          for (const task of tasks) {
            if (!task.sprint_id) continue;

            taskCounts.set(
              task.sprint_id,
              (taskCounts.get(task.sprint_id) ?? 0) + 1,
            );

            if (task.codev_id === scope.codevId) {
              myTaskCounts.set(
                task.sprint_id,
                (myTaskCounts.get(task.sprint_id) ?? 0) + 1,
              );
            }
          }
        }

        const now = Date.now();

        const sprints = data.map((sprint) =>
          pickFields(
            {
              sprintId: sprint.id,
              name: sprint.name,
              startAt: sprint.start_at,
              endAt: sprint.end_at,
              status: sprintStatus(sprint.start_at, sprint.end_at, now),
              boardId: sprint.board_id,
              hasBoard: sprint.board_id !== null,
              taskCount: taskCounts.get(sprint.id) ?? 0,
              myOpenTaskCount: myTaskCounts.get(sprint.id) ?? 0,
            },
            input.fields,
          ),
        );

        return {
          data: { sprints },
          page: pageFrom(offset, data.length, limit),
        };
      }),
  });

  const getBoardSchema = z.object({
    projectId: idSchema,
    sprintId: idSchema,
    include: z.enum(["none", "counts", "compact"]).optional(),
    assigneeId: idSchema.optional(),
    priority: z.array(z.enum(PRIORITIES)).min(1).max(4).optional(),
    columnIds: idsSchema.optional(),
    dueBefore: dateSchema.optional(),
    dueAfter: dateSchema.optional(),
    text: z.string().trim().min(1).max(200).optional(),
    fields: fieldsSchema,
    cursor: cursorSchema,
    limit: limitSchema,
  });

  const getBoard = tool({
    description:
      'Read a sprint board. include none returns columns only, counts returns per-column counts and totals, compact returns paginated compact tasks. Filters: assigneeId ("me" allowed), priority, columnIds, dueBefore, dueAfter, text.',
    inputSchema: getBoardSchema,
    execute: async (input: z.infer<typeof getBoardSchema>) =>
      runTool<Record<string, unknown>>(async () => {
        assertPermission(scope, "kanban");
        assertProjectAccess(scope, input.projectId);

        const supabase = await createClientServerComponent();

        const { data: sprint, error: sprintError } = await supabase
          .from("kanban_sprints")
          .select(SPRINT_COLUMNS)
          .eq("id", input.sprintId)
          .eq("project_id", input.projectId)
          .maybeSingle();

        if (sprintError) throw sprintError;

        if (!sprint) {
          throw new AssistantToolError(
            "NOT_FOUND",
            "Sprint not found in this project.",
            { projectId: input.projectId, sprintId: input.sprintId },
          );
        }

        const sprintSummary = {
          sprintId: sprint.id,
          name: sprint.name,
          startAt: sprint.start_at,
          endAt: sprint.end_at,
        };

        if (!sprint.board_id) {
          return {
            data: {
              sprint: sprintSummary,
              board: null,
              columns: [],
              tasks: [],
              totalTaskCount: 0,
            },
          };
        }

        const { data: board, error: boardError } = await supabase
          .from("kanban_boards")
          .select("id, name, project_id")
          .eq("id", sprint.board_id)
          .maybeSingle();

        if (boardError) throw boardError;

        if (!board) {
          throw new AssistantToolError("NOT_FOUND", "Board not found.", {
            boardId: sprint.board_id,
          });
        }

        const { data: columnRows, error: columnError } = await supabase
          .from("kanban_columns")
          .select("id, name, position")
          .eq("board_id", board.id)
          .order("position", { ascending: true })
          .limit(MAX_BOARD_COLUMNS);

        if (columnError) throw columnError;

        const columns = columnRows.map((column) => ({
          columnId: column.id,
          name: column.name,
          position: column.position,
        }));

        const boardSummary = {
          boardId: board.id,
          name: board.name,
          projectId: board.project_id,
        };

        const include = input.include ?? "compact";

        if (include === "none") {
          return {
            data: {
              sprint: sprintSummary,
              board: boardSummary,
              columns,
              tasks: [],
            },
          };
        }

        const filters: TaskFilters = {
          projectIds: [input.projectId],
          sprintIds: [input.sprintId],
        };

        const assigneeId = resolveMe(input.assigneeId, context);
        if (assigneeId) filters.assigneeIds = [assigneeId];
        if (input.priority?.length) filters.priorities = input.priority;
        if (input.columnIds?.length) filters.columnIds = input.columnIds;
        if (input.dueBefore) filters.dueBefore = input.dueBefore;
        if (input.dueAfter) filters.dueAfter = input.dueAfter;
        if (input.text) filters.text = input.text;

        if (include === "counts") {
          const { rows, totalCount } = await fetchTasks(
            supabase,
            filters,
            MAX_COUNT_ROWS,
            0,
            ORDER_BY.position,
          );

          const counts = new Map<string, number>();

          for (const row of rows) {
            if (!row.kanban_column_id) continue;
            counts.set(
              row.kanban_column_id,
              (counts.get(row.kanban_column_id) ?? 0) + 1,
            );
          }

          return {
            data: {
              sprint: sprintSummary,
              board: boardSummary,
              columns: columns.map((column) => ({
                ...column,
                taskCount: counts.get(column.columnId) ?? 0,
              })),
              totalTaskCount: totalCount ?? rows.length,
            },
          };
        }

        const limit = parseLimit(input.limit, DEFAULT_TASK_LIMIT);
        const offset = decodeCursor(input.cursor);

        const { rows, totalCount } = await fetchTasks(
          supabase,
          filters,
          limit,
          offset,
          ORDER_BY.position,
        );

        const tasks = rows.map((row) =>
          pickFields(taskRecord(row), input.fields),
        );

        return {
          data: {
            sprint: sprintSummary,
            board: boardSummary,
            columns,
            tasks,
          },
          page: pageFrom(offset, rows.length, limit, totalCount ?? undefined),
        };
      }),
  });

  const searchTasksSchema = z.object({
    projectIds: z.array(idSchema).min(1).max(50).optional(),
    sprintIds: z.array(idSchema).min(1).max(50).optional(),
    columnIds: z.array(idSchema).min(1).max(50).optional(),
    assigneeIds: z.array(idSchema).min(1).max(50).optional(),
    priorities: z.array(z.enum(PRIORITIES)).min(1).max(4).optional(),
    dueBefore: dateSchema.optional(),
    dueAfter: dateSchema.optional(),
    updatedSince: dateSchema.optional(),
    text: z.string().trim().min(1).max(200).optional(),
    orderBy: z
      .enum(["dueDate", "updatedAt", "createdAt", "position"])
      .optional(),
    aggregate: z
      .enum(["none", "byColumn", "byAssignee", "byPriority", "byProject"])
      .optional(),
    fields: fieldsSchema,
    cursor: cursorSchema,
    limit: limitSchema,
  });

  const searchTasks = tool({
    description:
      'Search open tasks across projects with filters and optional aggregates. aggregate none returns paginated compact tasks; byColumn, byAssignee, byPriority or byProject return counts and task ids only. assigneeIds accepts "me".',
    inputSchema: searchTasksSchema,
    execute: async (input: z.infer<typeof searchTasksSchema>) =>
      runTool<Record<string, unknown>>(async () => {
        assertPermission(scope, "kanban");

        const limit = parseLimit(input.limit, DEFAULT_TASK_LIMIT);
        const offset = decodeCursor(input.cursor);
        const aggregate = input.aggregate ?? "none";
        const filters: TaskFilters = {};

        if (input.projectIds?.length) {
          for (const projectId of input.projectIds) {
            assertProjectAccess(scope, projectId);
          }
          filters.projectIds = input.projectIds;
        } else if (scope.projectIds !== null) {
          if (scope.projectIds.length === 0) {
            return aggregate === "none"
              ? { data: { tasks: [] }, page: pageFrom(0, 0, limit, 0) }
              : {
                  data: {
                    aggregate,
                    counts: [],
                    taskIds: [],
                    totalCount: 0,
                    truncated: false,
                  },
                };
          }
          filters.projectIds = scope.projectIds;
        }

        if (input.sprintIds?.length) filters.sprintIds = input.sprintIds;
        if (input.columnIds?.length) filters.columnIds = input.columnIds;

        if (input.assigneeIds?.length) {
          filters.assigneeIds = input.assigneeIds
            .map((value) => resolveMe(value, context))
            .filter((value): value is string => typeof value === "string");
        }

        if (input.priorities?.length) filters.priorities = input.priorities;
        if (input.dueBefore) filters.dueBefore = input.dueBefore;
        if (input.dueAfter) filters.dueAfter = input.dueAfter;
        if (input.updatedSince) filters.updatedSince = input.updatedSince;
        if (input.text) filters.text = input.text;

        const supabase = await createClientServerComponent();

        if (aggregate !== "none") {
          const { rows, totalCount } = await fetchTasks(
            supabase,
            filters,
            MAX_AGGREGATE_ROWS,
            0,
            ORDER_BY.updatedAt,
          );

          const counts = new Map<string | null, number>();

          for (const row of rows) {
            const key =
              aggregate === "byColumn"
                ? row.kanban_column_id
                : aggregate === "byAssignee"
                  ? row.codev_id
                  : aggregate === "byPriority"
                    ? row.priority
                    : row.project_id;

            counts.set(key, (counts.get(key) ?? 0) + 1);
          }

          const groups = [...counts.entries()]
            .map(([key, count]) => ({ key, count }))
            .sort((left, right) => right.count - left.count);

          return {
            data: {
              aggregate,
              counts: groups,
              taskIds: rows.map((row) => row.id),
              totalCount: totalCount ?? rows.length,
              truncated: (totalCount ?? rows.length) > rows.length,
            },
          };
        }

        const order = ORDER_BY[input.orderBy ?? "updatedAt"];
        const { rows, totalCount } = await fetchTasks(
          supabase,
          filters,
          limit,
          offset,
          order,
        );

        const tasks = rows.map((row) =>
          pickFields(taskRecord(row), input.fields),
        );

        return {
          data: { tasks },
          page: pageFrom(offset, rows.length, limit, totalCount ?? undefined),
        };
      }),
  });

  const getMyWorkSchema = z.object({
    projectIds: z.array(idSchema).min(1).max(50).optional(),
    sprintIds: z.array(idSchema).min(1).max(50).optional(),
    horizonDays: z.number().int().min(1).max(MAX_HORIZON_DAYS).optional(),
    includeOverdue: z.boolean().optional(),
    limit: limitSchema,
  });

  const getMyWork = tool({
    description:
      'Answer "my tasks" in one call: counts (total, overdue, due today, due this week, by priority, by column), the most urgent top tasks, whether more exist, and suggestions. Filters by projectIds, sprintIds, horizonDays and includeOverdue.',
    inputSchema: getMyWorkSchema,
    execute: async (input: z.infer<typeof getMyWorkSchema>) =>
      runTool<Record<string, unknown>>(async () => {
        assertPermission(scope, "kanban");

        const limit = parseLimit(input.limit, DEFAULT_MY_WORK_LIMIT);
        const horizonDays = input.horizonDays ?? DEFAULT_HORIZON_DAYS;
        const includeOverdue = input.includeOverdue ?? true;
        const filters: TaskFilters = { assigneeIds: [scope.codevId] };

        if (input.projectIds?.length) {
          for (const projectId of input.projectIds) {
            assertProjectAccess(scope, projectId);
          }
          filters.projectIds = input.projectIds;
        } else if (scope.projectIds !== null) {
          if (scope.projectIds.length === 0) {
            return {
              data: {
                counts: {
                  total: 0,
                  overdue: 0,
                  dueToday: 0,
                  dueThisWeek: 0,
                  byPriority: {
                    urgent: 0,
                    high: 0,
                    medium: 0,
                    low: 0,
                    none: 0,
                  },
                  byColumn: [],
                },
                topTasks: [],
                hasMore: false,
                suggestions: ["You are not a member of any project."],
              },
            };
          }
          filters.projectIds = scope.projectIds;
        }

        if (input.sprintIds?.length) filters.sprintIds = input.sprintIds;

        const supabase = await createClientServerComponent();
        const { rows, totalCount } = await fetchTasks(
          supabase,
          filters,
          MAX_MY_WORK_ROWS,
          0,
          ORDER_BY.dueDate,
        );

        const today = new Date();
        const todayIso = isoDate(today);
        const weekEndIso = isoDate(addDays(today, 7));
        const horizonEndIso = isoDate(addDays(today, horizonDays));

        let overdue = 0;
        let dueToday = 0;
        let dueThisWeek = 0;

        const byPriority: Record<string, number> = {
          urgent: 0,
          high: 0,
          medium: 0,
          low: 0,
          none: 0,
        };

        const byColumnCounts = new Map<string, number>();

        for (const row of rows) {
          const due = row.due_date;

          if (due) {
            if (due < todayIso) overdue += 1;
            if (due === todayIso) dueToday += 1;
            if (due >= todayIso && due <= weekEndIso) dueThisWeek += 1;
          }

          const priorityKey =
            row.priority && row.priority in byPriority
              ? row.priority
              : "none";
          byPriority[priorityKey] = (byPriority[priorityKey] ?? 0) + 1;

          if (row.kanban_column_id) {
            byColumnCounts.set(
              row.kanban_column_id,
              (byColumnCounts.get(row.kanban_column_id) ?? 0) + 1,
            );
          }
        }

        const byColumn = [...byColumnCounts.entries()]
          .map(([columnId, count]) => ({ columnId, count }))
          .sort((left, right) => right.count - left.count);

        const candidates = rows.filter((row) => {
          const due = row.due_date;
          const isOverdue = due !== null && due < todayIso;

          if (isOverdue && !includeOverdue) return false;

          return due === null || due <= horizonEndIso;
        });

        candidates.sort((left, right) =>
          compareMyTasks(left, right, todayIso),
        );

        const topTasks = candidates.slice(0, limit).map(taskRecord);
        const hasMore = candidates.length > topTasks.length;
        const total = totalCount ?? rows.length;

        return {
          data: {
            counts: {
              total,
              overdue,
              dueToday,
              dueThisWeek,
              byPriority,
              byColumn,
            },
            topTasks,
            hasMore,
            suggestions: buildMyWorkSuggestions({
              total,
              overdue,
              dueToday,
              dueThisWeek,
              byPriority,
              hasMore,
            }),
          },
        };
      }),
  });

  const getTaskSchema = z.object({
    taskId: idSchema,
    include: z
      .array(
        z.enum(["comments", "checklist", "activity", "attachments", "full"]),
      )
      .min(1)
      .max(5)
      .optional(),
  });

  const getTask = tool({
    description:
      "Read one task. Compact by default and always includes the version. include adds comments, checklist, activity, attachments or full details.",
    inputSchema: getTaskSchema,
    execute: async (input: z.infer<typeof getTaskSchema>) =>
      runTool<Record<string, unknown>>(async () => {
        assertPermission(scope, "kanban");

        const supabase = await createClientServerComponent();

        const { data: task, error } = await supabase
          .from("tasks")
          .select(TASK_DETAIL_COLUMNS)
          .eq("id", input.taskId)
          .is("deleted_at", null)
          .maybeSingle();

        if (error) throw error;

        if (!task) {
          throw new AssistantToolError("NOT_FOUND", "Task not found.", {
            taskId: input.taskId,
          });
        }

        assertTaskProject(scope, task.project_id);

        const include = new Set(input.include ?? []);
        const includeAll = include.has("full");

        const detail: Record<string, unknown> = {
          taskId: task.id,
          title: task.title,
          projectId: task.project_id,
          sprintId: task.sprint_id,
          boardId: task.board_id,
          columnId: task.kanban_column_id,
          assigneeId: task.codev_id,
          priority: task.priority,
          type: task.type,
          difficulty: task.difficulty,
          points: task.points,
          dueDate: task.due_date,
          labels: task.labels,
          isArchived: task.is_archive,
          createdAt: task.created_at,
          updatedAt: task.updated_at,
          version: task.version,
        };

        if (includeAll) {
          detail.description = task.description;
          detail.createdBy = task.created_by;
          detail.prLink = task.pr_link;
          detail.sidekickIds = task.sidekick_ids ?? [];
          detail.skillCategoryId = task.skill_category_id;
          detail.approvedAt = task.approved_at;
          detail.position = task.position;
          detail.deadline = task.deadline;
        }

        const data: Record<string, unknown> = { task: detail };

        if (includeAll || include.has("comments")) {
          const { data: comments, error: commentError } = await supabase
            .from("tasks_comments")
            .select("id, author_id, content, created_at, parent_comment_id")
            .eq("task_id", task.id)
            .order("created_at", { ascending: true })
            .limit(MAX_TASK_COMMENTS);

          if (commentError) throw commentError;

          data.comments = comments.map((comment) => ({
            commentId: comment.id,
            authorId: comment.author_id,
            content: comment.content,
            parentCommentId: comment.parent_comment_id,
            createdAt: comment.created_at,
          }));
        }

        if (includeAll || include.has("checklist")) {
          const { data: checklist, error: checklistError } = await supabase
            .from("task_checklist_items")
            .select("id, label, done, position")
            .eq("task_id", task.id)
            .order("position", { ascending: true })
            .limit(MAX_TASK_CHECKLIST);

          if (checklistError) throw checklistError;

          data.checklist = checklist.map((item) => ({
            itemId: item.id,
            label: item.label,
            done: item.done,
            position: item.position,
          }));
        }

        if (includeAll || include.has("activity")) {
          const { data: activity, error: activityError } = await supabase
            .from("task_activity")
            .select("id, actor_id, type, old_value, new_value, created_at")
            .eq("task_id", task.id)
            .order("created_at", { ascending: false })
            .limit(MAX_TASK_ACTIVITY);

          if (activityError) throw activityError;

          data.activity = activity.map((entry) => ({
            activityId: entry.id,
            actorId: entry.actor_id,
            type: entry.type,
            oldValue: entry.old_value,
            newValue: entry.new_value,
            createdAt: entry.created_at,
          }));
        }

        if (includeAll || include.has("attachments")) {
          data.attachments = [];
        }

        return { data };
      }),
  });

  const getActivitySchema = z.object({
    projectId: idSchema.optional(),
    taskId: idSchema.optional(),
    actorId: idSchema.optional(),
    since: dateSchema.optional(),
    types: z
      .array(z.string().trim().min(1).max(60))
      .min(1)
      .max(20)
      .optional(),
    cursor: cursorSchema,
    limit: limitSchema,
  });

  const getActivity = tool({
    description:
      'Read the task activity feed. Filter by projectId, taskId, actorId ("me" allowed), since and types. Paginated newest first.',
    inputSchema: getActivitySchema,
    execute: async (input: z.infer<typeof getActivitySchema>) =>
      runTool<Record<string, unknown>>(async () => {
        assertProjectRead(scope);

        const limit = parseLimit(input.limit, DEFAULT_TASK_LIMIT);
        const offset = decodeCursor(input.cursor);
        const supabase = await createClientServerComponent();

        let query = supabase
          .from("task_activity")
          .select(
            "id, task_id, project_id, actor_id, type, old_value, new_value, created_at",
          );

        if (input.projectId) {
          assertProjectAccess(scope, input.projectId);
          query = query.eq("project_id", input.projectId);
        }

        if (input.taskId) {
          const projectId = await loadTaskProject(supabase, input.taskId);
          assertTaskProject(scope, projectId);
          query = query.eq("task_id", input.taskId);
        }

        const actorId = resolveMe(input.actorId, context);
        if (actorId) query = query.eq("actor_id", actorId);
        if (input.since) query = query.gte("created_at", input.since);
        if (input.types?.length) query = query.in("type", input.types);

        if (!input.projectId && !input.taskId && scope.projectIds !== null) {
          if (scope.projectIds.length === 0) {
            return {
              data: { activity: [] },
              page: pageFrom(0, 0, limit),
            };
          }
          query = query.in("project_id", scope.projectIds);
        }

        const { data, error } = await query
          .order("created_at", { ascending: false })
          .order("id", { ascending: true })
          .range(offset, offset + limit - 1);

        if (error) throw error;

        const activity = data.map((entry) => ({
          activityId: entry.id,
          taskId: entry.task_id,
          projectId: entry.project_id,
          actorId: entry.actor_id,
          type: entry.type,
          oldValue: entry.old_value,
          newValue: entry.new_value,
          createdAt: entry.created_at,
        }));

        return {
          data: { activity },
          page: pageFrom(offset, data.length, limit),
        };
      }),
  });

  const listApplicantsSchema = z.object({
    status: z.enum(APPLICANT_STATUS_VALUES).optional(),
    active: z.boolean().optional(),
    search: z
      .string()
      .trim()
      .min(1)
      .max(MAX_APPLICANT_SEARCH)
      .optional(),
    limit: z.number().int().min(1).max(MAX_APPLICANT_LIMIT).optional(),
    cursor: cursorSchema,
  });

  const listApplicants = tool({
    description:
      "List applicants in the review pipeline as compact rows for full-access admins with the applicants permission. Filter by status or the active pipeline (default), search name or email, limit and cursor. Returns per-status and active counts, the filtered total and page. Rows omit address, phone and about.",
    inputSchema: listApplicantsSchema,
    execute: async (input: z.infer<typeof listApplicantsSchema>) =>
      runTool<Record<string, unknown>>(async () => {
        if (!scope.hasFullAccess) {
          throw new AssistantToolError(
            "FORBIDDEN_ROLE",
            "Applicant review requires full access.",
          );
        }

        assertPermission(scope, "applicants");

        const limit = Math.min(
          MAX_APPLICANT_LIMIT,
          parseLimit(input.limit, DEFAULT_APPLICANT_LIMIT),
        );
        const offset = decodeCursor(input.cursor);
        const active = input.active ?? true;
        const search = input.search ? sanitizeText(input.search) : "";
        const supabase = await createClientServerComponent();

        let query = supabase
          .from("codev")
          .select(APPLICANT_CODEV_COLUMNS, { count: "exact" });

        if (input.status) {
          query = query.eq("application_status", input.status);
        } else {
          query = query.in(
            "application_status",
            active
              ? [...ACTIVE_APPLICANT_STATUS_VALUES]
              : [...APPLICANT_STATUS_VALUES],
          );
        }

        if (search) {
          query = query.or(
            "first_name.ilike.%" +
              search +
              "%,last_name.ilike.%" +
              search +
              "%,email_address.ilike.%" +
              search +
              "%",
          );
        }

        const { data, error, count } = await query
          .order("date_applied", { ascending: false })
          .order("id", { ascending: true })
          .range(offset, offset + limit - 1);

        if (error) throw error;

        const [statusCounts, details] = await Promise.all([
          loadApplicantStatusCounts(supabase),
          loadApplicantDetails(
            supabase,
            data.map((row) => row.id),
          ),
        ]);

        const activeCount = ACTIVE_APPLICANT_STATUS_VALUES.reduce(
          (sum, status) => sum + statusCounts[status],
          0,
        );

        const applicants = data.map((row) => {
          const detail = details.get(row.id) ?? null;

          return {
            applicantId: row.id,
            fullName: [row.first_name, row.last_name].filter(Boolean).join(" "),
            email: row.email_address,
            status: row.application_status,
            position: row.display_position,
            yearsOfExperience: row.years_of_experience,
            techStack: row.tech_stacks ?? [],
            dateApplied: row.date_applied,
            liveUrl: row.portfolio_website,
            testTaken: detail?.test_taken ?? null,
            quizScore: detail?.quiz_score ?? null,
            quizTotal: detail?.quiz_total ?? null,
            quizPassed: detail?.quiz_passed ?? null,
            commitmentSignedAt: detail?.commitment_signed_at ?? null,
            canDoMobile: detail?.can_do_mobile ?? null,
            waitlistEnteredAt:
              row.application_status === "waitlist"
                ? (detail?.updated_at ?? null)
                : null,
          };
        });

        return {
          data: {
            applicants,
            statusCounts,
            activeCount,
            activeStatuses: [...ACTIVE_APPLICANT_STATUS_VALUES],
            filteredTotal: count ?? applicants.length,
          },
          page: pageFrom(offset, applicants.length, limit, count ?? undefined),
        };
      }),
  });

  return {
    whoami,
    listProjects,
    getProjectContext,
    listSprints,
    getBoard,
    searchTasks,
    getMyWork,
    getTask,
    getActivity,
    listApplicants,
  };
}
