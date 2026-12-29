/* eslint-disable codebility/route-scope */
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Identity } from "@/lib/global/authorize";
import { getProjectAccess } from "@/lib/global/permissions";
import {
  assertKanbanManager,
  assertKanbanMember,
  assertKanbanTaskEdit,
  getKanbanAccess,
  isAssignedToKanbanTask,
} from "@/lib/home/kanban/permissions";

vi.mock("@/lib/global/permissions", () => ({
  getProjectAccess: vi.fn(),
}));

function identity(userId: string, hasFullAccess = false): Identity {
  return {
    userId,
    codev: null,
    permissions: {} as Identity["permissions"],
    hasFullAccess,
  };
}

const memberAccess = {
  isMember: true,
  isTeamLeader: false,
  hasFullAccess: false,
  canManage: false,
};
const leadAccess = {
  isMember: true,
  isTeamLeader: true,
  hasFullAccess: false,
  canManage: true,
};
const adminAccess = {
  isMember: true,
  isTeamLeader: true,
  hasFullAccess: true,
  canManage: true,
};
const outsiderAccess = {
  isMember: false,
  isTeamLeader: false,
  hasFullAccess: false,
  canManage: false,
};
const assignees = { primaryId: "owner", helperIds: ["helper"] };

describe("kanban permissions", () => {
  beforeEach(() => vi.clearAllMocks());

  it("treats admins as members and managers without a project lookup", async () => {
    const access = await getKanbanAccess(identity("admin", true), "project-1");

    expect(access).toEqual(adminAccess);
    expect(getProjectAccess).not.toHaveBeenCalled();
  });

  it("derives manager access from the project team leader role", async () => {
    vi.mocked(getProjectAccess).mockResolvedValueOnce({
      isMember: true,
      role: "team_leader",
      isTeamLeader: true,
    });
    await expect(getKanbanAccess(identity("lead"), "project-1")).resolves.toEqual(leadAccess);

    vi.mocked(getProjectAccess).mockResolvedValueOnce({
      isMember: true,
      role: "member",
      isTeamLeader: false,
    });
    await expect(getKanbanAccess(identity("member"), "project-1")).resolves.toEqual(memberAccess);

    vi.mocked(getProjectAccess).mockResolvedValueOnce({
      isMember: false,
      role: null,
      isTeamLeader: false,
    });
    await expect(getKanbanAccess(identity("outsider"), "project-1")).resolves.toEqual(outsiderAccess);
  });

  it("requires membership for every access level", () => {
    expect(() => assertKanbanMember(outsiderAccess)).toThrow("not a member");
    expect(() => assertKanbanManager(outsiderAccess)).toThrow("not a member");
    expect(() => assertKanbanManager(memberAccess)).toThrow("only admins and project leads");
    expect(() => assertKanbanManager(leadAccess)).not.toThrow();
    expect(() => assertKanbanManager(adminAccess)).not.toThrow();
  });

  it("recognizes primary and helper assignees only for real user ids", () => {
    expect(isAssignedToKanbanTask("owner", assignees)).toBe(true);
    expect(isAssignedToKanbanTask("helper", assignees)).toBe(true);
    expect(isAssignedToKanbanTask("other", assignees)).toBe(false);
    expect(isAssignedToKanbanTask(null, assignees)).toBe(false);
    expect(isAssignedToKanbanTask(undefined, assignees)).toBe(false);
  });

  it("allows task edits for managers and assignees, but not other members", () => {
    expect(() => assertKanbanTaskEdit(leadAccess, identity("lead"), assignees)).not.toThrow();
    expect(() => assertKanbanTaskEdit(adminAccess, identity("admin", true), assignees)).not.toThrow();
    expect(() => assertKanbanTaskEdit(memberAccess, identity("owner"), assignees)).not.toThrow();
    expect(() => assertKanbanTaskEdit(memberAccess, identity("helper"), assignees)).not.toThrow();
    expect(() => assertKanbanTaskEdit(memberAccess, identity("other"), assignees)).toThrow("only assigned users");
    expect(() => assertKanbanTaskEdit(outsiderAccess, identity("owner"), assignees)).toThrow("not a member");
  });
});
