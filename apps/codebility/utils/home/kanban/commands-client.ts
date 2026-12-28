import {
  KANBAN_COMMANDS_API,
  kanbanSnapshotApi,
} from "@/lib/global/kanban/commands";
import type { KanbanCommand } from "@/lib/global/kanban/commands";
import type { KanbanBoardSnapshot } from "@/types/home/kanban/kanban";

export type KanbanCommandInput = KanbanCommand;

async function readError(response: Response): Promise<string> {
  try {
    const body: unknown = await response.json();

    if (typeof body === "object" && body !== null) {
      const error = (body as Record<string, unknown>).error;

      if (typeof error === "string" && error.length > 0) return error;

      if (typeof error === "object" && error !== null) {
        const message = (error as Record<string, unknown>).message;

        if (typeof message === "string" && message.length > 0) return message;
      }
    }
  } catch {
    return response.statusText || `Request failed with status ${response.status}`;
  }

  return response.statusText || `Request failed with status ${response.status}`;
}

export async function sendKanbanCommand(
  command: KanbanCommandInput,
): Promise<{ commandId: string }> {
  const response = await fetch(KANBAN_COMMANDS_API, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(command),
  });

  if (!response.ok) throw new Error(await readError(response));

  const body = (await response.json().catch(() => null)) as {
    commandId?: unknown;
  } | null;

  return {
    commandId:
      typeof body?.commandId === "string" ? body.commandId : command.commandId,
  };
}

export async function fetchKanbanSnapshot(
  boardId: string,
): Promise<KanbanBoardSnapshot> {
  const response = await fetch(kanbanSnapshotApi(boardId), {
    cache: "no-store",
  });

  if (!response.ok) throw new Error(await readError(response));

  const body: unknown = await response.json();

  if (
    typeof body !== "object" ||
    body === null ||
    typeof (body as Partial<KanbanBoardSnapshot>).revision !== "number" ||
    !Array.isArray((body as Partial<KanbanBoardSnapshot>).columns) ||
    !Array.isArray((body as Partial<KanbanBoardSnapshot>).tasks)
  ) {
    throw new Error("Invalid board snapshot response.");
  }

  return body as KanbanBoardSnapshot;
}
