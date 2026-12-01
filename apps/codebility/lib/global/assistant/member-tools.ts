import { tool } from "ai";
import { z } from "zod";

import { canManageTasks, normalizeProjectRole } from "@/constants/global/permissions";
import type {
  AssistantToolSet,
  MemberToolContext,
} from "@/lib/global/assistant/contracts";
import {
  getAccess,
  getAccessibleProjectIds,
  requireProjectAccess,
} from "@/lib/global/permissions";
import { createClientServerComponent } from "@/lib/global/supabase-server";

const PROJECT_LIMIT = 50;
const SPRINT_LIMIT = 20;
const TASK_LIMIT = 200;
const MEMBER_LIMIT = 50;
const POSITION_GAP = 1000;
const PRIORITY_LEVELS = ["urgent", "high", "medium", "low"] as const;

const PROJECT_SUMMARY_COLUMNS =
  "id, name, tagline, status, project_code, tech_stack, start_date, end_date";

const PROJECT_DETAIL_COLUMNS =
  "id, name, description, tagline, status, project_code, start_date, end_date, tech_stack, website_url";

const MEMBER_COLUMNS =
  "id, project_id, codev_id, role, codev(id, first_name, last_name, display_position)";

const SPRINT_COLUMNS = "id, name, start_at, end_at, board_id, project_id";

const BOARD_COLUMNS = "id, name, project_id";

const COLUMN_COLUMNS = "id, name, board_id";

const TASK_BOARD_COLUMNS =
  "id, title, priority, codev_id, due_date, kanban_column_id, position";

const TASK_DETAIL_COLUMNS =
  "id, title, description, priority, codev_id, due_date, updated_at, difficulty, points, type, kanban_column_id";

type MemberSupabase = Awaited<ReturnType<typeof createClientServerComponent>>;

interface TaskLocation {
  task: {
    id: string;
    title: string;
    description: string | null;
    priority: string | null;
    type: string | null;
    difficulty: string | null;
    points: number | null;
    codev_id: string | null;
    due_date: string | null;
    updated_at: string | null;
    kanban_column_id: string | null;
  };
  column: { id: string; name: string; board_id: string | null };
  board: { id: string; name: string; project_id: string | null };
}

function requireTaskManagement(context: MemberToolContext): void {
  if (!context.identity.permissions.kanban) {
    throw new Error('Forbidden: missing permission "kanban"');
  }

  if (!canManageTasks(context.identity.codev?.role_id ?? null)) {
    throw new Error("Forbidden: task management requires an authorized role");
  }
}

function displayName(
  codev: { first_name: string | null; last_name: string | null } | null,
): string {
  return [codev?.first_name, codev?.last_name].filter(Boolean).join(" ");
}

async function loadTaskLocation(
  supabase: MemberSupabase,
  taskId: string,
): Promise<TaskLocation> {
  const { data: task, error } = await supabase
    .from("tasks")
    .select(TASK_DETAIL_COLUMNS)
    .eq("id", taskId)
    .eq("is_archive", false)
    .maybeSingle();

  if (error) throw error;
  if (!task) throw new Error("Task not found");
  if (!task.kanban_column_id) throw new Error("Task is not on a board");

  const { data: column, error: columnError } = await supabase
    .from("kanban_columns")
    .select(COLUMN_COLUMNS)
    .eq("id", task.kanban_column_id)
    .maybeSingle();

  if (columnError) throw columnError;
  if (!column?.board_id) throw new Error("Task column not found");

  const { data: board, error: boardError } = await supabase
    .from("kanban_boards")
    .select(BOARD_COLUMNS)
    .eq("id", column.board_id)
    .maybeSingle();

  if (boardError) throw boardError;
  if (!board?.project_id) throw new Error("Task board not found");

  return { task, column, board };
}

export function buildMemberTools(context: MemberToolContext) {
  const tools = {
    get_my_access: tool({
      description:
        "Report the signed-in member's role, granted permissions, full-access status and the projects they can open. Use before answering questions about what the member may do.",
      inputSchema: z.object({}),
      execute: async () => {
        const [{ roleId, roleName }, accessibleProjectIds] = await Promise.all([
          getAccess(),
          getAccessibleProjectIds(),
        ]);

        return {
          roleId,
          roleName,
          permissions: Object.entries(context.identity.permissions).flatMap(
            ([key, granted]) => (granted ? [key] : []),
          ),
          hasFullAccess: context.identity.hasFullAccess,
          accessibleProjectIds,
          accessibleProjectCount:
            accessibleProjectIds === null ? null : accessibleProjectIds.length,
        };
      },
    }),

    list_projects: tool({
      description:
        "List the projects the signed-in member can open, with safe summary fields. Returns every project when the member has full access.",
      inputSchema: z.object({}),
      execute: async () => {
        const accessibleProjectIds = await getAccessibleProjectIds();

        if (accessibleProjectIds !== null && accessibleProjectIds.length === 0) {
          return { projects: [] };
        }

        const supabase = await createClientServerComponent();
        let query = supabase
          .from("projects")
          .select(PROJECT_SUMMARY_COLUMNS)
          .order("name", { ascending: true })
          .limit(PROJECT_LIMIT);

        if (accessibleProjectIds !== null) {
          query = query.in("id", accessibleProjectIds);
        }

        const { data, error } = await query;

        if (error) throw error;

        return {
          projects: data.map((project) => ({
            id: project.id,
            name: project.name,
            tagline: project.tagline,
            status: project.status,
            projectCode: project.project_code,
            techStack: project.tech_stack ?? [],
            startDate: project.start_date,
            endDate: project.end_date,
          })),
        };
      },
    }),

    get_project: tool({
      description:
        "Read one project with its summary fields and member list. Only works for a project the member belongs to, or for a member with full access.",
      inputSchema: z.object({
          projectId: z
            .string()
            .min(1)
            .describe("Id of the project to read, from list_projects."),
      }),
      execute: async ({ projectId }: { projectId: string }) => {
        await requireProjectAccess(projectId);

        const supabase = await createClientServerComponent();

        const { data: project, error } = await supabase
          .from("projects")
          .select(PROJECT_DETAIL_COLUMNS)
          .eq("id", projectId)
          .maybeSingle();

        if (error) throw error;
        if (!project) throw new Error("Project not found");

        const { data: members, error: memberError } = await supabase
          .from("project_members")
          .select(MEMBER_COLUMNS)
          .eq("project_id", projectId)
          .limit(MEMBER_LIMIT);

        if (memberError) throw memberError;

        return {
          project: {
            id: project.id,
            name: project.name,
            description: project.description,
            tagline: project.tagline,
            status: project.status,
            projectCode: project.project_code,
            startDate: project.start_date,
            endDate: project.end_date,
            techStack: project.tech_stack ?? [],
            websiteUrl: project.website_url,
          },
          memberCount: members.length,
          members: members.flatMap((member) =>
            member.codev_id
              ? [
                  {
                    codevId: member.codev_id,
                    name: displayName(member.codev),
                    role: normalizeProjectRole(member.role),
                    displayPosition: member.codev?.display_position ?? null,
                  },
                ]
              : [],
          ),
        };
      },
    }),

    list_sprints: tool({
      description:
        "List the sprints of a project the member belongs to, newest first.",
      inputSchema: z.object({
          projectId: z
            .string()
            .min(1)
            .describe("Id of the project whose sprints should be listed."),
      }),
      execute: async ({ projectId }: { projectId: string }) => {
        await requireProjectAccess(projectId);

        const supabase = await createClientServerComponent();

        const { data, error } = await supabase
          .from("kanban_sprints")
          .select(SPRINT_COLUMNS)
          .eq("project_id", projectId)
          .order("start_at", { ascending: false })
          .limit(SPRINT_LIMIT);

        if (error) throw error;

        return {
          sprints: data.map((sprint) => ({
            id: sprint.id,
            name: sprint.name,
            startAt: sprint.start_at,
            endAt: sprint.end_at,
            hasBoard: sprint.board_id !== null,
          })),
        };
      },
    }),

    get_board: tool({
      description:
        "Read one sprint board with its columns and tasks grouped by column. The sprint must belong to the given project.",
      inputSchema: z.object({
          projectId: z
            .string()
            .min(1)
            .describe("Id of the project the sprint belongs to."),
          sprintId: z
            .string()
            .min(1)
            .describe("Id of the sprint whose board should be read."),
      }),
      execute: async ({ projectId, sprintId }: { projectId: string; sprintId: string }) => {
        await requireProjectAccess(projectId);

        const supabase = await createClientServerComponent();

        const { data: sprint, error } = await supabase
          .from("kanban_sprints")
          .select(SPRINT_COLUMNS)
          .eq("id", sprintId)
          .maybeSingle();

        if (error) throw error;
        if (!sprint) throw new Error("Sprint not found");
        if (sprint.project_id !== projectId) {
          throw new Error("Sprint does not belong to this project");
        }

        const sprintSummary = {
          id: sprint.id,
          name: sprint.name,
          startAt: sprint.start_at,
          endAt: sprint.end_at,
        };

        if (!sprint.board_id) {
          return { sprint: sprintSummary, board: null, columns: [], tasks: [] };
        }

        const { data: board, error: boardError } = await supabase
          .from("kanban_boards")
          .select(BOARD_COLUMNS)
          .eq("id", sprint.board_id)
          .maybeSingle();

        if (boardError) throw boardError;
        if (!board) throw new Error("Board not found");

        const { data: columns, error: columnError } = await supabase
          .from("kanban_columns")
          .select("id, name, position")
          .eq("board_id", board.id)
          .order("position", { ascending: true })
          .limit(MEMBER_LIMIT);

        if (columnError) throw columnError;

        if (columns.length === 0) {
          return {
            sprint: sprintSummary,
            board: { id: board.id, name: board.name },
            columns: [],
            tasks: [],
          };
        }

        const { data: tasks, error: taskError } = await supabase
          .from("tasks")
          .select(TASK_BOARD_COLUMNS)
          .in(
            "kanban_column_id",
            columns.map((column) => column.id),
          )
          .eq("is_archive", false)
          .order("position", { ascending: true })
          .limit(TASK_LIMIT);

        if (taskError) throw taskError;

        return {
          sprint: sprintSummary,
          board: { id: board.id, name: board.name },
          columns: columns.map((column) => ({
            id: column.id,
            name: column.name,
            position: column.position,
          })),
          tasks: tasks.flatMap((task) =>
            task.kanban_column_id
              ? [
                  {
                    id: task.id,
                    title: task.title,
                    columnId: task.kanban_column_id,
                    priority: task.priority,
                    assigneeId: task.codev_id,
                    dueDate: task.due_date,
                  },
                ]
              : [],
          ),
        };
      },
    }),

    get_task: tool({
      description:
        "Read one task with its column, board and project. Only works when the member can access the project that owns the task.",
      inputSchema: z.object({
          taskId: z
            .string()
            .min(1)
            .describe("Id of the task to read, from get_board."),
      }),
      execute: async ({ taskId }: { taskId: string }) => {
        const supabase = await createClientServerComponent();
        const { task, column, board } = await loadTaskLocation(supabase, taskId);

        if (!board.project_id) throw new Error("Task project not found");

        await requireProjectAccess(board.project_id);

        return {
          task: {
            id: task.id,
            title: task.title,
            description: task.description,
            priority: task.priority,
            type: task.type,
            difficulty: task.difficulty,
            points: task.points,
            assigneeId: task.codev_id,
            dueDate: task.due_date,
            updatedAt: task.updated_at,
          },
          column: { id: column.id, name: column.name },
          board: { id: board.id, name: board.name },
          projectId: board.project_id,
        };
      },
    }),

    move_task: tool({
      description:
        "Move a task to the end of another column on the same board. Requires the kanban permission and a task-manager role. Needs user approval before it runs.",
      inputSchema: z.object({
          taskId: z.string().min(1).describe("Id of the task to move."),
          toColumnId: z
            .string()
            .min(1)
            .describe(
              "Id of the destination column on the same board as the task.",
            ),
      }),
      execute: async ({ taskId, toColumnId }: { taskId: string; toColumnId: string }) => {
        requireTaskManagement(context);

        const supabase = await createClientServerComponent();
        const { task, column, board } = await loadTaskLocation(
          supabase,
          taskId,
        );

        const { data: destination, error: destinationError } = await supabase
          .from("kanban_columns")
          .select(COLUMN_COLUMNS)
          .eq("id", toColumnId)
          .maybeSingle();

        if (destinationError) throw destinationError;
        if (!destination?.board_id) {
          throw new Error("Destination column not found");
        }

        if (destination.board_id !== column.board_id) {
          throw new Error("Destination column is on a different board");
        }

        if (!board.project_id) throw new Error("Task project not found");

        await requireProjectAccess(board.project_id);

        const { data: tail, error: tailError } = await supabase
          .from("tasks")
          .select("position")
          .eq("kanban_column_id", toColumnId)
          .eq("is_archive", false)
          .order("position", { ascending: false })
          .limit(1);

        if (tailError) throw tailError;

        const position = (tail[0]?.position ?? 0) + POSITION_GAP;

        const { error: updateError } = await supabase
          .from("tasks")
          .update({
            kanban_column_id: toColumnId,
            position,
            updated_at: new Date().toISOString(),
          })
          .eq("id", taskId);

        if (updateError) throw updateError;

        return {
          taskId,
          title: task.title,
          fromColumnId: task.kanban_column_id,
          toColumnId,
          toColumnName: destination.name,
          position,
        };
      },
    }),

    update_task: tool({
      description:
        "Update a task's priority, assignee, or both. The assignee must be a member of the task's project. Requires the kanban permission and a task-manager role. Needs user approval before it runs.",
      inputSchema: z.object({
          taskId: z.string().min(1).describe("Id of the task to update."),
          priority: z
            .enum(PRIORITY_LEVELS)
            .optional()
            .describe("New priority: urgent, high, medium or low."),
          assigneeId: z
            .string()
            .min(1)
            .optional()
            .describe(
              "Codev id to assign the task to. Must belong to the task's project.",
            ),
      }),
      execute: async ({
        taskId,
        priority,
        assigneeId,
      }: {
        taskId: string;
        priority?: (typeof PRIORITY_LEVELS)[number];
        assigneeId?: string;
      }) => {
        requireTaskManagement(context);

        if (priority === undefined && assigneeId === undefined) {
          throw new Error("Provide priority or assigneeId");
        }

        const supabase = await createClientServerComponent();
        const { task, board } = await loadTaskLocation(supabase, taskId);

        if (!board.project_id) throw new Error("Task project not found");

        await requireProjectAccess(board.project_id);

        if (assigneeId !== undefined) {
          const { data: member, error: memberError } = await supabase
            .from("project_members")
            .select("id")
            .eq("project_id", board.project_id)
            .eq("codev_id", assigneeId)
            .maybeSingle();

          if (memberError) throw memberError;
          if (!member) throw new Error("Assignee is not a member of this project");
        }

        const { error: updateError } = await supabase
          .from("tasks")
          .update({
            priority: priority ?? task.priority,
            codev_id: assigneeId ?? task.codev_id,
            updated_at: new Date().toISOString(),
          })
          .eq("id", taskId);

        if (updateError) throw updateError;

        return {
          taskId,
          priority: priority ?? task.priority,
          assigneeId: assigneeId ?? task.codev_id,
        };
      },
    }),
  };

  const allowed = new Set<string>(["get_my_access"]);
  const canReadProjects =
    context.identity.permissions.projects || context.identity.permissions.kanban;

  if (canReadProjects) {
    allowed.add("list_projects");
    allowed.add("get_project");
    allowed.add("list_sprints");
  }

  if (context.identity.permissions.kanban) {
    allowed.add("get_board");
    allowed.add("get_task");
    allowed.add("move_task");
    allowed.add("update_task");
  }

  return Object.fromEntries(
    Object.entries(tools).filter(([name]) => allowed.has(name)),
  ) as AssistantToolSet;
}
