import "server-only";

import type { Identity } from "@/lib/global/authorize";
import type { AssistantRateLimitResult } from "@/lib/global/assistant/contracts";

import { createClientServerComponent } from "@/lib/global/supabase-server";

const MEMBER_LIMIT = 30;
const PUBLIC_LIMIT = 12;
const WINDOW_SECONDS = 5 * 60;

export async function consumeMemberRateLimit(
  identity: Identity,
): Promise<AssistantRateLimitResult> {
  return consume(`member:${identity.userId}`, MEMBER_LIMIT);
}

export async function consumePublicRateLimit(
  identifier: string,
): Promise<AssistantRateLimitResult> {
  return consume(`public:${identifier}`, PUBLIC_LIMIT);
}

async function consume(
  key: string,
  limit: number,
): Promise<AssistantRateLimitResult> {
  try {
    const supabase = await createClientServerComponent();
    const { data, error } = await supabase
      .rpc("consume_assistant_rate_limit", {
        p_key: key,
        p_limit: limit,
        p_window_seconds: WINDOW_SECONDS,
      })
      .maybeSingle();

    if (error || !data) {
      return {
        ok: false,
        reason: "unavailable",
        error: error?.message ?? "Rate limit service unavailable",
      };
    }

    if (!data.allowed) {
      return { ok: false, reason: "rate-limited", resetAt: data.reset_at };
    }

    return { ok: true, remaining: data.remaining, resetAt: data.reset_at };
  } catch (error) {
    return {
      ok: false,
      reason: "unavailable",
      error:
        error instanceof Error
          ? error.message
          : "Rate limit service unavailable",
    };
  }
}
