import { beforeEach, describe, expect, it, vi } from "vitest";

import type * as KanbanCachedModule from "@/lib/home/kanban/kanban-cached";

const {
  authorizeMock,
  requireProjectAccessMock,
  createClientServerComponentMock,
  resolveSprintBoardMock,
  loadBoardSnapshotMock,
  getSkillCategoriesMock,
} = vi.hoisted(() => ({
  authorizeMock: vi.fn(),
  requireProjectAccessMock: vi.fn(),
  createClientServerComponentMock: vi.fn(),
  resolveSprintBoardMock: vi.fn(),
  loadBoardSnapshotMock: vi.fn(),
  getSkillCategoriesMock: vi.fn(),
}));

vi.mock("next/cache", () => ({
  cacheLife: vi.fn(),
  cacheTag: vi.fn(),
}));

vi.mock("@/lib/global/authorize", () => ({
  authorize: authorizeMock,
}));

vi.mock("@/lib/global/permissions", () => ({
  requireProjectAccess: requireProjectAccessMock,
}));

vi.mock("@/lib/global/supabase-server", () => ({
  createClientServerComponent: createClientServerComponentMock,
}));

vi.mock("@/lib/home/kanban/mutation-context", () => ({
  resolveSprintBoard: resolveSprintBoardMock,
}));

vi.mock("@/lib/global/skill-categories-cached", () => ({
  getSkillCategories: getSkillCategoriesMock,
}));

vi.mock("@/lib/home/kanban/kanban-cached", async (importOriginal) => {
  const actual =
    await importOriginal<typeof KanbanCachedModule>();
  return { ...actual, loadBoardSnapshot: loadBoardSnapshotMock };
});

import {
  getFilteredKanbanBoard,
  getKanbanFilterOptions,
} from "@/actions/home/kanban/filters";
import type {
  KanbanBoardSnapshot,
  KanbanTaskFilters,
} from "@/types/home/kanban/kanban";

const filters: KanbanTaskFilters = {
  search: "",
  assigneeId: null,
  priority: null,
  difficulty: null,
  type: null,
  skillCategoryId: null,
};

const snapshot = { boardId: "board-1" } as KanbanBoardSnapshot;

function unauthorizedError() {
  return Object.assign(new Error("Unauthorized"), { code: "unauthenticated" });
}

function createCodevSupabase(result: {
  data?: Record<string, unknown>[];
  error?: unknown;
}) {
  const calls: { method: string; args: unknown[] }[] = [];

  const builder = {
    select(columns: string) {
      calls.push({ method: "select", args: [columns] });
      return builder;
    },
    eq(column: string, value: unknown) {
      calls.push({ method: "eq", args: [column, value] });
      return builder;
    },
    not(column: string, operator: string, value: unknown) {
      calls.push({ method: "not", args: [column, operator, value] });
      return builder;
    },
    neq(column: string, value: unknown) {
      calls.push({ method: "neq", args: [column, value] });
      return builder;
    },
    order(column: string, options: unknown) {
      calls.push({ method: "order", args: [column, options] });
      return builder;
    },
    limit(value: number) {
      calls.push({ method: "limit", args: [value] });
      return Promise.resolve({
        data: result.data ?? [],
        error: result.error ?? null,
      });
    },
  };

  return {
    client: {
      from: vi.fn((table: string) => {
        calls.push({ method: "from", args: [table] });
        return builder;
      }),
    },
    calls,
  };
}

describe("Kanban filter actions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    authorizeMock.mockResolvedValue({});
    requireProjectAccessMock.mockResolvedValue(undefined);
    resolveSprintBoardMock.mockResolvedValue({
      boardId: "board-1",
      projectId: "project-1",
    });
    loadBoardSnapshotMock.mockResolvedValue(snapshot);
    createClientServerComponentMock.mockResolvedValue({});
    getSkillCategoriesMock.mockResolvedValue([]);
  });

  it("rejects unauthenticated board filter requests before loading data", async () => {
    authorizeMock.mockRejectedValue(unauthorizedError());

    await expect(
      getFilteredKanbanBoard({ sprintId: "sprint-1", filters }),
    ).rejects.toThrow("Unauthorized");

    expect(createClientServerComponentMock).not.toHaveBeenCalled();
    expect(loadBoardSnapshotMock).not.toHaveBeenCalled();
  });

  it("rejects board filter requests without project membership", async () => {
    requireProjectAccessMock.mockRejectedValue(
      new Error("Forbidden: not a member of this project"),
    );

    await expect(
      getFilteredKanbanBoard({ sprintId: "sprint-1", filters }),
    ).rejects.toThrow("Forbidden: not a member of this project");

    expect(authorizeMock).toHaveBeenCalledWith("kanban");
    expect(requireProjectAccessMock).toHaveBeenCalledWith(
      "project-1",
      "member",
    );
    expect(loadBoardSnapshotMock).not.toHaveBeenCalled();
  });

  it("returns null for invalid board filter input without authorizing", async () => {
    await expect(
      getFilteredKanbanBoard({ sprintId: "", filters }),
    ).resolves.toBeNull();
    await expect(
      getFilteredKanbanBoard({
        sprintId: "sprint-1",
        filters: { ...filters, priority: 123 } as never,
      }),
    ).resolves.toBeNull();

    expect(authorizeMock).not.toHaveBeenCalled();
    expect(loadBoardSnapshotMock).not.toHaveBeenCalled();
  });

  it("returns null when the sprint board context is missing", async () => {
    resolveSprintBoardMock.mockResolvedValue(null);

    await expect(
      getFilteredKanbanBoard({ sprintId: "sprint-1", filters }),
    ).resolves.toBeNull();

    expect(requireProjectAccessMock).not.toHaveBeenCalled();
    expect(loadBoardSnapshotMock).not.toHaveBeenCalled();
  });

  it("normalizes filters and returns the filtered board snapshot", async () => {
    const client = { from: vi.fn() };
    createClientServerComponentMock.mockResolvedValue(client);

    const result = await getFilteredKanbanBoard({
      sprintId: "sprint-1",
      filters: {
        search: "  bug  ",
        assigneeId: "  ",
        priority: "",
        difficulty: "  hard ",
        type: null,
        skillCategoryId: " skill-1 ",
      },
    });

    expect(result).toBe(snapshot);
    expect(resolveSprintBoardMock).toHaveBeenCalledWith(client, "sprint-1");
    expect(requireProjectAccessMock).toHaveBeenCalledWith(
      "project-1",
      "member",
    );
    expect(loadBoardSnapshotMock).toHaveBeenCalledWith(client, "sprint-1", {
      search: "bug",
      assigneeId: null,
      priority: null,
      difficulty: "hard",
      type: null,
      skillCategoryId: "skill-1",
    });
  });

  it("rejects an invalid project id for filter options", async () => {
    await expect(getKanbanFilterOptions("")).rejects.toThrow();

    expect(authorizeMock).not.toHaveBeenCalled();
    expect(requireProjectAccessMock).not.toHaveBeenCalled();
    expect(createClientServerComponentMock).not.toHaveBeenCalled();
    expect(getSkillCategoriesMock).not.toHaveBeenCalled();
  });

  it("rejects unauthenticated filter options requests before querying", async () => {
    authorizeMock.mockRejectedValue(unauthorizedError());

    await expect(getKanbanFilterOptions("project-1")).rejects.toThrow(
      "Unauthorized",
    );

    expect(requireProjectAccessMock).not.toHaveBeenCalled();
    expect(createClientServerComponentMock).not.toHaveBeenCalled();
    expect(getSkillCategoriesMock).not.toHaveBeenCalled();
  });

  it("rejects filter options requests without project membership", async () => {
    requireProjectAccessMock.mockRejectedValue(
      new Error("Forbidden: not a member of this project"),
    );

    await expect(getKanbanFilterOptions("project-1")).rejects.toThrow(
      "Forbidden: not a member of this project",
    );

    expect(authorizeMock).toHaveBeenCalledWith("kanban");
    expect(requireProjectAccessMock).toHaveBeenCalledWith(
      "project-1",
      "member",
    );
    expect(createClientServerComponentMock).not.toHaveBeenCalled();
    expect(getSkillCategoriesMock).not.toHaveBeenCalled();
  });

  it("loads eligible project assignees and maps skill categories", async () => {
    const { client, calls } = createCodevSupabase({
      data: [
        {
          id: "user-1",
          first_name: "Ada",
          last_name: "Lovelace",
          image_url: null,
          display_position: "Frontend",
        },
        {
          id: "user-2",
          first_name: "Grace",
          last_name: "Hopper",
          image_url: "https://example.com/grace.png",
          display_position: null,
        },
      ],
    });
    createClientServerComponentMock.mockResolvedValue(client);
    getSkillCategoriesMock.mockResolvedValue([
      { id: "skill-1", name: "Frontend", badge_prefix: "FE" },
      { id: "skill-2", name: "Backend", badge_prefix: "BE" },
    ]);

    const result = await getKanbanFilterOptions("project-1");

    expect(result).toEqual({
      assignees: [
        {
          id: "user-1",
          firstName: "Ada",
          lastName: "Lovelace",
          imageUrl: null,
          displayPosition: "Frontend",
        },
        {
          id: "user-2",
          firstName: "Grace",
          lastName: "Hopper",
          imageUrl: "https://example.com/grace.png",
          displayPosition: null,
        },
      ],
      skillCategories: [
        { id: "skill-1", name: "Frontend" },
        { id: "skill-2", name: "Backend" },
      ],
    });
    expect(result.assignees[0]).not.toHaveProperty("username");
    expect(calls.map((call) => call.method)).toEqual([
      "from",
      "select",
      "eq",
      "not",
      "neq",
      "eq",
      "order",
      "limit",
    ]);
    expect(calls[0]?.args).toEqual(["codev"]);
    expect(calls[1]?.args).toEqual([
      "id, first_name, last_name, image_url, display_position, project_members!inner()",
    ]);
    expect(calls[2]?.args).toEqual(["application_status", "passed"]);
    expect(calls[3]?.args).toEqual(["role_id", "is", null]);
    expect(calls[4]?.args).toEqual(["role_id", 7]);
    expect(calls[5]?.args).toEqual(["project_members.project_id", "project-1"]);
    expect(calls[6]?.args).toEqual(["first_name", { ascending: true }]);
    expect(calls[7]?.args).toEqual([200]);
  });

  it("throws when loading eligible assignees fails", async () => {
    const { client } = createCodevSupabase({
      error: new Error("codev query failed"),
    });
    createClientServerComponentMock.mockResolvedValue(client);

    await expect(getKanbanFilterOptions("project-1")).rejects.toThrow(
      "codev query failed",
    );
  });

  it("throws when loading skill categories fails", async () => {
    const { client } = createCodevSupabase({ data: [] });
    createClientServerComponentMock.mockResolvedValue(client);
    getSkillCategoriesMock.mockRejectedValue(
      new Error("Failed to load skill categories"),
    );

    await expect(getKanbanFilterOptions("project-1")).rejects.toThrow(
      "Failed to load skill categories",
    );
  });
});
