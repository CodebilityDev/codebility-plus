import type { Identity } from "@/lib/global/authorize";
import type { PermissionKey } from "@/types/global/permissions";
import { canManageTasks, normalizeProjectRole } from "@/constants/global/permissions";
import { getAccess } from "@/lib/global/permissions";
import { createClientServerComponent } from "@/lib/global/supabase-server";
import { AssistantToolError } from "@/lib/global/assistant/tooling/contracts";
import type {
  AssistantScope,
  AssistantToolContext,
} from "@/lib/global/assistant/tooling/contracts";

export async function createAssistantScope(
  identity: Identity,
): Promise<AssistantScope> {
  const { roleId, roleName, hasFullAccess, permissions } = await getAccess();

  if (!identity.codev) {
    throw new AssistantToolError(
      "FORBIDDEN_ROLE",
      "This account has no member profile.",
    );
  }

  const supabase = await createClientServerComponent();
  const { data, error } = await supabase
    .from("project_members")
    .select("project_id, role")
    .eq("codev_id", identity.codev.id);

  if (error) throw error;

  const projectRoles: Record<string, string> = {};
  const teamIds: string[] = [];

  for (const membership of data) {
    if (!membership.project_id) continue;
    const role = normalizeProjectRole(membership.role);
    projectRoles[membership.project_id] = role;
    if (role === "team_leader") teamIds.push(membership.project_id);
  }

  const projectIds = hasFullAccess ? null : Object.keys(projectRoles);

  return {
    identity,
    codevId: identity.codev.id,
    displayName: [identity.codev.first_name, identity.codev.last_name]
      .filter(Boolean)
      .join(" "),
    email: identity.codev.email_address,
    roleId,
    roleName,
    permissions,
    hasFullAccess,
    projectIds,
    projectRoles,
    teamIds,
  };
}

export function assertProjectAccess(
  scope: AssistantScope,
  projectId: string,
): void {
  if (scope.hasFullAccess) return;
  if (scope.projectIds?.includes(projectId)) return;

  throw new AssistantToolError(
    "FORBIDDEN_PROJECT",
    "You do not have access to this project.",
    { projectId },
  );
}

export function assertPermission(
  scope: AssistantScope,
  permission: PermissionKey,
): void {
  if (!scope.permissions[permission]) {
    throw new AssistantToolError(
      "FORBIDDEN_ROLE",
      'This account does not have permission "' + permission + '".',
    );
  }
}

export function assertTaskManager(scope: AssistantScope): void {
  assertPermission(scope, "kanban");

  if (!canManageTasks(scope.roleId)) {
    throw new AssistantToolError(
      "FORBIDDEN_ROLE",
      "This account cannot manage tasks.",
    );
  }
}

export function resolveMe(
  value: string | undefined,
  context: AssistantToolContext,
): string | undefined {
  if (value === undefined) return undefined;
  if (value === "me") return context.scope.codevId;
  return value;
}

export function canReadProjectTasks(scope: AssistantScope): boolean {
  return scope.permissions.projects === true || scope.permissions.kanban === true;
}
