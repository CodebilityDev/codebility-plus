import type {
  ProjectContributor,
  ProjectDetail,
  ProjectListItem,
} from "@/types/home/projects/projects";
import { cacheLife, cacheTag } from "next/cache";
import {
  CONTRIBUTOR_COLUMNS,
  PROJECT_DETAIL_COLUMNS,
  PROJECT_LIST_COLUMNS,
} from "@/constants/home/projects/projects";
import { normalizeProjectRole } from "@/constants/global/permissions";
import { CACHE_TAGS } from "@/lib/global/cache-tags";
import { loadTaskTotalsByColumn } from "@/lib/global/kanban-task-totals";
import { createClientServerComponent } from "@/lib/global/supabase-server";

export async function getCachedProjects(): Promise<ProjectListItem[]> {
  "use cache: private";
  cacheLife("hours");
  cacheTag(CACHE_TAGS.projectsList);

  const supabase = await createClientServerComponent();
  const { data, error } = await supabase
    .from("projects")
    .select(PROJECT_LIST_COLUMNS)
    .order("name", { ascending: true });

  if (error) throw error;

  return data.map((row) => ({
    id: row.id,
    name: row.name,
    tagline: row.tagline,
    status: row.status,
    projectCode: row.project_code,
    mainImage: row.main_image,
    techStack: row.tech_stack,
    startDate: row.start_date,
    endDate: row.end_date,
    updatedAt: row.updated_at,
  }));
}

export async function getCachedProjectMemberCounts(): Promise<
  Record<string, number>
> {
  "use cache: private";
  cacheLife("hours");
  cacheTag(CACHE_TAGS.members, CACHE_TAGS.projectsList);

  const supabase = await createClientServerComponent();
  const counts: Record<string, number> = {};

  for (let from = 0; ; ) {
    const { data, error } = await supabase
      .from("project_members")
      .select("project_id")
      .order("id")
      .range(from, from + 999);

    if (error) throw error;
    if (data.length === 0) break;

    for (const row of data) {
      if (!row.project_id) continue;
      counts[row.project_id] = (counts[row.project_id] ?? 0) + 1;
    }

    from += data.length;
  }

  return counts;
}

export async function getCachedProjectSprintLabels(
  projectIds: string[],
): Promise<Record<string, string>> {
  "use cache: private";
  const scope = [...new Set(projectIds)].sort();
  cacheLife("hours");
  cacheTag(CACHE_TAGS.kanbanProjects);

  const labels: Record<string, string> = {};
  if (scope.length === 0) return labels;

  const supabase = await createClientServerComponent();
  const latestByProject = new Map<
    string,
    { name: string; boardId: string | null }
  >();

  for (let from = 0; ; ) {
    const { data, error } = await supabase
      .from("kanban_sprints")
      .select("id, name, project_id, board_id, start_at")
      .in("project_id", scope)
      .order("start_at", { ascending: false })
      .order("name", { ascending: true })
      .order("id", { ascending: true })
      .range(from, from + 999);

    if (error) throw error;
    if (data.length === 0) break;

    for (const sprint of data) {
      if (!sprint.project_id || latestByProject.has(sprint.project_id)) {
        continue;
      }
      latestByProject.set(sprint.project_id, {
        name: sprint.name ?? "Untitled sprint",
        boardId: sprint.board_id,
      });
    }

    from += data.length;
    if (latestByProject.size === scope.length) break;
  }

  const boardIds = [
    ...new Set(
      [...latestByProject.values()]
        .map((latest) => latest.boardId)
        .filter((boardId): boardId is string => boardId !== null),
    ),
  ];

  if (boardIds.length === 0) {
    for (const [projectId, latest] of latestByProject) {
      labels[projectId] = latest.name;
    }
    return labels;
  }

  const columnBoard = new Map<string, string>();

  for (let from = 0; ; ) {
    const { data, error } = await supabase
      .from("kanban_columns")
      .select("id, board_id")
      .in("board_id", boardIds)
      .order("id", { ascending: true })
      .range(from, from + 999);

    if (error) throw error;
    if (data.length === 0) break;

    for (const column of data) {
      if (column.board_id) columnBoard.set(column.id, column.board_id);
    }

    from += data.length;
  }

  const totalsByColumn = await loadTaskTotalsByColumn(
    supabase,
    [...columnBoard.keys()],
  );
  const cardsByBoard = new Map<string, number>();

  for (const [columnId, totals] of totalsByColumn) {
    const boardId = columnBoard.get(columnId);
    if (!boardId) continue;
    cardsByBoard.set(boardId, (cardsByBoard.get(boardId) ?? 0) + totals.cards);
  }

  for (const [projectId, latest] of latestByProject) {
    const cards = latest.boardId
      ? (cardsByBoard.get(latest.boardId) ?? 0)
      : null;
    labels[projectId] =
      cards === null
        ? latest.name
        : `${latest.name} · ${cards} ${cards === 1 ? "task" : "tasks"}`;
  }

  return labels;
}

export async function getCachedProject(
  projectId: string,
): Promise<ProjectDetail | null> {
  "use cache: private";
  cacheLife("hours");
  cacheTag(`${CACHE_TAGS.projectDetail}-${projectId}`);

  const supabase = await createClientServerComponent();
  const { data, error } = await supabase
    .from("projects")
    .select(PROJECT_DETAIL_COLUMNS)
    .eq("id", projectId)
    .maybeSingle();

  if (error) throw error;
  if (!data) return null;

  return {
    id: data.id,
    name: data.name,
    description: data.description,
    tagline: data.tagline,
    status: data.status,
    projectCode: data.project_code,
    startDate: data.start_date,
    endDate: data.end_date,
    githubLink: data.github_link,
    websiteUrl: data.website_url,
    figmaLink: data.figma_link,
    meetingLink: data.meeting_link,
    mainImage: data.main_image,
    secondaryImage: data.secondary_image,
    gallery: Array.isArray(data.gallery)
      ? data.gallery.filter((item): item is string => typeof item === "string")
      : null,
    techStack: data.tech_stack,
    keyFeatures: Array.isArray(data.key_features)
      ? data.key_features.filter(
          (item): item is string => typeof item === "string",
        )
      : null,
  };
}

export async function getCachedContributors(
  projectId: string,
): Promise<ProjectContributor[]> {
  "use cache: private";
  cacheLife("minutes");
  cacheTag(`${CACHE_TAGS.projectDetail}-${projectId}`);

  const supabase = await createClientServerComponent();
  const { data, error } = await supabase
    .from("project_members")
    .select(CONTRIBUTOR_COLUMNS)
    .eq("project_id", projectId);

  if (error) throw error;

  return data.flatMap((row) => {
    const codev = row.codev;
    if (!codev || !row.codev_id) return [];

    return [
      {
        id: row.id,
        codevId: row.codev_id,
        role: normalizeProjectRole(row.role),
        joinedAt: row.joined_at,
        firstName: codev.first_name,
        lastName: codev.last_name,
        imageUrl: codev.image_url,
        displayPosition: codev.display_position,
        username: codev.username,
      },
    ];
  });
}
