import { describe, expect, it } from "vitest";
import { kanbanCommandMessageSchema } from "@/lib/global/kanban/commands";
import { parseQueuedKanbanMessage } from "@/lib/global/kanban/worker";

const boardId = "11111111-1111-4111-8111-111111111111";
const commandId = "22222222-2222-4222-8222-222222222222";
const actorId = "user-1";
const columnId = "33333333-3333-4333-8333-333333333333";
const otherColumnId = "44444444-4444-4444-8444-444444444444";
const taskId = "55555555-5555-4555-8555-555555555555";
const base = { commandId, boardId, actorId };

const validMessages = [
  {
    ...base,
    type: "moveTasks",
    payload: {
      moves: [
        {
          taskId,
          toColumnId: otherColumnId,
          beforeTaskId: null,
          afterTaskId: null,
        },
      ],
    },
  },
  {
    ...base,
    type: "createTask",
    payload: {
      taskId,
      columnId,
      title: "Build queue",
      description: "Worker",
      priority: "high",
      difficulty: "medium",
      points: 20,
      type: "FEATURE",
      skillCategoryId: "skill-1",
      deadline: "2027-01-01T00:00:00.000Z",
      codevId: "codev-1",
      sidekickIds: ["codev-2"],
    },
  },
  {
    ...base,
    type: "updateTask",
    payload: { taskId, title: "Renamed", points: 0 },
  },
  { ...base, type: "deleteTask", payload: { taskId } },
  { ...base, type: "createColumn", payload: { name: "Review" } },
  {
    ...base,
    type: "updateColumn",
    payload: { columnId, name: "Doing" },
  },
  { ...base, type: "deleteColumn", payload: { columnId } },
];

describe("kanbanCommandMessageSchema", () => {
  it.each(validMessages.map((message) => [message.type, message]))(
    "accepts a valid %s message",
    (_type, message) => {
      const result = kanbanCommandMessageSchema.safeParse(message);

      expect(result.success).toBe(true);
    },
  );

  it("trims task and column titles", () => {
    const result = kanbanCommandMessageSchema.parse({
      ...base,
      type: "createTask",
      payload: { taskId, columnId, title: "  Build queue  " },
    });

    expect(result.type === "createTask" && result.payload.title).toBe(
      "Build queue",
    );

    const column = kanbanCommandMessageSchema.parse({
      ...base,
      type: "updateColumn",
      payload: { columnId, name: "  Review  " },
    });

    expect(column.type === "updateColumn" && column.payload.name).toBe(
      "Review",
    );
  });

  it("rejects a missing actorId", () => {
    const { actorId: _actorId, ...message } = validMessages[0] as Record<
      string,
      unknown
    >;

    expect(kanbanCommandMessageSchema.safeParse(message).success).toBe(false);
  });

  it.each([
    ["non-uuid board id", { ...base, boardId: "board-1", type: "deleteTask", payload: { taskId } }],
    ["non-uuid command id", { ...base, commandId: "cmd-1", type: "deleteTask", payload: { taskId } }],
    ["unknown type", { ...base, type: "archiveTask", payload: { taskId } }],
    ["empty move list", { ...base, type: "moveTasks", payload: { moves: [] } }],
    [
      "more than 100 moves",
      {
        ...base,
        type: "moveTasks",
        payload: {
          moves: Array.from({ length: 101 }, () => ({
            taskId,
            toColumnId: columnId,
            beforeTaskId: null,
            afterTaskId: null,
          })),
        },
      },
    ],
    ["negative points", { ...base, type: "updateTask", payload: { taskId, points: -1 } }],
    ["blank create title", { ...base, type: "createTask", payload: { taskId, columnId, title: "  " } }],
    ["oversized column name", { ...base, type: "createColumn", payload: { name: "x".repeat(61) } }],
    ["non-uuid task id", { ...base, type: "deleteTask", payload: { taskId: "task-1" } }],
    [
      "non-uuid move anchor",
      {
        ...base,
        type: "moveTasks",
        payload: {
          moves: [
            {
              taskId,
              toColumnId: columnId,
              beforeTaskId: "task-2",
              afterTaskId: null,
            },
          ],
        },
      },
    ],
  ])("rejects %s", (_label, message) => {
    expect(kanbanCommandMessageSchema.safeParse(message).success).toBe(false);
  });

  it("strips unknown fields from the payload", () => {
    const result = kanbanCommandMessageSchema.parse({
      ...base,
      type: "updateTask",
      payload: { taskId, title: "Renamed", columnId: otherColumnId },
    });

    expect(result).toEqual({
      ...base,
      type: "updateTask",
      payload: { taskId, title: "Renamed" },
    });
  });
});

describe("parseQueuedKanbanMessage", () => {
  it("accepts a JSON string message", () => {
    const result = parseQueuedKanbanMessage(JSON.stringify(validMessages[3]));

    expect(result.ok).toBe(true);
    if (result.ok) expect(result.message.type).toBe("deleteTask");
  });

  it("rejects invalid JSON and invalid payloads without throwing", () => {
    const malformed = parseQueuedKanbanMessage("{not json");
    const invalid = parseQueuedKanbanMessage({ commandId, boardId });

    expect(malformed.ok).toBe(false);
    expect(invalid.ok).toBe(false);
    if (!malformed.ok) expect(malformed.error).toContain("JSON");
    if (!invalid.ok) expect(invalid.error).toContain("type");
  });
});
