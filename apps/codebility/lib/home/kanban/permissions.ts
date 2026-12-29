import "server-only";

import type { Identity } from "@/lib/global/authorize";
import { getProjectAccess } from "@/lib/global/permissions";

export interface KanbanAccess {
  isMember: boolean;
  isTeamLeader: boolean;
  hasFullAccess: boolean;
  canManage: boolean;
}

export interface KanbanTaskAssignees {
  primaryId: string | null;
  helperIds: readonly string[];
}

export async function getKanbanAccess(
  identity: Identity,
  projectId: string,
): Promise<KanbanAccess> {
  if (identity.hasFullAccess) {
    return {
      isMember: true,
      isTeamLeader: true,
      hasFullAccess: true,
      canManage: true,
    };
  }

  const access = await getProjectAccess(projectId);

  return {
    isMember: access.isMember,
    isTeamLeader: access.isTeamLeader,
    hasFullAccess: false,
    canManage: access.isMember && access.isTeamLeader,
  };
}

export function assertKanbanMember(access: KanbanAccess): void {
  if (!access.isMember) {
    throw new Error("Forbidden: not a member of this project");
  }
}

export function assertKanbanManager(access: KanbanAccess): void {
  assertKanbanMember(access);

  if (!access.canManage) {
    throw new Error("Forbidden: only admins and project leads can manage kanban");
  }
}

export function isAssignedToKanbanTask(
  userId: string | null | undefined,
  assignees: KanbanTaskAssignees,
): boolean {
  if (!userId) return false;

  return (
    assignees.primaryId === userId || assignees.helperIds.includes(userId)
  );
}

export function assertKanbanTaskEdit(
  access: KanbanAccess,
  identity: Identity,
  assignees: KanbanTaskAssignees,
): void {
  assertKanbanMember(access);

  if (access.canManage) return;

  if (!isAssignedToKanbanTask(identity.userId, assignees)) {
    throw new Error(
      "Forbidden: only assigned users or project leads can update this task",
    );
  }
}
