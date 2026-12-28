import type { ProjectBoardSort } from "@/types/home/projects/projects";

export const PROJECT_LIST_COLUMNS =
  "id, name, tagline, status, project_code, main_image, tech_stack, start_date, end_date, updated_at";

export const PROJECT_DETAIL_COLUMNS =
  "id, name, description, tagline, status, project_code, start_date, end_date, github_link, website_url, figma_link, meeting_link, main_image, secondary_image, gallery, tech_stack, key_features";

export const CONTRIBUTOR_COLUMNS =
  "id, project_id, codev_id, role, joined_at, codev(id, first_name, last_name, image_url, display_position, username)";

export const CANDIDATE_COLUMNS =
  "id, first_name, last_name, image_url, display_position, username, roles(name)";

export const CANDIDATE_PAGE_SIZE = 20;

export const COVER_IMAGE_MIN_WIDTH = 1200;
export const COVER_IMAGE_MIN_HEIGHT = 675;
export const COVER_IMAGE_MAX_FILE_SIZE = 5 * 1024 * 1024;
export const COVER_IMAGE_ALLOWED_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;

export const PROJECT_BOARD_SORT_OPTIONS: {
  value: ProjectBoardSort;
  label: string;
}[] = [
  { value: "recently_updated", label: "Recently updated" },
  { value: "name_asc", label: "Name (A-Z)" },
  { value: "name_desc", label: "Name (Z-A)" },
  { value: "most_members", label: "Most members" },
  { value: "status", label: "Status" },
];

export const PROJECT_BANNER_THEMES = [
  "bg-[linear-gradient(125deg,#5b21b6_0%,#7c3aed_42%,#38bdf8_100%)]",
  "bg-[linear-gradient(125deg,#0e7490_0%,#06b6d4_48%,#a5f3fc_100%)]",
  "bg-[linear-gradient(125deg,#9d174d_0%,#ec4899_48%,#fbcfe8_100%)]",
  "bg-[linear-gradient(125deg,#065f46_0%,#10b981_48%,#a7f3d0_100%)]",
] as const;

export const PROJECT_TECH_LABELS: Record<string, string> = {
  expressjs: "Express.js",
  firebase: "Firebase",
  figma: "Figma",
  flask: "Flask",
  git: "Git",
  javascript: "JavaScript",
  mongodb: "MongoDB",
  mysql: "MySQL",
  nextjs: "Next.js",
  nodejs: "Node.js",
  postgresql: "PostgreSQL",
  python: "Python",
  react: "React",
  reactnative: "React Native",
  shopify: "Shopify",
  tailwind: "Tailwind",
  typescript: "TypeScript",
};

export const PROJECT_CREATE_BUTTON_CLASSES =
  "h-10 w-auto rounded-lg bg-violet-600 px-4 text-sm font-medium text-white shadow-sm hover:bg-violet-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--cb-focus-ring)] focus-visible:ring-offset-2 focus-visible:ring-offset-white lg:text-sm dark:bg-violet-600 dark:hover:bg-violet-700 dark:focus-visible:ring-offset-[#020617]";
