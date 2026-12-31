import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  KANBAN_LIST_PAGE_SIZE,
  PROJECT_LIST_COLUMNS,
  SPRINT_LIST_COLUMNS,
} from "@/constants/home/kanban/kanban";

const {
  authorizeMock,
  requireProjectAccessMock,
  getAccessibleProjectIdsMock,
  createClientServerComponentMock,
} = vi.hoisted(() => ({
  authorizeMock: vi.fn(),
  requireProjectAccessMock: vi.fn(),
  getAccessibleProjectIdsMock: vi.fn(),
  createClientServerComponentMock: vi.fn(),
}));

vi.mock("@/lib/global/authorize", () => ({
  authorize: authorizeMock,
}));

vi.mock("@/lib/global/permissions", () => ({
  getAccessibleProjectIds: getAccessibleProjectIdsMock,
  requireProjectAccess: requireProjectAccessMock,
}));

vi.mock("@/lib/global/supabase-server", () => ({
  createClientServerComponent: createClientServerComponentMock,
}));

import {
  getKanbanProjectsPage,
  getKanbanSprintsPage,
} from "@/actions/home/kanban/lists";

type Row = Record<string, unknown>;

function createSupabase(result: { data?: Row[]; error?: unknown }) {
  const calls: { method: string; args: unknown[] }[] = [];
  const builder = {
    select(columns: string) {
      calls.push({ method: "select", args: [columns] });
      return builder;
    },
    in(column: string, values: unknown) {
      calls.push({ method: "in", args: [column, values] });
      return builder;
    },
    or(filter: string) {
      calls.push({ method: "or", args: [filter] });
      return builder;
    },
    eq(column: string, value: unknown) {
      calls.push({ method: "eq", args: [column, value] });
      return builder;
    },
    ilike(column: string, pattern: string) {
      calls.push({ method: "ilike", args: [column, pattern] });
      return builder;
    },
    order(column: string, options: unknown) {
      calls.push({ method: "order", args: [column, options] });
      return builder;
    },
    range(from: number, to: number) {
      calls.push({ method: "range", args: [from, to] });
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

function makeProjectRow(index: number) {
  return {
    id: `project-${index}`,
    name: `Project ${index}`,
    status: "inprogress",
    project_code: `P${index}`,
    start_date: "2026-01-01",
    end_date: "2026-02-01",
  };
}

function makeSprintRow(index: number) {
  return {
    id: `sprint-${index}`,
    name: `Sprint ${index}`,
    start_at: "2026-01-01T00:00:00",
    end_at: "2026-01-10T00:00:00",
    board_id: index % 2 === 0 ? `board-${index}` : null,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  authorizeMock.mockResolvedValue({});
  requireProjectAccessMock.mockResolvedValue(undefined);
  getAccessibleProjectIdsMock.mockResolvedValue(null);
  createClientServerComponentMock.mockResolvedValue({});
});

describe("getKanbanProjectsPage", () => {
  it("rejects invalid pagination before authorizing", async () => {
    await expect(getKanbanProjectsPage({ offset: -1 })).rejects.toThrow();

    expect(authorizeMock).not.toHaveBeenCalled();
    expect(createClientServerComponentMock).not.toHaveBeenCalled();
  });

  it("stops before querying when the user has no accessible projects", async () => {
    getAccessibleProjectIdsMock.mockResolvedValue([]);

    await expect(getKanbanProjectsPage({})).resolves.toEqual({
      items: [],
      nextOffset: null,
    });
    expect(createClientServerComponentMock).not.toHaveBeenCalled();
  });

  it("rejects unauthenticated requests before querying projects", async () => {
    authorizeMock.mockRejectedValue(new Error("Unauthorized"));

    await expect(getKanbanProjectsPage({})).rejects.toThrow("Unauthorized");
    expect(createClientServerComponentMock).not.toHaveBeenCalled();
  });

  it("queries one page of displayed columns with access and search filters", async () => {
    const rows = Array.from({ length: KANBAN_LIST_PAGE_SIZE + 1 }, (_, index) =>
      makeProjectRow(index + 1),
    );
    const { client, calls } = createSupabase({ data: rows });
    createClientServerComponentMock.mockResolvedValue(client);
    getAccessibleProjectIdsMock.mockResolvedValue(["project-1", "project-2"]);

    const page = await getKanbanProjectsPage({
      query: "  portal_100%  ",
      offset: 10,
    });

    expect(authorizeMock).toHaveBeenCalledWith("kanban");
    expect(calls).toContainEqual({
      method: "from",
      args: ["projects"],
    });
    expect(calls).toContainEqual({
      method: "select",
      args: [PROJECT_LIST_COLUMNS],
    });
    expect(calls).toContainEqual({
      method: "in",
      args: ["id", ["project-1", "project-2"]],
    });
    expect(calls).toContainEqual({
      method: "or",
      args: [
        String.raw`name.ilike."%portal\\_100\\%%",project_code.ilike."%portal\\_100\\%%"`,
      ],
    });
    expect(calls).toContainEqual({
      method: "order",
      args: ["name", { ascending: true }],
    });
    expect(calls).toContainEqual({
      method: "order",
      args: ["id", { ascending: true }],
    });
    expect(calls).toContainEqual({
      method: "range",
      args: [10, 10 + KANBAN_LIST_PAGE_SIZE],
    });
    expect(page).toEqual({
      items: rows.slice(0, KANBAN_LIST_PAGE_SIZE).map((row, index) => ({
        id: `project-${index + 1}`,
        name: `Project ${index + 1}`,
        status: "inprogress",
        projectCode: `P${index + 1}`,
        startDate: "2026-01-01",
        endDate: "2026-02-01",
      })),
      nextOffset: 10 + KANBAN_LIST_PAGE_SIZE,
    });
  });

  it("returns the last page without a next offset and skips access filtering for full access", async () => {
    const rows = Array.from({ length: 3 }, (_, index) =>
      makeProjectRow(index + 1),
    );
    const { client, calls } = createSupabase({ data: rows });
    createClientServerComponentMock.mockResolvedValue(client);
    getAccessibleProjectIdsMock.mockResolvedValue(null);

    const page = await getKanbanProjectsPage({ offset: 20 });

    expect(calls.some((call) => call.method === "in")).toBe(false);
    expect(page.items).toHaveLength(3);
    expect(page.nextOffset).toBeNull();
  });
});

describe("getKanbanSprintsPage", () => {
  it("rejects invalid project ids before authorizing", async () => {
    await expect(getKanbanSprintsPage({ projectId: "" })).rejects.toThrow();

    expect(authorizeMock).not.toHaveBeenCalled();
    expect(createClientServerComponentMock).not.toHaveBeenCalled();
  });

  it("checks project access before querying sprints", async () => {
    requireProjectAccessMock.mockRejectedValue(
      new Error("Forbidden: not a member of this project"),
    );

    await expect(
      getKanbanSprintsPage({ projectId: "project-1" }),
    ).rejects.toThrow("Forbidden");
    expect(createClientServerComponentMock).not.toHaveBeenCalled();
  });

  it("queries one page of displayed columns for a project and search term", async () => {
    const rows = Array.from({ length: KANBAN_LIST_PAGE_SIZE + 1 }, (_, index) =>
      makeSprintRow(index + 1),
    );
    const { client, calls } = createSupabase({ data: rows });
    createClientServerComponentMock.mockResolvedValue(client);

    const page = await getKanbanSprintsPage({
      projectId: "project-1",
      query: "  sprint 1 ",
    });

    expect(authorizeMock).toHaveBeenCalledWith("kanban");
    expect(requireProjectAccessMock).toHaveBeenCalledWith("project-1");
    expect(calls).toContainEqual({
      method: "from",
      args: ["kanban_sprints"],
    });
    expect(calls).toContainEqual({
      method: "select",
      args: [SPRINT_LIST_COLUMNS],
    });
    expect(calls).toContainEqual({
      method: "eq",
      args: ["project_id", "project-1"],
    });
    expect(calls).toContainEqual({
      method: "ilike",
      args: ["name", "%sprint 1%"],
    });
    expect(calls).toContainEqual({
      method: "order",
      args: ["start_at", { ascending: false }],
    });
    expect(calls).toContainEqual({
      method: "order",
      args: ["id", { ascending: true }],
    });
    expect(calls).toContainEqual({
      method: "range",
      args: [0, KANBAN_LIST_PAGE_SIZE],
    });
    expect(page.items).toHaveLength(KANBAN_LIST_PAGE_SIZE);
    expect(page.items[0]).toEqual({
      id: "sprint-1",
      name: "Sprint 1",
      startAt: "2026-01-01T00:00:00",
      endAt: "2026-01-10T00:00:00",
      hasBoard: false,
    });
    expect(page.nextOffset).toBe(KANBAN_LIST_PAGE_SIZE);
  });

  it("returns no next offset for a final page", async () => {
    const rows = [makeSprintRow(2)];
    const { client } = createSupabase({ data: rows });
    createClientServerComponentMock.mockResolvedValue(client);

    const page = await getKanbanSprintsPage({ projectId: "project-1" });

    expect(page.items).toHaveLength(1);
    expect(page.items[0]?.hasBoard).toBe(true);
    expect(page.nextOffset).toBeNull();
  });
});
