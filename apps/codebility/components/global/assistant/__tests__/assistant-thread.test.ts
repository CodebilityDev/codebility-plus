import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { UIMessage } from "ai";

import type { AssistantTier } from "@/components/global/assistant/assistant-thread";

import {
  ASSISTANT_THREAD_KEY,
  buildTranscriptItems,
  clearThread,
  countHiddenMessages,
  createThread,
  normalizeThreadTiers,
  projectMessages,
  readThread,
  resolveThreadForOwner,
  withMessages,
  writeThread,
} from "@/components/global/assistant/assistant-thread";

const SESSION_PATTERN = /^[A-Za-z0-9_-]{16,128}$/;
const LEGACY_MESSAGES_KEY = "codebility.assistant.messages";
const LEGACY_SESSION_KEY = "codebility.assistant.session";
const LEGACY_SESSION_ID = "legacy-session-id-0001";
const OWNER_ID = "owner-1";
const OTHER_OWNER_ID = "owner-2";

class MemoryStorage implements Storage {
  readonly items = new Map<string, string>();
  failure: Error | null = null;

  get length() {
    return this.items.size;
  }

  clear() {
    this.items.clear();
  }

  getItem(key: string) {
    return this.items.get(key) ?? null;
  }

  key(index: number) {
    return [...this.items.keys()][index] ?? null;
  }

  removeItem(key: string) {
    this.items.delete(key);
  }

  setItem(key: string, value: string) {
    if (this.failure) throw this.failure;

    this.items.set(key, value);
  }
}

function message(id: string): UIMessage {
  return { id, role: "user", parts: [{ type: "text", text: "text " + id }] };
}

function threadWith(
  messages: UIMessage[] = [],
  tiers: Record<string, AssistantTier> = {},
) {
  return { ...createThread(null), messages, tiers, updatedAt: 1 };
}

function readOrFail(storage: Storage) {
  const thread = readThread(storage);

  if (!thread) throw new Error("expected a stored thread");

  return thread;
}

let storage: MemoryStorage;

beforeEach(() => {
  storage = new MemoryStorage();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("thread storage", () => {
  it("creates an anonymous thread with generated ids", () => {
    const thread = createThread(null);

    expect(thread.version).toBe(1);
    expect(thread.ownerId).toBeNull();
    expect(thread.memberConversationId).toBeNull();
    expect(thread.messages).toEqual([]);
    expect(thread.tiers).toEqual({});
    expect(thread.id).toMatch(SESSION_PATTERN);
    expect(thread.publicSessionId).toMatch(SESSION_PATTERN);
    expect(thread.publicSessionId).not.toBe(thread.id);
    expect(typeof thread.updatedAt).toBe("number");
  });

  it("round-trips the thread and refreshes updatedAt", () => {
    const thread = { ...createThread(OWNER_ID), updatedAt: 1 };

    writeThread(thread, storage);

    const stored = readOrFail(storage);

    expect({ ...stored, updatedAt: 0 }).toEqual({ ...thread, updatedAt: 0 });
    expect(stored.updatedAt).toBeGreaterThan(1);
    expect(thread.updatedAt).toBe(1);
  });

  it("clears the stored thread", () => {
    writeThread(createThread(null), storage);

    clearThread(storage);

    expect(storage.getItem(ASSISTANT_THREAD_KEY)).toBeNull();
    expect(readThread(storage)).toBeNull();
  });

  it("swallows write failures", () => {
    storage.failure = new Error("quota exceeded");

    expect(() => writeThread(createThread(null), storage)).not.toThrow();
    expect(readThread(storage)).toBeNull();
  });

  it("does nothing when there is no browser storage", () => {
    const thread = createThread(null);

    expect(() => writeThread(thread)).not.toThrow();
    expect(readThread()).toBeNull();
    expect(() => clearThread()).not.toThrow();
  });

  it("defaults to window sessionStorage", () => {
    const session = new MemoryStorage();
    vi.stubGlobal("window", { sessionStorage: session });
    const thread = createThread(null);

    writeThread(thread);

    expect(readThread()?.id).toBe(thread.id);
    expect(session.getItem(ASSISTANT_THREAD_KEY)).not.toBeNull();

    clearThread();

    expect(readThread()).toBeNull();
  });
});

describe("resolveThreadForOwner", () => {
  it("creates a thread when there is none", () => {
    const result = resolveThreadForOwner(null, OWNER_ID);

    expect(result.replaced).toBe(true);
    expect(result.thread.ownerId).toBe(OWNER_ID);
    expect(result.thread.messages).toEqual([]);
  });

  it("creates an anonymous thread for a signed-out visitor", () => {
    const result = resolveThreadForOwner(null, null);

    expect(result.replaced).toBe(true);
    expect(result.thread.ownerId).toBeNull();
  });

  it("keeps a thread with the same owner", () => {
    const thread = createThread(OWNER_ID);

    const result = resolveThreadForOwner(thread, OWNER_ID);

    expect(result.replaced).toBe(false);
    expect(result.thread).toBe(thread);
  });

  it("claims an anonymous thread on login", () => {
    const thread = createThread(null);

    const result = resolveThreadForOwner(thread, OWNER_ID);

    expect(result.replaced).toBe(false);
    expect(result.thread.id).toBe(thread.id);
    expect(result.thread.ownerId).toBe(OWNER_ID);
    expect(thread.ownerId).toBeNull();
  });

  it("keeps the owned thread intact while signed out", () => {
    const thread = createThread(OWNER_ID);

    const result = resolveThreadForOwner(thread, null);

    expect(result.replaced).toBe(false);
    expect(result.thread).toBe(thread);
    expect(result.thread.ownerId).toBe(OWNER_ID);
  });

  it("replaces another owner's thread", () => {
    const thread = createThread(OWNER_ID);

    const result = resolveThreadForOwner(thread, OTHER_OWNER_ID);

    expect(result.replaced).toBe(true);
    expect(result.thread.ownerId).toBe(OTHER_OWNER_ID);
    expect(result.thread.id).not.toBe(thread.id);
    expect(result.thread.messages).toEqual([]);
  });
});

describe("withMessages", () => {
  it("tags new messages with the current tier", () => {
    const thread = threadWith();

    const next = withMessages(
      thread,
      [message("m1"), message("m2")],
      "member",
    );

    expect(next.tiers).toEqual({ m1: "member", m2: "member" });
    expect(next.messages.map((item) => item.id)).toEqual(["m1", "m2"]);
  });

  it("keeps existing tiers", () => {
    const thread = threadWith([message("a"), message("b")], {
      a: "public",
      b: "member",
    });

    const next = withMessages(
      thread,
      [message("a"), message("b"), message("c")],
      "public",
    );

    expect(next.tiers).toEqual({ a: "public", b: "member", c: "public" });
  });

  it("prunes tiers for removed messages", () => {
    const thread = threadWith([message("a"), message("b")], {
      a: "public",
      b: "member",
    });

    const next = withMessages(thread, [message("a")], "public");

    expect(next.tiers).toEqual({ a: "public" });
    expect(next.messages.map((item) => item.id)).toEqual(["a"]);
  });

  it("advances updatedAt without mutating the thread", () => {
    const thread = threadWith([message("a")], { a: "public" });

    const next = withMessages(
      thread,
      [message("a"), message("b")],
      "member",
    );

    expect(next.updatedAt).toBeGreaterThan(1);
    expect(next).not.toBe(thread);
    expect(thread.messages.map((item) => item.id)).toEqual(["a"]);
    expect(thread.tiers).toEqual({ a: "public" });
  });
});

describe("projectMessages", () => {
  const visible = message("p1");
  const hiddenOne = message("m1");
  const hiddenTwo = message("m2");
  const messages = [visible, hiddenOne, hiddenTwo];
  const tiers: Record<string, AssistantTier> = {
    p1: "public",
    m1: "member",
    m2: "member",
  };

  it("strips member turns from the public view", () => {
    expect(projectMessages(messages, tiers, "public")).toEqual([visible]);
  });

  it("shows every turn to members", () => {
    expect(projectMessages(messages, tiers, "member")).toEqual(messages);
  });

  it("treats untagged messages as public", () => {
    expect(projectMessages([message("untagged")], {}, "public")).toHaveLength(1);
  });
});

describe("normalizeThreadTiers", () => {
  it("tags untagged messages as member on an owned thread", () => {
    const thread = {
      ...threadWith([message("a"), message("b")], { a: "public" }),
      ownerId: OWNER_ID,
    };

    const next = normalizeThreadTiers(thread);

    expect(next.tiers).toEqual({ a: "public", b: "member" });
  });

  it("tags untagged messages as public on an anonymous thread", () => {
    const thread = threadWith([message("a")], {});

    const next = normalizeThreadTiers(thread);

    expect(next.tiers).toEqual({ a: "public" });
  });

  it("returns the same thread when every message is tagged", () => {
    const thread = threadWith([message("a")], { a: "member" });

    expect(normalizeThreadTiers(thread)).toBe(thread);
  });
});

describe("hidden member turns", () => {
  const publicOne = message("p1");
  const publicTwo = message("p2");
  const memberOne = message("m1");
  const memberTwo = message("m2");
  const memberThree = message("m3");
  const messages = [publicOne, memberOne, memberTwo, publicTwo, memberThree];
  const tiers: Record<string, AssistantTier> = {
    p1: "public",
    m1: "member",
    m2: "member",
    p2: "public",
    m3: "member",
  };

  it("counts nothing for members", () => {
    expect(countHiddenMessages(messages, tiers, "member")).toBe(0);
  });

  it("counts member turns hidden from the public view", () => {
    expect(countHiddenMessages(messages, tiers, "public")).toBe(3);
  });

  it("collapses each contiguous run of member turns", () => {
    expect(buildTranscriptItems(messages, tiers, "public")).toEqual([
      { kind: "message", message: publicOne },
      { kind: "hidden", count: 2 },
      { kind: "message", message: publicTwo },
      { kind: "hidden", count: 1 },
    ]);
  });

  it("collapses a leading run", () => {
    expect(
      buildTranscriptItems([memberOne, memberTwo, publicOne], tiers, "public"),
    ).toEqual([
      { kind: "hidden", count: 2 },
      { kind: "message", message: publicOne },
    ]);
  });

  it("collapses a trailing run", () => {
    expect(
      buildTranscriptItems([publicOne, memberOne], tiers, "public"),
    ).toEqual([
      { kind: "message", message: publicOne },
      { kind: "hidden", count: 1 },
    ]);
  });

  it("gives members every message", () => {
    expect(
      buildTranscriptItems([publicOne, memberOne], tiers, "member"),
    ).toEqual([
      { kind: "message", message: publicOne },
      { kind: "message", message: memberOne },
    ]);
  });

  it("leaves untagged messages visible", () => {
    const untagged = message("untagged");

    expect(
      buildTranscriptItems([memberOne, untagged], tiers, "public"),
    ).toEqual([
      { kind: "hidden", count: 1 },
      { kind: "message", message: untagged },
    ]);
  });
});

describe("legacy migration", () => {
  it("turns legacy public messages into a thread", () => {
    storage.setItem(LEGACY_MESSAGES_KEY, JSON.stringify([message("m1")]));
    storage.setItem(LEGACY_SESSION_KEY, LEGACY_SESSION_ID);

    const thread = readOrFail(storage);

    expect(thread.version).toBe(1);
    expect(thread.ownerId).toBeNull();
    expect(thread.messages.map((item) => item.id)).toEqual(["m1"]);
    expect(thread.tiers).toEqual({ m1: "public" });
    expect(thread.publicSessionId).toBe(LEGACY_SESSION_ID);
  });

  it("writes the migrated thread and removes the legacy keys", () => {
    storage.setItem(LEGACY_MESSAGES_KEY, JSON.stringify([message("m1")]));
    storage.setItem(LEGACY_SESSION_KEY, LEGACY_SESSION_ID);

    const first = readOrFail(storage);

    expect(storage.getItem(ASSISTANT_THREAD_KEY)).not.toBeNull();
    expect(storage.getItem(LEGACY_MESSAGES_KEY)).toBeNull();
    expect(storage.getItem(LEGACY_SESSION_KEY)).toBeNull();
    expect(readOrFail(storage).id).toBe(first.id);
  });

  it("ignores a legacy session id that is not a session id", () => {
    storage.setItem(LEGACY_MESSAGES_KEY, JSON.stringify([message("m1")]));
    storage.setItem(LEGACY_SESSION_KEY, "short");

    const thread = readOrFail(storage);

    expect(thread.publicSessionId).toMatch(SESSION_PATTERN);
    expect(thread.publicSessionId).not.toBe("short");
  });

  it("returns null when there is no legacy transcript", () => {
    storage.setItem(LEGACY_SESSION_KEY, LEGACY_SESSION_ID);

    expect(readThread(storage)).toBeNull();
    expect(storage.getItem(LEGACY_SESSION_KEY)).toBe(LEGACY_SESSION_ID);
  });

  it("ignores legacy data that is not a message array", () => {
    storage.setItem(LEGACY_MESSAGES_KEY, JSON.stringify({ messages: [] }));

    expect(readThread(storage)).toBeNull();
  });

  it("keeps a stored thread over legacy messages", () => {
    const thread = createThread(null);
    writeThread(thread, storage);
    storage.setItem(LEGACY_MESSAGES_KEY, JSON.stringify([message("legacy")]));

    expect(readOrFail(storage).id).toBe(thread.id);
    expect(storage.getItem(LEGACY_MESSAGES_KEY)).not.toBeNull();
  });

  it("migrates when the stored thread is corrupt", () => {
    storage.setItem(ASSISTANT_THREAD_KEY, "{not json");
    storage.setItem(LEGACY_MESSAGES_KEY, JSON.stringify([message("m1")]));

    expect(readOrFail(storage).messages.map((item) => item.id)).toEqual(["m1"]);
  });
});

describe("invalid stored threads", () => {
  it("returns null for invalid JSON", () => {
    storage.setItem(ASSISTANT_THREAD_KEY, "{not json");

    expect(readThread(storage)).toBeNull();
  });

  it("returns null for a thread with the wrong shape", () => {
    storage.setItem(ASSISTANT_THREAD_KEY, JSON.stringify({ version: 1 }));
    expect(readThread(storage)).toBeNull();

    storage.setItem(
      ASSISTANT_THREAD_KEY,
      JSON.stringify({ ...createThread(null), version: 2 }),
    );
    expect(readThread(storage)).toBeNull();

    storage.setItem(
      ASSISTANT_THREAD_KEY,
      JSON.stringify({ ...createThread(null), messages: "nope" }),
    );
    expect(readThread(storage)).toBeNull();
  });
});
