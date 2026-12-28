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
  TASK_COLUMNS,
} from "@/constants/home/kanban/kanban";
import {
  CACHE_TAGS,
  kanbanBoardTag,
  kanbanSprintsTag,
} from "@/lib/global/cache-tags";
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

const TASKS_PAGE_SIZE = 1000;
const COLUMN_CHUNK_SIZE = 50;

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

  const columnIds = columns.map((column) => column.id);
  if (columnIds.length === 0) return summary;

  for (let index = 0; index < columnIds.length; index += COLUMN_CHUNK_SIZE) {
    const chunk = columnIds.slice(index, index + COLUMN_CHUNK_SIZE);

    for (let from = 0; ; ) {
      const { data: tasks, error: tasksError } = await supabase
        .from("tasks")
        .select("id, points")
        .in("kanban_column_id", chunk)
        .eq("is_archive", false)
        .order("id")
        .range(from, from + TASKS_PAGE_SIZE - 1);

      if (tasksError) throw tasksError;
      if (tasks.length === 0) break;

      summary.cards += tasks.length;
      for (const task of tasks) {
        summary.points += task.points ?? 0;
      }

      from += tasks.length;
    }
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

  const { data: board, error: boardError } = await supabase
    .from("kanban_boards")
    .select(BOARD_COLUMNS)
    .eq("id", sprint.board_id)
    .maybeSingle();

  if (boardError) throw boardError;
  if (!board) return null;

  const projectId = sprint.project_id ?? board.project_id;
  if (!projectId) return null;

  const { data: project, error: projectError } = await supabase
    .from("projects")
    .select(PROJECT_COLUMNS)
    .eq("id", projectId)
    .maybeSingle();

  if (projectError) throw projectError;
  if (!project) return null;

  const { data: columns, error: columnsError } = await supabase
    .from("kanban_columns")
    .select(COLUMN_COLUMNS)
    .eq("board_id", board.id)
    .order("position", { ascending: true });

  if (columnsError) throw columnsError;

  const { data: tasks, error: tasksError } = await supabase
    .from("tasks")
    .select(TASK_COLUMNS)
    .in(
      "kanban_column_id",
      columns.map((column) => column.id),
    )
    .eq("is_archive", false)
    .order("position", { ascending: true });

  if (tasksError) throw tasksError;

  return {
    boardId: board.id,
    boardName: board.name,
    projectId,
    projectName: project.name,
    sprintId: sprint.id,
    sprintName: sprint.name,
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
              description: null,
              columnId: task.kanban_column_id,
              position: task.position,
              priority: task.priority,
              codevId: null,
              dueDate: task.due_date,
              updatedAt: task.updated_at,
              difficulty: null,
              points: null,
              type: null,
              skillCategoryId: null,
              deadline: null,
              sidekickIds: [],
            },
          ]
        : [],
    ),
  };
}
