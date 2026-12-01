import type {
  MemberAuditEntry,
  MemberListFilters,
  MemberListPage,
  MemberProjectLink,
  MemberProjectOption,
  MemberProfile,
  MemberRoleOption,
  MemberStatusFilter,
} from "@/types/home/members/members";
import { MEMBERS_PAGE_SIZE } from "@/constants/home/members/members";
import {
  getCachedMemberProjects,
  getCachedMemberRoles,
} from "@/lib/home/members/cached";
import { createClientServerComponent } from "@/lib/global/supabase-server";

type ServerClient = Awaited<ReturnType<typeof createClientServerComponent>>;

const MEMBER_LIST_COLUMNS =
  "id, first_name, last_name, email_address, username, image_url, display_position, role_id, internal_status, availability_status, points, roles(name)";

interface MemberListRow {
  id: string;
  first_name: string;
  last_name: string;
  email_address: string;
  username: string | null;
  image_url: string | null;
  display_position: string | null;
  role_id: number | null;
  internal_status: string | null;
  availability_status: boolean | null;
  points: number;
  roles: { name: string } | null;
}

function readNameList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];

  return value.flatMap((item) => {
    if (typeof item === "string") {
      const trimmed = item.trim();

      if (trimmed.startsWith("{") && trimmed.endsWith("}")) {
        try {
          const parsed: unknown = JSON.parse(trimmed);

          if (
            parsed !== null &&
            typeof parsed === "object" &&
            "name" in parsed &&
            typeof parsed.name === "string"
          ) {
            return [parsed.name];
          }
        } catch {
          return [item];
        }
      }

      return [item];
    }

    if (
      item !== null &&
      typeof item === "object" &&
      "name" in item &&
      typeof item.name === "string"
    ) {
      return [item.name];
    }

    return [];
  });
}

const MEMBER_DETAIL_COLUMNS =
  "id, first_name, last_name, email_address, username, image_url, role_id, internal_status, availability_status, application_status, display_position, positions, tech_stacks, headline, about, years_of_experience, phone_number, points, address, github, linkedin, facebook, discord, portfolio_website, date_joined, created_at, roles(name)";

function isActiveMember(
  availabilityStatus: boolean | null,
  internalStatus: string | null,
): boolean {
  return availabilityStatus !== false && internalStatus !== "INACTIVE";
}

function applyStatusFilter<T extends { or: (filter: string) => T }>(
  query: T,
  status: MemberStatusFilter,
): T {
  if (status === "active") {
    return query
      .or("internal_status.is.null,internal_status.neq.INACTIVE")
      .or("availability_status.is.null,availability_status.eq.true");
  }

  if (status === "inactive") {
    return query.or("internal_status.eq.INACTIVE,availability_status.eq.false");
  }

  return query;
}

function cleanSearch(value: string): string {
  return value.replace(/[(),]/g, " ").trim();
}

function applySearch<T extends { or: (filter: string) => T }>(
  query: T,
  search: string,
): T {
  const term = cleanSearch(search);

  if (!term) return query;

  const pattern = "%" + term + "%";

  return query.or(
    "first_name.ilike." +
      pattern +
      ",last_name.ilike." +
      pattern +
      ",email_address.ilike." +
      pattern +
      ",username.ilike." +
      pattern,
  );
}

async function countMembers(
  supabase: ServerClient,
  filters: MemberListFilters,
  status: MemberStatusFilter,
): Promise<number> {
  if (filters.projectId) {
    let query = supabase
      .from("codev")
      .select("id, project_members!inner(project_id)", {
        count: "exact",
        head: true,
      })
      .eq("application_status", "passed");

    query = applySearch(query, filters.q);
    query = applyStatusFilter(query, status);

    if (filters.roleId !== null) query = query.eq("role_id", filters.roleId);

    query = query.eq("project_members.project_id", filters.projectId);

    const { count, error } = await query;

    if (error) throw error;

    return count ?? 0;
  }

  let query = supabase
    .from("codev")
    .select("id", { count: "exact", head: true })
    .eq("application_status", "passed");

  query = applySearch(query, filters.q);
  query = applyStatusFilter(query, status);

  if (filters.roleId !== null) query = query.eq("role_id", filters.roleId);

  const { count, error } = await query;

  if (error) throw error;

  return count ?? 0;
}

export async function getMemberFilterOptions(): Promise<{
  roles: MemberRoleOption[];
  projects: MemberProjectOption[];
}> {
  const [roles, projects] = await Promise.all([
    getCachedMemberRoles(),
    getCachedMemberProjects(),
  ]);

  return { roles, projects };
}

export async function getMembersPage(
  filters: MemberListFilters,
): Promise<MemberListPage> {
  const supabase = await createClientServerComponent();

  const [allCount, activeCount, inactiveCount, options] = await Promise.all([
    countMembers(supabase, filters, "all"),
    countMembers(supabase, filters, "active"),
    countMembers(supabase, filters, "inactive"),
    getMemberFilterOptions(),
  ]);

  const selectedTotal =
    filters.status === "active"
      ? activeCount
      : filters.status === "inactive"
        ? inactiveCount
        : allCount;
  const totalPages = Math.max(1, Math.ceil(selectedTotal / MEMBERS_PAGE_SIZE));
  const page = Math.min(Math.max(1, filters.page), totalPages);
  const from = (page - 1) * MEMBERS_PAGE_SIZE;

  const projectId = filters.projectId;
  const result = projectId
    ? await (async () => {
        let query = supabase
          .from("codev")
          .select(MEMBER_LIST_COLUMNS + ", project_members!inner(project_id)")
          .eq("application_status", "passed");

        query = applySearch(query, filters.q);
        query = applyStatusFilter(query, filters.status);

        if (filters.roleId !== null) {
          query = query.eq("role_id", filters.roleId);
        }

        query = query.eq("project_members.project_id", projectId);

        return query
          .order("first_name", { ascending: true })
          .order("id", { ascending: true })
          .range(from, from + MEMBERS_PAGE_SIZE - 1);
      })()
    : await (async () => {
        let query = supabase
          .from("codev")
          .select(MEMBER_LIST_COLUMNS)
          .eq("application_status", "passed");

        query = applySearch(query, filters.q);
        query = applyStatusFilter(query, filters.status);

        if (filters.roleId !== null) {
          query = query.eq("role_id", filters.roleId);
        }

        return query
          .order("first_name", { ascending: true })
          .order("id", { ascending: true })
          .range(from, from + MEMBERS_PAGE_SIZE - 1);
      })();

  if (result.error) throw result.error;

  const data = result.data as MemberListRow[];
  const memberIds = data.map((member) => member.id);
  const projectCounts = new Map<string, number>();

  if (memberIds.length > 0) {
    const { data: memberships, error: membershipError } = await supabase
      .from("project_members")
      .select("codev_id")
      .in("codev_id", memberIds);

    if (membershipError) throw membershipError;

    for (const membership of memberships) {
      if (!membership.codev_id) continue;
      projectCounts.set(
        membership.codev_id,
        (projectCounts.get(membership.codev_id) ?? 0) + 1,
      );
    }
  }

  return {
    members: data.map((member) => ({
      id: member.id,
      firstName: member.first_name,
      lastName: member.last_name,
      email: member.email_address,
      username: member.username,
      imageUrl: member.image_url,
      displayPosition: member.display_position,
      roleId: member.role_id,
      roleName: member.roles?.name ?? null,
      isActive: isActiveMember(
        member.availability_status,
        member.internal_status,
      ),
      internalStatus: member.internal_status,
      points: member.points,
      projectCount: projectCounts.get(member.id) ?? 0,
    })),
    total: selectedTotal,
    page,
    pageSize: MEMBERS_PAGE_SIZE,
    totalPages,
    counts: { active: activeCount, inactive: inactiveCount, all: allCount },
    roles: options.roles,
    projects: options.projects,
    filters: { ...filters, page },
  };
}

export async function getMemberProjects(
  supabase: ServerClient,
  codevId: string,
): Promise<MemberProjectLink[]> {
  const { data, error } = await supabase
    .from("project_members")
    .select("role, joined_at, projects(id, name, status)")
    .eq("codev_id", codevId)
    .order("joined_at", { ascending: false });

  if (error) throw error;

  return data.flatMap((row) => {
    if (!row.projects) return [];

    return [
      {
        id: row.projects.id,
        name: row.projects.name,
        status: row.projects.status,
        role: row.role,
        joinedAt: row.joined_at,
      },
    ];
  });
}

async function getMemberAudit(
  supabase: ServerClient,
  codevId: string,
): Promise<MemberAuditEntry[]> {
  const { data, error } = await supabase
    .from("member_admin_audit")
    .select("id, action, actor_id, reason, created_at")
    .eq("target_id", codevId)
    .order("created_at", { ascending: false })
    .limit(10);

  if (error) throw error;

  const actorIds = [
    ...new Set(
      data.flatMap((entry) => (entry.actor_id ? [entry.actor_id] : [])),
    ),
  ];

  const actorNames = new Map<string, string>();

  if (actorIds.length > 0) {
    const { data: actors, error: actorError } = await supabase
      .from("codev")
      .select("id, first_name, last_name")
      .in("id", actorIds);

    if (actorError) throw actorError;

    for (const actor of actors) {
      actorNames.set(
        actor.id,
        actor.first_name + " " + actor.last_name,
      );
    }
  }

  return data.map((entry) => ({
    id: entry.id,
    action: entry.action,
    actorName: entry.actor_id ? actorNames.get(entry.actor_id) ?? null : null,
    reason: entry.reason,
    createdAt: entry.created_at,
  }));
}

export async function getMemberDetail(
  codevId: string,
): Promise<MemberProfile | null> {
  const supabase = await createClientServerComponent();

  const { data: member, error } = await supabase
    .from("codev")
    .select(MEMBER_DETAIL_COLUMNS)
    .eq("id", codevId)
    .eq("application_status", "passed")
    .maybeSingle();

  if (error) throw error;
  if (!member) return null;

  const [projects, audit, activeTasks, doneTasks, options] = await Promise.all([
    getMemberProjects(supabase, member.id),
    getMemberAudit(supabase, member.id),
    supabase
      .from("tasks")
      .select("id", { count: "exact", head: true })
      .eq("codev_id", member.id)
      .eq("is_archive", false),
    supabase
      .from("tasks")
      .select("id", { count: "exact", head: true })
      .eq("codev_id", member.id)
      .eq("is_archive", true),
    supabase.from("roles").select("id, name").order("name", { ascending: true }),
  ]);

  if (activeTasks.error) throw activeTasks.error;
  if (doneTasks.error) throw doneTasks.error;
  if (options.error) throw options.error;

  return {
    id: member.id,
    firstName: member.first_name,
    lastName: member.last_name,
    email: member.email_address,
    username: member.username,
    imageUrl: member.image_url,
    roleId: member.role_id,
    roleName: member.roles?.name ?? null,
    isActive: isActiveMember(member.availability_status, member.internal_status),
    points: member.points,
    internalStatus: member.internal_status,
    applicationStatus: member.application_status,
    displayPosition: member.display_position,
    positions: readNameList(member.positions),
    techStacks: readNameList(member.tech_stacks),
    headline: member.headline,
    about: member.about,
    yearsOfExperience: member.years_of_experience,
    phoneNumber: member.phone_number,
    address: member.address,
    github: member.github,
    linkedin: member.linkedin,
    facebook: member.facebook,
    discord: member.discord,
    portfolioWebsite: member.portfolio_website,
    dateJoined: member.date_joined,
    createdAt: member.created_at,
    projects,
    audit,
    activeTaskCount: activeTasks.count ?? 0,
    doneTaskCount: doneTasks.count ?? 0,
    roles: options.data.map((role) => ({ id: role.id, name: role.name })),
  };
}