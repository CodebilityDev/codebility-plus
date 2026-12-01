import { describe, expect, it, vi } from "vitest";

import {
  WELCOME_GREETING_MAX_LENGTH,
  WELCOME_NOTIFICATION_LIMIT,
  WELCOME_PROPOSAL_LIMIT,
  WELCOME_TASK_LIMIT,
  addWelcomeDays,
  buildDeterministicGreeting,
  buildWelcomeBrief,
  generateWelcomeGreeting,
  hasWelcomeContent,
  readWelcomeEnabled,
  safeWelcomeActionUrl,
  welcomeLocalDate,
  welcomeTaskHref,
} from "@/lib/global/assistant/welcome";
import type {
  WelcomeBriefCounts,
  WelcomeBriefInput,
  WelcomeNotificationRow,
  WelcomeProposalRow,
  WelcomeTaskRow,
} from "@/lib/global/assistant/welcome";

import { generateText } from "ai";

vi.mock("ai", () => ({ generateText: vi.fn() }));
vi.mock("@/lib/global/assistant/config", () => ({
  getAssistantModel: vi.fn(() => ({ modelId: "welcome-test-model" })),
}));

const NOW = new Date("2026-12-01T08:00:00.000Z");
const PROJECT_ID = "11111111-1111-4111-8111-111111111111";

function counts(
  overrides: Partial<WelcomeBriefCounts> = {},
): WelcomeBriefCounts {
  return {
    unreadNotifications: 0,
    openTasks: 0,
    overdueTasks: 0,
    dueTodayTasks: 0,
    upcomingTasks: 0,
    pendingProposals: 0,
    expiringSoonProposals: 0,
    ...overrides,
  };
}

function notification(
  overrides: Partial<WelcomeNotificationRow> = {},
): WelcomeNotificationRow {
  return {
    id: "notification-1",
    title: "Task assigned",
    message: "You were assigned a task.",
    type: "task",
    priority: "normal",
    action_url: "/home/kanban",
    created_at: "2026-12-01T07:00:00.000Z",
    ...overrides,
  };
}

function task(overrides: Partial<WelcomeTaskRow> = {}): WelcomeTaskRow {
  return {
    id: "task-1",
    title: "Ship the welcome brief",
    project_id: PROJECT_ID,
    priority: "high",
    due_date: "2026-12-01",
    ...overrides,
  };
}

function proposal(
  overrides: Partial<WelcomeProposalRow> = {},
): WelcomeProposalRow {
  return {
    id: "proposal-1",
    tool: "createTask",
    summary: "Create a task",
    expires_at: "2026-12-01T08:01:00.000Z",
    ...overrides,
  };
}

function emptyBrief(overrides: Partial<WelcomeBriefInput> = {}) {
  return buildWelcomeBrief({
    now: NOW,
    timeZone: "UTC",
    firstName: "Ada",
    counts: counts(),
    notifications: [],
    tasks: [],
    proposals: [],
    ...overrides,
  });
}

describe("readWelcomeEnabled", () => {
  it("defaults to enabled when no rules are stored", () => {
    expect(readWelcomeEnabled(null)).toBe(true);
    expect(readWelcomeEnabled(undefined)).toBe(true);
    expect(readWelcomeEnabled({})).toBe(true);
    expect(readWelcomeEnabled("not-an-object")).toBe(true);
    expect(readWelcomeEnabled({ otherRule: true })).toBe(true);
  });

  it("only disables on an explicit false", () => {
    expect(readWelcomeEnabled({ welcomeEnabled: true })).toBe(true);
    expect(readWelcomeEnabled({ welcomeEnabled: "false" })).toBe(true);
    expect(readWelcomeEnabled({ welcomeEnabled: false })).toBe(false);
    expect(readWelcomeEnabled({ welcomeEnabled: false, other: 1 })).toBe(false);
  });
});

describe("safeWelcomeActionUrl", () => {
  it("keeps safe internal paths", () => {
    expect(safeWelcomeActionUrl("/home/kanban")).toBe("/home/kanban");
    expect(safeWelcomeActionUrl("/home/tasks?tab=mine#top")).toBe(
      "/home/tasks?tab=mine#top",
    );
    expect(safeWelcomeActionUrl(" /home/projects ")).toBe("/home/projects");
  });

  it("rejects external and script URLs", () => {
    expect(safeWelcomeActionUrl("https://evil.example/home")).toBeNull();
    expect(safeWelcomeActionUrl("//evil.example/home")).toBeNull();
    expect(safeWelcomeActionUrl("javascript:alert(1)")).toBeNull();
    expect(safeWelcomeActionUrl("data:text/html,hi")).toBeNull();
    expect(safeWelcomeActionUrl("\\evil.example\\home")).toBeNull();
    expect(safeWelcomeActionUrl("/\\evil.example")).toBeNull();
    expect(safeWelcomeActionUrl("")).toBeNull();
    expect(safeWelcomeActionUrl(null)).toBeNull();
    expect(safeWelcomeActionUrl(42)).toBeNull();
  });

  it("drops unsafe notification action URLs from the brief", () => {
    const brief = emptyBrief({
      counts: counts({ unreadNotifications: 2 }),
      notifications: [
        notification({ id: "safe", action_url: "/home/kanban" }),
        notification({
          id: "unsafe",
          action_url: "https://evil.example/home",
          created_at: "2026-12-01T07:30:00.000Z",
        }),
      ],
    });

    const byId = new Map(
      brief.notifications.items.map((item) => [item.id, item] as const),
    );

    expect(byId.get("safe")?.actionUrl).toBe("/home/kanban");
    expect(byId.get("unsafe")?.actionUrl).toBeNull();
  });
});

describe("welcomeTaskHref", () => {
  it("builds a kanban link only for project identifiers", () => {
    expect(welcomeTaskHref(PROJECT_ID)).toBe("/home/kanban/" + PROJECT_ID);
    expect(welcomeTaskHref(null)).toBeNull();
    expect(welcomeTaskHref("not-a-project")).toBeNull();
    expect(welcomeTaskHref("../../etc/passwd")).toBeNull();
  });
});

describe("welcomeLocalDate and addWelcomeDays", () => {
  it("reads the local date for a time zone", () => {
    expect(welcomeLocalDate(NOW, "UTC")).toBe("2026-12-01");
    expect(welcomeLocalDate(NOW, "Asia/Manila")).toBe("2026-12-01");
    expect(
      welcomeLocalDate(new Date("2026-12-01T23:30:00.000Z"), "Asia/Manila"),
    ).toBe("2026-12-02");
  });

  it("falls back to UTC for an invalid time zone", () => {
    expect(welcomeLocalDate(NOW, "Not/AZone")).toBe("2026-12-01");
    expect(welcomeLocalDate(NOW, null)).toBe("2026-12-01");
  });

  it("adds whole days to an ISO date", () => {
    expect(addWelcomeDays("2026-12-01", 7)).toBe("2026-12-08");
    expect(addWelcomeDays("2026-12-28", 7)).toBe("2027-01-04");
    expect(addWelcomeDays("not-a-date", 7)).toBe("not-a-date");
  });
});

describe("buildWelcomeBrief", () => {
  it("returns an all-caught-up deterministic greeting for empty data", () => {
    const brief = emptyBrief();

    expect(brief.enabled).toBe(true);
    expect(brief.generatedAt).toBe("2026-12-01T08:00:00.000Z");
    expect(brief.greeting).toBe("Good morning, Ada. You are all caught up.");
    expect(brief.notifications).toEqual({ unread: 0, items: [] });
    expect(brief.tasks).toEqual({
      open: 0,
      overdue: 0,
      dueToday: 0,
      upcoming: 0,
      items: [],
    });
    expect(brief.proposals).toEqual({ pending: 0, expiringSoon: 0, items: [] });
  });

  it("keeps injected counts and bounds every list", () => {
    const notifications = Array.from({ length: 7 }, (_, index) =>
      notification({
        id: "notification-" + index,
        created_at: new Date(
          NOW.getTime() - (index + 1) * 60 * 1000,
        ).toISOString(),
      }),
    );

    const tasks = [
      task({ id: "overdue-1", due_date: "2026-11-28" }),
      task({ id: "overdue-2", due_date: "2026-11-29" }),
      task({ id: "today-1", due_date: "2026-12-01" }),
      task({ id: "today-2", due_date: "2026-12-01" }),
      task({ id: "upcoming-1", due_date: "2026-12-03" }),
      task({ id: "upcoming-2", due_date: "2026-12-05" }),
      task({ id: "upcoming-3", due_date: "2026-12-07" }),
    ];

    const proposals = Array.from({ length: 7 }, (_, index) =>
      proposal({
        id: "proposal-" + index,
        expires_at: new Date(
          NOW.getTime() + (index + 1) * 60 * 1000,
        ).toISOString(),
      }),
    );

    const brief = buildWelcomeBrief({
      now: NOW,
      timeZone: "UTC",
      firstName: "Ada",
      counts: counts({
        unreadNotifications: 12,
        openTasks: 9,
        overdueTasks: 3,
        dueTodayTasks: 2,
        upcomingTasks: 4,
        pendingProposals: 6,
        expiringSoonProposals: 2,
      }),
      notifications,
      tasks,
      proposals,
    });

    expect(brief.notifications.unread).toBe(12);
    expect(brief.notifications.items).toHaveLength(WELCOME_NOTIFICATION_LIMIT);
    expect(brief.tasks.open).toBe(9);
    expect(brief.tasks.overdue).toBe(3);
    expect(brief.tasks.dueToday).toBe(2);
    expect(brief.tasks.upcoming).toBe(4);
    expect(brief.tasks.items).toHaveLength(WELCOME_TASK_LIMIT);
    expect(brief.tasks.items[0]?.status).toBe("overdue");
    expect(brief.proposals.pending).toBe(6);
    expect(brief.proposals.expiringSoon).toBe(2);
    expect(brief.proposals.items).toHaveLength(WELCOME_PROPOSAL_LIMIT);
    expect(brief.proposals.items[0]?.expiresInSeconds).toBe(60);
    expect(brief.proposals.items[0]?.proposalId).toBe("proposal-0");
  });

  it("classifies task due dates and filters expired proposals", () => {
    const brief = emptyBrief({
      counts: counts({ openTasks: 4, pendingProposals: 2 }),
      tasks: [
        task({ id: "no-due", due_date: null }),
        task({ id: "overdue", due_date: "2026-11-30T15:00:00.000Z" }),
        task({ id: "today", due_date: "2026-12-01" }),
        task({ id: "upcoming", due_date: "2026-12-04" }),
      ],
      proposals: [
        proposal({ id: "expired", expires_at: "2026-12-01T07:59:00.000Z" }),
        proposal({ id: "invalid", expires_at: "not-a-date" }),
        proposal({
          id: "live",
          expires_at: "2026-12-01T08:00:30.000Z",
          summary: "x".repeat(400),
        }),
      ],
    });

    const byId = new Map(
      brief.tasks.items.map((item) => [item.id, item] as const),
    );

    expect(byId.get("no-due")?.status).toBe("open");
    expect(byId.get("overdue")?.status).toBe("overdue");
    expect(byId.get("overdue")?.dueDate).toBe("2026-11-30");
    expect(byId.get("today")?.status).toBe("due-today");
    expect(byId.get("upcoming")?.status).toBe("upcoming");
    expect(byId.get("overdue")?.href).toBe("/home/kanban/" + PROJECT_ID);

    expect(brief.proposals.items.map((item) => item.proposalId)).toEqual([
      "live",
    ]);
    expect(brief.proposals.items[0]?.expiresInSeconds).toBe(30);
    expect(brief.proposals.items[0]?.summary.length).toBe(160);
  });

  it("uses a sanitized AI greeting when one is provided", () => {
    const brief = emptyBrief({
      greeting: "  Good\n\n   morning, **Ada**!  ",
    });

    expect(brief.greeting).toBe("Good morning, Ada!");
  });

  it("falls back to the deterministic greeting for unusable AI output", () => {
    expect(emptyBrief({ greeting: "   " }).greeting).toBe(
      "Good morning, Ada. You are all caught up.",
    );
    expect(emptyBrief({ greeting: null }).greeting).toBe(
      "Good morning, Ada. You are all caught up.",
    );
    expect(emptyBrief({ greeting: undefined }).greeting).toBe(
      "Good morning, Ada. You are all caught up.",
    );

    const long = emptyBrief({ greeting: "a".repeat(500) });
    expect(long.greeting.length).toBe(WELCOME_GREETING_MAX_LENGTH);
  });
});

describe("buildDeterministicGreeting", () => {
  it("summarizes counts in a stable order", () => {
    expect(
      buildDeterministicGreeting({
        now: NOW,
        timeZone: "UTC",
        firstName: "Ada",
        counts: counts({
          unreadNotifications: 3,
          openTasks: 5,
          overdueTasks: 2,
          dueTodayTasks: 1,
          expiringSoonProposals: 2,
        }),
      }),
    ).toBe(
      "Good morning, Ada. 2 tasks are overdue. 1 task is due today. 2 proposals expire soon. 3 unread notifications are waiting.",
    );
  });

  it("uses the local hour for the part of day", () => {
    expect(
      buildDeterministicGreeting({
        now: NOW,
        timeZone: "Asia/Manila",
        firstName: null,
        counts: counts(),
      }),
    ).toBe("Good afternoon. You are all caught up.");

    expect(
      buildDeterministicGreeting({
        now: new Date("2026-12-01T22:00:00.000Z"),
        timeZone: "Asia/Manila",
        firstName: "Ada",
        counts: counts(),
      }),
    ).toBe("Good morning, Ada. You are all caught up.");

    expect(
      buildDeterministicGreeting({
        now: new Date("2026-12-01T20:00:00.000Z"),
        timeZone: "UTC",
        firstName: null,
        counts: counts(),
      }),
    ).toBe("Good evening. You are all caught up.");
  });

  it("mentions open work when nothing is due", () => {
    expect(
      buildDeterministicGreeting({
        now: NOW,
        timeZone: "UTC",
        firstName: "Ada",
        counts: counts({ openTasks: 3 }),
      }),
    ).toBe("Good morning, Ada. You have 3 open tasks and nothing due today.");

    expect(
      buildDeterministicGreeting({
        now: NOW,
        timeZone: "UTC",
        firstName: "Ada",
        counts: counts({ openTasks: 1 }),
      }),
    ).toBe("Good morning, Ada. You have 1 open task and nothing due today.");

    expect(
      buildDeterministicGreeting({
        now: NOW,
        timeZone: "UTC",
        firstName: "Ada",
        counts: counts({ pendingProposals: 1 }),
      }),
    ).toBe(
      "Good morning, Ada. You have 1 pending proposal awaiting your approval.",
    );
  });

  it("uses singular verbs for single items and bounds the name", () => {
    expect(
      buildDeterministicGreeting({
        now: NOW,
        timeZone: "UTC",
        firstName: "  Ada   Lovelace  ",
        counts: counts({ overdueTasks: 1, unreadNotifications: 1 }),
      }),
    ).toBe(
      "Good morning, Ada Lovelace. 1 task is overdue. 1 unread notification is waiting.",
    );
  });
});

describe("hasWelcomeContent", () => {
  it("is true only when there is something to brief", () => {
    expect(hasWelcomeContent(counts())).toBe(false);
    expect(hasWelcomeContent(counts({ unreadNotifications: 1 }))).toBe(true);
    expect(hasWelcomeContent(counts({ openTasks: 2 }))).toBe(true);
    expect(hasWelcomeContent(counts({ pendingProposals: 1 }))).toBe(true);
  });
});

describe("generateWelcomeGreeting", () => {
  it("returns a sanitized greeting from the model", async () => {
    vi.mocked(generateText).mockResolvedValueOnce({
      text: "  Good\n morning,  Ada. ",
    } as never);

    await expect(
      generateWelcomeGreeting({
        sessionId: "user-1",
        firstName: "Ada",
        counts: counts({ unreadNotifications: 2 }),
        now: NOW,
        timeZone: "UTC",
      }),
    ).resolves.toBe("Good morning, Ada.");
  });

  it("returns null when the model output is empty", async () => {
    vi.mocked(generateText).mockResolvedValueOnce({ text: "   " } as never);

    await expect(
      generateWelcomeGreeting({
        sessionId: "user-1",
        firstName: "Ada",
        counts: counts(),
        now: NOW,
        timeZone: "UTC",
      }),
    ).resolves.toBeNull();
  });

  it("throws when the model call fails so the route can fall back", async () => {
    vi.mocked(generateText).mockRejectedValueOnce(new Error("model offline"));

    await expect(
      generateWelcomeGreeting({
        sessionId: "user-1",
        firstName: "Ada",
        counts: counts(),
        now: NOW,
        timeZone: "UTC",
      }),
    ).rejects.toThrow("model offline");
  });
});