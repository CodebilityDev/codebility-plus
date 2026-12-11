import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { MockInstance } from "vitest";
import type { Identity } from "@/lib/global/authorize";
import type { AssistantToolSet } from "@/lib/global/assistant/contracts";
import type {
  AssistantEnvelope,
  AssistantPage,
} from "@/lib/global/assistant/tooling/contracts";

vi.mock("@/lib/global/assistant/tooling/member-tools", () => ({
  buildMemberTools: vi.fn(),
}));

import {
  parseFastReadCommand,
  toFastReadToolCall,
} from "@/lib/global/assistant/fast-path/commands";
import { executeFastReadCommand } from "@/lib/global/assistant/fast-path/execute";
import { formatFastReadResult } from "@/lib/global/assistant/fast-path/format";
import { buildMemberTools } from "@/lib/global/assistant/tooling/member-tools";

const identity = {
  userId: "user-1",
  codev: {
    id: "codev-1",
    first_name: "Ada",
    last_name: "Lovelace",
    email_address: "ada@example.com",
  },
  permissions: {},
  hasFullAccess: true,
} as unknown as Identity;

const context = {
  identity,
  conversationId: "conv-1",
  pathname: "/home",
};

function envelope(data: unknown, page?: AssistantPage): AssistantEnvelope<unknown> {
  return {
    data,
    ...(page ? { page } : {}),
    meta: { tookMs: 1, cached: false, version: 1 },
  };
}

function toolSet(name: string, execute: unknown): AssistantToolSet {
  return { [name]: { execute } } as unknown as AssistantToolSet;
}

let infoSpy: MockInstance;

beforeEach(() => {
  vi.mocked(buildMemberTools).mockReset();
  infoSpy = vi.spyOn(console, "info").mockImplementation(() => undefined);
});

afterEach(() => {
  infoSpy.mockRestore();
});

describe("parseFastReadCommand", () => {
  it.each([
    ["my tasks", { kind: "my-tasks" }],
    ["  MY   Tasks ", { kind: "my-tasks" }],
    ["my tasks?", { kind: "my-tasks" }],
    ["due today", { kind: "due-today" }],
    ["My Tasks Due Today", { kind: "due-today" }],
    ["overdue", { kind: "overdue" }],
    ["overdue tasks", { kind: "overdue" }],
    ["my overdue tasks", { kind: "overdue" }],
    ["list projects", { kind: "projects" }],
    ["My Projects", { kind: "projects" }],
    ["whoami", { kind: "identity" }],
    ["my access", { kind: "identity" }],
    ["recent activity", { kind: "activity" }],
    ["search task login bug", { kind: "search", term: "login bug" }],
    ["Find Tasks API", { kind: "search", term: "api" }],
    ["find task release-notes", { kind: "search", term: "release-notes" }],
  ])("parses %s", (text, expected) => {
    expect(parseFastReadCommand(text)).toEqual(expected);
  });

  it.each([
    "",
    "   ",
    "hello",
    "what are my tasks?",
    "my tasks and then create one",
    "show my tasks",
    "my task",
    "list all projects",
    "who am i",
    "recent activity for project alpha",
    "search task",
    "find task ",
    "search task <script>alert(1)</script>",
    "search task " + "x".repeat(81),
    "my tasks. thanks",
  ])("rejects %j", (text) => {
    expect(parseFastReadCommand(text)).toBeNull();
  });

  it("maps every command to a read-only tool call", () => {
    expect(toFastReadToolCall({ kind: "my-tasks" })).toEqual({
      toolName: "getMyWork",
      input: {},
    });
    expect(toFastReadToolCall({ kind: "projects" })).toEqual({
      toolName: "listProjects",
      input: {},
    });
    expect(toFastReadToolCall({ kind: "identity" })).toEqual({
      toolName: "whoami",
      input: {},
    });
    expect(toFastReadToolCall({ kind: "activity" })).toEqual({
      toolName: "getActivity",
      input: {},
    });
    expect(toFastReadToolCall({ kind: "search", term: "api" })).toEqual({
      toolName: "searchTasks",
      input: { text: "api" },
    });
  });

  it("maps due and overdue commands to date-filtered task searches", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-11T12:00:00.000Z"));

    try {
      expect(toFastReadToolCall({ kind: "due-today" })).toEqual({
        toolName: "searchTasks",
        input: {
          assigneeIds: ["me"],
          limit: 10,
          orderBy: "dueDate",
          dueAfter: "2026-12-11",
          dueBefore: "2026-12-11",
        },
      });
      expect(toFastReadToolCall({ kind: "overdue" })).toEqual({
        toolName: "searchTasks",
        input: {
          assigneeIds: ["me"],
          limit: 10,
          orderBy: "dueDate",
          dueBefore: "2026-12-10",
        },
      });
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("formatFastReadResult", () => {
  it("formats the member identity and scope", () => {
    const text = formatFastReadResult(
      { kind: "identity" },
      envelope({
        codevId: "codev-1",
        displayName: "Ada Lovelace",
        email: "ada@example.com",
        roleId: 1,
        roleName: "Admin",
        permissions: ["kanban", "projects"],
        hasFullAccess: true,
        projectIds: null,
        canManageTasks: true,
        timezone: "Asia/Manila",
      }),
    );

    expect(text).toContain("You are Ada Lovelace <ada@example.com>.");
    expect(text).toContain("Role: Admin (1).");
    expect(text).toContain("Access: full access to every project.");
    expect(text).toContain("Permissions: kanban, projects.");
    expect(text).toContain("Can manage tasks: yes.");
    expect(text).toContain("Timezone: Asia/Manila.");
  });

  it("formats the project list with counts", () => {
    const text = formatFastReadResult(
      { kind: "projects" },
      envelope({
        projects: [
          {
            projectId: "project-1",
            name: "Alpha",
            status: "active",
            tagline: "First project",
            memberCount: 2,
            sprintCount: 1,
          },
          {
            projectId: "project-2",
            name: "Beta",
            status: "planning",
            tagline: null,
            memberCount: 1,
            sprintCount: 0,
          },
        ],
      }),
    );

    expect(text).toContain("You have access to 2 projects.");
    expect(text).toContain("- Alpha (active): First project [2 members, 1 sprint]");
    expect(text).toContain("- Beta (planning) [1 member, 0 sprints]");
  });

  it("formats an empty project list", () => {
    expect(
      formatFastReadResult({ kind: "projects" }, envelope({ projects: [] })),
    ).toBe("No projects found.");
  });

  it("formats my work counts, tasks and suggestions", () => {
    const text = formatFastReadResult(
      { kind: "my-tasks" },
      envelope({
        counts: {
          total: 3,
          overdue: 1,
          dueToday: 1,
          dueThisWeek: 2,
        },
        topTasks: [
          {
            taskId: "task-1",
            title: "Fix login",
            priority: "high",
            dueDate: "2026-12-01",
          },
          {
            taskId: "task-2",
            title: "Write docs",
            priority: null,
            dueDate: null,
          },
        ],
        hasMore: true,
        suggestions: ["1 task(s) are overdue and should be handled first."],
      }),
    );

    expect(text).toContain(
      "You have 3 open tasks: 1 overdue, 1 due today, 2 due this week.",
    );
    expect(text).toContain("Top tasks:");
    expect(text).toContain("- Fix login (high, due 2026-12-01)");
    expect(text).toContain("- Write docs (no due date)");
    expect(text).toContain("More tasks match than shown.");
    expect(text).toContain("Suggestions:");
    expect(text).toContain("- 1 task(s) are overdue and should be handled first.");
  });

  it("formats empty my work", () => {
    const text = formatFastReadResult(
      { kind: "my-tasks" },
      envelope({
        counts: { total: 0, overdue: 0, dueToday: 0, dueThisWeek: 0 },
        topTasks: [],
        hasMore: false,
        suggestions: ["No open tasks are assigned to you in this scope."],
      }),
    );

    expect(text).toContain("You have 0 open tasks: 0 overdue, 0 due today, 0 due this week.");
    expect(text).not.toContain("Top tasks:");
  });

  it("formats due today and overdue task collections", () => {
    const due = formatFastReadResult(
      { kind: "due-today" },
      envelope(
        {
          tasks: [
            {
              taskId: "task-1",
              title: "Fix login",
              priority: "high",
              dueDate: "2026-12-11",
            },
          ],
        },
        { nextCursor: null, hasMore: false, totalCount: 1 },
      ),
    );

    expect(due).toBe("Tasks due today (1 task):\n- Fix login (high, due 2026-12-11)");

    const overdue = formatFastReadResult(
      { kind: "overdue" },
      envelope(
        { tasks: [] },
        { nextCursor: null, hasMore: false, totalCount: 0 },
      ),
    );

    expect(overdue).toBe("No overdue tasks.");
  });

  it("formats the activity feed", () => {
    const text = formatFastReadResult(
      { kind: "activity" },
      envelope({
        activity: [
          {
            activityId: "activity-1",
            taskId: "task-1",
            actorId: "codev-1",
            type: "status_changed",
            createdAt: "2026-12-01T08:00:00.000Z",
          },
        ],
      }),
    );

    expect(text).toContain("Recent activity (1):");
    expect(text).toContain(
      "- 2026-12-01T08:00:00.000Z status_changed on task task-1 by codev-1",
    );
  });

  it("formats an empty activity feed", () => {
    expect(
      formatFastReadResult({ kind: "activity" }, envelope({ activity: [] })),
    ).toBe("No recent activity found.");
  });

  it("formats search results with the total count", () => {
    const text = formatFastReadResult(
      { kind: "search", term: "login" },
      envelope(
        {
          tasks: [
            {
              taskId: "task-1",
              title: "Fix login",
              priority: "urgent",
              dueDate: "2026-12-02",
            },
          ],
        },
        { nextCursor: null, hasMore: true, totalCount: 5 },
      ),
    );

    expect(text).toContain('Found 5 tasks matching "login", showing 1:');
    expect(text).toContain("- Fix login (urgent, due 2026-12-02)");
  });

  it("formats an empty search result", () => {
    expect(
      formatFastReadResult(
        { kind: "search", term: "login" },
        envelope({ tasks: [] }),
      ),
    ).toBe('No tasks found matching "login".');
  });
});

describe("executeFastReadCommand", () => {
  it("builds read-only tools, runs the selected tool and formats the output", async () => {
    const execute = vi.fn().mockResolvedValue(
      envelope(
        {
          tasks: [
            {
              taskId: "task-1",
              title: "Fix login",
              priority: "high",
              dueDate: "2026-12-01",
            },
          ],
        },
        { nextCursor: null, hasMore: false, totalCount: 1 },
      ),
    );

    vi.mocked(buildMemberTools).mockResolvedValue(
      toolSet("searchTasks", execute),
    );

    const result = await executeFastReadCommand(
      { kind: "search", term: "login" },
      context,
    );

    expect(vi.mocked(buildMemberTools)).toHaveBeenCalledWith(
      {
        identity,
        conversationId: "conv-1",
        pathname: "/home",
      },
      { toolMode: "read_only" },
    );
    expect(execute).toHaveBeenCalledTimes(1);
    expect(execute.mock.calls[0]?.[0]).toEqual({ text: "login" });
    expect(result.toolName).toBe("searchTasks");
    expect(result.text).toContain('Found 1 task matching "login"');
    expect(result.latencyMs).toBeGreaterThanOrEqual(0);
  });

  it("calls whoami with an empty input", async () => {
    const execute = vi
      .fn()
      .mockResolvedValue(envelope({ displayName: "Ada Lovelace" }));

    vi.mocked(buildMemberTools).mockResolvedValue(toolSet("whoami", execute));

    const result = await executeFastReadCommand({ kind: "identity" }, context);

    expect(execute.mock.calls[0]?.[0]).toEqual({});
    expect(result.toolName).toBe("whoami");
    expect(result.text).toContain("You are Ada Lovelace.");
  });

  it("throws when the read-only tool set does not expose the tool", async () => {
    vi.mocked(buildMemberTools).mockResolvedValue({});

    await expect(
      executeFastReadCommand({ kind: "my-tasks" }, context),
    ).rejects.toThrow("Fast-path tool is unavailable: getMyWork");
  });

  it("throws when the tool returns an error envelope", async () => {
    const execute = vi.fn().mockResolvedValue({
      data: null,
      error: { code: "FORBIDDEN_ROLE", message: "No member profile." },
      meta: { tookMs: 1, cached: false, version: 1 },
    });

    vi.mocked(buildMemberTools).mockResolvedValue(
      toolSet("getMyWork", execute),
    );

    await expect(
      executeFastReadCommand({ kind: "my-tasks" }, context),
    ).rejects.toThrow("Fast-path tool failed: FORBIDDEN_ROLE");
  });

  it("logs the tool name and latency without user text", async () => {
    const execute = vi.fn().mockResolvedValue(envelope({ tasks: [] }));

    vi.mocked(buildMemberTools).mockResolvedValue(
      toolSet("searchTasks", execute),
    );

    await executeFastReadCommand({ kind: "search", term: "login bug" }, context);

    const logged = infoSpy.mock.calls
      .map((call) => call.map((value) => String(value)).join(" "))
      .join("\n");

    expect(logged).toContain("assistant.fast_path");
    expect(logged).toContain("searchTasks");
    expect(logged).not.toContain("login bug");
  });
});
