import type { Database } from "@/types/global/supabase";
import type {
  KanbanBoardSnapshot,
  KanbanColumnPage,
  KanbanTask,
  KanbanTaskAssignee,
  KanbanTaskCursor,
  KanbanTaskFilters,
  KanbanTaskTotals,
  ProjectListItem,
  SprintListItem,
  SprintSummary,
} from "@/types/home/kanban/kanban";
import type { SupabaseClient } from "@supabase/supabase-js";
import { cacheLife, cacheTag } from "next/cache";
import { z } from "zod";
import {
  BOARD_COLUMNS,
  COLUMN_COLUMNS,
  PROJECT_COLUMNS,
  SPRINT_COLUMNS,
  TASK_BOARD_COLUMNS,
} from "@/constants/home/kanban/kanban";
import {
  CACHE_TAGS,
  kanbanBoardTag,
  kanbanSprintsTag,
} from "@/lib/global/cache-tags";
import { loadTaskTotalsByColumn } from "@/lib/global/kanban-task-totals";
import { createClientServerComponent } from "@/lib/global/supabase-server";
import { logPerf } from "@/lib/global/timing";
import { normalizeTaskCardColor } from "@/constants/home/kanban/card-colors";
import { normalizeColumnColor } from "@/constants/home/kanban/column-colors";
import {
  escapeKanbanSearchTerm,
  hasActiveKanbanTaskFilters,
  UNASSIGNED_ASSIGNEE_FILTER,
} from "@/utils/home/kanban/filters";

type KanbanClient = SupabaseClient<Database>;

function normalizeOptionalFilter(value: string | null | undefined) {
  const trimmed = value?.trim() ?? "";
  return trimmed.length > 0 ? trimmed : null;
}

export const kanbanTaskFiltersSchema = z.object({
  search: z
    .string()
    .optional()
    .transform((value) => value?.trim() ?? ""),
  assigneeId: z
    .string()
    .nullable()
    .optional()
    .transform(normalizeOptionalFilter),
  priority: z
    .string()
    .nullable()
    .optional()
    .transform(normalizeOptionalFilter),
  difficulty: z
    .string()
    .nullable()
    .optional()
    .transform(normalizeOptionalFilter),
  type: z
    .string()
    .nullable()
    .optional()
    .transform(normalizeOptionalFilter),
  skillCategoryId: z
    .string()
    .nullable()
    .optional()
    .transform(normalizeOptionalFilter),
});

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

  const startedAt = performance.now();
  const snapshot = await loadBoardSnapshot(
    await createClientServerComponent(),
    sprintId,
  );

  logPerf("board.snapshot", startedAt);

  return snapshot;
}

type KanbanTaskRow = Pick<
  Database["public"]["Tables"]["tasks"]["Row"],
  | "id"
  | "title"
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
const FILTERED_TOTALS_PAGE_SIZE = 1000;
const FILTERED_TOTALS_COLUMN_CHUNK_SIZE = 50;

interface TaskFilterBuilder {
  eq(column: string, value: string): TaskFilterBuilder;
  is(column: string, value: null): TaskFilterBuilder;
  ilike(column: string, pattern: string): TaskFilterBuilder;
}

function applyTaskFilters<T>(
  query: T,
  filters?: KanbanTaskFilters | null,
): T {
  if (!filters) return query;

  let builder = query as unknown as TaskFilterBuilder;
  const search = filters.search.trim();

  if (search) {
    builder = builder.ilike("title", "%" + escapeKanbanSearchTerm(search) + "%");
  }

  if (filters.assigneeId === UNASSIGNED_ASSIGNEE_FILTER) {
    builder = builder.is("codev_id", null);
  } else if (filters.assigneeId) {
    builder = builder.eq("codev_id", filters.assigneeId);
  }

  if (filters.priority) {
    builder = builder.eq("priority", filters.priority);
  }

  if (filters.difficulty) {
    builder = builder.eq("difficulty", filters.difficulty);
  }

  if (filters.type) {
    builder = builder.eq("type", filters.type);
  }

  if (filters.skillCategoryId) {
    builder = builder.eq("skill_category_id", filters.skillCategoryId);
  }

  return builder as unknown as T;
}

async function loadFilteredTaskTotalsByColumn(
  supabase: KanbanClient,
  columnIds: string[],
  filters: KanbanTaskFilters,
): Promise<Map<string, KanbanTaskTotals>> {
  const totals = new Map<string, KanbanTaskTotals>();

  for (
    let index = 0;
    index < columnIds.length;
    index += FILTERED_TOTALS_COLUMN_CHUNK_SIZE
  ) {
    const chunk = columnIds.slice(
      index,
      index + FILTERED_TOTALS_COLUMN_CHUNK_SIZE,
    );

    for (let from = 0; ; ) {
      const { data, error } = await applyTaskFilters(
        supabase
          .from("tasks")
          .select("id, kanban_column_id, points")
          .in("kanban_column_id", chunk)
          .eq("is_archive", false),
        filters,
      )
        .order("id")
        .range(from, from + FILTERED_TOTALS_PAGE_SIZE - 1);

      if (error) throw error;
      if (data.length === 0) break;

      for (const task of data) {
        if (!task.kanban_column_id) continue;
        const current = totals.get(task.kanban_column_id) ?? {
          cards: 0,
          points: 0,
        };
        current.cards += 1;
        current.points += task.points ?? 0;
        totals.set(task.kanban_column_id, current);
      }

      from += data.length;
    }
  }

  return totals;
}

interface EmbeddedTaskRow extends KanbanTaskRow {
  task_ticket_codes?: { ticket_code: string | null }[] | null;
  codev?: {
    id: string;
    first_name: string;
    last_name: string;
    image_url: string | null;
    display_position: string | null;
  } | null;
  task_checklist_items?: { done: boolean }[] | null;
}

interface EmbeddedColumnRow {
  id: string;
  name: string;
  position: number;
  updated_at: string | null;
  color: string;
}

interface EmbeddedProjectRow {
  id: string;
  name: string;
  status: string | null;
  project_code: string | null;
  start_date: string | null;
  end_date: string | null;
  kanban_display: boolean | null;
}

interface EmbeddedSprintRow {
  id: string;
  name: string | null;
  start_at: string;
  end_at: string;
  board_id: string | null;
  project_id: string | null;
  kanban_boards: {
    id: string;
    name: string;
    project_id: string | null;
    kanban_columns: EmbeddedColumnRow[] | null;
    projects: EmbeddedProjectRow | null;
  } | null;
}

const BOARD_SPRINT_SELECT = `${SPRINT_COLUMNS}, kanban_boards!kanban_sprints_board_id_fkey(${BOARD_COLUMNS}, kanban_columns(${COLUMN_COLUMNS}), projects!kanban_boards_project_id_fkey(${PROJECT_COLUMNS}))`;

const BOARD_TASK_SELECT = `${TASK_BOARD_COLUMNS}, task_ticket_codes(ticket_code), codev!tasks_codev_id_fkey(id, first_name, last_name, image_url, display_position), task_checklist_items(done)`;

function hydrateTaskRows(taskRows: EmbeddedTaskRow[]): KanbanTask[] {
  return taskRows.flatMap((task) => {
    if (!task.kanban_column_id) return [];

    const checklist = task.task_checklist_items ?? [];
    const ticketCode = task.task_ticket_codes?.find((row) => row.ticket_code);
    const assignee: KanbanTaskAssignee | null =
      task.codev_id && task.codev
        ? {
            id: task.codev.id,
            firstName: task.codev.first_name,
            lastName: task.codev.last_name,
            imageUrl: task.codev.image_url,
            displayPosition: task.codev.display_position,
          }
        : null;

    return [
      {
        id: task.id,
        title: task.title,
        description: null,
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
        ticketCode: ticketCode?.ticket_code ?? null,
        checklistTotal: checklist.length,
        checklistDone: checklist.filter((item) => item.done).length,
        assignee,
      },
    ];
  });
}

export async function loadBoardSnapshot(
  supabase: KanbanClient,
  sprintId: string,
  filters?: KanbanTaskFilters,
): Promise<KanbanBoardSnapshot | null> {
  const activeFilters =
    filters && hasActiveKanbanTaskFilters(filters) ? filters : null;
  const { data: sprintRow, error: sprintError } = await supabase
    .from("kanban_sprints")
    .select(BOARD_SPRINT_SELECT)
    .eq("id", sprintId)
    .maybeSingle();

  if (sprintError) throw sprintError;
  const sprint = sprintRow as unknown as EmbeddedSprintRow | null;
  const board = sprint?.kanban_boards;

  if (!sprint || !board) return null;

  const projectId = sprint.project_id ?? board.project_id;
  if (!projectId) return null;

  let project = board.projects;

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

  const columns = [...(board.kanban_columns ?? [])]
    .sort((first, second) => first.position - second.position)
    .map((column) => ({
      id: column.id,
      name: column.name,
      position: column.position,
      updatedAt: column.updated_at,
      color: normalizeColumnColor(column.color),
    }));
  const columnIds = columns.map((column) => column.id);
  const [totalsByColumn, pageResults] = await Promise.all([
    columnIds.length > 0
      ? activeFilters
        ? loadFilteredTaskTotalsByColumn(supabase, columnIds, activeFilters)
        : loadTaskTotalsByColumn(supabase, columnIds)
      : Promise.resolve(new Map<string, KanbanTaskTotals>()),
    Promise.all(
      columnIds.map((columnId) =>
        applyTaskFilters(
          supabase
            .from("tasks")
            .select(BOARD_TASK_SELECT)
            .eq("kanban_column_id", columnId)
            .eq("is_archive", false),
          activeFilters,
        )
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
    columnIds.map((columnId, index) => [
      columnId,
      (pageResults[index]?.data ?? []) as unknown as EmbeddedTaskRow[],
    ]),
  );
  const allRows = [...pageRowsByColumn.values()].flat();
  const tasks = hydrateTaskRows(allRows);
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
  filters?: KanbanTaskFilters,
): Promise<KanbanColumnPage> {
  const activeFilters =
    filters && hasActiveKanbanTaskFilters(filters) ? filters : null;
  const baseQuery = applyTaskFilters(
    supabase
      .from("tasks")
      .select(BOARD_TASK_SELECT)
      .eq("kanban_column_id", columnId)
      .eq("is_archive", false),
    activeFilters,
  );
  const query = cursor
    ? baseQuery.or(
        "position.gt." +
          String(cursor.position) +
          ",and(position.eq." +
          String(cursor.position) +
          ",id.gt." +
          cursor.id +
          ")",
      )
    : baseQuery;

  const [rowsResult, totalsByColumn] = await Promise.all([
    query
      .order("position", { ascending: true })
      .order("id", { ascending: true })
      .limit(TASKS_PER_COLUMN),
    activeFilters
      ? loadFilteredTaskTotalsByColumn(supabase, [columnId], activeFilters)
      : loadTaskTotalsByColumn(supabase, [columnId]),
  ]);

  if (rowsResult.error) throw rowsResult.error;

  const rows = rowsResult.data as unknown as EmbeddedTaskRow[];
  const tasks = hydrateTaskRows(rows);
  const lastRow = rows[rows.length - 1];
  const totals = totalsByColumn.get(columnId) ?? { cards: 0, points: 0 };

  return {
    tasks,
    nextCursor:
      rows.length >= TASKS_PER_COLUMN && lastRow && totals.cards > rows.length
        ? { position: lastRow.position, id: lastRow.id }
        : null,
    totals,
  };
}
