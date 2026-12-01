import pathsConfig from "@/constants/global/paths";
import type { AssistantScope } from "@/lib/global/assistant/tooling/contracts";
import type { PermissionKey } from "@/types/global/permissions";

export const NAVIGATION_PAGES = [
  "home",
  "projects",
  "project",
  "kanban",
  "kanbanProject",
  "kanbanSprint",
  "members",
  "applicants",
  "accountSettings",
  "profile",
] as const;

export type NavigationPage = (typeof NAVIGATION_PAGES)[number];

export type NavigationFailureCode =
  | "UNKNOWN_PAGE"
  | "MISSING_ID"
  | "INVALID_ID"
  | "FORBIDDEN_ROLE"
  | "FORBIDDEN_PROJECT";

export interface NavigationRequest {
  page: string;
  id?: string;
  projectId?: string;
  sprintId?: string;
  autoOpen?: boolean;
}

export type NavigationResolution =
  | { ok: true; href: string; label: string; autoOpen: boolean }
  | { ok: false; code: NavigationFailureCode; message: string };

interface NavigationIds {
  projectId: string;
  sprintId: string;
  id: string;
}

interface NavigationRoute {
  label: string;
  permission: PermissionKey | null;
  fullAccess?: boolean;
  projectAccess?: boolean;
  requiresProjectId?: boolean;
  requiresSprintId?: boolean;
  href: (ids: NavigationIds, scope: AssistantScope) => string;
}

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const ROUTES: Record<NavigationPage, NavigationRoute> = {
  home: {
    label: "Home",
    permission: "dashboard",
    href: () => pathsConfig.app.home,
  },
  projects: {
    label: "Projects",
    permission: "projects",
    href: () => pathsConfig.app.projects,
  },
  project: {
    label: "Project",
    permission: "projects",
    projectAccess: true,
    requiresProjectId: true,
    href: ({ projectId }) => pathsConfig.app.projects + "/" + projectId,
  },
  kanban: {
    label: "Kanban",
    permission: "kanban",
    href: () => pathsConfig.app.kanban,
  },
  kanbanProject: {
    label: "Kanban board",
    permission: "kanban",
    projectAccess: true,
    requiresProjectId: true,
    href: ({ projectId }) => pathsConfig.app.kanban + "/" + projectId,
  },
  kanbanSprint: {
    label: "Sprint board",
    permission: "kanban",
    projectAccess: true,
    requiresProjectId: true,
    requiresSprintId: true,
    href: ({ projectId, sprintId }) =>
      pathsConfig.app.kanban + "/" + projectId + "/" + sprintId,
  },
  members: {
    label: "Members",
    permission: "dashboard",
    fullAccess: true,
    href: () => pathsConfig.app.members,
  },
  applicants: {
    label: "Applicants",
    permission: "applicants",
    fullAccess: true,
    href: () => pathsConfig.app.applicants,
  },
  accountSettings: {
    label: "Account settings",
    permission: null,
    href: () => "/home/account-settings",
  },
  profile: {
    label: "Profile",
    permission: null,
    href: ({ id }, scope) => "/profiles/" + (id || scope.codevId),
  },
};

function failure(
  code: NavigationFailureCode,
  message: string,
): NavigationResolution {
  return { ok: false, code, message };
}

function isUuid(value: string): boolean {
  return UUID_PATTERN.test(value);
}

function pageName(route: NavigationRoute): string {
  return route.label.toLowerCase();
}

export function resolveNavigation(
  request: NavigationRequest,
  scope: AssistantScope,
): NavigationResolution {
  const page = NAVIGATION_PAGES.find((key) => key === request.page);

  if (!page) {
    return failure("UNKNOWN_PAGE", "That page cannot be opened.");
  }

  const route = ROUTES[page];

  if (route.permission && !scope.permissions[route.permission]) {
    return failure(
      "FORBIDDEN_ROLE",
      "This account cannot open the " + pageName(route) + " page.",
    );
  }

  if (route.fullAccess && !scope.hasFullAccess) {
    return failure(
      "FORBIDDEN_ROLE",
      "The " + pageName(route) + " page requires full access.",
    );
  }

  const projectId = request.projectId ?? request.id ?? "";
  const sprintId = request.sprintId ?? "";
  const id = request.id ?? "";

  if (route.requiresProjectId) {
    if (!projectId) {
      return failure(
        "MISSING_ID",
        "A projectId is required to open the " + pageName(route) + " page.",
      );
    }

    if (!isUuid(projectId)) {
      return failure("INVALID_ID", "projectId must be a UUID.");
    }
  }

  if (route.requiresSprintId) {
    if (!sprintId) {
      return failure(
        "MISSING_ID",
        "A sprintId is required to open the " + pageName(route) + " page.",
      );
    }

    if (!isUuid(sprintId)) {
      return failure("INVALID_ID", "sprintId must be a UUID.");
    }
  }

  if (page === "profile" && !isUuid(id || scope.codevId)) {
    return failure("INVALID_ID", "The profile id must be a UUID.");
  }

  if (
    route.projectAccess &&
    !scope.hasFullAccess &&
    !scope.projectIds?.includes(projectId)
  ) {
    return failure(
      "FORBIDDEN_PROJECT",
      "You are not a member of this project.",
    );
  }

  return {
    ok: true,
    href: route.href({ projectId, sprintId, id }, scope),
    label: route.label,
    autoOpen: request.autoOpen === true,
  };
}
