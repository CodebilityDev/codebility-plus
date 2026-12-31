"use server";

import { z } from "zod";

import {
  KANBAN_LIST_PAGE_SIZE,
  PROJECT_LIST_COLUMNS,
  SPRINT_LIST_COLUMNS,
} from "@/constants/home/kanban/kanban";
import { authorize } from "@/lib/global/authorize";
import {
  getAccessibleProjectIds,
  requireProjectAccess,
} from "@/lib/global/permissions";
import { createClientServerComponent } from "@/lib/global/supabase-server";
import type {
  KanbanListPage,
  ProjectListItem,
  SprintListItem,
} from "@/types/home/kanban/kanban";
import { escapeKanbanSearchTerm } from "@/utils/home/kanban/filters";

const listInputSchema = z.object({
  query: z.string().optional().default(""),
  offset: z.number().int().min(0).optional().default(0),
});

const sprintListInputSchema = listInputSchema.extend({
  projectId: z.string().min(1),
});

function buildSearchFilter(columns: string[], term: string) {
  const pattern = `%${escapeKanbanSearchTerm(term)}%`;
  const quoted = `"${pattern.replace(/[\\"]/g, "\\$&")}"`;

  return columns.map((column) => `${column}.ilike.${quoted}`).join(",");
}

function toProjectListItem(row: {
  id: string;
  name: string;
  status: string | null;
  project_code: string | null;
  start_date: string | null;
  end_date: string | null;
}): ProjectListItem {
  return {
    id: row.id,
    name: row.name,
    status: row.status,
    projectCode: row.project_code,
    startDate: row.start_date,
    endDate: row.end_date,
  };
}

function toSprintListItem(row: {
  id: string;
  name: string | null;
  start_at: string;
  end_at: string;
  board_id: string | null;
}): SprintListItem {
  return {
    id: row.id,
    name: row.name,
    startAt: row.start_at,
    endAt: row.end_at,
    hasBoard: row.board_id !== null,
  };
}

export async function getKanbanProjectsPage(input: {
  query?: string;
  offset?: number;
}): Promise<KanbanListPage<ProjectListItem>> {
  const { query, offset } = listInputSchema.parse(input);
  const term = query.trim();

  await authorize("kanban");

  const accessibleProjectIds = await getAccessibleProjectIds();

  if (accessibleProjectIds !== null && accessibleProjectIds.length === 0) {
    return { items: [], nextOffset: null };
  }

  const supabase = await createClientServerComponent();
  let projectsQuery = supabase.from("projects").select(PROJECT_LIST_COLUMNS);

  if (accessibleProjectIds !== null) {
    projectsQuery = projectsQuery.in("id", accessibleProjectIds);
  }

  if (term) {
    projectsQuery = projectsQuery.or(
      buildSearchFilter(["name", "project_code"], term),
    );
  }

  const { data, error } = await projectsQuery
    .order("name", { ascending: true })
    .order("id", { ascending: true })
    .range(offset, offset + KANBAN_LIST_PAGE_SIZE);

  if (error) throw error;

  const hasMore = data.length > KANBAN_LIST_PAGE_SIZE;

  return {
    items: data.slice(0, KANBAN_LIST_PAGE_SIZE).map(toProjectListItem),
    nextOffset: hasMore ? offset + KANBAN_LIST_PAGE_SIZE : null,
  };
}

export async function getKanbanSprintsPage(input: {
  projectId: string;
  query?: string;
  offset?: number;
}): Promise<KanbanListPage<SprintListItem>> {
  const { projectId, query, offset } = sprintListInputSchema.parse(input);
  const term = query.trim();

  await authorize("kanban");
  await requireProjectAccess(projectId);

  const supabase = await createClientServerComponent();
  let sprintsQuery = supabase
    .from("kanban_sprints")
    .select(SPRINT_LIST_COLUMNS)
    .eq("project_id", projectId);

  if (term) {
    sprintsQuery = sprintsQuery.ilike(
      "name",
      `%${escapeKanbanSearchTerm(term)}%`,
    );
  }

  const { data, error } = await sprintsQuery
    .order("start_at", { ascending: false })
    .order("id", { ascending: true })
    .range(offset, offset + KANBAN_LIST_PAGE_SIZE);

  if (error) throw error;

  const hasMore = data.length > KANBAN_LIST_PAGE_SIZE;

  return {
    items: data.slice(0, KANBAN_LIST_PAGE_SIZE).map(toSprintListItem),
    nextOffset: hasMore ? offset + KANBAN_LIST_PAGE_SIZE : null,
  };
}
