import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { MockInstance } from "vitest";
import type { Identity } from "@/lib/global/authorize";
import type { AssistantToolSet } from "@/lib/global/assistant/contracts";

vi.mock("@/lib/global/assistant/tooling/member-tools", () => ({
  buildMemberTools: vi.fn(),
}));

import {
  CREATE_TASK_CLARIFICATION,
  executeFastWriteCommand,
  formatFastProposalText,
  mapFastProposal,
  parseFastWriteCommand,
} from "@/lib/global/assistant/fast-path/write";
import { executeFastProposal } from "@/lib/global/assistant/fast-path/proposal";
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

const command = {
  kind: "create-task" as const,
  title: "Fix login",
  projectName: "Alpha",
  columnName: "To do",
};

const proposalView = {
  proposalId: "proposal-1",
  expiresAt: "2026-12-01T18:00:00.000Z",
  summary: "Create task: Fix login in column To do",
  diff: [{ entity: "new task", field: "title", from: null, to: "Fix login" }],
  blastRadius: { taskCount: 1, projectCount: 1 },
  warnings: [],
  requiresApproval: true,
};

function envelope(data: unknown) {
  return { data, meta: { tookMs: 1, cached: false, version: 1 } };
}

function errorEnvelope(code: string, message: string) {
  return {
    data: null,
    error: { code, message },
    meta: { tookMs: 1, cached: false, version: 1 },
  };
}

function toolSet(executors: Record<string, unknown>): AssistantToolSet {
  return Object.fromEntries(
    Object.entries(executors).map(([name, execute]) => [name, { execute }]),
  ) as unknown as AssistantToolSet;
}

function fastTools(
  overrides: {
    projects?: unknown[];
    sprints?: unknown[];
    columns?: unknown[];
    preview?: unknown;
  } = {},
) {
  const listProjects = vi.fn().mockResolvedValue(
    envelope({
      projects: overrides.projects ?? [
        { projectId: "project-1", name: "Alpha" },
      ],
    }),
  );
  const listSprints = vi.fn().mockResolvedValue(
    envelope({
      sprints: overrides.sprints ?? [
        {
          sprintId: "sprint-1",
          name: "Sprint 1",
          status: "active",
          boardId: "board-1",
          hasBoard: true,
        },
      ],
    }),
  );
  const getBoard = vi.fn().mockResolvedValue(
    envelope({
      columns: overrides.columns ?? [
        { columnId: "column-1", name: "To do", position: 0 },
      ],
    }),
  );
  const createTask = vi
    .fn()
    .mockResolvedValue(envelope(overrides.preview ?? proposalView));

  return {
    tools: toolSet({ listProjects, listSprints, getBoard, createTask }),
    listProjects,
    listSprints,
    getBoard,
    createTask,
  };
}

let infoSpy: MockInstance;

beforeEach(() => {
  vi.mocked(buildMemberTools).mockReset();
  infoSpy = vi.spyOn(console, "info").mockImplementation(() => undefined);
});

afterEach(() => {
  infoSpy.mockRestore();
});

describe("parseFastWriteCommand", () => {
  it.each([
    [
      'create a task titled "Fix login" in the Alpha project in the To do column',
      { title: "Fix login", projectName: "Alpha", columnName: "To do" },
    ],
    [
      "Create A Task Titled 'Fix login' In The Alpha Project In The To Do Column.",
      { title: "Fix login", projectName: "Alpha", columnName: "To Do" },
    ],
    [
      'create task titled "Fix login" in alpha project in todo column',
      { title: "Fix login", projectName: "alpha", columnName: "todo" },
    ],
    [
      '  create   a   task   titled   "Deploy in the cloud"   in   the   Alpha   project   in   the   To do   column  ',
      { title: "Deploy in the cloud", projectName: "Alpha", columnName: "To do" },
    ],
    [
      'create a task titled "Fix login" in the Alpha in the sky project in the In progress column',
      {
        title: "Fix login",
        projectName: "Alpha in the sky",
        columnName: "In progress",
      },
    ],
  ])("parses %s", (text, expected) => {
    expect(parseFastWriteCommand(text)).toEqual({
      kind: "create-task",
      ...expected,
    });
  });

  it.each([
    "",
    "   ",
    "hello",
    "my tasks",
    "create a project called Alpha",
    "delete task titled X in the Alpha project in the To do column",
    "update a task titled X in the Alpha project in the To do column",
  ])("rejects %j without a create task command", (text) => {
    const result = parseFastWriteCommand(text);
    expect(result).toBeNull();
  });

  it.each([
    'create a task titled "Fix login"',
    'create a task titled "Fix login" in the Alpha project',
    "create a task titled",
    "create a task titled X",
    "create a task titled in the Alpha project in the To do column",
    'create a task titled "" in the Alpha project in the To do column',
  ])("returns a clarification for incomplete command %j", (text) => {
    expect(parseFastWriteCommand(text)).toEqual({
      kind: "clarification",
      text: CREATE_TASK_CLARIFICATION,
    });
  });

  it("returns a clarification for an oversized title", () => {
    const result = parseFastWriteCommand(
      'create a task titled "' +
        "x".repeat(201) +
        '" in the Alpha project in the To do column',
    );

    expect(result).toEqual({
      kind: "clarification",
      text: CREATE_TASK_CLARIFICATION,
    });
  });
});

describe("mapFastProposal", () => {
  it("maps a proposal view to pending fast proposal data", () => {
    expect(mapFastProposal(proposalView)).toEqual({
      proposalId: "proposal-1",
      summary: "Create task: Fix login in column To do",
      diff: proposalView.diff,
      blastRadius: { taskCount: 1, projectCount: 1 },
      warnings: [],
      expiresAt: "2026-12-01T18:00:00.000Z",
      status: "pending",
    });
  });

  it("defaults missing optional fields", () => {
    expect(
      mapFastProposal({
        proposalId: "proposal-1",
        summary: "Create task: Fix login",
        expiresAt: "2026-12-01T18:00:00.000Z",
      }),
    ).toEqual({
      proposalId: "proposal-1",
      summary: "Create task: Fix login",
      diff: [],
      blastRadius: { taskCount: 0, projectCount: 0 },
      warnings: [],
      expiresAt: "2026-12-01T18:00:00.000Z",
      status: "pending",
    });
  });

  it.each([
    null,
    {},
    { proposalId: "", summary: "x", expiresAt: "y" },
    { proposalId: "proposal-1", summary: "", expiresAt: "y" },
    { proposalId: "proposal-1", summary: "x" },
  ])("returns null for %j", (value) => {
    expect(mapFastProposal(value)).toBeNull();
  });

  it("ignores malformed diff entries", () => {
    const data = mapFastProposal({
      proposalId: "proposal-1",
      summary: "Create task: Fix login",
      expiresAt: "2026-12-01T18:00:00.000Z",
      diff: [{ entity: "new task", field: "title", to: "Fix login" }, "bad"],
      warnings: ["one", 2, "two"],
    });

    expect(data?.diff).toEqual([
      { entity: "new task", field: "title", from: null, to: "Fix login" },
    ]);
    expect(data?.warnings).toEqual(["one", "two"]);
  });
});

describe("formatFastProposalText", () => {
  it("summarizes the proposal and its warnings", () => {
    const proposal = mapFastProposal(proposalView);

    if (!proposal) throw new Error("Expected a mapped proposal");

    const text = formatFastProposalText(
      command,
      {
        projectId: "project-1",
        projectName: "Alpha",
        sprintId: "sprint-1",
        boardId: "board-1",
        columnId: "column-1",
        columnName: "To do",
      },
      { ...proposal, warnings: ["No assignee."] },
    );

    expect(text).toContain(
      'I prepared a proposal to create "Fix login" in Alpha / To do.',
    );
    expect(text).toContain("Approve it below to create the task.");
    expect(text).toContain("Warnings: No assignee.");
  });
});

describe("executeFastWriteCommand", () => {
  it("resolves the project, sprint and column, then previews a create task", async () => {
    const tools = fastTools();
    const result = await executeFastWriteCommand(command, context, {
      buildTools: () => Promise.resolve(tools.tools),
      idempotencyKey: () => "idem-1",
    });

    expect(result.status).toBe("proposal");

    if (result.status !== "proposal") return;

    expect(result.data).toEqual({
      proposalId: "proposal-1",
      summary: "Create task: Fix login in column To do",
      diff: proposalView.diff,
      blastRadius: { taskCount: 1, projectCount: 1 },
      warnings: [],
      expiresAt: "2026-12-01T18:00:00.000Z",
      status: "pending",
    });
    expect(result.text).toContain(
      'I prepared a proposal to create "Fix login" in Alpha / To do.',
    );
    expect(result.latencyMs).toBeGreaterThanOrEqual(0);
    expect(tools.listProjects).toHaveBeenCalledWith(
      { limit: 100 },
      expect.anything(),
    );
    expect(tools.listSprints).toHaveBeenCalledWith(
      {
        projectId: "project-1",
        status: "active",
        limit: 100,
      },
      expect.anything(),
    );
    expect(tools.getBoard).toHaveBeenCalledWith(
      {
        projectId: "project-1",
        sprintId: "sprint-1",
        include: "none",
      },
      expect.anything(),
    );
    expect(tools.createTask).toHaveBeenCalledWith(
      {
        title: "Fix login",
        projectId: "project-1",
        boardId: "board-1",
        sprintId: "sprint-1",
        columnId: "column-1",
        idempotencyKey: "idem-1",
      },
      expect.anything(),
    );
  });

  it("matches project and column names case-insensitively", async () => {
    const tools = fastTools();
    const result = await executeFastWriteCommand(
      { ...command, projectName: "alpha", columnName: "TO DO" },
      context,
      {
        buildTools: () => Promise.resolve(tools.tools),
        idempotencyKey: () => "idem-1",
      },
    );

    expect(result.status).toBe("proposal");
    expect(tools.createTask).toHaveBeenCalledWith(
      expect.objectContaining({
        projectId: "project-1",
        columnId: "column-1",
      }),
      expect.anything(),
    );
  });

  it("builds full member tools by default", async () => {
    const tools = fastTools();
    vi.mocked(buildMemberTools).mockResolvedValue(tools.tools);

    await executeFastWriteCommand(command, context, {
      idempotencyKey: () => "idem-1",
    });

    expect(vi.mocked(buildMemberTools)).toHaveBeenCalledWith({
      identity,
      conversationId: "conv-1",
      pathname: "/home",
    });
  });

  it("clarifies when the project does not match exactly", async () => {
    const tools = fastTools({
      projects: [{ projectId: "project-2", name: "Gamma" }],
    });
    const result = await executeFastWriteCommand(command, context, {
      buildTools: () => Promise.resolve(tools.tools),
    });

    expect(result.status).toBe("clarification");

    if (result.status !== "clarification") return;

    expect(result.text).toContain('No project named "Alpha" matched exactly.');
    expect(result.text).toContain("Gamma");
    expect(tools.createTask).not.toHaveBeenCalled();
  });

  it("clarifies when no projects are accessible", async () => {
    const tools = fastTools({ projects: [] });
    const result = await executeFastWriteCommand(command, context, {
      buildTools: () => Promise.resolve(tools.tools),
    });

    expect(result.status).toBe("clarification");

    if (result.status !== "clarification") return;

    expect(result.text).toBe("You do not have access to any projects.");
    expect(result.latencyMs).toBeGreaterThanOrEqual(0);
  });

  it("clarifies when more than one project matches", async () => {
    const tools = fastTools({
      projects: [
        { projectId: "project-1", name: "Alpha" },
        { projectId: "project-2", name: "ALPHA" },
      ],
    });
    const result = await executeFastWriteCommand(command, context, {
      buildTools: () => Promise.resolve(tools.tools),
    });

    expect(result.status).toBe("clarification");

    if (result.status !== "clarification") return;

    expect(result.text).toContain('More than one project is named "Alpha"');
    expect(result.text).toContain("project-1");
  });

  it("clarifies when the project has no active sprint with a board", async () => {
    const tools = fastTools({ sprints: [] });
    const result = await executeFastWriteCommand(command, context, {
      buildTools: () => Promise.resolve(tools.tools),
    });

    expect(result.status).toBe("clarification");

    if (result.status !== "clarification") return;

    expect(result.text).toContain("no active sprint with a board");
    expect(tools.getBoard).not.toHaveBeenCalled();
  });

  it("ignores active sprints without a board", async () => {
    const tools = fastTools({
      sprints: [
        {
          sprintId: "sprint-1",
          name: "Sprint 1",
          status: "active",
          boardId: null,
          hasBoard: false,
        },
      ],
    });
    const result = await executeFastWriteCommand(command, context, {
      buildTools: () => Promise.resolve(tools.tools),
    });

    expect(result.status).toBe("clarification");
  });

  it("clarifies when the column does not match and lists candidates", async () => {
    const tools = fastTools({
      columns: [
        { columnId: "column-1", name: "Backlog", position: 0 },
        { columnId: "column-2", name: "Done", position: 1 },
      ],
    });
    const result = await executeFastWriteCommand(command, context, {
      buildTools: () => Promise.resolve(tools.tools),
    });

    expect(result.status).toBe("clarification");

    if (result.status !== "clarification") return;

    expect(result.text).toContain('No column named "To do" matched exactly');
    expect(result.text).toContain("Backlog, Done");
    expect(tools.createTask).not.toHaveBeenCalled();
  });

  it("clarifies when more than one column matches", async () => {
    const tools = fastTools({
      columns: [
        { columnId: "column-1", name: "To do", position: 0 },
        { columnId: "column-2", name: "TO DO", position: 1 },
      ],
    });
    const result = await executeFastWriteCommand(command, context, {
      buildTools: () => Promise.resolve(tools.tools),
    });

    expect(result.status).toBe("clarification");

    if (result.status !== "clarification") return;

    expect(result.text).toContain('More than one column is named "To do"');
    expect(result.text).toContain("column-1");
  });

  it("throws when the preview tool returns an error envelope", async () => {
    const tools = fastTools();
    tools.createTask.mockResolvedValue(
      errorEnvelope("FORBIDDEN_ROLE", "No member profile."),
    );

    await expect(
      executeFastWriteCommand(command, context, {
        buildTools: () => Promise.resolve(tools.tools),
        idempotencyKey: () => "idem-1",
      }),
    ).rejects.toThrow("Fast-path tool failed: FORBIDDEN_ROLE");
  });

  it("throws when the preview tool is unavailable", async () => {
    const tools = fastTools();
    const withoutPreview = Object.fromEntries(
      Object.entries(tools.tools).filter(([name]) => name !== "createTask"),
    );

    await expect(
      executeFastWriteCommand(command, context, {
        buildTools: () => Promise.resolve(withoutPreview),
        idempotencyKey: () => "idem-1",
      }),
    ).rejects.toThrow("Fast-path tool is unavailable: createTask");
  });

  it("throws when resolution fails so the caller can fall back", async () => {
    const tools = fastTools();
    tools.listProjects.mockResolvedValue(
      errorEnvelope("FORBIDDEN_ROLE", "No member profile."),
    );

    await expect(
      executeFastWriteCommand(command, context, {
        buildTools: () => Promise.resolve(tools.tools),
      }),
    ).rejects.toThrow("Fast-path tool failed: FORBIDDEN_ROLE");
  });

  it("logs tool name and latency without the command text", async () => {
    const tools = fastTools();

    await executeFastWriteCommand(command, context, {
      buildTools: () => Promise.resolve(tools.tools),
      idempotencyKey: () => "idem-1",
    });

    const logged = infoSpy.mock.calls
      .map((call) => call.map((value) => String(value)).join(" "))
      .join("\n");

    expect(logged).toContain("assistant.fast_path");
    expect(logged).toContain("createTask");
    expect(logged).not.toContain("Fix login");
  });
});

describe("executeFastProposal", () => {
  const executionResult = {
    proposalId: "proposal-1",
    status: "executed" as const,
    replayed: false,
    executedAt: "2026-12-01T17:05:00.000Z",
    applied: 1,
    taskIds: ["task-1"],
    failures: [],
  };

  it("executes the proposal through the full member tool set", async () => {
    const execute = vi.fn().mockResolvedValue(envelope(executionResult));
    vi.mocked(buildMemberTools).mockResolvedValue(
      toolSet({ executeProposal: execute }),
    );

    const outcome = await executeFastProposal("proposal-1", context);

    expect(outcome).toMatchObject({
      status: "executed",
      result: executionResult,
    });
    expect(execute.mock.calls[0]?.[0]).toEqual({ proposalId: "proposal-1" });
    expect(execute.mock.calls[0]?.[1]).toMatchObject({ messages: [] });
    expect(vi.mocked(buildMemberTools)).toHaveBeenCalledWith({
      identity,
      conversationId: "conv-1",
      pathname: "/home",
    });
  });

  it("maps a tool error envelope to a failed outcome", async () => {
    const execute = vi
      .fn()
      .mockResolvedValue(errorEnvelope("NOT_FOUND", "That proposal was not found."));
    vi.mocked(buildMemberTools).mockResolvedValue(
      toolSet({ executeProposal: execute }),
    );

    const outcome = await executeFastProposal("proposal-1", context);

    expect(outcome).toMatchObject({
      status: "failed",
      code: "NOT_FOUND",
      message: "That proposal was not found.",
    });
  });

  it("fails when the member tool set does not expose executeProposal", async () => {
    vi.mocked(buildMemberTools).mockResolvedValue({});

    const outcome = await executeFastProposal("proposal-1", context);

    expect(outcome).toMatchObject({
      status: "failed",
      code: "NOT_IMPLEMENTED",
    });
  });

  it("fails when the tool throws", async () => {
    const execute = vi.fn().mockRejectedValue(new Error("boom"));
    vi.mocked(buildMemberTools).mockResolvedValue(
      toolSet({ executeProposal: execute }),
    );

    const outcome = await executeFastProposal("proposal-1", context);

    expect(outcome).toMatchObject({
      status: "failed",
      code: "INTERNAL",
      message: "The proposal could not be executed.",
    });
  });

  it("fails when the execution payload is malformed", async () => {
    const execute = vi.fn().mockResolvedValue(envelope({ status: "executed" }));
    vi.mocked(buildMemberTools).mockResolvedValue(
      toolSet({ executeProposal: execute }),
    );

    const outcome = await executeFastProposal("proposal-1", context);

    expect(outcome).toMatchObject({ status: "failed", code: "INTERNAL" });
  });

  it("fails when building tools throws", async () => {
    vi.mocked(buildMemberTools).mockRejectedValue(new Error("no member"));

    const outcome = await executeFastProposal("proposal-1", context);

    expect(outcome).toMatchObject({ status: "failed", code: "INTERNAL" });
  });

  it("logs the outcome without the proposal id", async () => {
    const execute = vi.fn().mockResolvedValue(envelope(executionResult));
    vi.mocked(buildMemberTools).mockResolvedValue(
      toolSet({ executeProposal: execute }),
    );

    await executeFastProposal("proposal-1", context);

    const logged = infoSpy.mock.calls
      .map((call) => call.map((value) => String(value)).join(" "))
      .join("\n");

    expect(logged).toContain("assistant.fast_proposal");
    expect(logged).not.toContain("proposal-1");
  });
});
