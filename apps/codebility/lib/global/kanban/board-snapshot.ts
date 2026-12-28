import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/global/supabase";

export type KanbanSnapshotClient = SupabaseClient<Database>;

export interface KanbanSnapshotTask {
  id: string;
  title: string;
  description: string | null;
  columnId: string;
  position: number;
  priority: string | null;
  codevId: string | null;
  dueDate: string | null;
  updatedAt: string | null;
  difficulty: string | null;
  points: number | null;
  type: string | null;
  skillCategoryId: string | null;
  deadline: string | null;
  sidekickIds: string[];
}

export interface KanbanSnapshotColumn {
  id: string;
  name: string;
  position: number;
}

export interface KanbanBoardSnapshot {
  boardId: string;
  boardName: string;
  projectId: string;
  projectName: string;
  sprintId: string;
  sprintName: string | null;
  revision: number;
  columns: KanbanSnapshotColumn[];
  tasks: KanbanSnapshotTask[];
}

const BOARD_SELECT = "id, name, project_id, revision";
const SPRINT_SELECT = "id, name, board_id, project_id";
const PROJECT_SELECT = "id, name";
const COLUMN_SELECT = "id, name, position";
const TASK_SELECT =
  "id, title, description, kanban_column_id, position, priority, codev_id, due_date, updated_at, difficulty, points, type, skill_category_id, deadline, sidekick_ids";

export async function loadBoardProjectId(
  supabase: KanbanSnapshotClient,
  boardId: string,
): Promise<string | null> {
  const { data: board, error: boardError } = await supabase
    .from("kanban_boards")
    .select("id, project_id")
    .eq("id", boardId)
    .maybeSingle();

  if (boardError) throw boardError;
  if (!board) return null;

  const { data: sprint, error: sprintError } = await supabase
    .from("kanban_sprints")
    .select("project_id")
    .eq("board_id", board.id)
    .maybeSingle();

  if (sprintError) throw sprintError;
  if (!sprint) return null;

  return sprint.project_id ?? board.project_id;
}

export async function loadBoardSnapshotByBoardId(
  supabase: KanbanSnapshotClient,
  boardId: string,
): Promise<KanbanBoardSnapshot | null> {
  const { data: board, error: boardError } = await supabase
    .from("kanban_boards")
    .select(BOARD_SELECT)
    .eq("id", boardId)
    .maybeSingle();

  if (boardError) throw boardError;
  if (!board) return null;

  const { data: sprint, error: sprintError } = await supabase
    .from("kanban_sprints")
    .select(SPRINT_SELECT)
    .eq("board_id", board.id)
    .maybeSingle();

  if (sprintError) throw sprintError;
  if (!sprint) return null;

  const projectId = sprint.project_id ?? board.project_id;
  if (!projectId) return null;

  const { data: project, error: projectError } = await supabase
    .from("projects")
    .select(PROJECT_SELECT)
    .eq("id", projectId)
    .maybeSingle();

  if (projectError) throw projectError;
  if (!project) return null;

  const { data: columns, error: columnsError } = await supabase
    .from("kanban_columns")
    .select(COLUMN_SELECT)
    .eq("board_id", board.id)
    .order("position", { ascending: true });

  if (columnsError) throw columnsError;

  const columnIds = columns.map((column) => column.id);
  let tasks: KanbanSnapshotTask[] = [];

  if (columnIds.length > 0) {
    const { data: taskRows, error: tasksError } = await supabase
      .from("tasks")
      .select(TASK_SELECT)
      .in("kanban_column_id", columnIds)
      .eq("is_archive", false)
      .order("position", { ascending: true });

    if (tasksError) throw tasksError;

    tasks = taskRows.flatMap((task) =>
      task.kanban_column_id
        ? [
            {
              id: task.id,
              title: task.title,
              description: task.description,
              columnId: task.kanban_column_id,
              position: Number(task.position),
              priority: task.priority,
              codevId: task.codev_id,
              dueDate: task.due_date,
              updatedAt: task.updated_at,
              difficulty: task.difficulty,
              points: task.points,
              type: task.type,
              skillCategoryId: task.skill_category_id,
              deadline: task.deadline,
              sidekickIds: task.sidekick_ids ?? [],
            },
          ]
        : [],
    );
  }

  return {
    boardId: board.id,
    boardName: board.name,
    projectId,
    projectName: project.name,
    sprintId: sprint.id,
    sprintName: sprint.name,
    revision: board.revision,
    columns: columns.map((column) => ({
      id: column.id,
      name: column.name,
      position: column.position,
    })),
    tasks,
  };
}
