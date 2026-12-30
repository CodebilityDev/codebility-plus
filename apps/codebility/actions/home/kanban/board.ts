"use server";

import { updateTag } from "next/cache";
import {
  DEFAULT_COLUMN_NAMES,
  SPRINT_COLUMNS,
} from "@/constants/home/kanban/kanban";
import {
  CACHE_TAGS,
  kanbanBoardTag,
  kanbanSprintsTag,
} from "@/lib/global/cache-tags";
import type {
  KanbanBoardSnapshot,
  KanbanColumnPage,
  KanbanTaskFilters,
} from "@/types/home/kanban/kanban";
import { authorize } from "@/lib/global/authorize";
import { requireProjectAccess } from "@/lib/global/permissions";
import {
  assertKanbanManager,
  getKanbanAccess,
} from "@/lib/home/kanban/permissions";
import { createClientServerComponent } from "@/lib/global/supabase-server";
import {
  kanbanTaskFiltersSchema,
  loadBoardSnapshot,
  loadKanbanColumnPage,
} from "@/lib/home/kanban/kanban-cached";
import { resolveSprintBoard } from "@/lib/home/kanban/mutation-context";
import { POSITION_GAP } from "@/utils/home/kanban/position";
import { z } from "zod";

const sprintIdSchema = z.string().min(1);
const columnPageInputSchema = z.object({
  sprintId: z.string().min(1),
  columnId: z.string().uuid(),
  cursor: z
    .object({
      position: z.number().finite(),
      id: z.string().uuid(),
    })
    .nullable(),
  filters: kanbanTaskFiltersSchema.optional(),
});

export async function ensureBoardForSprint(
  sprintId: string,
): Promise<{ boardId: string }> {
  const id = sprintIdSchema.parse(sprintId);

  const identity = await authorize("kanban");

  const supabase = await createClientServerComponent();

  const { data: sprint, error: sprintError } = await supabase
    .from("kanban_sprints")
    .select(SPRINT_COLUMNS)
    .eq("id", id)
    .maybeSingle();

  if (sprintError) throw sprintError;
  if (!sprint) throw new Error("Sprint not found");
  if (!sprint.project_id) throw new Error("Sprint not found");

  const access = await getKanbanAccess(identity, sprint.project_id);
  assertKanbanManager(access);

  if (sprint.board_id) return { boardId: sprint.board_id };

  const { data: board, error: boardError } = await supabase
    .from("kanban_boards")
    .insert({ name: sprint.name ?? "Board", project_id: sprint.project_id })
    .select("id")
    .single();

  if (boardError) throw boardError;

  const { error: columnsError } = await supabase.from("kanban_columns").insert(
    DEFAULT_COLUMN_NAMES.map((name, index) => ({
      board_id: board.id,
      name,
      position: (index + 1) * POSITION_GAP,
    })),
  );

  if (columnsError) throw columnsError;

  const { error: linkError } = await supabase
    .from("kanban_sprints")
    .update({ board_id: board.id })
    .eq("id", id);

  if (linkError) throw linkError;

  updateTag(kanbanBoardTag(sprint.project_id));
  updateTag(kanbanSprintsTag(sprint.project_id));
  updateTag(CACHE_TAGS.kanbanProjects);

  return { boardId: board.id };
}

export async function getKanbanSnapshot(
  sprintId: string,
): Promise<KanbanBoardSnapshot | null> {
  const parsed = sprintIdSchema.safeParse(sprintId);
  if (!parsed.success) return null;

  await authorize("kanban");

  const supabase = await createClientServerComponent();
  const context = await resolveSprintBoard(supabase, parsed.data);
  if (!context) return null;

  await requireProjectAccess(context.projectId, "member");

  return loadBoardSnapshot(supabase, parsed.data);
}

export async function getKanbanColumnPage(input: {
  sprintId: string;
  columnId: string;
  cursor: { position: number; id: string } | null;
  filters?: KanbanTaskFilters;
}): Promise<KanbanColumnPage | null> {
  const parsed = columnPageInputSchema.safeParse(input);

  if (!parsed.success) return null;

  await authorize("kanban");

  const supabase = await createClientServerComponent();
  const context = await resolveSprintBoard(supabase, parsed.data.sprintId);

  if (!context) return null;

  await requireProjectAccess(context.projectId, "member");

  const { data: column, error } = await supabase
    .from("kanban_columns")
    .select("id, board_id")
    .eq("id", parsed.data.columnId)
    .maybeSingle();

  if (error) throw error;
  if (column?.board_id !== context.boardId) return null;

  return loadKanbanColumnPage(
    supabase,
    parsed.data.columnId,
    parsed.data.cursor,
    parsed.data.filters,
  );
}
