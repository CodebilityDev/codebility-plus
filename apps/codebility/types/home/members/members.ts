export interface MemberRoleOption {
  id: number;
  name: string;
}

export interface MemberProjectOption {
  id: string;
  name: string;
}

export type MemberStatusFilter = "active" | "inactive" | "all";

export interface MemberListFilters {
  q: string;
  status: MemberStatusFilter;
  roleId: number | null;
  projectId: string | null;
  page: number;
}

export interface MemberListItem {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  username: string | null;
  imageUrl: string | null;
  displayPosition: string | null;
  roleId: number | null;
  roleName: string | null;
  isActive: boolean;
  internalStatus: string | null;
  points: number;
  projectCount: number;
}

export interface MemberCounts {
  active: number;
  inactive: number;
  all: number;
}

export interface MemberListPage {
  members: MemberListItem[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
  counts: MemberCounts;
  roles: MemberRoleOption[];
  projects: MemberProjectOption[];
  filters: MemberListFilters;
}

export interface MemberProjectLink {
  id: string;
  name: string;
  status: string | null;
  role: string;
  joinedAt: string | null;
}

export interface MemberAuditEntry {
  id: string;
  action: string;
  actorName: string | null;
  reason: string | null;
  createdAt: string;
}

export interface MemberProfile {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  username: string | null;
  imageUrl: string | null;
  roleId: number | null;
  roleName: string | null;
  isActive: boolean;
  points: number;
  internalStatus: string | null;
  applicationStatus: string | null;
  displayPosition: string | null;
  positions: string[];
  techStacks: string[];
  headline: string | null;
  about: string | null;
  yearsOfExperience: number | null;
  phoneNumber: string | null;
  address: string | null;
  github: string | null;
  linkedin: string | null;
  facebook: string | null;
  discord: string | null;
  portfolioWebsite: string | null;
  dateJoined: string | null;
  createdAt: string | null;
  projects: MemberProjectLink[];
  audit: MemberAuditEntry[];
  activeTaskCount: number;
  doneTaskCount: number;
  roles: MemberRoleOption[];
}

export interface MemberProfileInput {
  firstName: string;
  lastName: string;
  displayPosition: string;
  positions: string[];
  techStacks: string[];
  headline: string;
  about: string;
  yearsOfExperience: string;
  phoneNumber: string;
  address: string;
  github: string;
  linkedin: string;
  facebook: string;
  discord: string;
  portfolioWebsite: string;
  imageUrl: string;
  reason: string;
}

export interface MemberAccessInput {
  roleId?: number;
  active?: boolean;
  reason?: string;
}