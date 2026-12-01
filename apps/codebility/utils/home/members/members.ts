import type { MemberListFilters } from "@/types/home/members/members";

export function buildMembersHref(
  filters: MemberListFilters,
  page: number,
): string {
  const params = new URLSearchParams();

  if (filters.q) params.set("q", filters.q);
  if (filters.status !== "active") params.set("status", filters.status);
  if (filters.roleId !== null) params.set("role", String(filters.roleId));
  if (filters.projectId) params.set("project", filters.projectId);
  if (page > 1) params.set("page", String(page));

  const query = params.toString();
  return query ? "/home/members?" + query : "/home/members";
}
