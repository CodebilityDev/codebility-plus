import type {
  MemberProjectOption,
  MemberRoleOption,
  MemberStatusFilter,
} from "@/types/home/members/members";

export const MEMBERS_PAGE_SIZE = 20;

export const MEMBER_STATUS_OPTIONS: {
  value: MemberStatusFilter;
  label: string;
}[] = [
  { value: "active", label: "Active" },
  { value: "inactive", label: "Inactive" },
  { value: "all", label: "All" },
];

export const MEMBER_ROLE_FALLBACK: MemberRoleOption[] = [];

export const MEMBER_PROJECT_FALLBACK: MemberProjectOption[] = [];

export const MEMBER_EDITABLE_FIELDS = [
  "first_name",
  "last_name",
  "display_position",
  "positions",
  "tech_stacks",
  "headline",
  "about",
  "years_of_experience",
  "phone_number",
  "address",
  "github",
  "linkedin",
  "facebook",
  "discord",
  "portfolio_website",
  "image_url",
] as const;
