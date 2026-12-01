import type { Identity } from "@/lib/global/authorize";
import { AuthorizationError, requireIdentity } from "@/lib/global/authorize";
import { isSameOriginRequest } from "@/lib/global/assistant/guardrails/route-policy";
import type {
  WelcomeBriefCounts,
  WelcomeBriefResponse,
} from "@/lib/global/assistant/welcome";
import {
  WELCOME_ENDPOINT,
  WELCOME_NOTIFICATION_LIMIT,
  WELCOME_PROPOSAL_LIMIT,
  WELCOME_PROPOSAL_WINDOW_MS,
  WELCOME_TASK_HORIZON_DAYS,
  WELCOME_TASK_LIMIT,
  addWelcomeDays,
  buildWelcomeBrief,
  generateWelcomeGreeting,
  hasWelcomeContent,
  readWelcomeEnabled,
  welcomeLocalDate,
} from "@/lib/global/assistant/welcome";
import { createClientServerComponent } from "@/lib/global/supabase-server";
import { reportError } from "@/lib/global/error-reporting";
import type { Json } from "@/types/global/supabase";

const BOUNDARY = "assistant-welcome";
const NO_STORE = { "cache-control": "no-store" };

type ServerClient = Awaited<ReturnType<typeof createClientServerComponent>>;

interface TaskDueFilter {
  before?: string;
  on?: string;
  after?: string;
  notAfter?: string;
}

function jsonError(status: number, code: string, message: string): Response {
  return Response.json({ error: { code, message } }, { status });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function welcomeNow(offsetMs = 0): Date {
  return new Date(Date.now() + offsetMs);
}

function crossOriginRejected(): Response {
  return jsonError(
    403,
    "cross-origin",
    "Cross-origin requests are not allowed.",
  );
}

function failure(error: unknown, message: string): Response {
  reportError(error, {
    source: "server",
    boundary: BOUNDARY,
    route: WELCOME_ENDPOINT,
  });

  return jsonError(500, "internal-error", message);
}

async function authenticate(): Promise<Identity | Response> {
  try {
    return await requireIdentity();
  } catch (error) {
    if (error instanceof AuthorizationError) {
      return error.code === "unauthenticated"
        ? jsonError(401, "unauthenticated", "Sign in to use the assistant.")
        : jsonError(
            403,
            "forbidden",
            "You do not have access to the assistant.",
          );
    }

    return failure(error, "Unable to authenticate the request.");
  }
}

async function countOpenTasks(
  supabase: ServerClient,
  userId: string,
  due: TaskDueFilter = {},
): Promise<number> {
  let query = supabase
    .from("tasks")
    .select("id", { count: "exact", head: true })
    .eq("codev_id", userId)
    .eq("is_archive", false)
    .is("deleted_at", null);

  if (due.before) query = query.lt("due_date", due.before);
  if (due.on) query = query.eq("due_date", due.on);
  if (due.after) query = query.gt("due_date", due.after);
  if (due.notAfter) query = query.lte("due_date", due.notAfter);

  const { count, error } = await query;

  if (error) throw error;

  return count ?? 0;
}

async function countExpiringProposals(
  supabase: ServerClient,
  userId: string,
  afterIso: string,
  beforeIso: string,
): Promise<number> {
  const { count, error } = await supabase
    .from("assistant_proposals")
    .select("id", { count: "exact", head: true })
    .eq("codev_id", userId)
    .eq("status", "pending")
    .gt("expires_at", afterIso)
    .lte("expires_at", beforeIso);

  if (error) throw error;

  return count ?? 0;
}

export async function GET(): Promise<Response> {
  const identity = await authenticate();

  if (identity instanceof Response) return identity;

  try {
    const supabase = await createClientServerComponent();

    const { data: preferences, error: preferencesError } = await supabase
      .from("assistant_preferences")
      .select("notification_rules, timezone")
      .eq("codev_id", identity.userId)
      .maybeSingle();

    if (preferencesError) throw preferencesError;

    if (!readWelcomeEnabled(preferences?.notification_rules)) {
      const disabled: WelcomeBriefResponse = { enabled: false };

      return Response.json(disabled, { headers: NO_STORE });
    }

    const now = welcomeNow();
    const nowIso = now.toISOString();
    const timeZone = preferences?.timezone ?? null;
    const today = welcomeLocalDate(now, timeZone);
    const horizon = addWelcomeDays(today, WELCOME_TASK_HORIZON_DAYS);
    const expiringBefore = welcomeNow(WELCOME_PROPOSAL_WINDOW_MS).toISOString();

    const [
      notificationsResult,
      openTasks,
      overdueTasks,
      dueTodayTasks,
      upcomingTasks,
      tasksResult,
      proposalsResult,
      expiringSoonProposals,
    ] = await Promise.all([
      supabase
        .from("notifications")
        .select(
          "id, title, message, type, priority, action_url, created_at",
          { count: "exact" },
        )
        .eq("recipient_id", identity.userId)
        .or("read.is.null,read.eq.false")
        .or("archived.is.null,archived.eq.false")
        .or("expires_at.is.null,expires_at.gt." + nowIso)
        .order("created_at", { ascending: false })
        .limit(WELCOME_NOTIFICATION_LIMIT),
      countOpenTasks(supabase, identity.userId),
      countOpenTasks(supabase, identity.userId, { before: today }),
      countOpenTasks(supabase, identity.userId, { on: today }),
      countOpenTasks(supabase, identity.userId, {
        after: today,
        notAfter: horizon,
      }),
      supabase
        .from("tasks")
        .select("id, title, project_id, priority, due_date")
        .eq("codev_id", identity.userId)
        .eq("is_archive", false)
        .is("deleted_at", null)
        .not("due_date", "is", null)
        .lte("due_date", horizon)
        .order("due_date", { ascending: true })
        .limit(WELCOME_TASK_LIMIT),
      supabase
        .from("assistant_proposals")
        .select("id, tool, summary, expires_at", { count: "exact" })
        .eq("codev_id", identity.userId)
        .eq("status", "pending")
        .gt("expires_at", nowIso)
        .order("expires_at", { ascending: true })
        .limit(WELCOME_PROPOSAL_LIMIT),
      countExpiringProposals(supabase, identity.userId, nowIso, expiringBefore),
    ]);

    if (notificationsResult.error) throw notificationsResult.error;
    if (tasksResult.error) throw tasksResult.error;
    if (proposalsResult.error) throw proposalsResult.error;

    const counts: WelcomeBriefCounts = {
      unreadNotifications: notificationsResult.count ?? 0,
      openTasks,
      overdueTasks,
      dueTodayTasks,
      upcomingTasks,
      pendingProposals: proposalsResult.count ?? 0,
      expiringSoonProposals,
    };

    let greeting: string | null = null;

    if (hasWelcomeContent(counts)) {
      try {
        greeting = await generateWelcomeGreeting({
          sessionId: identity.userId,
          firstName: identity.codev?.first_name ?? null,
          counts,
          now,
          timeZone,
        });
      } catch (error) {
        reportError(error, {
          source: "server",
          boundary: BOUNDARY,
          route: WELCOME_ENDPOINT,
          section: "welcome-greeting",
        });
      }
    }

    const brief: WelcomeBriefResponse = buildWelcomeBrief({
      now,
      timeZone,
      firstName: identity.codev?.first_name ?? null,
      counts,
      notifications: notificationsResult.data,
      tasks: tasksResult.data,
      proposals: proposalsResult.data,
      greeting,
    });

    return Response.json(brief, { headers: NO_STORE });
  } catch (error) {
    return failure(error, "Unable to load the welcome briefing.");
  }
}

export async function PATCH(request: Request): Promise<Response> {
  const identity = await authenticate();

  if (identity instanceof Response) return identity;

  if (!isSameOriginRequest(request)) return crossOriginRejected();

  let payload: unknown;

  try {
    payload = await request.json();
  } catch {
    return jsonError(400, "invalid-body", "Request body must be JSON.");
  }

  if (!isRecord(payload)) {
    return jsonError(400, "invalid-body", "Request body must be a JSON object.");
  }

  const enabled = payload.enabled;

  if (typeof enabled !== "boolean") {
    return jsonError(400, "invalid-enabled", "enabled must be a boolean.");
  }

  try {
    const supabase = await createClientServerComponent();

    const { data: preferences, error: preferencesError } = await supabase
      .from("assistant_preferences")
      .select("notification_rules")
      .eq("codev_id", identity.userId)
      .maybeSingle();

    if (preferencesError) throw preferencesError;

    const existingRules = isRecord(preferences?.notification_rules)
      ? preferences.notification_rules
      : {};

    const notificationRules = {
      ...existingRules,
      welcomeEnabled: enabled,
    };

    const { error: upsertError } = await supabase
      .from("assistant_preferences")
      .upsert(
        {
          codev_id: identity.userId,
          notification_rules: notificationRules as unknown as Json,
          updated_at: welcomeNow().toISOString(),
        },
        { onConflict: "codev_id" },
      );

    if (upsertError) throw upsertError;

    return Response.json({ enabled }, { headers: NO_STORE });
  } catch (error) {
    return failure(error, "Unable to update the welcome briefing setting.");
  }
}
