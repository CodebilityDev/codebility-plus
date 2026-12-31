"use server";

import { authorize } from "@/lib/global/authorize";
import { requireProjectAccess } from "@/lib/global/permissions";
import { createClientServerComponent } from "@/lib/global/supabase-server";
import type { AssigneeOption } from "@/types/home/kanban/kanban";
import { escapeKanbanSearchTerm } from "@/utils/home/kanban/filters";
import { z } from "zod";

const querySchema = z.string();
const projectIdSchema = z.string().min(1);

const idsSchema = z.array(z.string().min(1));

const membersPageSchema = z.object({
  projectId: projectIdSchema,
  query: querySchema,
  offset: z.number().int().min(0).default(0),
});

const ASSIGNEE_COLUMNS =
  "id, first_name, last_name, image_url, display_position, username";

const ASSIGNEE_LIMIT = 20;

const MEMBERS_PAGE_SIZE = 10;

const MEMBER_SEARCH_COLUMNS = ["first_name", "last_name", "username"];

type ServerSupabase = Awaited<
  ReturnType<typeof createClientServerComponent>
>;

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

function buildMemberSearchFilter(term: string) {
  const pattern = `%${escapeKanbanSearchTerm(term)}%`;
  const quoted = `"${pattern.replace(/[\\"]/g, "\\$&")}"`;

  return MEMBER_SEARCH_COLUMNS.map(
    (column) => `${column}.ilike.${quoted}`,
  ).join(",");
}

function eligibleProjectMembers(
  supabase: ServerSupabase,
  projectId: string,
  term: string,
) {
  let builder = supabase
    .from("codev")
    .select(`${ASSIGNEE_COLUMNS}, project_members!inner(project_id)`)
    .eq("application_status", "passed")
    .not("role_id", "is", null)
    .neq("role_id", 7)
    .eq("project_members.project_id", projectId);

  if (term) {
    builder = builder.or(buildMemberSearchFilter(term));
  }

  return builder;
}

export async function searchAssignees(
  query: string,
  projectId: string,
): Promise<AssigneeOption[]> {
  const term = querySchema.parse(query).trim();
  const id = projectIdSchema.parse(projectId);

  await authorize("kanban");
  await requireProjectAccess(id);

  const supabase = await createClientServerComponent();

  const { data, error } = await eligibleProjectMembers(supabase, id, term)
    .order("first_name", { ascending: true })
    .limit(ASSIGNEE_LIMIT);

  if (error) throw error;

  return data.map(toAssigneeOption);
}

export async function getProjectMembersPage(input: {
  projectId: string;
  query: string;
  offset?: number;
}): Promise<{ members: AssigneeOption[]; nextOffset: number | null }> {
  const { projectId, query, offset } = membersPageSchema.parse(input);
  const term = query.trim();

  await authorize("kanban");
  await requireProjectAccess(projectId);

  const supabase = await createClientServerComponent();

  const { data, error } = await eligibleProjectMembers(
    supabase,
    projectId,
    term,
  )
    .order("first_name", { ascending: true })
    .order("id", { ascending: true })
    .range(offset, offset + MEMBERS_PAGE_SIZE);

  if (error) throw error;

  const hasMore = data.length > MEMBERS_PAGE_SIZE;

  return {
    members: data.slice(0, MEMBERS_PAGE_SIZE).map(toAssigneeOption),
    nextOffset: hasMore ? offset + MEMBERS_PAGE_SIZE : null,
  };
}

export async function getAssigneesByIds(
  ids: string[],
  projectId: string,
): Promise<AssigneeOption[]> {
  const unique = [...new Set(idsSchema.parse(ids))];
  const id = projectIdSchema.parse(projectId);

  if (unique.length === 0) return [];

  await authorize("kanban");
  await requireProjectAccess(id);

  const supabase = await createClientServerComponent();

  const { data, error } = await supabase
    .from("codev")
    .select(ASSIGNEE_COLUMNS)
    .in("id", unique);

  if (error) throw error;

  return data.map(toAssigneeOption);
}
