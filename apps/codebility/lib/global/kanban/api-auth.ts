import type { Identity } from "@/lib/global/authorize";
import { PERMISSION_CLAIM_VERSION, readCustomClaims } from "@/lib/global/session-claims";
import { getSessionUser } from "@/lib/global/session";
import { AuthorizationError, authorize } from "@/lib/global/authorize";
import { canManageTasks } from "@/constants/global/permissions";
import { reportError } from "@/lib/global/error-reporting";
import {
  loadBoardProjectId,
} from "@/lib/global/kanban/board-snapshot";
import type { KanbanSnapshotClient } from "@/lib/global/kanban/board-snapshot";
import { getAccess, getAccessibleProjectIds } from "@/lib/global/permissions";
import { createClientServerComponent } from "@/lib/global/supabase-server";

const BOUNDARY = "kanban-api";

const APPLICANT_STATUSES = new Set([
  "applying",
  "pending",
  "testing",
  "onboarding",
  "waitlist",
]);

export function kanbanErrorResponse(
  status: number,
  code: string,
  message: string,
): Response {
  return Response.json(
    { error: { code, message } },
    { status, headers: { "cache-control": "no-store" } },
  );
}

function report(error: unknown, route: string, section: string): void {
  reportError(error, { source: "server", boundary: BOUNDARY, route, section });
}

async function sessionGate(route: string): Promise<Response | null> {
  try {
    const { supabase } = await getSessionUser();
    const { data, error } = await supabase.auth.getClaims();

    if (error || !data?.claims.sub) {
      return kanbanErrorResponse(401, "unauthenticated", "Sign in to continue.");
    }

    const claims = data.claims as Record<string, unknown>;
    const metadata = claims.user_metadata as
      | { email_verified?: boolean }
      | undefined;

    if (metadata?.email_verified === false) {
      return kanbanErrorResponse(
        403,
        "email-unverified",
        "Verify your email to continue.",
      );
    }

    const currentLevel = typeof claims.aal === "string" ? claims.aal : null;
    const custom = readCustomClaims(claims);
    let requiresAal2: boolean;

    if (custom.mask !== null && custom.version === PERMISSION_CLAIM_VERSION) {
      requiresAal2 = custom.hasMfa;
    } else {
      const { data: assurance } =
        await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
      requiresAal2 = assurance?.nextLevel === "aal2";
    }

    if (requiresAal2 && currentLevel !== "aal2") {
      return kanbanErrorResponse(
        403,
        "mfa-required",
        "Complete two-factor verification to continue.",
      );
    }

    return null;
  } catch (error) {
    report(error, route, "session-gate");
    return kanbanErrorResponse(503, "unavailable", "Unable to verify the session.");
  }
}

function accountGate(identity: Identity): Response | null {
  const codev = identity.codev;

  if (
    !codev ||
    codev.availability_status === false ||
    codev.internal_status === "INACTIVE"
  ) {
    return kanbanErrorResponse(403, "forbidden", "This account is inactive.");
  }

  const status = codev.application_status;

  if (
    status === "failed" ||
    status === "denied" ||
    (status !== null && APPLICANT_STATUSES.has(status))
  ) {
    return kanbanErrorResponse(
      403,
      "forbidden",
      "This account does not have access to Kanban.",
    );
  }

  return null;
}

export async function authenticateKanban(
  route: string,
): Promise<Identity | Response> {
  const denied = await sessionGate(route);

  if (denied) return denied;

  try {
    const identity = await authorize("kanban");
    const accountDenied = accountGate(identity);

    return accountDenied ?? identity;
  } catch (error) {
    if (error instanceof AuthorizationError) {
      return error.code === "unauthenticated"
        ? kanbanErrorResponse(401, "unauthenticated", "Sign in to continue.")
        : kanbanErrorResponse(403, "forbidden", "You do not have access to Kanban.");
    }

    report(error, route, "authenticate");
    return kanbanErrorResponse(503, "unavailable", "Unable to authenticate the request.");
  }
}

export async function authenticateKanbanCommand(
  route: string,
): Promise<Identity | Response> {
  const identity = await authenticateKanban(route);

  if (identity instanceof Response) return identity;

  try {
    const { roleId } = await getAccess();

    if (!canManageTasks(roleId)) {
      return kanbanErrorResponse(
        403,
        "forbidden",
        "Task management requires an authorized role.",
      );
    }
  } catch (error) {
    report(error, route, "task-manager");
    return kanbanErrorResponse(503, "unavailable", "Unable to authenticate the request.");
  }

  return identity;
}

export async function createKanbanRequestClient(
  route: string,
): Promise<KanbanSnapshotClient | Response> {
  try {
    return await createClientServerComponent();
  } catch (error) {
    report(error, route, "supabase");
    return kanbanErrorResponse(503, "unavailable", "Unable to load the board.");
  }
}

export async function authorizeBoardAccess(
  supabase: KanbanSnapshotClient,
  boardId: string,
  route: string,
): Promise<Response | null> {
  try {
    const projectId = await loadBoardProjectId(supabase, boardId);

    if (!projectId) {
      return kanbanErrorResponse(404, "not-found", "Board not found.");
    }

    const accessibleProjectIds = await getAccessibleProjectIds();

    if (accessibleProjectIds !== null && !accessibleProjectIds.includes(projectId)) {
      return kanbanErrorResponse(403, "forbidden", "You do not have access to this board.");
    }
  } catch (error) {
    report(error, route, "board-access");
    return kanbanErrorResponse(503, "unavailable", "Unable to load the board.");
  }

  return null;
}