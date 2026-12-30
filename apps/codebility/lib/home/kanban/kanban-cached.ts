import type { Database } from "@/types/global/supabase";
import type {
  KanbanBoardSnapshot,
  KanbanColumnPage,
  KanbanTask,
  KanbanTaskAssignee,
  KanbanTaskCursor,
  KanbanTaskTotals,
  ProjectListItem,
  SprintListItem,
  SprintSummary,
} from "@/types/home/kanban/kanban";
import type { SupabaseClient } from "@supabase/supabase-js";
import { cacheLife, cacheTag } from "next/cache";
import {
  BOARD_COLUMNS,
  COLUMN_COLUMNS,
  PROJECT_COLUMNS,
  SPRINT_COLUMNS,
  TASK_DETAIL_COLUMNS,
} from "@/constants/home/kanban/kanban";
import {
  CACHE_TAGS,
  kanbanBoardTag,
  kanbanSprintsTag,
} from "@/lib/global/cache-tags";
import { loadTaskTotalsByColumn } from "@/lib/global/kanban-task-totals";
import { createClientServerComponent } from "@/lib/global/supabase-server";
import { normalizeTaskCardColor } from "@/constants/home/kanban/card-colors";
import { normalizeColumnColor } from "@/constants/home/kanban/column-colors";

type KanbanClient = SupabaseClient<Database>;

export async function getCachedProjects(): Promise<ProjectListItem[]> {
  "use cache: private";
  cacheLife("hours");
  cacheTag(CACHE_TAGS.kanbanProjects);

  const supabase = await createClientServerComponent();
  const { data, error } = await supabase
    .from("projects")
    .select(PROJECT_COLUMNS)
    .order("name", { ascending: true });

  if (error) throw error;

  return data.map((row) => ({
    id: row.id,
    name: row.name,
    status: row.status,
    projectCode: row.project_code,
    startDate: row.start_date,
    endDate: row.end_date,
    kanbanDisplay: row.kanban_display ?? false,
  }));
}

export async function getCachedSprints(
  projectId: string,
): Promise<SprintListItem[]> {
  "use cache: private";
  cacheLife("hours");
  cacheTag(kanbanSprintsTag(projectId));

  const supabase = await createClientServerComponent();
  const { data, error } = await supabase
    .from("kanban_sprints")
    .select(SPRINT_COLUMNS)
    .eq("project_id", projectId)
    .order("start_at", { ascending: false });

  if (error) throw error;

  return data.map((row) => ({
    id: row.id,
    name: row.name,
    startAt: row.start_at,
    endAt: row.end_at,
    hasBoard: row.board_id !== null,
  }));
}

export async function getCachedSprintSummary(
  projectId: string,
): Promise<SprintSummary> {
  "use cache: private";
  cacheLife("hours");
  cacheTag(kanbanSprintsTag(projectId), kanbanBoardTag(projectId));

  const supabase = await createClientServerComponent();
  const { data: sprintRows, error: sprintsError } = await supabase
    .from("kanban_sprints")
    .select("id, board_id")
    .eq("project_id", projectId);

  if (sprintsError) throw sprintsError;

  const boardIds = [
    ...new Set(
      sprintRows
        .map((row) => row.board_id)
        .filter((boardId): boardId is string => boardId !== null),
    ),
  ];

  const summary: SprintSummary = {
    sprints: sprintRows.length,
    ready: sprintRows.filter((row) => row.board_id !== null).length,
    cards: 0,
    points: 0,
  };

  if (boardIds.length === 0) return summary;

  const { data: columns, error: columnsError } = await supabase
    .from("kanban_columns")
    .select("id")
    .in("board_id", boardIds);

  if (columnsError) throw columnsError;

  const totalsByColumn = await loadTaskTotalsByColumn(
    supabase,
    columns.map((column) => column.id),
  );

  for (const totals of totalsByColumn.values()) {
    summary.cards += totals.cards;
    summary.points += totals.points;
  }

  return summary;
}

export async function getBoard(
  sprintId: string,
  projectId: string,
): Promise<KanbanBoardSnapshot | null> {
  "use cache: private";
  cacheLife("hours");
  cacheTag(kanbanBoardTag(projectId));

  return loadBoardSnapshot(await createClientServerComponent(), sprintId);
}

type KanbanTaskRow = Pick<
  Database["public"]["Tables"]["tasks"]["Row"],
  | "id"
  | "title"
  | "description"
  | "kanban_column_id"
  | "position"
  | "priority"
  | "codev_id"
  | "due_date"
  | "updated_at"
  | "version"
  | "difficulty"
  | "points"
  | "type"
  | "skill_category_id"
  | "deadline"
  | "sidekick_ids"
  | "pr_link"
  | "task_variant"
  | "labels"
  | "card_color"
>;

const TASKS_PER_COLUMN = 15;

async function hydrateTaskRows(
  supabase: KanbanClient,
  taskRows: KanbanTaskRow[],
): Promise<KanbanTask[]> {
  const rows = taskRows.filter((task) => task.kanban_column_id);
  const taskIds = rows.map((task) => task.id);
  const assigneeIds = [
    ...new Set(
      rows
        .map((task) => task.codev_id)
        .filter((id): id is string => id !== null),
    ),
  ];

  const [ticketCodesResult, assigneesResult, checklistProgressResult] =
    await Promise.all([
    taskIds.length > 0
      ? supabase
          .from("task_ticket_codes")
          .select("task_id, ticket_code")
          .in("task_id", taskIds)
      : null,
    assigneeIds.length > 0
      ? supabase
          .from("codev")
          .select("id, first_name, last_name, image_url, display_position")
          .in("id", assigneeIds)
      : null,
      taskIds.length > 0
        ? supabase
            .from("task_checklist_items")
            .select("task_id, done")
            .in("task_id", taskIds)
        : null,
  ]);

  if (ticketCodesResult?.error) throw ticketCodesResult.error;
  if (assigneesResult?.error) throw assigneesResult.error;
  if (checklistProgressResult?.error) throw checklistProgressResult.error;

  const ticketCodeByTaskId = new Map<string, string>();

  for (const row of ticketCodesResult?.data ?? []) {
    if (row.task_id && row.ticket_code && !ticketCodeByTaskId.has(row.task_id)) {
      ticketCodeByTaskId.set(row.task_id, row.ticket_code);
    }
  }

  const assigneeById = new Map<string, KanbanTaskAssignee>();

  for (const row of assigneesResult?.data ?? []) {
    assigneeById.set(row.id, {
      id: row.id,
      firstName: row.first_name,
      lastName: row.last_name,
      imageUrl: row.image_url,
      displayPosition: row.display_position,
    });
  }

  const checklistProgressByTaskId = new Map<
    string,
    { done: number; total: number }
  >();

  for (const row of checklistProgressResult?.data ?? []) {
    if (!row.task_id) continue;

    const current = checklistProgressByTaskId.get(row.task_id) ?? {
      done: 0,
      total: 0,
    };

    current.total += 1;
    if (row.done) current.done += 1;
    checklistProgressByTaskId.set(row.task_id, current);
  }

  return rows.flatMap((task) =>
    task.kanban_column_id
      ? [
          {
            id: task.id,
            title: task.title,
            description: task.description,
            columnId: task.kanban_column_id,
            position: task.position,
            priority: task.priority,
            codevId: task.codev_id,
            dueDate: task.due_date,
            updatedAt: task.updated_at,
            version: task.version,
            difficulty: task.difficulty,
            points: task.points,
            type: task.type,
            skillCategoryId: task.skill_category_id,
            deadline: task.deadline,
            sidekickIds: task.sidekick_ids ?? [],
            prLink: task.pr_link ?? null,
            taskVariant:
              task.task_variant === "developer" ? "developer" : "regular",
            cardColor: normalizeTaskCardColor(task.card_color),
            labels: task.labels,
            ticketCode: ticketCodeByTaskId.get(task.id) ?? null,
            checklistTotal: checklistProgressByTaskId.get(task.id)?.total ?? 0,
            checklistDone: checklistProgressByTaskId.get(task.id)?.done ?? 0,
            assignee: task.codev_id
              ? (assigneeById.get(task.codev_id) ?? null)
              : null,
          },
        ]
      : [],
  );
}

export async function loadBoardSnapshot(
  supabase: KanbanClient,
  sprintId: string,
): Promise<KanbanBoardSnapshot | null> {
  const { data: sprint, error: sprintError } = await supabase
    .from("kanban_sprints")
    .select(SPRINT_COLUMNS)
    .eq("id", sprintId)
    .maybeSingle();

  if (sprintError) throw sprintError;
  if (!sprint?.board_id) return null;

  const projectPromise = sprint.project_id
    ? supabase
        .from("projects")
        .select(PROJECT_COLUMNS)
        .eq("id", sprint.project_id)
        .maybeSingle()
    : Promise.resolve({ data: null, error: null });

  const [boardResult, columnsResult, projectResult] = await Promise.all([
    supabase
      .from("kanban_boards")
      .select(BOARD_COLUMNS)
      .eq("id", sprint.board_id)
      .maybeSingle(),
    supabase
      .from("kanban_columns")
      .select(COLUMN_COLUMNS)
      .eq("board_id", sprint.board_id)
      .order("position", { ascending: true }),
    projectPromise,
  ]);

  if (boardResult.error) throw boardResult.error;
  if (!boardResult.data) return null;
  if (columnsResult.error) throw columnsResult.error;
  if (projectResult.error) throw projectResult.error;

  const board = boardResult.data;
  const projectId = sprint.project_id ?? board.project_id;
  if (!projectId) return null;

  let project = projectResult.data;

  if (!project) {
    const { data: fallbackProject, error: projectError } = await supabase
      .from("projects")
      .select(PROJECT_COLUMNS)
      .eq("id", projectId)
      .maybeSingle();

    if (projectError) throw projectError;
    project = fallbackProject;
  }

  if (!project) return null;

  const columns = columnsResult.data.map((column) => ({
    id: column.id,
    name: column.name,
    position: column.position,
    updatedAt: column.updated_at,
    color: normalizeColumnColor(column.color),
  }));
  const columnIds = columns.map((column) => column.id);
  const [totalsByColumn, pageResults] = await Promise.all([
    columnIds.length > 0
      ? loadTaskTotalsByColumn(supabase, columnIds)
      : Promise.resolve(new Map<string, { cards: number; points: number }>()),
    Promise.all(
      columnIds.map((columnId) =>
        supabase
          .from("tasks")
          .select(TASK_DETAIL_COLUMNS)
          .eq("kanban_column_id", columnId)
          .eq("is_archive", false)
          .order("position", { ascending: true })
          .order("id", { ascending: true })
          .limit(TASKS_PER_COLUMN),
      ),
    ),
  ]);

  for (const result of pageResults) {
    if (result.error) throw result.error;
  }

  const pageRowsByColumn = new Map(
    columnIds.map((columnId, index) => [columnId, pageResults[index]?.data ?? []]),
  );
  const allRows = [...pageRowsByColumn.values()].flat();
  const tasks = await hydrateTaskRows(supabase, allRows);
  const taskTotalsByColumn: Record<string, KanbanTaskTotals> = {};
  const nextTaskCursorByColumn: Record<string, KanbanTaskCursor | null> = {};

  for (const column of columns) {
    const totals = totalsByColumn.get(column.id) ?? { cards: 0, points: 0 };
    const rows = pageRowsByColumn.get(column.id) ?? [];
    const lastRow = rows[rows.length - 1];

    taskTotalsByColumn[column.id] = totals;
    nextTaskCursorByColumn[column.id] =
      rows.length >= TASKS_PER_COLUMN && lastRow && totals.cards > rows.length
        ? { position: lastRow.position, id: lastRow.id }
        : null;
  }

  return {
    boardId: board.id,
    boardName: board.name,
    projectId,
    projectName: project.name,
    sprintId: sprint.id,
    sprintName: sprint.name,
    sprintStartAt: sprint.start_at,
    sprintEndAt: sprint.end_at,
    columns,
    tasks,
    taskTotalsByColumn,
    nextTaskCursorByColumn,
  };
}

export async function loadKanbanColumnPage(
  supabase: KanbanClient,
  columnId: string,
  cursor: KanbanTaskCursor | null,
): Promise<KanbanColumnPage> {
  let query = supabase
    .from("tasks")
    .select(TASK_DETAIL_COLUMNS)
    .eq("kanban_column_id", columnId)
    .eq("is_archive", false);

  if (cursor) {
    const position = String(cursor.position);
    query = query.or(
      "position.gt." + position + ",and(position.eq." + position + ",id.gt." + cursor.id + ")",
    );
  }

  const [rowsResult, totalsByColumn] = await Promise.all([
    query
      .order("position", { ascending: true })
      .order("id", { ascending: true })
      .limit(TASKS_PER_COLUMN),
    loadTaskTotalsByColumn(supabase, [columnId]),
  ]);

  if (rowsResult.error) throw rowsResult.error;

  const rows = rowsResult.data;
  const tasks = await hydrateTaskRows(supabase, rows);
  const lastRow = rows[rows.length - 1];

  return {
    tasks,
    nextCursor:
      rows.length >= TASKS_PER_COLUMN && lastRow
        ? { position: lastRow.position, id: lastRow.id }
        : null,
    totals: totalsByColumn.get(columnId) ?? { cards: 0, points: 0 },
  };
}
