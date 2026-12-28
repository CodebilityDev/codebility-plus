"use server";

import { updateTag } from "next/cache";
import { revalidatePath } from "next/cache";
import { CANDIDATE_COLUMNS, CANDIDATE_PAGE_SIZE } from "@/constants/home/projects/projects";
import {
  CACHE_TAGS,
  expireCodevCaches,
  kanbanBoardTag,
} from "@/lib/global/cache-tags";
import { authorize } from "@/lib/global/authorize";
import { requireProjectAccess } from "@/lib/global/permissions";
import { createClientServerComponent } from "@/lib/global/supabase-server";
import type {
  ContributorCandidatePage,
  ContributorRemovalImpact,
} from "@/types/home/projects/projects";
import { z } from "zod";

type ServerClient = Awaited<ReturnType<typeof createClientServerComponent>>;

const projectIdSchema = z.string().min(1);
const codevIdSchema = z.string().min(1);
const contributorIdsSchema = z.array(codevIdSchema);
const searchQuerySchema = z.string();
const removalReasonSchema = z.string().trim().max(500);

const selectableContributorQuery = <Columns extends string>(
  supabase: ServerClient,
  columns: Columns,
) =>
  supabase
    .from("codev")
    .select(columns)
    .eq("application_status", "passed")
    .not("role_id", "is", null)
    .neq("role_id", 7);

export async function searchContributorCandidates(
  query: string,
  page: number,
): Promise<ContributorCandidatePage> {
  const term = searchQuerySchema.parse(query).trim();
  const pageNumber = z.number().int().min(0).parse(page);

  await authorize("projects");

  const supabase = await createClientServerComponent();

  let candidateQuery = selectableContributorQuery(supabase, CANDIDATE_COLUMNS);

  if (term) {
    const pattern = `%${term}%`;

    candidateQuery = candidateQuery.or(
      `first_name.ilike.${pattern},last_name.ilike.${pattern},username.ilike.${pattern}`,
    );
  }

  const from = pageNumber * CANDIDATE_PAGE_SIZE;

  const { data, error } = await candidateQuery
    .order("first_name", { ascending: true })
    .order("id", { ascending: true })
    .range(from, from + CANDIDATE_PAGE_SIZE);

  if (error) throw error;

  const hasMore = data.length > CANDIDATE_PAGE_SIZE;

  const rows = data.slice(0, CANDIDATE_PAGE_SIZE).flatMap((row) =>
    row.roles
      ? [
          {
            id: row.id,
            firstName: row.first_name,
            lastName: row.last_name,
            imageUrl: row.image_url,
            displayPosition: row.display_position,
            username: row.username,
            roleName: row.roles.name,
          },
        ]
      : [],
  );

  return { rows, hasMore };
}

export async function addContributors(
  projectId: string,
  codevIds: string[],
): Promise<void> {
  const id = projectIdSchema.parse(projectId);
  const ids = [...new Set(contributorIdsSchema.parse(codevIds))];

  await authorize("projects");
  await requireProjectAccess(id, "team_leader");

  const supabase = await createClientServerComponent();

  if (ids.length > 0) {
    const { data: selectable, error: selectableError } =
      await selectableContributorQuery(supabase, "id").in("id", ids);

    if (selectableError) throw selectableError;

    if (selectable.length !== ids.length) {
      throw new Error("One or more contributors are not selectable");
    }
  }

  const { data: members, error: membersError } = await supabase
    .from("project_members")
    .select("codev_id")
    .eq("project_id", id);

  if (membersError) throw membersError;

  const memberIds = new Set(members.map((member) => member.codev_id));
  const newIds = ids.filter((codevId) => !memberIds.has(codevId));

  if (newIds.length > 0) {
    const { error: insertError } = await supabase.from("project_members").insert(
      newIds.map((codevId) => ({
        project_id: id,
        codev_id: codevId,
        role: "member",
        joined_at: new Date().toISOString(),
      })),
    );

    if (insertError) throw insertError;
  }

  updateTag(`${CACHE_TAGS.projectDetail}-${id}`);
  updateTag(CACHE_TAGS.members);
}

export async function getContributorRemovalImpact(
  projectId: string,
  codevId: string,
): Promise<ContributorRemovalImpact> {
  const id = projectIdSchema.parse(projectId);
  const contributorId = codevIdSchema.parse(codevId);

  await authorize("projects");
  await requireProjectAccess(id, "team_leader");

  const supabase = await createClientServerComponent();

  const { data: member, error: memberError } = await supabase
    .from("project_members")
    .select("role")
    .eq("project_id", id)
    .eq("codev_id", contributorId)
    .maybeSingle();

  if (memberError) throw memberError;
  if (!member) throw new Error("Project member not found");

  const { data: boards, error: boardsError } = await supabase
    .from("kanban_boards")
    .select("id")
    .eq("project_id", id);

  if (boardsError) throw boardsError;

  const boardIds = boards.map((board) => board.id);
  const columns: { id: string; name: string }[] = [];

  if (boardIds.length > 0) {
    const { data: columnRows, error: columnsError } = await supabase
      .from("kanban_columns")
      .select("id, name")
      .in("board_id", boardIds);

    if (columnsError) throw columnsError;

    columns.push(...columnRows);
  }

  const doneColumnIds = new Set(
    columns
      .filter((column) =>
        ["done", "completed"].includes(column.name.trim().toLowerCase()),
      )
      .map((column) => column.id),
  );
  const activeColumnIds = columns
    .map((column) => column.id)
    .filter((id) => !doneColumnIds.has(id));

  if (columns.length === 0) {
    return {
      activeTaskCount: 0,
      activeTaskNames: [],
      doneTaskCount: 0,
      isTeamLeader: member.role === "team_leader",
    };
  }

  let activeTaskRows: { id: string; title: string }[] = [];

  if (activeColumnIds.length > 0) {
    const { data: activeTasks, error: activeTaskError } = await supabase
      .from("tasks")
      .select("id, title")
      .eq("codev_id", contributorId)
      .eq("is_archive", false)
      .in("kanban_column_id", activeColumnIds)
      .order("title", { ascending: true });

    if (activeTaskError) throw activeTaskError;

    activeTaskRows = activeTasks;
  }

  const { data: projectTasks, error: projectTaskError } = await supabase
    .from("tasks")
    .select("id, is_archive, kanban_column_id")
    .eq("codev_id", contributorId)
    .in("kanban_column_id", columns.map((column) => column.id));

  if (projectTaskError) throw projectTaskError;

  const doneTaskCount = projectTasks.filter(
    (task) =>
      task.is_archive ||
      (task.kanban_column_id !== null && doneColumnIds.has(task.kanban_column_id)),
  ).length;

  return {
    activeTaskCount: activeTaskRows.length,
    activeTaskNames: activeTaskRows.map((task) => task.title),
    doneTaskCount,
    isTeamLeader: member.role === "team_leader",
  };
}

export async function removeContributor(
  projectId: string,
  codevId: string,
  reason = "",
): Promise<void> {
  const id = projectIdSchema.parse(projectId);
  const contributorId = codevIdSchema.parse(codevId);
  const parsedReason = removalReasonSchema.parse(reason);

  await authorize("projects");
  await requireProjectAccess(id, "team_leader");

  const supabase = await createClientServerComponent();

  const { error } = await supabase.rpc("remove_project_member", {
    p_project_id: id,
    p_codev_id: contributorId,
    p_reason: parsedReason.length > 0 ? parsedReason : undefined,
  });

  if (error) throw error;

  updateTag(`${CACHE_TAGS.projectDetail}-${id}`);
  updateTag(kanbanBoardTag(id));
  updateTag(CACHE_TAGS.members);
  await expireCodevCaches();
  revalidatePath("/home/members");
  revalidatePath("/home/members/" + contributorId);
}