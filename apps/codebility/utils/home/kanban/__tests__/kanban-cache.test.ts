/* eslint-disable codebility/route-scope */
import { describe, expect, it, vi } from "vitest";

import type { PendingMutations } from "@/types/global/optimistic-sync";
import type {
  KanbanBoardSnapshot,
  KanbanBoardState,
  KanbanTask,
} from "@/types/home/kanban/kanban";
import type { KanbanMutationPayload } from "@/types/home/kanban/optimistic";
import { normalizeKanbanSnapshot } from "@/utils/home/kanban/optimistic";
import {
  buildKanbanBoardCacheRecord,
  isKanbanBoardCacheRecord,
  KANBAN_CACHE_VERSION,
  kanbanCacheKey,
} from "@/utils/home/kanban/kanban-cache";
import type { KanbanBoardCacheRecord } from "@/utils/home/kanban/kanban-cache";

const movePayload: KanbanMutationPayload = {
  kind: "moveTask",
  sprintId: "sprint-1",
  taskId: "task-1",
  toColumnId: "col-doing",
  beforeTaskId: null,
  afterTaskId: null,
};

const updatePayload: KanbanMutationPayload = {
  kind: "updateTask",
  sprintId: "sprint-1",
  taskId: "task-2",
  title: "Renamed task",
};

function makeTask(input: {
  id: string;
  columnId: string;
  position: number;
  points?: number;
}): KanbanTask {
  return {
    id: input.id,
    title: input.id,
    description: null,
    columnId: input.columnId,
    position: input.position,
    priority: null,
    codevId: null,
    dueDate: null,
    updatedAt: null,
    version: 1,
    difficulty: null,
    points: input.points ?? null,
    type: null,
    skillCategoryId: null,
    deadline: null,
    sidekickIds: [],
    prLink: null,
    taskVariant: "regular",
    labels: [],
    ticketCode: null,
    assignee: null,
  };
}

function makeSnapshot(): KanbanBoardSnapshot {
  return {
    boardId: "board-1",
    boardName: "Sprint board",
    projectId: "project-1",
    projectName: "Codebility",
    sprintId: "sprint-1",
    sprintName: "Sprint 12",
    columns: [
      { id: "col-doing", name: "Doing", position: 2000, updatedAt: null },
      { id: "col-todo", name: "Todo", position: 1000, updatedAt: null },
    ],
    tasks: [
      makeTask({ id: "task-2", columnId: "col-todo", position: 2000, points: 3 }),
      makeTask({ id: "task-1", columnId: "col-todo", position: 1000, points: 2 }),
      makeTask({ id: "task-3", columnId: "col-doing", position: 1000, points: 5 }),
    ],
    taskTotalsByColumn: {
      "col-todo": { cards: 2, points: 5 },
      "col-doing": { cards: 1, points: 5 },
    },
    nextTaskCursorByColumn: {
      "col-todo": { position: 2000, id: "task-2" },
      "col-doing": null,
    },
  };
}

function makeState(): KanbanBoardState {
  return normalizeKanbanSnapshot(makeSnapshot());
}

function makePending(
  state: KanbanBoardState,
): PendingMutations<KanbanMutationPayload, KanbanBoardState> {
  return {
    "mutation-z": {
      mutationId: "mutation-z",
      entityKey: "task-move:task-1",
      scopeKey: "board:board-1",
      payload: movePayload,
      rollbackSnapshot: state,
      startedAt: 100,
    },
    "mutation-a": {
      mutationId: "mutation-a",
      entityKey: "task-update:task-2",
      scopeKey: "board:board-1",
      payload: updatePayload,
      rollbackSnapshot: state,
      startedAt: 200,
    },
  };
}

function buildRecord(
  overrides: Partial<Parameters<typeof buildKanbanBoardCacheRecord>[0]> = {},
): KanbanBoardCacheRecord {
  const state = overrides.state ?? makeState();

  return buildKanbanBoardCacheRecord({
    userId: "user-1",
    boardId: "board-1",
    projectId: "project-1",
    sprintId: "sprint-1",
    state,
    pendingMutations: makePending(state),
    savedAt: 1_700_000_000_000,
    ...overrides,
  });
}

function asRecord(value: unknown): Record<string, unknown> {
  return value as Record<string, unknown>;
}

describe("kanban cache record helpers", () => {
  it("builds the cache key from user and sprint", () => {
    expect(kanbanCacheKey("user-1", "sprint-1")).toBe("user-1:sprint-1");
    expect(KANBAN_CACHE_VERSION).toBe(1);
  });

  it("builds a record with identity, authoritative state, and pending in insertion order", () => {
    const state = makeState();
    const record = buildKanbanBoardCacheRecord({
      userId: "user-1",
      boardId: "board-1",
      projectId: "project-1",
      sprintId: "sprint-1",
      state,
      pendingMutations: makePending(state),
      savedAt: 1_700_000_000_000,
    });

    expect(record.key).toBe("user-1:sprint-1");
    expect(record.version).toBe(KANBAN_CACHE_VERSION);
    expect(record.userId).toBe("user-1");
    expect(record.boardId).toBe("board-1");
    expect(record.projectId).toBe("project-1");
    expect(record.sprintId).toBe("sprint-1");
    expect(record.savedAt).toBe(1_700_000_000_000);
    expect(record.state).toBe(state);
    expect(record.pending).toEqual([
      { mutationId: "mutation-z", payload: movePayload },
      { mutationId: "mutation-a", payload: updatePayload },
    ]);
  });

  it("defaults savedAt to the current time", () => {
    const now = vi.spyOn(Date, "now").mockReturnValue(1_800_000_000_000);

    try {
      expect(buildRecord({ savedAt: undefined }).savedAt).toBe(1_800_000_000_000);
    } finally {
      now.mockRestore();
    }
  });

  it("accepts a built record", () => {
    expect(isKanbanBoardCacheRecord(buildRecord())).toBe(true);
  });

  it("rejects primitives, arrays, and null", () => {
    for (const value of [null, undefined, "record", 1, true, [], [buildRecord()]]) {
      expect(isKanbanBoardCacheRecord(value)).toBe(false);
    }
  });

  it("rejects a wrong or malformed version", () => {
    const record = asRecord(buildRecord());

    expect(isKanbanBoardCacheRecord({ ...record, version: 2 })).toBe(false);
    expect(isKanbanBoardCacheRecord({ ...record, version: "1" })).toBe(false);
    expect(isKanbanBoardCacheRecord({ ...record, version: undefined })).toBe(false);
  });

  it("rejects empty identity fields and non-finite timestamps", () => {
    const record = asRecord(buildRecord());

    for (const field of ["userId", "boardId", "projectId", "sprintId", "key"]) {
      expect(isKanbanBoardCacheRecord({ ...record, [field]: "" })).toBe(false);
      expect(isKanbanBoardCacheRecord({ ...record, [field]: 7 })).toBe(false);
    }

    for (const savedAt of [NaN, Infinity, -Infinity, "1700000000000"]) {
      expect(isKanbanBoardCacheRecord({ ...record, savedAt })).toBe(false);
    }
  });

  it("rejects a state that does not match the record identity", () => {
    const record = asRecord(buildRecord());
    const state = asRecord(record.state);

    expect(isKanbanBoardCacheRecord({ ...record, state: { ...state, sprintId: "sprint-2" } })).toBe(false);
    expect(isKanbanBoardCacheRecord({ ...record, state: { ...state, boardId: "board-2" } })).toBe(false);
    expect(isKanbanBoardCacheRecord({ ...record, state: { ...state, projectId: "project-2" } })).toBe(false);
  });

  it("rejects a state with missing or malformed maps", () => {
    const record = asRecord(buildRecord());
    const state = asRecord(record.state);
    const maps = [
      "columnsById",
      "tasksById",
      "taskIdsByColumn",
      "taskTotalsByColumn",
      "nextTaskCursorByColumn",
    ];

    for (const field of maps) {
      const missing = { ...state };
      delete missing[field];

      expect(isKanbanBoardCacheRecord({ ...record, state: missing })).toBe(false);
      expect(isKanbanBoardCacheRecord({ ...record, state: { ...state, [field]: [] } })).toBe(false);
      expect(isKanbanBoardCacheRecord({ ...record, state: { ...state, [field]: null } })).toBe(false);
      expect(isKanbanBoardCacheRecord({ ...record, state: { ...state, [field]: "map" } })).toBe(false);
    }

    expect(isKanbanBoardCacheRecord({ ...record, state: null })).toBe(false);
    expect(isKanbanBoardCacheRecord({ ...record, state: "state" })).toBe(false);
    expect(isKanbanBoardCacheRecord({ ...record, state: [] })).toBe(false);
  });

  it("rejects malformed pending entries", () => {
    const record = asRecord(buildRecord());

    expect(isKanbanBoardCacheRecord({ ...record, pending: null })).toBe(false);
    expect(isKanbanBoardCacheRecord({ ...record, pending: {} })).toBe(false);
    expect(isKanbanBoardCacheRecord({ ...record, pending: "pending" })).toBe(false);
    expect(isKanbanBoardCacheRecord({ ...record, pending: [null] })).toBe(false);
    expect(isKanbanBoardCacheRecord({ ...record, pending: [{ payload: {} }] })).toBe(false);
    expect(isKanbanBoardCacheRecord({ ...record, pending: [{ mutationId: "", payload: {} }] })).toBe(false);
    expect(isKanbanBoardCacheRecord({ ...record, pending: [{ mutationId: 7, payload: {} }] })).toBe(false);
    expect(isKanbanBoardCacheRecord({ ...record, pending: [{ mutationId: "m1" }] })).toBe(false);
    expect(isKanbanBoardCacheRecord({ ...record, pending: [{ mutationId: "m1", payload: null }] })).toBe(false);
    expect(isKanbanBoardCacheRecord({ ...record, pending: [{ mutationId: "m1", payload: [] }] })).toBe(false);
    expect(isKanbanBoardCacheRecord({ ...record, pending: [{ mutationId: "m1", payload: "move" }] })).toBe(false);
    expect(
      isKanbanBoardCacheRecord({
        ...record,
        pending: [
          { mutationId: "m1", payload: movePayload },
          { mutationId: "m2", payload: { kind: "updateTask" } },
        ],
      }),
    ).toBe(true);
  });

  it("rejects a missing pending list", () => {
    const record = asRecord(buildRecord());

    const missing = { ...record };
    delete missing.pending;

    expect(isKanbanBoardCacheRecord(missing)).toBe(false);
  });
});
