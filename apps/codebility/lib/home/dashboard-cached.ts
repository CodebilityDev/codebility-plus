import type { SupabaseClient } from "@supabase/supabase-js";
import { cacheLife, cacheTag } from "next/cache";

import { CACHE_TAGS } from "@/lib/global/cache-tags";
import { createClientServerComponent } from "@/lib/global/supabase-server";
import type { Database, Json } from "@/types/global/supabase";
import type {
  HomeActivityItem,
  HomeAnnouncementItem,
  HomeProjectCard,
  HomeTaskItem,
  HomeWelcomeStats,
} from "@/types/home/dashboard";
import {
  PROJECT_STATUS_ORDER,
  getProjectStatusMeta,
} from "@/utils/global/project-status";
import {
  buildTaskHref,
  deriveProjectBadge,
  formatProjectPeriod,
  formatProjectProgress,
  formatRelativeActivityTime,
  formatTaskDueLabel,
  getActivityActionText,
  getActivityColumnId,
  getAvatarColor,
  getInitials,
  isDoneColumn,
  normalizeTaskStatus,
  selectCurrentSprint,
  stripHtmlToText,
} from "@/utils/home/dashboard";

type Client = SupabaseClient<Database>;

const HOME_PROJECT_LIMIT = 3;
const HOME_TASK_LIMIT = 5;
const HOME_ACTIVITY_LIMIT = 6;
const HOME_ANNOUNCEMENT_LIMIT = 3;

async function loadMemberProjectIds(
  supabase: Client,
  userId: string,
): Promise<string[]> {
  const { data, error } = await supabase
    .from("project_members")
    .select("project_id")
    .eq("codev_id", userId);

  if (error) throw error;

  return [
    ...new Set(
      data
        .map((row) => row.project_id)
        .filter((projectId): projectId is string => Boolean(projectId)),
    ),
  ];
}

function readTaskTitle(value: Json | null): string | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return null;
  }

  const title = (value as Record<string, Json>).title;
  return typeof title === "string" && title.trim().length > 0 ? title : null;
}

export async function getHomeWelcomeStats(
  userId: string,
  canViewApplicants: boolean,
): Promise<HomeWelcomeStats> {
  "use cache: private";
  cacheLife("minutes");
  cacheTag(
    CACHE_TAGS.kanbanProjects,
    CACHE_TAGS.projectsList,
    CACHE_TAGS.applicants,
  );

  const supabase = await createClientServerComponent();
  const [projectIds, applicantsResult] = await Promise.all([
    loadMemberProjectIds(supabase, userId),
    canViewApplicants
      ? supabase
          .from("codev")
          .select("id", { count: "exact", head: true })
          .eq("application_status", "applying")
      : null,
  ]);

  if (applicantsResult?.error) throw applicantsResult.error;

  let tasksDueSoon = 0;

  if (projectIds.length > 0) {
    const windowEnd = new Date();
    windowEnd.setUTCDate(windowEnd.getUTCDate() + 7);
    const endDate = windowEnd.toISOString().slice(0, 10);
    const { data: tasks, error: tasksError } = await supabase
      .from("tasks")
      .select("id, kanban_column_id")
      .in("project_id", projectIds)
      .eq("is_archive", false)
      .is("deleted_at", null)
      .or(`deadline.lte.${endDate},due_date.lte.${endDate}`);

    if (tasksError) throw tasksError;

    const columnIds = [
      ...new Set(
        tasks
          .map((task) => task.kanban_column_id)
          .filter((columnId): columnId is string => Boolean(columnId)),
      ),
    ];
    let doneColumnIds = new Set<string>();

    if (columnIds.length > 0) {
      const { data: columns, error: columnsError } = await supabase
        .from("kanban_columns")
        .select("id, name")
        .in("id", columnIds);

      if (columnsError) throw columnsError;
      doneColumnIds = new Set(
        columns
          .filter((column) => isDoneColumn(column.name))
          .map((column) => column.id),
      );
    }

    tasksDueSoon = tasks.filter(
      (task) =>
        !task.kanban_column_id || !doneColumnIds.has(task.kanban_column_id),
    ).length;
  }

  return {
    projectCount: projectIds.length,
    applicantsWaiting: canViewApplicants
      ? (applicantsResult?.count ?? 0)
      : null,
    tasksDueSoon,
  };
}

export async function getHomeProjects(
  userId: string,
): Promise<HomeProjectCard[]> {
  "use cache: private";
  cacheLife("minutes");
  cacheTag(
    CACHE_TAGS.kanbanProjects,
    CACHE_TAGS.projectsList,
    CACHE_TAGS.members,
  );

  const supabase = await createClientServerComponent();
  const projectIds = await loadMemberProjectIds(supabase, userId);
  if (projectIds.length === 0) return [];

  const { data: projects, error: projectsError } = await supabase
    .from("projects")
    .select("id, name, status, project_code, start_date, end_date, updated_at")
    .in("id", projectIds);

  if (projectsError) throw projectsError;

  const topProjects = [...projects]
    .sort((left, right) => {
      const leftOrder =
        PROJECT_STATUS_ORDER[getProjectStatusMeta(left.status).bucket];
      const rightOrder =
        PROJECT_STATUS_ORDER[getProjectStatusMeta(right.status).bucket];
      return leftOrder - rightOrder || left.name.localeCompare(right.name);
    })
    .slice(0, HOME_PROJECT_LIMIT);

  if (topProjects.length === 0) return [];

  const topIds = topProjects.map((project) => project.id);
  const [sprintsResult, boardsResult] = await Promise.all([
    supabase
      .from("kanban_sprints")
      .select("id, name, project_id, board_id, start_at, end_at")
      .in("project_id", topIds),
    supabase
      .from("kanban_boards")
      .select("id, name, project_id, created_at")
      .in("project_id", topIds)
      .order("created_at", { ascending: false }),
  ]);

  if (sprintsResult.error) throw sprintsResult.error;
  if (boardsResult.error) throw boardsResult.error;

  const sprintsByProject = new Map<string, typeof sprintsResult.data>();
  for (const sprint of sprintsResult.data) {
    if (!sprint.project_id) continue;
    const list = sprintsByProject.get(sprint.project_id) ?? [];
    list.push(sprint);
    sprintsByProject.set(sprint.project_id, list);
  }

  const boardsByProject = new Map<string, typeof boardsResult.data>();
  for (const board of boardsResult.data) {
    if (!board.project_id) continue;
    const list = boardsByProject.get(board.project_id) ?? [];
    list.push(board);
    boardsByProject.set(board.project_id, list);
  }

  const now = new Date();
  const choices = topProjects.map((project) => {
    const boards = boardsByProject.get(project.id) ?? [];
    const sprint = selectCurrentSprint(
      sprintsByProject.get(project.id) ?? [],
      now,
    );
    const board =
      (sprint?.board_id
        ? boards.find((entry) => entry.id === sprint.board_id)
        : null) ??
      boards[0] ??
      null;

    return { project, sprint, board };
  });

  const boardIds = [
    ...new Set(
      choices
        .map((choice) => choice.board?.id)
        .filter((boardId): boardId is string => Boolean(boardId)),
    ),
  ];
  const totalsByBoard = new Map<string, number>();
  const doneByBoard = new Map<string, number>();

  if (boardIds.length > 0) {
    const [columnsResult, tasksResult] = await Promise.all([
      supabase
        .from("kanban_columns")
        .select("id, name, board_id")
        .in("board_id", boardIds),
      supabase
        .from("tasks")
        .select("id, board_id, kanban_column_id")
        .in("board_id", boardIds)
        .eq("is_archive", false)
        .is("deleted_at", null),
    ]);

    if (columnsResult.error) throw columnsResult.error;
    if (tasksResult.error) throw tasksResult.error;

    const doneColumnIds = new Set(
      columnsResult.data
        .filter((column) => isDoneColumn(column.name))
        .map((column) => column.id),
    );

    for (const task of tasksResult.data) {
      if (!task.board_id) continue;
      totalsByBoard.set(
        task.board_id,
        (totalsByBoard.get(task.board_id) ?? 0) + 1,
      );
      if (task.kanban_column_id && doneColumnIds.has(task.kanban_column_id)) {
        doneByBoard.set(
          task.board_id,
          (doneByBoard.get(task.board_id) ?? 0) + 1,
        );
      }
    }
  }

  return choices.map(({ project, sprint, board }) => {
    const progressInfo = formatProjectProgress(
      board ? (doneByBoard.get(board.id) ?? 0) : 0,
      board ? (totalsByBoard.get(board.id) ?? 0) : 0,
      Boolean(board),
    );
    const period = sprint
      ? formatProjectPeriod(sprint.start_at, sprint.end_at)
      : formatProjectPeriod(project.start_date, project.end_date);
    const sprintName = sprint?.name?.trim() ?? "";
    const boardName = board?.name.trim() ?? "";
    const sprintLabel =
      sprintName.length > 0
        ? sprintName
        : boardName.length > 0
          ? boardName
          : sprint
            ? "Untitled sprint"
            : "No sprint yet";

    return {
      id: project.id,
      name: project.name,
      badge: deriveProjectBadge(project.name, project.project_code),
      sprint: sprintLabel,
      period: period || "No dates",
      ...progressInfo,
    };
  });
}

export async function getHomeTasks(userId: string): Promise<HomeTaskItem[]> {
  "use cache: private";
  cacheLife("minutes");
  cacheTag(CACHE_TAGS.kanbanProjects);

  const supabase = await createClientServerComponent();
  const { data: tasks, error: tasksError } = await supabase
    .from("tasks")
    .select(
      "id, title, due_date, deadline, kanban_column_id, project_id, sprint_id, updated_at",
    )
    .eq("codev_id", userId)
    .eq("is_archive", false)
    .is("deleted_at", null)
    .order("due_date", { ascending: true, nullsFirst: false })
    .order("updated_at", { ascending: false })
    .limit(HOME_TASK_LIMIT);

  if (tasksError) throw tasksError;
  if (tasks.length === 0) return [];

  const columnIds = [
    ...new Set(
      tasks
        .map((task) => task.kanban_column_id)
        .filter((columnId): columnId is string => Boolean(columnId)),
    ),
  ];
  const projectIds = [
    ...new Set(
      tasks
        .map((task) => task.project_id)
        .filter((projectId): projectId is string => Boolean(projectId)),
    ),
  ];
  const [columnsResult, projectsResult] = await Promise.all([
    columnIds.length > 0
      ? supabase
          .from("kanban_columns")
          .select("id, name")
          .in("id", columnIds)
      : null,
    projectIds.length > 0
      ? supabase.from("projects").select("id, name").in("id", projectIds)
      : null,
  ]);

  if (columnsResult?.error) throw columnsResult.error;
  if (projectsResult?.error) throw projectsResult.error;

  const columnNames = new Map(
    (columnsResult?.data ?? []).map((column) => [column.id, column.name]),
  );
  const projectNames = new Map(
    (projectsResult?.data ?? []).map((project) => [project.id, project.name]),
  );

  return tasks.map((task) => {
    const projectId = task.project_id ?? null;
    const status = normalizeTaskStatus(
      task.kanban_column_id
        ? (columnNames.get(task.kanban_column_id) ?? null)
        : null,
    );

    return {
      id: task.id,
      title: task.title,
      projectId,
      projectName: projectId
        ? (projectNames.get(projectId) ?? "No project")
        : "No project",
      dueLabel: formatTaskDueLabel(task.deadline ?? task.due_date),
      statusLabel: status.label,
      statusTone: status.tone,
      href: buildTaskHref(projectId, task.sprint_id),
    };
  });
}

export async function getHomeActivity(
  userId: string,
): Promise<HomeActivityItem[]> {
  "use cache: private";
  cacheLife("minutes");
  cacheTag(CACHE_TAGS.kanbanProjects);

  const supabase = await createClientServerComponent();
  const projectIds = await loadMemberProjectIds(supabase, userId);
  if (projectIds.length === 0) return [];

  const { data: activity, error: activityError } = await supabase
    .from("task_activity")
    .select(
      "id, task_id, project_id, actor_id, type, old_value, new_value, created_at",
    )
    .in("project_id", projectIds)
    .order("created_at", { ascending: false })
    .order("id", { ascending: true })
    .limit(HOME_ACTIVITY_LIMIT);

  if (activityError) throw activityError;
  if (activity.length === 0) return [];

  const taskIds = [
    ...new Set(activity.map((entry) => entry.task_id).filter(Boolean)),
  ];
  const actorIds = [
    ...new Set(
      activity
        .map((entry) => entry.actor_id)
        .filter((actorId): actorId is string => Boolean(actorId)),
    ),
  ];
  const columnIds = [
    ...new Set(
      activity
        .flatMap((entry) => [
          getActivityColumnId(entry.old_value),
          getActivityColumnId(entry.new_value),
        ])
        .filter((columnId): columnId is string => Boolean(columnId)),
    ),
  ];
  const activityProjectIds = [
    ...new Set(
      activity
        .map((entry) => entry.project_id)
        .filter((projectId): projectId is string => Boolean(projectId)),
    ),
  ];

  const [tasksResult, actorsResult, columnsResult, projectsResult] =
    await Promise.all([
      taskIds.length > 0
        ? supabase.from("tasks").select("id, title").in("id", taskIds)
        : null,
      actorIds.length > 0
        ? supabase
            .from("codev")
            .select("id, first_name, last_name")
            .in("id", actorIds)
        : null,
      columnIds.length > 0
        ? supabase
            .from("kanban_columns")
            .select("id, name")
            .in("id", columnIds)
        : null,
      activityProjectIds.length > 0
        ? supabase
            .from("projects")
            .select("id, name")
            .in("id", activityProjectIds)
        : null,
    ]);

  if (tasksResult?.error) throw tasksResult.error;
  if (actorsResult?.error) throw actorsResult.error;
  if (columnsResult?.error) throw columnsResult.error;
  if (projectsResult?.error) throw projectsResult.error;

  const taskTitles = new Map(
    (tasksResult?.data ?? []).map((task) => [task.id, task.title]),
  );
  const actors = new Map(
    (actorsResult?.data ?? []).map((actor) => [actor.id, actor]),
  );
  const columnNames = new Map(
    (columnsResult?.data ?? []).map((column) => [column.id, column.name]),
  );
  const projectNames = new Map(
    (projectsResult?.data ?? []).map((project) => [project.id, project.name]),
  );
  const now = new Date();

  return activity.map((entry) => {
    const actor = entry.actor_id ? actors.get(entry.actor_id) : undefined;
    const actorName = actor
      ? [actor.first_name, actor.last_name].filter(Boolean).join(" ") ||
        "Someone"
      : "Someone";
    const title =
      taskTitles.get(entry.task_id) ??
      readTaskTitle(entry.new_value) ??
      readTaskTitle(entry.old_value) ??
      "a task";
    const projectName = entry.project_id
      ? (projectNames.get(entry.project_id) ?? "")
      : "";
    const relative = formatRelativeActivityTime(entry.created_at, now);
    const time = projectName
      ? relative
        ? `${relative} · ${projectName}`
        : projectName
      : relative;

    return {
      id: entry.id,
      actor: actorName,
      action: getActivityActionText(
        entry.type,
        title,
        entry.old_value,
        entry.new_value,
        columnNames,
      ),
      time,
      initials: getInitials(actor?.first_name, actor?.last_name),
      avatarColor: getAvatarColor(entry.actor_id ?? entry.id),
    };
  });
}

export async function getHomeAnnouncements(): Promise<HomeAnnouncementItem[]> {
  "use cache: private";
  cacheLife("hours");
  cacheTag(CACHE_TAGS.announcements);

  const supabase = await createClientServerComponent();
  const { data, error } = await supabase
    .from("announcements")
    .select("id, category, title, content, updated_at, created_at")
    .order("updated_at", { ascending: false })
    .limit(HOME_ANNOUNCEMENT_LIMIT);

  if (error) throw error;

  return data.map((row) => {
    const title = row.title?.trim() ?? "";

    return {
      id: String(row.id),
      title: title.length > 0 ? title : "Untitled announcement",
      description: stripHtmlToText(row.content, 150),
      category: row.category,
      updatedAt: row.updated_at ?? row.created_at,
    };
  });
}
