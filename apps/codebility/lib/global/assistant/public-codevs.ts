import "server-only";

import { createClientAnon } from "@/lib/global/supabase-anon";

const ADMIN_ROLE_ID = 1;
const MAX_CANDIDATES = 200;
const SEARCH_LIMIT = 5;
const RECOMMENDATION_LIMIT = 3;
const FOUNDER_ID = process.env.NEXT_PUBLIC_FOUNDER_USER_ID?.trim() ?? "";

export interface PublicCodev {
  id: string;
  name: string;
  role: string;
  imageUrl: string | null;
  href: string;
  skills: string[];
  available: boolean;
  reason?: string;
}

interface PublicCodevRow {
  id: string;
  first_name: string | null;
  last_name: string | null;
  image_url: string | null;
  display_position: string | null;
  availability_status: boolean | null;
  tech_stacks: string[] | null;
  role_id: number | null;
  landing_rank_score: number | null;
}

function tokenize(value: string): string[] {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9+#.\s-]+/g, " ")
    .split(/\s+/)
    .map((token) => token.replace(/[.+#]/g, ""))
    .filter((token) => token.length > 1)
    .slice(0, 12);
}

function cleanText(value: string, max: number): string {
  return value.trim().slice(0, max);
}

function profileName(row: PublicCodevRow): string {
  return [row.first_name, row.last_name].filter(Boolean).join(" ").trim() || "CoDev";
}

function profileSkills(row: PublicCodevRow): string[] {
  return [...new Set((row.tech_stacks ?? []).filter(Boolean))].slice(0, 5);
}

function toPublicCodev(row: PublicCodevRow): PublicCodev {
  const role = row.display_position?.trim();

  return {
    id: row.id,
    name: profileName(row),
    role: role ?? "CoDev",
    imageUrl: row.image_url,
    href: "/profiles/" + row.id,
    skills: profileSkills(row),
    available: row.availability_status === true,
  };
}

function rowTokens(row: PublicCodevRow): string[] {
  return tokenize(
    [profileName(row), row.display_position ?? "", ...(row.tech_stacks ?? [])].join(" "),
  );
}

function textScore(row: PublicCodevRow, tokens: string[]): number {
  if (tokens.length === 0) return 0;

  const haystack = rowTokens(row);
  return tokens.reduce(
    (score, token) =>
      score +
      (haystack.includes(token)
        ? 3
        : haystack.some((candidate) => candidate.includes(token))
          ? 1
          : 0),
    0,
  );
}

function roleMatches(row: PublicCodevRow, role: string): boolean {
  if (!role) return true;
  const haystack = (row.display_position ?? "").toLowerCase();
  return haystack.includes(role.toLowerCase());
}

function stackMatches(row: PublicCodevRow, skills: string[]): number {
  if (skills.length === 0) return 0;

  const stack = (row.tech_stacks ?? []).map((skill) => skill.toLowerCase());
  return skills.reduce(
    (score, skill) =>
      score + (stack.some((candidate) => candidate.includes(skill.toLowerCase())) ? 2 : 0),
    0,
  );
}

async function fetchPublicCodevs(): Promise<PublicCodevRow[]> {
  const { data, error } = await createClientAnon()
    .from("codev")
    .select(
      "id, first_name, last_name, image_url, display_position, availability_status, tech_stacks, role_id, landing_rank_score",
    )
    .eq("application_status", "passed")
    .order("landing_rank_score", { ascending: false })
    .order("id", { ascending: true })
    .limit(MAX_CANDIDATES);

  if (error) throw error;

  return data;
}

export async function searchPublicCodevs(input: {
  query?: string;
  role?: string;
  skills?: string[];
  limit?: number;
}): Promise<PublicCodev[]> {
  const query = cleanText(input.query ?? "", 120);
  const role = cleanText(input.role ?? "", 60);
  const skills = (input.skills ?? []).map((skill) => cleanText(skill, 40)).filter(Boolean);
  const limit = Math.min(Math.max(Math.trunc(input.limit ?? SEARCH_LIMIT), 1), 5);
  const tokens = tokenize(query);
  const rows = await fetchPublicCodevs();
  const techTokens = tokens.filter((token) =>
    rows.some((row) =>
      (row.tech_stacks ?? []).some((skill) => skill.toLowerCase().includes(token)),
    ),
  );

  const scored = rows
    .filter((row) => roleMatches(row, role))
    .filter((row) => skills.length === 0 || stackMatches(row, skills) > 0)
    .filter(
      (row) =>
        techTokens.length === 0 ||
        (row.tech_stacks ?? []).some((skill) =>
          techTokens.some((token) => skill.toLowerCase().includes(token)),
        ),
    )
    .map((row) => {
      const matchedSkills = (row.tech_stacks ?? []).filter((skill) =>
        techTokens.some((token) => skill.toLowerCase().includes(token)),
      );

      return {
        row,
        matchedSkills,
        score:
          textScore(row, tokens) +
          (row.availability_status === true ? 2 : 0) +
          (row.role_id === ADMIN_ROLE_ID ? 0 : 1),
      };
    })
    .filter((entry) => tokens.length === 0 || entry.score > 0)
    .sort((left, right) => {
      if (right.score !== left.score) return right.score - left.score;
      return (right.row.landing_rank_score ?? 0) - (left.row.landing_rank_score ?? 0);
    });

  return scored.slice(0, limit).map(({ row, matchedSkills }) => {
    const publicCodev = toPublicCodev(row);
    const orderedSkills = [
      ...matchedSkills,
      ...publicCodev.skills.filter(
        (skill) => !matchedSkills.some((matched) => matched.toLowerCase() === skill.toLowerCase()),
      ),
    ].slice(0, 5);

    return { ...publicCodev, skills: orderedSkills };
  });
}

export async function recommendPublicCodevs(input: {
  needs: string;
  role?: string;
  skills?: string[];
  limit?: number;
}): Promise<PublicCodev[]> {
  const needs = cleanText(input.needs, 300);
  const role = cleanText(input.role ?? "", 60);
  const requestedSkills = (input.skills ?? [])
    .map((skill) => cleanText(skill, 40))
    .filter(Boolean);
  const limit = Math.min(
    Math.max(Math.trunc(input.limit ?? RECOMMENDATION_LIMIT), 1),
    5,
  );
  const tokens = tokenize(needs);
  const rows = (await fetchPublicCodevs()).filter(
    (row) =>
      row.availability_status === true &&
      row.role_id !== ADMIN_ROLE_ID &&
      roleMatches(row, role),
  );

  const scored = rows
    .map((row) => {
      const skillScore = stackMatches(row, requestedSkills);
      const needScore = textScore(row, tokens);
      return { row, skillScore, needScore, total: skillScore * 2 + needScore };
    })
    .sort((left, right) => {
      if (right.total !== left.total) return right.total - left.total;
      return (right.row.landing_rank_score ?? 0) - (left.row.landing_rank_score ?? 0);
    });

  return scored.slice(0, limit).map(({ row, needScore }) => {
    const matchedSkills = profileSkills(row).filter((skill) =>
      requestedSkills.some((requested) => skill.toLowerCase().includes(requested.toLowerCase())),
    );
    const matchLabel =
      matchedSkills.length > 0
        ? "Strong fit for " + matchedSkills.slice(0, 2).join(" and ")
        : needScore > 0
          ? "Matches your project needs"
          : row.display_position
            ? "Experienced " + row.display_position.trim()
            : "Strong engagement record";

    const publicCodev = toPublicCodev(row);
    const orderedSkills = [
      ...matchedSkills,
      ...publicCodev.skills.filter((skill) => !matchedSkills.includes(skill)),
    ].slice(0, 5);

    return {
      ...publicCodev,
      skills: orderedSkills,
      reason: matchLabel + ". Ranked highly for engagement.",
    };
  });
}

export async function getPublicFounder(): Promise<PublicCodev | null> {
  const rows = (await fetchPublicCodevs()).filter(
    (row) => row.role_id === ADMIN_ROLE_ID,
  );

  const founder =
    rows.find((row) => FOUNDER_ID && row.id === FOUNDER_ID) ??
    rows.find((row) => /founder|ceo/i.test(row.display_position ?? "")) ??
    null;

  if (!founder) return null;

  return {
    ...toPublicCodev(founder),
    role: "Founder / CEO",
  };
}
