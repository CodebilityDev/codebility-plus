import { afterEach, describe, expect, it, vi } from "vitest";

import { createKanbanStore } from "@/store/home/kanban/kanban-store";
import type {
  KanbanBoardSnapshot,
  KanbanTask,
} from "@/types/home/kanban/kanban";
import {
  fetchKanbanSnapshot,
  sendKanbanCommand,
} from "@/utils/home/kanban/commands-client";

function task(id: string, columnId: string, position: number): KanbanTask {
  return {
    id,
    title: id,
    description: null,
    columnId,
    position,
    priority: null,
    codevId: null,
    dueDate: null,
    updatedAt: null,
    difficulty: null,
    points: null,
    type: null,
    skillCategoryId: null,
    deadline: null,
    sidekickIds: [],
  };
}

function snapshot(revision: number): KanbanBoardSnapshot {
  return {
    boardId: "board",
    boardName: "Board",
    projectId: "project",
    projectName: "Project",
    sprintId: "sprint",
    sprintName: null,
    revision,
    columns: [{ id: "column", name: "Todo", position: 1000 }],
    tasks: [
      task("task-a", "column", 1000),
      task("task-b", "column", 2000),
    ],
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("kanban store command tracking", () => {
  it("keeps a task pending until every command that tracks it is acked", () => {
    const store = createKanbanStore(snapshot(4));

    store.getState().trackCommand("command-a", ["task-a"]);
    store.getState().trackCommand("command-b", ["task-a", "task-b"]);

    const afterFirst = store.getState().ackCommand("command-a");

    expect(afterFirst).toEqual({ "task-a": true, "task-b": true });
    expect(store.getState().pendingCommands).toEqual({
      "command-b": ["task-a", "task-b"],
    });

    const afterSecond = store.getState().ackCommand("command-b");

    expect(afterSecond).toEqual({});
    expect(store.getState().pendingCommands).toEqual({});
  });

  it("applySnapshot resets revision, pending maps and move origins", () => {
    const store = createKanbanStore(snapshot(1));

    store.getState().moveTaskLocally("task-a", "column", 1);
    store.getState().trackCommand("command-a", ["task-a"]);
    store.getState().applySnapshot(snapshot(7));

    expect(store.getState().revision).toBe(7);
    expect(store.getState().pending).toEqual({});
    expect(store.getState().pendingCommands).toEqual({});
    store.getState().restoreMove("task-a");
    expect(store.getState().taskIdsByColumn.column).toEqual([
      "task-a",
      "task-b",
    ]);
  });

  it("replaceTask force-restores optimistic state during rollback", () => {
    const store = createKanbanStore(snapshot(1));
    const original = store.getState().tasksById["task-b"];

    if (!original) throw new Error("Expected task-b in the snapshot.");

    const optimistic = { ...original, title: "Optimistic" };

    store.getState().replaceTask(optimistic);
    store.getState().trackCommand("command-a", ["task-b"]);
    store.getState().ackCommand("command-a");
    store.getState().replaceTask(original);

    expect(store.getState().tasksById["task-b"]?.title).toBe("task-b");
    expect(store.getState().pending["task-b"]).toBeUndefined();
  });
});

describe("kanban commands client", () => {
  const command = {
    commandId: "11111111-1111-4111-8111-111111111111",
    boardId: "22222222-2222-4222-8222-222222222222",
    type: "deleteTask" as const,
    payload: { taskId: "33333333-3333-4333-8333-333333333333" },
  };

  it("posts the full command and surfaces nested API errors", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({ error: { code: "invalid-command", message: "Bad command" } }),
        { status: 400, headers: { "content-type": "application/json" } },
      ),
    );

    vi.stubGlobal("fetch", fetchMock);

    await expect(sendKanbanCommand(command)).rejects.toThrow("Bad command");
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/kanban/commands",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify(command),
      }),
    );
  });

  it("returns the server command id on 202", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ commandId: command.commandId }), {
          status: 202,
        }),
      ),
    );

    await expect(sendKanbanCommand(command)).resolves.toEqual({
      commandId: command.commandId,
    });
  });

  it("fetches a snapshot with a numeric revision", async () => {
    const body = snapshot(9);
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify(body), { status: 200 }),
    );

    vi.stubGlobal("fetch", fetchMock);

    await expect(fetchKanbanSnapshot("board-1")).resolves.toEqual(body);
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/kanban/boards/board-1/snapshot",
      { cache: "no-store" },
    );
  });
});
