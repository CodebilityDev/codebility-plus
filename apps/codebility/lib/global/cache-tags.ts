import { updateTag } from "next/cache";

export const CACHE_TAGS = {
  announcements: "announcements",
  applicants: "applicants",
  careersJobListings: "careers-job-listings",
  codevsFeaturedProjects: "codevs-featured-projects",
  codevsProfiles: "codevs-profiles",
  kanbanProjects: "kanban-projects",
  landingAdmins: "landing-admins",
  landingInterns: "landing-interns",
  members: "members",
  onboardingTeam: "onboarding-team",
  profileDetail: "profile-detail",
  profilesListing: "profiles-listing",
  projectDetail: "project-detail",
  projectsList: "projects-list",
  proposalCodevs: "proposal-codevs",
  proposalProjects: "proposal-projects",
  roles: "roles",
  servicesProjects: "services-projects",
  skillCategories: "skill-categories",
} as const;

export type CacheTag = (typeof CACHE_TAGS)[keyof typeof CACHE_TAGS];

export const kanbanBoardTag = (projectId: string) => `kanban-board-${projectId}`;

export const kanbanSprintsTag = (projectId: string) => `kanban-sprints-${projectId}`;

const CODEV_CACHE_TAGS: readonly CacheTag[] = [
  CACHE_TAGS.profileDetail,
  CACHE_TAGS.profilesListing,
  CACHE_TAGS.codevsProfiles,
  CACHE_TAGS.landingInterns,
  CACHE_TAGS.landingAdmins,
  CACHE_TAGS.onboardingTeam,
  CACHE_TAGS.proposalCodevs,
  CACHE_TAGS.members,
];

export function expireCodevCaches(): Promise<void> {
  for (const tag of CODEV_CACHE_TAGS) {
    updateTag(tag);
  }
  return Promise.resolve();
}
