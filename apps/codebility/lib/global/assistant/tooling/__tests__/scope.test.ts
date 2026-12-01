import { beforeEach, describe, expect, it, vi } from "vitest";

import { PERMISSION_KEYS } from "@/constants/global/permissions";
import type { Identity } from "@/lib/global/authorize";
import { AssistantToolError } from "@/lib/global/assistant/tooling/contracts";
import type {
  AssistantScope,
  AssistantToolContext,
  AssistantToolErrorCode,
} from "@/lib/global/assistant/tooling/contracts";
import {
  assertPermission,
  assertProjectAccess,
  assertTaskManager,
  canReadProjectTasks,
  createAssistantScope,
  resolveMe,
} from "@/lib/global/assistant/tooling/scope";
import { getAccess } from "@/lib/global/permissions";
import { createClientServerComponent } from "@/lib/global/supabase-server";
import type { PermissionKey, RolePermissions } from "@/types/global/permissions";

vi.mock("@/lib/global/permissions", () => ({ getAccess: vi.fn() }));
vi.mock("@/lib/global/supabase-server", () => ({
  createClientServerComponent: vi.fn(),
}));

interface Membership {
  project_id: string | null;
  role: string | null;
}

function permissions(granted: PermissionKey[]): RolePermissions {
  const result = {} as RolePermissions;
  for (const key of PERMISSION_KEYS) {
    result[key] = granted.includes(key);
  }
  return result;
}

function identity(withCodev = true): Identity {
  return {
    userId: "user-1",
    codev: withCodev
      ? {
          id: "codev-1",
          first_name: "Ada",
          last_name: "Lovelace",
          email_address: "ada@example.com",
        }
      : null,
    permissions: permissions([]),
    hasFullAccess: false,
  } as unknown as Identity;
}

function access(options: {
  roleId: number | null;
  roleName: string | null;
  hasFullAccess: boolean;
  granted: PermissionKey[];
}) {
  return {
    roleId: options.roleId,
    roleName: options.roleName,
    hasFullAccess: options.hasFullAccess,
    permissions: permissions(options.granted),
  };
}

function mockSupabase(rows: Membership[] | null, error: unknown = null) {
  const eq = vi.fn().mockResolvedValue({ data: rows, error });
  const select = vi.fn().mockReturnValue({ eq });
  const from = vi.fn().mockReturnValue({ select });
  vi.mocked(createClientServerComponent).mockResolvedValue({ from } as never);
  return { from, select, eq };
}

function buildScope(overrides: Partial<AssistantScope> = {}): AssistantScope {
  return {
    identity: identity(),
    codevId: "codev-1",
    displayName: "Ada Lovelace",
    email: "ada@example.com",
    roleId: 2,
    roleName: "Member",
    permissions: permissions([]),
    hasFullAccess: false,
    projectIds: [],
    projectRoles: {},
    teamIds: [],
    ...overrides,
  };
}

function expectToolError(run: () => void, code: AssistantToolErrorCode): void {
  try {
    run();
  } catch (error) {
    expect(error).toBeInstanceOf(AssistantToolError);
    expect((error as AssistantToolError).code).toBe(code);
    return;
  }
  throw new Error("expected AssistantToolError " + code);
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(createClientServerComponent).mockResolvedValue(undefined as never);
});

describe("createAssistantScope authorization matrix", () => {
  it("builds a member scope with project membership", async () => {
    vi.mocked(getAccess).mockResolvedValue(
      access({
        roleId: 2,
        roleName: "Member",
        hasFullAccess: false,
        granted: ["kanban", "projects"],
      }),
    );
    const { from } = mockSupabase([
      { project_id: "p-1", role: "team_leader" },
      { project_id: "p-2", role: "member" },
      { project_id: "p-3", role: "something_else" },
      { project_id: null, role: "member" },
    ]);

    const scope = await createAssistantScope(identity());

    expect(scope.codevId).toBe("codev-1");
    expect(scope.displayName).toBe("Ada Lovelace");
    expect(scope.email).toBe("ada@example.com");
    expect(scope.roleId).toBe(2);
    expect(scope.roleName).toBe("Member");
    expect(scope.hasFullAccess).toBe(false);
    expect(scope.projectIds).toEqual(["p-1", "p-2", "p-3"]);
    expect(scope.projectRoles).toEqual({
      "p-1": "team_leader",
      "p-2": "member",
      "p-3": "member",
    });
    expect(scope.teamIds).toEqual(["p-1"]);
    expect(from).toHaveBeenCalledWith("project_members");
    expect(() => assertProjectAccess(scope, "p-1")).not.toThrow();
    expectToolError(() => assertProjectAccess(scope, "p-4"), "FORBIDDEN_PROJECT");
  });

  it("builds a scope for a member without any project", async () => {
    vi.mocked(getAccess).mockResolvedValue(
      access({
        roleId: 3,
        roleName: "Member",
        hasFullAccess: false,
        granted: ["kanban"],
      }),
    );
    mockSupabase([]);

    const scope = await createAssistantScope(identity());

    expect(scope.projectIds).toEqual([]);
    expect(scope.projectRoles).toEqual({});
    expect(scope.teamIds).toEqual([]);
    expectToolError(
      () => assertProjectAccess(scope, "p-any"),
      "FORBIDDEN_PROJECT",
    );
  });

  it("gives a full-access admin unrestricted project access", async () => {
    vi.mocked(getAccess).mockResolvedValue(
      access({
        roleId: 1,
        roleName: "Admin",
        hasFullAccess: true,
        granted: [...PERMISSION_KEYS],
      }),
    );
    mockSupabase([{ project_id: "p-9", role: "member" }]);

    const scope = await createAssistantScope(identity());

    expect(scope.hasFullAccess).toBe(true);
    expect(scope.projectIds).toBeNull();
    expect(scope.projectRoles).toEqual({ "p-9": "member" });
    expect(() => assertProjectAccess(scope, "p-anything")).not.toThrow();
  });

  it("rejects accounts without a codev profile before touching the database", async () => {
    vi.mocked(getAccess).mockResolvedValue(
      access({
        roleId: 2,
        roleName: "Member",
        hasFullAccess: false,
        granted: ["kanban"],
      }),
    );

    await expect(createAssistantScope(identity(false))).rejects.toMatchObject({
      code: "FORBIDDEN_ROLE",
    });
    expect(createClientServerComponent).not.toHaveBeenCalled();
  });

  it("propagates membership query failures", async () => {
    vi.mocked(getAccess).mockResolvedValue(
      access({
        roleId: 2,
        roleName: "Member",
        hasFullAccess: false,
        granted: ["kanban"],
      }),
    );
    mockSupabase(null, new Error("membership query failed"));

    await expect(createAssistantScope(identity())).rejects.toThrow(
      "membership query failed",
    );
  });
});

describe("scope guards", () => {
  it("requires the granted permission", () => {
    expectToolError(
      () => assertPermission(buildScope(), "kanban"),
      "FORBIDDEN_ROLE",
    );
    expect(() =>
      assertPermission(
        buildScope({ permissions: permissions(["kanban"]) }),
        "kanban",
      ),
    ).not.toThrow();
  });

  it("requires kanban permission and a task-manager role", () => {
    expectToolError(
      () => assertTaskManager(buildScope({ roleId: 2, permissions: permissions([]) })),
      "FORBIDDEN_ROLE",
    );
    expectToolError(
      () =>
        assertTaskManager(
          buildScope({ roleId: 4, permissions: permissions(["kanban"]) }),
        ),
      "FORBIDDEN_ROLE",
    );

    for (const roleId of [1, 2, 3, 5]) {
      expect(() =>
        assertTaskManager(
          buildScope({ roleId, permissions: permissions(["kanban"]) }),
        ),
      ).not.toThrow();
    }
  });

  it("reports whether the scope can read project tasks", () => {
    expect(canReadProjectTasks(buildScope())).toBe(false);
    expect(
      canReadProjectTasks(buildScope({ permissions: permissions(["projects"]) })),
    ).toBe(true);
    expect(
      canReadProjectTasks(buildScope({ permissions: permissions(["kanban"]) })),
    ).toBe(true);
  });

  it("resolves the me alias from the session scope", () => {
    const context: AssistantToolContext = {
      identity: identity(),
      scope: buildScope({ codevId: "codev-9" }),
      conversationId: "conv-1",
      pathname: "/home",
    };

    expect(resolveMe("me", context)).toBe("codev-9");
    expect(resolveMe("codev-7", context)).toBe("codev-7");
    expect(resolveMe(undefined, context)).toBeUndefined();
  });
});
