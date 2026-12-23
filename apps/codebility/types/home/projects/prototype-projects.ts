export type PrototypeProjectStatus = "in_progress" | "pending" | "completed";

export type PrototypeProjectSort =
  | "recently_updated"
  | "name_asc"
  | "name_desc"
  | "most_members"
  | "status";

export type PrototypeProjectView = "board" | "list";

export type PrototypeBannerTheme = "violet" | "cyan" | "rose" | "emerald";

export interface PrototypeProject {
  id: string;
  code: string;
  name: string;
  status: PrototypeProjectStatus;
  techStack: string[];
  sprintLabel: string;
  memberCount: number | null;
  bannerTheme: PrototypeBannerTheme;
  updatedAt: string;
}
