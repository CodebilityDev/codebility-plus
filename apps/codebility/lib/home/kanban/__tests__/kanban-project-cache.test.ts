import { beforeEach, describe, expect, it, vi } from "vitest";

const { cacheLife, cacheTag, createClientServerComponent } = vi.hoisted(() => ({
  cacheLife: vi.fn(),
  cacheTag: vi.fn(),
  createClientServerComponent: vi.fn(),
}));

vi.mock("next/cache", () => ({
  cacheLife,
  cacheTag,
  updateTag: vi.fn(),
}));

vi.mock("@/lib/global/supabase-server", () => ({
  createClientServerComponent,
}));

import { CACHE_TAGS } from "@/lib/global/cache-tags";
import {
  getCachedProjectName,
  getCachedProjectStats,
} from "@/lib/home/kanban/kanban-cached";

interface QueryResult {
  data: unknown;
  error: unknown;
}

function createSupabaseMock(result: QueryResult) {
  const calls: { method: string; args: unknown[] }[] = [];

  function record(method: string, args: unknown[]) {
    calls.push({ method, args });
  }

  const query = {
    select: (...args: unknown[]) => {
      record("select", args);
      return query;
    },
    in: (...args: unknown[]) => {
      record("in", args);
      return query;
    },
    eq: (...args: unknown[]) => {
      record("eq", args);
      return query;
    },
    maybeSingle: (...args: unknown[]) => {
      record("maybeSingle", args);
      return Promise.resolve(result);
    },
    then: (
      resolve: (value: QueryResult) => unknown,
      reject?: (reason: unknown) => unknown,
    ) => Promise.resolve(result).then(resolve, reject),
  };

  const from = vi.fn((table: string) => {
    record("from", [table]);
    return query;
  });

  return { client: { from }, calls };
}

describe("getCachedProjectStats", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("maps every project status and returns the total when all projects are accessible", async () => {
    const { client, calls } = createSupabaseMock({
      data: [
        { status: "in_progress" },
        { status: "In Progress" },
        { status: "active" },
        { status: "completed" },
        { status: "done" },
        { status: "pending" },
        { status: null },
        { status: "unknown-status" },
      ],
      error: null,
    });
    createClientServerComponent.mockResolvedValue(client);

    await expect(getCachedProjectStats(null)).resolves.toEqual({
      total: 8,
      in_progress: 3,
      pending: 3,
      completed: 2,
    });

    expect(cacheLife).toHaveBeenCalledWith("hours");
    expect(cacheTag).toHaveBeenCalledWith(CACHE_TAGS.kanbanProjects);
    expect(createClientServerComponent).toHaveBeenCalledTimes(1);
    expect(calls).toEqual([
      { method: "from", args: ["projects"] },
      { method: "select", args: ["status"] },
    ]);
  });

  it("filters stats by the accessible project ids", async () => {
    const { client, calls } = createSupabaseMock({
      data: [{ status: "in_progress" }, { status: "pending" }],
      error: null,
    });
    createClientServerComponent.mockResolvedValue(client);

    await expect(
      getCachedProjectStats(["project-1", "project-2"]),
    ).resolves.toEqual({
      total: 2,
      in_progress: 1,
      pending: 1,
      completed: 0,
    });

    expect(calls).toEqual([
      { method: "from", args: ["projects"] },
      { method: "select", args: ["status"] },
      { method: "in", args: ["id", ["project-1", "project-2"]] },
    ]);
    expect(cacheLife).toHaveBeenCalledWith("hours");
    expect(cacheTag).toHaveBeenCalledWith(CACHE_TAGS.kanbanProjects);
  });

  it("returns zeros without touching the client when no projects are accessible", async () => {
    await expect(getCachedProjectStats([])).resolves.toEqual({
      total: 0,
      in_progress: 0,
      pending: 0,
      completed: 0,
    });

    expect(createClientServerComponent).not.toHaveBeenCalled();
    expect(cacheLife).toHaveBeenCalledWith("hours");
    expect(cacheTag).toHaveBeenCalledWith(CACHE_TAGS.kanbanProjects);
  });

  it("propagates database errors", async () => {
    const dbError = new Error("projects unavailable");
    const { client } = createSupabaseMock({ data: null, error: dbError });
    createClientServerComponent.mockResolvedValue(client);

    await expect(getCachedProjectStats(null)).rejects.toBe(dbError);
    expect(cacheLife).toHaveBeenCalledWith("hours");
    expect(cacheTag).toHaveBeenCalledWith(CACHE_TAGS.kanbanProjects);
  });
});

describe("getCachedProjectName", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns the project name through eq and maybeSingle", async () => {
    const { client, calls } = createSupabaseMock({
      data: { name: "Codebility Portal" },
      error: null,
    });
    createClientServerComponent.mockResolvedValue(client);

    await expect(getCachedProjectName("project-1")).resolves.toBe(
      "Codebility Portal",
    );

    expect(calls).toEqual([
      { method: "from", args: ["projects"] },
      { method: "select", args: ["name"] },
      { method: "eq", args: ["id", "project-1"] },
      { method: "maybeSingle", args: [] },
    ]);
    expect(cacheLife).toHaveBeenCalledWith("hours");
    expect(cacheTag).toHaveBeenCalledWith(CACHE_TAGS.kanbanProjects);
  });

  it("returns null when the project is missing", async () => {
    const { client } = createSupabaseMock({ data: null, error: null });
    createClientServerComponent.mockResolvedValue(client);

    await expect(getCachedProjectName("missing")).resolves.toBeNull();
    expect(cacheTag).toHaveBeenCalledWith(CACHE_TAGS.kanbanProjects);
  });

  it("propagates database errors", async () => {
    const dbError = new Error("project unavailable");
    const { client } = createSupabaseMock({ data: null, error: dbError });
    createClientServerComponent.mockResolvedValue(client);

    await expect(getCachedProjectName("project-1")).rejects.toBe(dbError);
  });
});
