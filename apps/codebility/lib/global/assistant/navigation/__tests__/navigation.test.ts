import { beforeEach, describe, expect, it, vi } from "vitest";

import { PERMISSION_KEYS } from "@/constants/global/permissions";
import type { Identity } from "@/lib/global/authorize";
import { resolveAssistantLinkHref } from "@/lib/global/assistant/navigation/links";
import { buildNavigationTools } from "@/lib/global/assistant/navigation/open-page-tool";
import {
  NAVIGATION_PAGES,
  resolveNavigation,
} from "@/lib/global/assistant/navigation/registry";
import type { AssistantScope, AssistantToolContext } from "@/lib/global/assistant/tooling/contracts";
import { buildMemberTools } from "@/lib/global/assistant/tooling/member-tools";
import type { MemberToolMode } from "@/lib/global/assistant/tooling/member-tools";
import { getAccess } from "@/lib/global/permissions";
import { createClientServerComponent } from "@/lib/global/supabase-server";
import type { PermissionKey, RolePermissions } from "@/types/global/permissions";

vi.mock("@/lib/global/permissions", () => ({ getAccess: vi.fn() }));
vi.mock("@/lib/global/supabase-server", () => ({
  createClientServerComponent: vi.fn(),
}));

const CODEV_ID = "44444444-4444-4444-8444-444444444444";
const PROJECT_ID = "11111111-1111-4111-8111-111111111111";
const OTHER_PROJECT_ID = "22222222-2222-4222-8222-222222222222";
const SPRINT_ID = "33333333-3333-4333-8333-333333333333";
const PROFILE_ID = "55555555-5555-4555-8555-555555555555";

interface TestTool {
  description: string;
  inputSchema: { shape: Record<string, unknown> };
  execute: (input: unknown) => Promise<unknown>;
}

interface ToolEnvelope {
  data: { href: string; label: string; autoOpen: boolean } | null;
  error?: { code: string; message: string };
}

const STATIC_HREFS: Record<string, string> = {
  home: "/home",
  projects: "/home/projects",
  kanban: "/home/kanban",
  members: "/home/members",
  applicants: "/home/applicants",
  accountSettings: "/home/account-settings",
  profile: "/profiles/" + CODEV_ID,
};

const PERMISSION_PAGES: [string, PermissionKey][] = [
  ["home", "dashboard"],
  ["projects", "projects"],
  ["project", "projects"],
  ["kanban", "kanban"],
  ["kanbanProject", "kanban"],
  ["kanbanSprint", "kanban"],
  ["members", "dashboard"],
  ["applicants", "applicants"],
];

function permissions(granted: PermissionKey[]): RolePermissions {
  const result = {} as RolePermissions;

  for (const key of PERMISSION_KEYS) {
    result[key] = granted.includes(key);
  }

  return result;
}

function identity(): Identity {
  return {
    userId: "user-1",
    codev: {
      id: CODEV_ID,
      first_name: "Ada",
      last_name: "Lovelace",
      email_address: "ada@example.com",
    },
    permissions: permissions([...PERMISSION_KEYS]),
    hasFullAccess: true,
  } as unknown as Identity;
}

function memberScope(overrides: Partial<AssistantScope> = {}): AssistantScope {
  return {
    identity: identity(),
    codevId: CODEV_ID,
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

function adminScope(overrides: Partial<AssistantScope> = {}): AssistantScope {
  return memberScope({
    roleId: 1,
    roleName: "Admin",
    permissions: permissions([...PERMISSION_KEYS]),
    hasFullAccess: true,
    projectIds: null,
    ...overrides,
  });
}

function mockSupabase(): void {
  const eq = vi.fn().mockResolvedValue({ data: [], error: null });
  const select = vi.fn().mockReturnValue({ eq });
  const from = vi.fn().mockReturnValue({ select });
  vi.mocked(createClientServerComponent).mockResolvedValue({ from } as never);
}

describe("navigation registry", () => {
  it("resolves every advertised page for a full-access member", () => {
    for (const page of NAVIGATION_PAGES) {
      const result = resolveNavigation(
        { page, projectId: PROJECT_ID, sprintId: SPRINT_ID },
        adminScope(),
      );

      expect(result.ok, page).toBe(true);
    }
  });

  it("builds the static page links", () => {
    for (const [page, href] of Object.entries(STATIC_HREFS)) {
      expect(resolveNavigation({ page }, adminScope()), page).toMatchObject({
        ok: true,
        href,
        autoOpen: false,
      });
    }
  });

  it("requires the page permission", () => {
    for (const [page, permission] of PERMISSION_PAGES) {
      const granted = PERMISSION_KEYS.filter((key) => key !== permission);
      const result = resolveNavigation(
        { page, projectId: PROJECT_ID, sprintId: SPRINT_ID },
        memberScope({ permissions: permissions(granted), hasFullAccess: true }),
      );

      expect(result, page).toMatchObject({
        ok: false,
        code: "FORBIDDEN_ROLE",
      });
    }
  });

  it("requires full access for members and applicants", () => {
    const scope = memberScope({
      permissions: permissions(["dashboard", "applicants"]),
    });

    expect(resolveNavigation({ page: "members" }, scope)).toMatchObject({
      ok: false,
      code: "FORBIDDEN_ROLE",
    });
    expect(resolveNavigation({ page: "applicants" }, scope)).toMatchObject({
      ok: false,
      code: "FORBIDDEN_ROLE",
    });
    expect(resolveNavigation({ page: "members" }, adminScope())).toMatchObject({
      ok: true,
      href: "/home/members",
    });
    expect(resolveNavigation({ page: "applicants" }, adminScope())).toMatchObject({
      ok: true,
      href: "/home/applicants",
    });
  });

  it("opens account settings without a page permission", () => {
    expect(resolveNavigation({ page: "accountSettings" }, memberScope())).toMatchObject({
      ok: true,
      href: "/home/account-settings",
    });
  });

  it("echoes autoOpen only when it is true", () => {
    expect(
      resolveNavigation({ page: "home", autoOpen: true }, adminScope()),
    ).toMatchObject({ ok: true, autoOpen: true });
    expect(
      resolveNavigation({ page: "home", autoOpen: false }, adminScope()),
    ).toMatchObject({ ok: true, autoOpen: false });
  });

  it("rejects pages outside the registry", () => {
    for (const page of ["https://evil.example", "constructor", "admin", ""]) {
      expect(resolveNavigation({ page }, adminScope()), page).toMatchObject({
        ok: false,
        code: "UNKNOWN_PAGE",
      });
    }
  });
});

describe("navigation dynamic routes", () => {
  it("builds project and kanban links", () => {
    const scope = memberScope({
      permissions: permissions(["projects", "kanban"]),
      projectIds: [PROJECT_ID],
    });

    expect(
      resolveNavigation({ page: "project", projectId: PROJECT_ID }, scope),
    ).toMatchObject({ ok: true, href: "/home/projects/" + PROJECT_ID });
    expect(
      resolveNavigation({ page: "kanbanProject", projectId: PROJECT_ID }, scope),
    ).toMatchObject({ ok: true, href: "/home/kanban/" + PROJECT_ID });
    expect(
      resolveNavigation(
        { page: "kanbanSprint", projectId: PROJECT_ID, sprintId: SPRINT_ID },
        scope,
      ),
    ).toMatchObject({
      ok: true,
      href: "/home/kanban/" + PROJECT_ID + "/" + SPRINT_ID,
    });
  });

  it("accepts id as the project id fallback", () => {
    expect(
      resolveNavigation({ page: "project", id: PROJECT_ID }, adminScope()),
    ).toMatchObject({ ok: true, href: "/home/projects/" + PROJECT_ID });
  });

  it("requires the dynamic ids", () => {
    const scope = memberScope({
      permissions: permissions(["projects", "kanban"]),
      hasFullAccess: true,
    });

    expect(resolveNavigation({ page: "project" }, scope)).toMatchObject({
      ok: false,
      code: "MISSING_ID",
    });
    expect(
      resolveNavigation({ page: "kanbanSprint", projectId: PROJECT_ID }, scope),
    ).toMatchObject({ ok: false, code: "MISSING_ID" });
  });

  it("rejects invalid dynamic ids", () => {
    const scope = memberScope({
      permissions: permissions(["projects", "kanban"]),
      hasFullAccess: true,
    });

    expect(
      resolveNavigation({ page: "project", projectId: "not-a-uuid" }, scope),
    ).toMatchObject({ ok: false, code: "INVALID_ID" });
    expect(
      resolveNavigation(
        { page: "kanbanSprint", projectId: PROJECT_ID, sprintId: "1" },
        scope,
      ),
    ).toMatchObject({ ok: false, code: "INVALID_ID" });
    expect(
      resolveNavigation({ page: "profile", id: "javascript:alert(1)" }, scope),
    ).toMatchObject({ ok: false, code: "INVALID_ID" });
  });

  it("checks project membership for non-admin members", () => {
    const scope = memberScope({
      permissions: permissions(["projects", "kanban"]),
      projectIds: [PROJECT_ID],
    });

    expect(
      resolveNavigation({ page: "project", projectId: PROJECT_ID }, scope),
    ).toMatchObject({ ok: true });
    expect(
      resolveNavigation({ page: "project", projectId: OTHER_PROJECT_ID }, scope),
    ).toMatchObject({ ok: false, code: "FORBIDDEN_PROJECT" });
    expect(
      resolveNavigation(
        { page: "kanbanProject", projectId: OTHER_PROJECT_ID },
        scope,
      ),
    ).toMatchObject({ ok: false, code: "FORBIDDEN_PROJECT" });
    expect(
      resolveNavigation(
        { page: "kanbanSprint", projectId: OTHER_PROJECT_ID, sprintId: SPRINT_ID },
        scope,
      ),
    ).toMatchObject({ ok: false, code: "FORBIDDEN_PROJECT" });
    expect(
      resolveNavigation(
        { page: "kanbanSprint", projectId: PROJECT_ID, sprintId: SPRINT_ID },
        scope,
      ),
    ).toMatchObject({ ok: true });
  });

  it("defaults the profile to the signed-in member and accepts a profile id", () => {
    expect(resolveNavigation({ page: "profile" }, memberScope())).toMatchObject({
      ok: true,
      href: "/profiles/" + CODEV_ID,
    });
    expect(
      resolveNavigation({ page: "profile", id: PROFILE_ID }, memberScope()),
    ).toMatchObject({ ok: true, href: "/profiles/" + PROFILE_ID });
  });
});

describe("openPage tool", () => {
  const context: AssistantToolContext = {
    identity: identity(),
    scope: adminScope(),
    conversationId: "conv-1",
    pathname: "/home",
  };

  function openPageTool(scope: AssistantScope = adminScope()): TestTool {
    return buildNavigationTools({ ...context, scope })
      .openPage as unknown as TestTool;
  }

  it("accepts only page, ids and autoOpen", () => {
    expect(Object.keys(openPageTool().inputSchema.shape).sort()).toEqual([
      "autoOpen",
      "id",
      "page",
      "projectId",
      "sprintId",
    ]);
    expect(openPageTool().description).toContain("explicitly asks");
  });

  it("returns the resolved link", async () => {
    const envelope = (await openPageTool().execute({
      page: "projects",
    })) as ToolEnvelope;

    expect(envelope.error).toBeUndefined();
    expect(envelope.data).toEqual({
      href: "/home/projects",
      label: "Projects",
      autoOpen: false,
    });
  });

  it("passes autoOpen through for imperative requests", async () => {
    const envelope = (await openPageTool().execute({
      page: "kanbanSprint",
      projectId: PROJECT_ID,
      sprintId: SPRINT_ID,
      autoOpen: true,
    })) as ToolEnvelope;

    expect(envelope.error).toBeUndefined();
    expect(envelope.data).toEqual({
      href: "/home/kanban/" + PROJECT_ID + "/" + SPRINT_ID,
      label: "Sprint board",
      autoOpen: true,
    });
  });

  it("returns a typed failure when the page is not permitted", async () => {
    const envelope = (await openPageTool(
      memberScope({ permissions: permissions([]) }),
    ).execute({ page: "home" })) as ToolEnvelope;

    expect(envelope.data).toBeNull();
    expect(envelope.error?.code).toBe("FORBIDDEN_ROLE");
  });

  it("returns a typed failure for an inaccessible project", async () => {
    const scope = memberScope({
      permissions: permissions(["kanban"]),
      projectIds: [PROJECT_ID],
    });
    const envelope = (await openPageTool(scope).execute({
      page: "kanbanProject",
      projectId: OTHER_PROJECT_ID,
    })) as ToolEnvelope;

    expect(envelope.error?.code).toBe("FORBIDDEN_PROJECT");
  });

  it("rejects a page outside the registry", async () => {
    const envelope = (await openPageTool().execute({
      page: "https://evil.example",
    })) as ToolEnvelope;

    expect(envelope.data).toBeNull();
    expect(envelope.error?.code).toBe("VALIDATION_FAILED");
  });

  it("presents safe internal and external links through A2UI", async () => {
    const tool = buildNavigationTools(context)
      .presentLinks as unknown as TestTool;
    const envelope = (await tool.execute({
      links: [
        { label: "Projects", href: "/home/projects" },
        { label: "Codebility", href: "https://codebility.dev" },
      ],
    })) as { data: { links: { href: string; label: string }[] } };

    expect(envelope.data.links).toEqual([
      { href: "/home/projects", label: "Projects" },
      { href: "https://codebility.dev/", label: "Codebility" },
    ]);
  });

  it("rejects unsafe or empty link lists", async () => {
    const tool = buildNavigationTools(context)
      .presentLinks as unknown as TestTool;
    const envelope = (await tool.execute({
      links: [{ label: "Bad", href: "javascript:alert(1)" }],
    })) as ToolEnvelope & { data: null };

    expect(envelope.data).toBeNull();
    expect(envelope.error?.code).toBe("VALIDATION_FAILED");
  });
});

describe("assistant markdown link targets", () => {
  it("keeps allowlisted internal paths internal", () => {
    expect(resolveAssistantLinkHref("/home/projects")).toEqual({
      kind: "internal",
      href: "/home/projects",
    });
    expect(
      resolveAssistantLinkHref(
        "/home/kanban/" + PROJECT_ID + "/" + SPRINT_ID + "?view=board#top",
      ),
    ).toEqual({
      kind: "internal",
      href: "/home/kanban/" + PROJECT_ID + "/" + SPRINT_ID + "?view=board#top",
    });
    expect(resolveAssistantLinkHref("/profiles/" + PROFILE_ID)).toEqual({
      kind: "internal",
      href: "/profiles/" + PROFILE_ID,
    });
    expect(resolveAssistantLinkHref("/auth/sign-in")).toEqual({
      kind: "internal",
      href: "/auth/sign-in",
    });
  });

  it("keeps external https links external", () => {
    expect(
      resolveAssistantLinkHref("  https://example.com/docs?x=1  "),
    ).toEqual({
      kind: "external",
      href: "https://example.com/docs?x=1",
    });
  });

  it("rejects unsafe and unknown links", () => {
    const rejected = [
      "javascript:alert(1)",
      "JaVaScRiPt:alert(1)",
      "data:text/html,<script>alert(1)</script>",
      "//evil.example/path",
      "/\\evil.example",
      "http://example.com",
      "https://user:pass@example.com",
      "/not-a-page",
      "/home/../../etc/passwd",
      "/home/%2e%2e/secret",
      "home/projects",
    ];

    for (const href of rejected) {
      expect(resolveAssistantLinkHref(href), href).toBeNull();
    }
  });
});

describe("member tool modes", () => {
  const context = {
    identity: identity(),
    conversationId: "conv-1",
    pathname: "/home",
  };

  async function toolNames(toolMode: MemberToolMode): Promise<string[]> {
    vi.mocked(getAccess).mockResolvedValue({
      roleId: 2,
      roleName: "Member",
      hasFullAccess: false,
      permissions: permissions(["dashboard", "projects", "kanban"]),
    });

    const tools = await buildMemberTools(context, { toolMode });

    return Object.keys(tools).sort();
  }

  beforeEach(() => {
    vi.clearAllMocks();
    mockSupabase();
  });

  it("exposes openPage in the full tool set", async () => {
    const names = await toolNames("full");

    expect(names).toContain("openPage");
    expect(names).toContain("presentLinks");
    expect(names).toContain("executeProposal");
  });

  it("keeps openPage in read-only mode", async () => {
    const names = await toolNames("read_only");

    expect(names).toContain("openPage");
    expect(names).toContain("presentLinks");
    expect(names).not.toContain("executeProposal");
    expect(names).not.toContain("createTask");
  });

  it("keeps openPage out of preference and off modes", async () => {
    expect(await toolNames("preference_only")).not.toContain("openPage");
    expect(await toolNames("off")).toEqual([]);
  });
});
