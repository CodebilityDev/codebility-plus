import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { UIMessage } from "ai";

import { emptyAssistantHistory } from "@/lib/global/assistant/contracts";

import {
  clearMemberMessages,
  readMemberMessages,
  writeMemberMessages,
} from "@/components/global/assistant/assistant-session";

const STORAGE_KEY_PREFIX = "codebility.assistant.member.";

class MemoryStorage {
  readonly items = new Map<string, string>();
  quotaFailures = 0;
  failure: Error | null = null;

  get length() {
    return this.items.size;
  }

  key(index: number) {
    return [...this.items.keys()][index] ?? null;
  }

  getItem(key: string) {
    return this.items.get(key) ?? null;
  }

  setItem(key: string, value: string) {
    if (this.failure) throw this.failure;

    if (this.quotaFailures > 0) {
      this.quotaFailures -= 1;
      throw new DOMException("Quota exceeded", "QuotaExceededError");
    }

    this.items.set(key, value);
  }

  removeItem(key: string) {
    this.items.delete(key);
  }

  clear() {
    this.items.clear();
  }
}

function userMessage(id: string): UIMessage {
  return {
    id,
    role: "user",
    parts: [{ type: "text", text: "message " + id }],
  };
}

let storage: MemoryStorage;

beforeEach(() => {
  storage = new MemoryStorage();
  vi.stubGlobal("window", {
    localStorage: storage,
    sessionStorage: new MemoryStorage(),
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("member transcript storage", () => {
  it("round-trips proposal and tool parts", () => {
    const messages = [
      userMessage("m1"),
      {
        id: "m2",
        role: "assistant",
        parts: [
          { type: "text", text: "Applying the change." },
          {
            type: "data-fast-proposal",
            data: {
              proposalId: "p1",
              summary: "Move task",
              diff: [],
              blastRadius: { taskCount: 1, projectCount: 0 },
              warnings: [],
              expiresAt: "2030-01-01T00:00:00.000Z",
              status: "pending",
            },
          },
          {
            type: "tool-executeProposal",
            toolCallId: "call-1",
            state: "approval-requested",
            input: { proposalId: "p1" },
            approval: { id: "approval-1" },
          },
        ],
      },
    ] as UIMessage[];

    writeMemberMessages("conversation-1", messages);

    expect(readMemberMessages("conversation-1")).toEqual(messages);
  });

  it("keys the transcript by conversation id", () => {
    writeMemberMessages("conversation-1", [userMessage("m1")]);
    writeMemberMessages("conversation-2", [userMessage("m2")]);

    expect(storage.getItem(STORAGE_KEY_PREFIX + "conversation-1")).not.toBeNull();
    expect(readMemberMessages("conversation-1").map((m) => m.id)).toEqual(["m1"]);
    expect(readMemberMessages("conversation-2").map((m) => m.id)).toEqual(["m2"]);
    expect(readMemberMessages("conversation-3")).toEqual([]);
  });

  it("stores at most the latest 20 whole messages", () => {
    const messages = Array.from({ length: 25 }, (_, index) =>
      userMessage("m" + index),
    );

    writeMemberMessages("conversation-1", messages);

    expect(readMemberMessages("conversation-1").map((m) => m.id)).toEqual(
      messages.slice(5).map((m) => m.id),
    );
  });

  it("trims an oversized stored transcript on read", () => {
    const messages = Array.from({ length: 25 }, (_, index) =>
      userMessage("m" + index),
    );

    storage.setItem(
      STORAGE_KEY_PREFIX + "conversation-1",
      JSON.stringify(messages),
    );

    expect(readMemberMessages("conversation-1")).toHaveLength(20);
  });

  it("drops the oldest messages and retries when quota is exceeded", () => {
    const messages = Array.from({ length: 5 }, (_, index) =>
      userMessage("m" + index),
    );
    storage.quotaFailures = 2;

    writeMemberMessages("conversation-1", messages);

    expect(readMemberMessages("conversation-1").map((m) => m.id)).toEqual([
      "m2",
      "m3",
      "m4",
    ]);
  });

  it("gives up quietly when quota never recovers", () => {
    storage.quotaFailures = 99;

    writeMemberMessages("conversation-1", [userMessage("m1")]);

    expect(readMemberMessages("conversation-1")).toEqual([]);
  });

  it("ignores storage failures that are not quota errors", () => {
    storage.failure = new Error("denied");

    expect(() =>
      writeMemberMessages("conversation-1", [userMessage("m1")]),
    ).not.toThrow();
    expect(readMemberMessages("conversation-1")).toEqual([]);
  });

  it("removes the stored transcript when written with no messages", () => {
    writeMemberMessages("conversation-1", [userMessage("m1")]);

    writeMemberMessages("conversation-1", []);

    expect(
      storage.getItem(STORAGE_KEY_PREFIX + "conversation-1"),
    ).toBeNull();
  });

  it("clears only the matching conversation", () => {
    writeMemberMessages("conversation-1", [userMessage("m1")]);
    writeMemberMessages("conversation-2", [userMessage("m2")]);

    clearMemberMessages("conversation-1");

    expect(readMemberMessages("conversation-1")).toEqual([]);
    expect(readMemberMessages("conversation-2").map((m) => m.id)).toEqual(["m2"]);
  });

  it("ignores stored data that is not a message array", () => {
    storage.setItem(STORAGE_KEY_PREFIX + "conversation-1", "{oops");
    storage.setItem(
      STORAGE_KEY_PREFIX + "conversation-2",
      JSON.stringify({ messages: [] }),
    );

    expect(readMemberMessages("conversation-1")).toEqual([]);
    expect(readMemberMessages("conversation-2")).toEqual([]);
  });
});

describe("emptyAssistantHistory", () => {
  it("returns the conversation id with no server messages", () => {
    expect(emptyAssistantHistory("conversation-1")).toEqual({
      conversationId: "conversation-1",
      messages: [],
    });
  });
});
