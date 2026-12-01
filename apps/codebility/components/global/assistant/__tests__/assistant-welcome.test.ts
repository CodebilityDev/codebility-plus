import { describe, expect, it } from "vitest";

import type { WelcomeBrief } from "@/lib/global/assistant/welcome";

import {
  hasSeenWelcome,
  hasWelcomeContent,
  localDayKey,
  markWelcomeSeen,
  parseWelcomeBrief,
  welcomeStorageKey,
} from "@/components/global/assistant/assistant-welcome";

class MemoryStorage {
  readonly items = new Map<string, string>();
  failReads = false;
  failWrites = false;

  getItem(key: string) {
    if (this.failReads) throw new Error("denied");

    return this.items.get(key) ?? null;
  }

  setItem(key: string, value: string) {
    if (this.failWrites) throw new Error("denied");

    this.items.set(key, value);
  }
}

function validBrief(): WelcomeBrief {
  return {
    enabled: true,
    generatedAt: "2026-01-02T00:00:00.000Z",
    greeting: "Good morning. Two tasks are due today.",
    notifications: { unread: 0, items: [] },
    tasks: { open: 0, overdue: 0, dueToday: 0, upcoming: 0, items: [] },
    proposals: { pending: 0, expiringSoon: 0, items: [] },
  };
}

describe("welcome day key", () => {
  it("formats the local calendar date, not the UTC date", () => {
    expect(localDayKey(new Date(2026, 0, 2, 23, 59, 59))).toBe("2026-01-02");
    expect(localDayKey(new Date(2026, 11, 31, 0, 0, 1))).toBe("2026-12-31");
  });

  it("keeps the same key across one local day and changes after midnight", () => {
    const early = new Date(2026, 4, 9, 0, 0, 5);
    const late = new Date(2026, 4, 9, 23, 59, 55);
    const nextDay = new Date(2026, 4, 10, 0, 0, 1);

    expect(localDayKey(early)).toBe(localDayKey(late));
    expect(localDayKey(nextDay)).not.toBe(localDayKey(late));
  });
});

describe("welcome storage key", () => {
  it("separates conversations on the same day", () => {
    expect(welcomeStorageKey("conversation-a", "2026-05-09")).not.toBe(
      welcomeStorageKey("conversation-b", "2026-05-09"),
    );
  });

  it("separates days for the same conversation and stores both parts", () => {
    const key = welcomeStorageKey("conversation-a", "2026-05-09");

    expect(key).not.toBe(welcomeStorageKey("conversation-a", "2026-05-10"));
    expect(key).toContain("conversation-a");
    expect(key).toContain("2026-05-09");
  });
});

describe("welcome markers", () => {
  it("reports unseen until the marker is written", () => {
    const storage = new MemoryStorage();

    expect(hasSeenWelcome(storage, "conversation-a", "2026-05-09")).toBe(false);
    expect(markWelcomeSeen(storage, "conversation-a", "2026-05-09")).toBe(true);
    expect(hasSeenWelcome(storage, "conversation-a", "2026-05-09")).toBe(true);
  });

  it("does not share markers across conversations or days", () => {
    const storage = new MemoryStorage();

    markWelcomeSeen(storage, "conversation-a", "2026-05-09");

    expect(hasSeenWelcome(storage, "conversation-b", "2026-05-09")).toBe(false);
    expect(hasSeenWelcome(storage, "conversation-a", "2026-05-10")).toBe(false);
  });

  it("treats missing storage and empty ids as unseen", () => {
    const storage = new MemoryStorage();

    expect(hasSeenWelcome(null, "conversation-a", "2026-05-09")).toBe(false);
    expect(hasSeenWelcome(storage, "", "2026-05-09")).toBe(false);
    expect(markWelcomeSeen(null, "conversation-a", "2026-05-09")).toBe(false);
    expect(markWelcomeSeen(storage, "conversation-a", "")).toBe(false);
  });

  it("fails soft when storage is unavailable", () => {
    const storage = new MemoryStorage();

    storage.failWrites = true;
    expect(markWelcomeSeen(storage, "conversation-a", "2026-05-09")).toBe(false);

    storage.failReads = true;
    expect(hasSeenWelcome(storage, "conversation-a", "2026-05-09")).toBe(false);
  });
});

describe("welcome brief parsing", () => {
  it("accepts an enabled brief with all three sections", () => {
    const brief = validBrief();

    expect(parseWelcomeBrief(brief)).toEqual(brief);
  });

  it("ignores a disabled brief", () => {
    expect(parseWelcomeBrief({ enabled: false })).toBeNull();
  });

  it("rejects malformed payloads", () => {
    expect(parseWelcomeBrief(null)).toBeNull();
    expect(parseWelcomeBrief("enabled")).toBeNull();
    expect(parseWelcomeBrief({ enabled: true })).toBeNull();

    const withoutTaskItems = { ...validBrief(), tasks: { open: 1 } };

    expect(parseWelcomeBrief(withoutTaskItems)).toBeNull();
    expect(
      parseWelcomeBrief({ ...validBrief(), greeting: "   " }),
    ).toBeNull();
  });
});

describe("welcome content", () => {
  it("reports no content for an empty brief", () => {
    expect(hasWelcomeContent(validBrief())).toBe(false);
  });

  it("reports content for notifications, tasks or proposals", () => {
    const notifications = validBrief();

    notifications.notifications.unread = 2;
    expect(hasWelcomeContent(notifications)).toBe(true);

    const tasks = validBrief();

    tasks.tasks.open = 1;
    expect(hasWelcomeContent(tasks)).toBe(true);

    const proposals = validBrief();

    proposals.proposals.pending = 1;
    expect(hasWelcomeContent(proposals)).toBe(true);
  });
});
