import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  authorizeMock,
  requireProjectAccessMock,
  createClientServerComponentMock,
} = vi.hoisted(() => ({
  authorizeMock: vi.fn(),
  requireProjectAccessMock: vi.fn(),
  createClientServerComponentMock: vi.fn(),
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

import {
  getAssigneesByIds,
  getProjectMembersPage,
} from "@/actions/home/kanban/assignees";

function unauthorizedError() {
  return Object.assign(new Error("Unauthorized"), { code: "unauthenticated" });
}

function memberRow(index: number) {
  return {
    id: `user-${index}`,
    first_name: `First${index}`,
    last_name: `Last${index}`,
    image_url: null,
    display_position: "Developer",
  };
}

function memberRows(count: number, start = 0) {
  return Array.from({ length: count }, (_, index) => memberRow(start + index));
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
    or(filters: string) {
      calls.push({ method: "or", args: [filters] });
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
    in(column: string, values: unknown[]) {
      calls.push({ method: "in", args: [column, values] });
      return Promise.resolve({
        data: result.data ?? [],
        error: result.error ?? null,
      });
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

const SEARCH_COLUMNS = ["first_name", "last_name", "username"];
const MINIMAL_ASSIGNEE_COLUMNS =
  "id, first_name, last_name, image_url, display_position";
const MEMBER_SELECT = `${MINIMAL_ASSIGNEE_COLUMNS}, project_members!inner()`;

function expectedSearchFilter(quotedValue: string) {
  return SEARCH_COLUMNS.map(
    (column) => `${column}.ilike.${quotedValue}`,
  ).join(",");
}

const SEARCH_FILTER_CASES: [string, string][] = [
  ["  ada  ", String.raw`"%ada%"`],
  ["a,b", String.raw`"%a,b%"`],
  ["a(b)", String.raw`"%a(b)%"`],
  [String.raw`a"b`, String.raw`"%a\"b%"`],
  ["100%", String.raw`"%100\\%%"`],
  ["uxd_caryl", String.raw`"%uxd\\_caryl%"`],
  ["%", String.raw`"%\\%%"`],
  ["_", String.raw`"%\\_%"`],
  ["a\\b", String.raw`"%a\\\\b%"`],
  ["Caryl\\", String.raw`"%Caryl\\\\%"`],
  ["Caryl, Agdeppa", String.raw`"%Caryl, Agdeppa%"`],
];

describe("getProjectMembersPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    authorizeMock.mockResolvedValue({});
    requireProjectAccessMock.mockResolvedValue(undefined);
  });

  it("rejects invalid pagination input before authorizing", async () => {
    await expect(
      getProjectMembersPage({ projectId: "", query: "", offset: 0 }),
    ).rejects.toThrow();
    await expect(
      getProjectMembersPage({ projectId: "project-1", query: "", offset: -1 }),
    ).rejects.toThrow();
    await expect(
      getProjectMembersPage({ projectId: "project-1", query: "", offset: 1.5 }),
    ).rejects.toThrow();
    await expect(
      getProjectMembersPage({
        projectId: "project-1",
        query: 5 as never,
        offset: 0,
      }),
    ).rejects.toThrow();

    expect(authorizeMock).not.toHaveBeenCalled();
    expect(requireProjectAccessMock).not.toHaveBeenCalled();
    expect(createClientServerComponentMock).not.toHaveBeenCalled();
  });

  it("rejects unauthenticated requests before checking project access", async () => {
    authorizeMock.mockRejectedValue(unauthorizedError());

    await expect(
      getProjectMembersPage({ projectId: "project-1", query: "", offset: 0 }),
    ).rejects.toThrow("Unauthorized");

    expect(authorizeMock).toHaveBeenCalledWith("kanban");
    expect(requireProjectAccessMock).not.toHaveBeenCalled();
    expect(createClientServerComponentMock).not.toHaveBeenCalled();
  });

  it("rejects callers who are not members of the project", async () => {
    requireProjectAccessMock.mockRejectedValue(
      new Error("Forbidden: not a member of this project"),
    );

    await expect(
      getProjectMembersPage({ projectId: "project-1", query: "", offset: 0 }),
    ).rejects.toThrow("Forbidden: not a member of this project");

    expect(authorizeMock).toHaveBeenCalledWith("kanban");
    expect(requireProjectAccessMock).toHaveBeenCalledWith("project-1");
    expect(createClientServerComponentMock).not.toHaveBeenCalled();
  });

  it("returns ten members plus the next offset with stable ordering", async () => {
    const { client, calls } = createCodevSupabase({ data: memberRows(11) });
    createClientServerComponentMock.mockResolvedValue(client);

    const result = await getProjectMembersPage({
      projectId: "project-1",
      query: "",
    });

    expect(result.nextOffset).toBe(10);
    expect(result.members).toHaveLength(10);
    expect(result.members[0]).toEqual({
      id: "user-0",
      firstName: "First0",
      lastName: "Last0",
      imageUrl: null,
      displayPosition: "Developer",
    });
    expect(result.members[0]).not.toHaveProperty("username");
    expect(result.members[9]?.id).toBe("user-9");
    expect(calls.map((call) => call.method)).toEqual([
      "from",
      "select",
      "eq",
      "not",
      "neq",
      "eq",
      "order",
      "order",
      "range",
    ]);
    expect(calls[0]?.args).toEqual(["codev"]);
    expect(calls[1]?.args).toEqual([MEMBER_SELECT]);
    expect(calls[2]?.args).toEqual(["application_status", "passed"]);
    expect(calls[3]?.args).toEqual(["role_id", "is", null]);
    expect(calls[4]?.args).toEqual(["role_id", 7]);
    expect(calls[5]?.args).toEqual(["project_members.project_id", "project-1"]);
    expect(calls[6]?.args).toEqual(["first_name", { ascending: true }]);
    expect(calls[7]?.args).toEqual(["id", { ascending: true }]);
    expect(calls[8]?.args).toEqual([0, 10]);
  });

  it("returns a null next offset on the last page", async () => {
    const { client, calls } = createCodevSupabase({
      data: memberRows(3, 20),
    });
    createClientServerComponentMock.mockResolvedValue(client);

    const result = await getProjectMembersPage({
      projectId: "project-1",
      query: "",
      offset: 20,
    });

    expect(result.members.map((member) => member.id)).toEqual([
      "user-20",
      "user-21",
      "user-22",
    ]);
    expect(result.nextOffset).toBeNull();
    expect(calls.at(-1)?.args).toEqual([20, 30]);
  });

  it("treats a full page of ten as the last page when no extra row exists", async () => {
    const { client } = createCodevSupabase({ data: memberRows(10) });
    createClientServerComponentMock.mockResolvedValue(client);

    const result = await getProjectMembersPage({
      projectId: "project-1",
      query: "",
      offset: 0,
    });

    expect(result.members).toHaveLength(10);
    expect(result.nextOffset).toBeNull();
  });

  it("searches first name, last name and username with a trimmed term", async () => {
    const { client, calls } = createCodevSupabase({ data: memberRows(11, 10) });
    createClientServerComponentMock.mockResolvedValue(client);

    const result = await getProjectMembersPage({
      projectId: "project-1",
      query: "  ada  ",
      offset: 10,
    });

    expect(result.nextOffset).toBe(20);
    expect(result.members).toHaveLength(10);

    const search = calls.find((call) => call.method === "or");
    expect(search?.args).toEqual([
      expectedSearchFilter(String.raw`"%ada%"`),
    ]);

    const range = calls.find((call) => call.method === "range");
    expect(range?.args).toEqual([10, 20]);
  });

  it.each(SEARCH_FILTER_CASES)(
    "quotes and escapes %s in the member search or-filter",
    async (query, quoted) => {
      const { client, calls } = createCodevSupabase({ data: [] });
      createClientServerComponentMock.mockResolvedValue(client);

      const result = await getProjectMembersPage({
        projectId: "project-1",
        query,
        offset: 0,
      });

      expect(result).toEqual({ members: [], nextOffset: null });
      expect(calls.find((call) => call.method === "or")?.args).toEqual([
        expectedSearchFilter(quoted),
      ]);
    },
  );

  it("skips the search filter for a blank query", async () => {
    const { client, calls } = createCodevSupabase({ data: memberRows(2) });
    createClientServerComponentMock.mockResolvedValue(client);

    await getProjectMembersPage({
      projectId: "project-1",
      query: "   ",
      offset: 0,
    });

    expect(calls.some((call) => call.method === "or")).toBe(false);
  });

  it("throws when the members query fails", async () => {
    const { client } = createCodevSupabase({
      error: new Error("members query failed"),
    });
    createClientServerComponentMock.mockResolvedValue(client);

    await expect(
      getProjectMembersPage({ projectId: "project-1", query: "", offset: 0 }),
    ).rejects.toThrow("members query failed");
  });
});

describe("getAssigneesByIds", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    authorizeMock.mockResolvedValue({});
    requireProjectAccessMock.mockResolvedValue(undefined);
  });

  it("selects only the minimal assignee columns and returns no username", async () => {
    const { client, calls } = createCodevSupabase({ data: memberRows(2) });
    createClientServerComponentMock.mockResolvedValue(client);

    const result = await getAssigneesByIds(
      ["user-0", "user-0", "user-1"],
      "project-1",
    );

    expect(result).toEqual([
      {
        id: "user-0",
        firstName: "First0",
        lastName: "Last0",
        imageUrl: null,
        displayPosition: "Developer",
      },
      {
        id: "user-1",
        firstName: "First1",
        lastName: "Last1",
        imageUrl: null,
        displayPosition: "Developer",
      },
    ]);
    expect(result[0]).not.toHaveProperty("username");
    expect(calls.map((call) => call.method)).toEqual(["from", "select", "in"]);
    expect(calls[0]?.args).toEqual(["codev"]);
    expect(calls[1]?.args).toEqual([MINIMAL_ASSIGNEE_COLUMNS]);
    expect(calls[2]?.args).toEqual(["id", ["user-0", "user-1"]]);
  });

  it("returns an empty list for no ids without authorizing or querying", async () => {
    await expect(getAssigneesByIds([], "project-1")).resolves.toEqual([]);

    expect(authorizeMock).not.toHaveBeenCalled();
    expect(requireProjectAccessMock).not.toHaveBeenCalled();
    expect(createClientServerComponentMock).not.toHaveBeenCalled();
  });
});
