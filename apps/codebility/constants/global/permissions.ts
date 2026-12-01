import type { PermissionKey, ProjectRole } from "@/types/global/permissions";

export const PERMISSION_KEYS = [
  "dashboard",
  "kanban",
  "time_tracker",
  "interns",
  "applicants",
  "inhouse",
  "clients",
  "projects",
  "resume",
  "settings",
  "orgchart",
  "overflow",
] as const;

export const PERMISSION_COLUMNS = PERMISSION_KEYS.join(", ");

export const ROUTE_PERMISSION_MAP: Record<string, PermissionKey> = {
  "/home/applicants": "applicants",
  "/home/kanban": "kanban",
  "/home/projects": "projects",
  "/home/members": "dashboard",
};

export const EXACT_ROUTE_PERMISSIONS: Record<string, PermissionKey> = {
  "/home": "dashboard",
};

export const FULL_ACCESS_ROUTES = ["/home/applicants", "/home/members"] as const;

export const ADMIN_ONLY_ROUTES = ["/home/members"] as const;

export function isAdminOnlyRoute(pathname: string): boolean {
  return ADMIN_ONLY_ROUTES.some((route) => pathname.startsWith(route));
}

export function requiresFullAccess(pathname: string): boolean {
  return FULL_ACCESS_ROUTES.some((route) => pathname.startsWith(route));
}

export const FULL_ACCESS_ROLE_IDS = [1] as const;

export function isFullAccess(roleId: number | null | undefined): boolean {
  return typeof roleId === "number" && (FULL_ACCESS_ROLE_IDS as readonly number[]).includes(roleId);
}

export const PROJECT_ROLES = ["team_leader", "member"] as const;

export const TASK_MANAGER_ROLE_IDS = [1, 2, 3, 5] as const;

export function canManageTasks(roleId: number | null | undefined): boolean {
  return typeof roleId === "number" && (TASK_MANAGER_ROLE_IDS as readonly number[]).includes(roleId);
}

export const ALLOWED_DONE_ROLE_IDS = [1, 2, 3, 5] as const;

export function canMarkProjectDone(roleId: number | null | undefined): boolean {
  return typeof roleId === "number" && (ALLOWED_DONE_ROLE_IDS as readonly number[]).includes(roleId);
}

export function normalizeProjectRole(role: string | null): ProjectRole {
  return role === "team_leader" ? "team_leader" : "member";
}