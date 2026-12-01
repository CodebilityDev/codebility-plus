"use server";

import { updateTag } from "next/cache";
import { revalidatePath } from "next/cache";

import { requireIdentity } from "@/lib/global/authorize";
import { CACHE_TAGS } from "@/lib/global/cache-tags";
import { createClientServerComponent } from "@/lib/global/supabase-server";
import { expireCodevCaches } from "@/lib/global/cache-tags";
import { requireMemberAdmin } from "@/lib/home/members/access";
import type { Json } from "@/types/global/supabase";
import type { MemberProfileInput } from "@/types/home/members/members";
import { z } from "zod";

const memberIdSchema = z.string().uuid();

const optionalUrlSchema = z
  .string()
  .trim()
  .max(500)
  .refine(
    (value) =>
      value.length === 0 ||
      value.startsWith("/") ||
      /^https?:\/\/[^\s]+$/i.test(value),
    "Enter a valid URL",
  );

const profileInputSchema = z.object({
  firstName: z.string().trim().min(1).max(100),
  lastName: z.string().trim().min(1).max(100),
  displayPosition: z.string().trim().max(150),
  positions: z.array(z.string().trim().min(1).max(100)).max(20),
  techStacks: z.array(z.string().trim().min(1).max(100)).max(40),
  headline: z.string().trim().max(300),
  about: z.string().trim().max(5000),
  yearsOfExperience: z
    .string()
    .trim()
    .regex(/^\d*$/, "Use a whole number")
    .max(3),
  phoneNumber: z.string().trim().max(50),
  address: z.string().trim().max(300),
  github: optionalUrlSchema,
  linkedin: optionalUrlSchema,
  facebook: optionalUrlSchema,
  discord: optionalUrlSchema,
  portfolioWebsite: optionalUrlSchema,
  imageUrl: optionalUrlSchema,
  reason: z.string().trim().max(500),
});

const accessInputSchema = z
  .object({
    roleId: z.number().int().positive().optional(),
    active: z.boolean().optional(),
    reason: z.string().trim().max(500).optional(),
  })
  .refine((input) => input.roleId !== undefined || input.active !== undefined, {
    message: "Choose a role or status change",
  });

function nullable(value: string): string | null {
  return value.length > 0 ? value : null;
}

function uniqueList(values: string[]): string[] {
  return [...new Set(values.map((value) => value.trim()).filter(Boolean))];
}

export async function updateMemberProfile(
  memberId: string,
  input: MemberProfileInput,
): Promise<void> {
  const id = memberIdSchema.parse(memberId);
  const identity = await requireIdentity();

  await requireMemberAdmin();

  const parsed = profileInputSchema.parse(input);
  const supabase = await createClientServerComponent();

  const { data: before, error: beforeError } = await supabase
    .from("codev")
    .select(
      "first_name, last_name, display_position, positions, tech_stacks, headline, about, years_of_experience, phone_number, address, github, linkedin, facebook, discord, portfolio_website, image_url",
    )
    .eq("id", id)
    .eq("application_status", "passed")
    .maybeSingle();

  if (beforeError) throw beforeError;
  if (!before) throw new Error("Member not found");

  const years = parsed.yearsOfExperience
    ? Number(parsed.yearsOfExperience)
    : null;

  const update = {
    first_name: parsed.firstName,
    last_name: parsed.lastName,
    display_position: nullable(parsed.displayPosition),
    positions: uniqueList(parsed.positions),
    tech_stacks: uniqueList(parsed.techStacks),
    headline: nullable(parsed.headline),
    about: nullable(parsed.about),
    years_of_experience: Number.isFinite(years) ? years : null,
    phone_number: nullable(parsed.phoneNumber),
    address: nullable(parsed.address),
    github: nullable(parsed.github),
    linkedin: nullable(parsed.linkedin),
    facebook: nullable(parsed.facebook),
    discord: nullable(parsed.discord),
    portfolio_website: nullable(parsed.portfolioWebsite),
    image_url: nullable(parsed.imageUrl),
    updated_at: new Date().toISOString(),
  };

  const { error } = await supabase.from("codev").update(update).eq("id", id);

  if (error) throw error;

  const { error: auditError } = await supabase
    .from("member_admin_audit")
    .insert({
      actor_id: identity.userId,
      target_id: id,
      action: "profile_update",
      before: before as Json,
      after: update as Json,
      reason: nullable(parsed.reason),
    });

  if (auditError) throw auditError;

  await expireCodevCaches();
  updateTag(CACHE_TAGS.members);
  revalidatePath("/home/members");
  revalidatePath("/home/members/" + id);
}

export async function updateMemberAccess(
  memberId: string,
  input: unknown,
): Promise<void> {
  const id = memberIdSchema.parse(memberId);
  await requireIdentity();
  await requireMemberAdmin();

  const parsed = accessInputSchema.parse(input);
  const supabase = await createClientServerComponent();

  const { error } = await supabase.rpc("admin_update_member_access", {
    p_target_id: id,
    p_role_id: parsed.roleId,
    p_availability: parsed.active,
    p_reason: parsed.reason?.trim() ?? undefined,
  });

  if (error) throw error;

  await expireCodevCaches();
  updateTag(CACHE_TAGS.members);
  revalidatePath("/home/members");
  revalidatePath("/home/members/" + id);
}