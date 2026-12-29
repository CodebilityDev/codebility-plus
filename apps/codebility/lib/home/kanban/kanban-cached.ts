import type { Database } from "@/types/global/supabase";
import type {
  KanbanBoardSnapshot,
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

  const [boardResult, columnsResult, tasksResult, projectResult] =
    await Promise.all([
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
      supabase
        .from("tasks")
        .select(TASK_DETAIL_COLUMNS)
        .eq("board_id", sprint.board_id)
        .eq("is_archive", false)
        .order("position", { ascending: true }),
      projectPromise,
    ]);

  if (boardResult.error) throw boardResult.error;
  if (!boardResult.data) return null;
  if (columnsResult.error) throw columnsResult.error;
  if (tasksResult.error) throw tasksResult.error;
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

  return {
    boardId: board.id,
    boardName: board.name,
    projectId,
    projectName: project.name,
    sprintId: sprint.id,
    sprintName: sprint.name,
    columns: columnsResult.data.map((column) => ({
      id: column.id,
      name: column.name,
      position: column.position,
      updatedAt: column.updated_at,
    })),
    tasks: tasksResult.data.flatMap((task) =>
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
            },
          ]
        : [],
    ),
  };
}