"use server";

import { z } from "zod";

import { authorize } from "@/lib/global/authorize";
import { requireProjectAccess } from "@/lib/global/permissions";
import { getSkillCategories } from "@/lib/global/skill-categories-cached";
import { createClientServerComponent } from "@/lib/global/supabase-server";
import {
  kanbanTaskFiltersSchema,
  loadBoardSnapshot,
} from "@/lib/home/kanban/kanban-cached";
import { resolveSprintBoard } from "@/lib/home/kanban/mutation-context";
import type {
  AssigneeOption,
  KanbanBoardSnapshot,
  KanbanFilterOptions,
  KanbanTaskFilters,
  SkillCategoryOption,
} from "@/types/home/kanban/kanban";

const boardInputSchema = z.object({
  sprintId: z.string().min(1),
  filters: kanbanTaskFiltersSchema,
});

const projectIdSchema = z.string().min(1);

const ASSIGNEE_COLUMNS =
  "id, first_name, last_name, image_url, display_position, username";

const ASSIGNEE_LIMIT = 200;

function toAssigneeOption(row: {
  id: string;
  first_name: string;
  last_name: string;
  image_url: string | null;
  display_position: string | null;
  username: string | null;
}): AssigneeOption {
  return {
    id: row.id,
    firstName: row.first_name,
    lastName: row.last_name,
    imageUrl: row.image_url,
    displayPosition: row.display_position,
    username: row.username,
  };
}

function toSkillCategoryOption(category: {
  id: string;
  name: string;
}): SkillCategoryOption {
  return { id: category.id, name: category.name };
}

export async function getFilteredKanbanBoard(input: {
  sprintId: string;
  filters: KanbanTaskFilters;
}): Promise<KanbanBoardSnapshot | null> {
  const parsed = boardInputSchema.safeParse(input);

  if (!parsed.success) return null;

  await authorize("kanban");

  const supabase = await createClientServerComponent();
  const context = await resolveSprintBoard(supabase, parsed.data.sprintId);

  if (!context) return null;

  await requireProjectAccess(context.projectId, "member");

  return loadBoardSnapshot(
    supabase,
    parsed.data.sprintId,
    parsed.data.filters,
  );
}

export async function getKanbanFilterOptions(
  projectId: string,
): Promise<KanbanFilterOptions> {
  const id = projectIdSchema.parse(projectId);

  await authorize("kanban");
  await requireProjectAccess(id, "member");

  const supabase = await createClientServerComponent();

  const [{ data, error }, categories] = await Promise.all([
    supabase
      .from("codev")
      .select(`${ASSIGNEE_COLUMNS}, project_members!inner(project_id)`)
      .eq("application_status", "passed")
      .not("role_id", "is", null)
      .neq("role_id", 7)
      .eq("project_members.project_id", id)
      .order("first_name", { ascending: true })
      .limit(ASSIGNEE_LIMIT),
    getSkillCategories(),
  ]);

  if (error) throw error;

  return {
    assignees: data.map(toAssigneeOption),
    skillCategories: categories.map(toSkillCategoryOption),
  };
}
