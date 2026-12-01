import { cacheLife, cacheTag } from "next/cache";

import { CACHE_TAGS } from "@/lib/global/cache-tags";
import { createClientAnon } from "@/lib/global/supabase-anon";
import { createClientServerComponent } from "@/lib/global/supabase-server";
import type {
  MemberProjectOption,
  MemberRoleOption,
} from "@/types/home/members/members";

export async function getCachedMemberRoles(): Promise<MemberRoleOption[]> {
  "use cache";
  cacheLife("hours");
  cacheTag(CACHE_TAGS.roles);

  const { data, error } = await createClientAnon()
    .from("roles")
    .select("id, name")
    .order("name", { ascending: true });

  if (error) throw error;

  return data.map((role) => ({ id: role.id, name: role.name }));
}

export async function getCachedMemberProjects(): Promise<MemberProjectOption[]> {
  "use cache: private";
  cacheLife("minutes");
  cacheTag(CACHE_TAGS.projectsList);

  const supabase = await createClientServerComponent();
  const { data, error } = await supabase
    .from("projects")
    .select("id, name")
    .order("name", { ascending: true });

  if (error) throw error;

  return data.map((project) => ({ id: project.id, name: project.name }));
}
