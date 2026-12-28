import { reportError } from "@/lib/global/error-reporting";
import { isSameOriginRequest } from "@/lib/global/assistant/guardrails/route-policy";
import {
  authenticateKanbanCommand,
  authorizeBoardAccess,
  createKanbanRequestClient,
  kanbanErrorResponse,
} from "@/lib/global/kanban/api-auth";
import {
  KANBAN_COMMANDS_API,
  kanbanCommandSchema,
} from "@/lib/global/kanban/commands";
import type { KanbanCommandMessage } from "@/lib/global/kanban/commands";
import { createKanbanServiceClient } from "@/lib/global/kanban/service-client";


const ROUTE = KANBAN_COMMANDS_API;

export async function POST(request: Request): Promise<Response> {
  const identity = await authenticateKanbanCommand(ROUTE);

  if (identity instanceof Response) return identity;

  if (!isSameOriginRequest(request)) {
    return kanbanErrorResponse(403, "cross-origin", "Cross-origin requests are not allowed.");
  }

  const actorId = identity.codev?.id;

  if (!actorId) {
    return kanbanErrorResponse(403, "forbidden", "You do not have access to Kanban.");
  }

  let payload: unknown;

  try {
    payload = await request.json();
  } catch {
    return kanbanErrorResponse(400, "invalid-body", "Request body must be JSON.");
  }

  const parsed = kanbanCommandSchema.safeParse(payload);

  if (!parsed.success) {
    return kanbanErrorResponse(
      400,
      "invalid-command",
      "Request body must be a valid Kanban command.",
    );
  }

  const command = parsed.data;

  const supabase = await createKanbanRequestClient(ROUTE);

  if (supabase instanceof Response) return supabase;

  const denied = await authorizeBoardAccess(supabase, command.boardId, ROUTE);

  if (denied) return denied;

  const message: KanbanCommandMessage = { ...command, actorId };

  try {
    const { error } = await createKanbanServiceClient().rpc(
      "kanban_enqueue_command",
      { p_message: message },
    );

    if (error) throw error;
  } catch (error) {
    reportError(error, {
      source: "server",
      boundary: "kanban-api",
      route: ROUTE,
      section: "enqueue",
    });
    return kanbanErrorResponse(
      503,
      "unavailable",
      "The Kanban command queue is unavailable.",
    );
  }

  return Response.json(
    { commandId: command.commandId },
    { status: 202, headers: { "cache-control": "no-store" } },
  );
}
