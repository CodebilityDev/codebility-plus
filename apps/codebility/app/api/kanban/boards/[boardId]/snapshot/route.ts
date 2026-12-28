import { z } from "zod";
import { reportError } from "@/lib/global/error-reporting";
import {
  authenticateKanban,
  authorizeBoardAccess,
  createKanbanRequestClient,
  kanbanErrorResponse,
} from "@/lib/global/kanban/api-auth";
import { loadBoardSnapshotByBoardId } from "@/lib/global/kanban/board-snapshot";


const ROUTE = "/api/kanban/boards/[boardId]/snapshot";
const boardIdSchema = z.string().uuid();

interface SnapshotRouteContext {
  params: Promise<{ boardId: string }>;
}

export async function GET(
  _request: Request,
  context: SnapshotRouteContext,
): Promise<Response> {
  const identity = await authenticateKanban(ROUTE);

  if (identity instanceof Response) return identity;

  const { boardId } = await context.params;

  if (!boardIdSchema.safeParse(boardId).success) {
    return kanbanErrorResponse(404, "not-found", "Board not found.");
  }

  const supabase = await createKanbanRequestClient(ROUTE);

  if (supabase instanceof Response) return supabase;

  const denied = await authorizeBoardAccess(supabase, boardId, ROUTE);

  if (denied) return denied;

  let snapshot;

  try {
    snapshot = await loadBoardSnapshotByBoardId(supabase, boardId);
  } catch (error) {
    reportError(error, {
      source: "server",
      boundary: "kanban-api",
      route: ROUTE,
      section: "snapshot",
    });
    return kanbanErrorResponse(503, "unavailable", "Unable to load the board.");
  }

  if (!snapshot) {
    return kanbanErrorResponse(404, "not-found", "Board not found.");
  }

  return Response.json(snapshot, {
    headers: { "cache-control": "no-store" },
  });
}
