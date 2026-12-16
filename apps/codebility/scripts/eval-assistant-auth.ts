import { createServerClient } from "@supabase/ssr";

export interface MemberAuthResult {
  cookieHeader: string;
  userId: string;
  origins: string[];
  method: "password" | "magiclink";
  notes: string[];
}

function readEnv(names: string[]): string {
  for (const name of names) {
    const value = process.env[name]?.trim();
    if (value) return value;
  }
  throw new Error("Missing required environment variable: " + names.join(" or "));
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function errorDetail(value: unknown): string {
  if (!isRecord(value)) return "";
  const parts: string[] = [];
  for (const key of ["error_code", "code", "error", "msg", "message", "error_description"]) {
    const entry = value[key];
    if (typeof entry === "string" && entry.trim()) parts.push(entry.trim());
  }
  const detail = Array.from(new Set(parts)).join(": ");
  return detail.length > 200 ? detail.slice(0, 197) + "..." : detail;
}

async function readJson(response: Response): Promise<unknown> {
  try {
    return await response.json();
  } catch {
    return null;
  }
}

function serializeJar(jar: Map<string, string>): string {
  return Array.from(jar.entries())
    .map(([name, value]) => name + "=" + value)
    .join("; ");
}

export function buildMemberOriginCandidates(baseUrl: string): string[] {
  const candidates: string[] = [];

  const add = (origin: string): void => {
    if (origin && !candidates.includes(origin)) candidates.push(origin);
  };

  const override = process.env.ASSISTANT_EVAL_MEMBER_ORIGIN?.trim();

  if (override) {
    try {
      add(new URL(override).origin);
    } catch {
      throw new Error("ASSISTANT_EVAL_MEMBER_ORIGIN is not a valid URL");
    }
  }

  let base: URL;

  try {
    base = new URL(baseUrl);
  } catch {
    throw new Error("Invalid base URL: " + baseUrl);
  }

  add(base.origin);

  const loopback = base.hostname === "127.0.0.1" || base.hostname === "localhost" || base.hostname === "[::1]" || base.hostname === "::1";

  if (loopback) {
    const alternate = new URL(base.origin);
    alternate.hostname = base.hostname === "localhost" ? "127.0.0.1" : "localhost";
    add(alternate.origin);
  }

  return candidates;
}

export async function authenticateMember(baseUrl: string): Promise<MemberAuthResult> {
  const origins = buildMemberOriginCandidates(baseUrl);
  const supabaseUrl = readEnv(["NEXT_PUBLIC_SUPABASE_URL", "SUPABASE_URL"]).replace(/\/+$/, "");
  const serviceKey = readEnv(["SERVICE_ROLE_KEY", "SUPABASE_SERVICE_ROLE_KEY"]);
  const anonKey = readEnv(["NEXT_PUBLIC_SUPABASE_ANON_KEY", "ANON_PUBLIC_KEY"]);
  const email = readEnv(["ASSISTANT_EVAL_MEMBER_EMAIL", "EMAIL"]);
  const password = process.env.ASSISTANT_EVAL_MEMBER_PASSWORD?.trim() ?? "";
  const notes: string[] = [];
  const jar = new Map<string, string>();

  const supabase = createServerClient(supabaseUrl, anonKey, {
    cookies: {
      getAll() {
        return Array.from(jar.entries()).map(([name, value]) => ({ name, value }));
      },
      setAll(cookiesToSet) {
        for (const { name, value } of cookiesToSet) {
          if (value.length > 0) jar.set(name, value);
          else jar.delete(name);
        }
      },
    },
  });

  if (password) {
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    const cookieHeader = serializeJar(jar);

    if (!error && data.user?.id && cookieHeader) {
      return {
        cookieHeader,
        userId: data.user.id,
        origins,
        method: "password",
        notes,
      };
    }

    jar.clear();
    notes.push("Password sign-in failed; falling back to service-role magiclink.");
  }

  const linkResponse = await fetch(supabaseUrl + "/auth/v1/admin/generate_link", {
    method: "POST",
    headers: {
      apikey: serviceKey,
      Authorization: "Bearer " + serviceKey,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ type: "magiclink", email }),
  });
  const linkBody = await readJson(linkResponse);

  if (!linkResponse.ok) {
    const detail = errorDetail(linkBody);
    throw new Error("Supabase admin generate_link failed (HTTP " + linkResponse.status + ")" + (detail ? ": " + detail : ""));
  }

  const hashedToken = isRecord(linkBody) && typeof linkBody.hashed_token === "string" ? linkBody.hashed_token : "";

  if (!hashedToken) {
    throw new Error("Supabase admin generate_link returned no hashed_token");
  }

  const verifyResponse = await fetch(supabaseUrl + "/auth/v1/verify", {
    method: "POST",
    headers: {
      apikey: anonKey,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ type: "magiclink", token_hash: hashedToken }),
  });
  const verifyBody = await readJson(verifyResponse);

  if (!verifyResponse.ok) {
    const detail = errorDetail(verifyBody);
    throw new Error("Supabase magiclink verify failed (HTTP " + verifyResponse.status + ")" + (detail ? ": " + detail : ""));
  }

  const accessToken = isRecord(verifyBody) && typeof verifyBody.access_token === "string" ? verifyBody.access_token : "";
  const refreshToken = isRecord(verifyBody) && typeof verifyBody.refresh_token === "string" ? verifyBody.refresh_token : "";

  if (!accessToken || !refreshToken) {
    throw new Error("Supabase magiclink verify returned no session tokens");
  }

  const { data, error } = await supabase.auth.setSession({
    access_token: accessToken,
    refresh_token: refreshToken,
  });

  if (error) {
    throw new Error("Unable to apply member session: " + error.message);
  }

  const verifyUser = isRecord(verifyBody) && isRecord(verifyBody.user) && typeof verifyBody.user.id === "string" ? verifyBody.user.id : "";
  const userId = data.user?.id ?? verifyUser;

  if (!userId) {
    throw new Error("Member session is missing a user id");
  }

  const cookieHeader = serializeJar(jar);

  if (!cookieHeader) {
    throw new Error("Member session did not produce auth cookies");
  }

  return {
    cookieHeader,
    userId,
    origins,
    method: "magiclink",
    notes,
  };
}
