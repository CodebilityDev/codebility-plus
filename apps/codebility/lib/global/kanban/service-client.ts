import { createClient } from "@supabase/supabase-js";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/global/supabase";

export function createKanbanServiceClient(): SupabaseClient<Database> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const dbServiceRole = process.env.DB_SERVICE_ROLE?.trim();
  const serviceRoleKey =
    dbServiceRole !== undefined && dbServiceRole.length > 0
      ? dbServiceRole
      : process.env.SERVICE_ROLE_KEY?.trim();

  if (!url || !serviceRoleKey) {
    throw new Error(
      "NEXT_PUBLIC_SUPABASE_URL and DB_SERVICE_ROLE (or SERVICE_ROLE_KEY) are required for Kanban queue access.",
    );
  }

  return createClient<Database>(url, serviceRoleKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
}
