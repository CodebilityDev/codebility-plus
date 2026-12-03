import type { UIMessage } from "ai";

export type AssistantTier = "public" | "member";

export interface AssistantThread {
  version: 1;
  id: string;
  ownerId: string | null;
  publicSessionId: string;
  memberConversationId: string | null;
  messages: UIMessage[];
  tiers: Record<string, AssistantTier>;
  updatedAt: number;
}

export type AssistantTranscriptItem =
  | { kind: "message"; message: UIMessage }
  | { kind: "hidden"; count: number };

export const ASSISTANT_THREAD_KEY = "codebility.assistant.thread";

const LEGACY_MESSAGES_KEY = "codebility.assistant.messages";
const LEGACY_SESSION_KEY = "codebility.assistant.session";
const SESSION_PATTERN = /^[A-Za-z0-9_-]{16,128}$/;

function createId() {
  return crypto.randomUUID().replace(/-/g, "");
}

function getStorage(storage?: Storage): Storage | null {
  if (storage) return storage;
  if (typeof window === "undefined") return null;

  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

function parseJson(raw: string): unknown {
  try {
    const parsed: unknown = JSON.parse(raw);
    return parsed;
  } catch {
    return null;
  }
}

function readItem(storage: Storage, key: string): string | null {
  try {
    return storage.getItem(key);
  } catch {
    return null;
  }
}

function isAssistantThread(value: unknown): value is AssistantThread {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return false;
  }

  const thread = value as Record<string, unknown>;

  return (
    thread.version === 1 &&
    typeof thread.id === "string" &&
    thread.id.length > 0 &&
    (thread.ownerId === null || typeof thread.ownerId === "string") &&
    typeof thread.publicSessionId === "string" &&
    SESSION_PATTERN.test(thread.publicSessionId) &&
    (thread.memberConversationId === null ||
      typeof thread.memberConversationId === "string") &&
    Array.isArray(thread.messages) &&
    typeof thread.tiers === "object" &&
    thread.tiers !== null &&
    !Array.isArray(thread.tiers) &&
    typeof thread.updatedAt === "number"
  );
}

function storeThread(thread: AssistantThread, storage: Storage) {
  try {
    storage.setItem(
      ASSISTANT_THREAD_KEY,
      JSON.stringify({ ...thread, updatedAt: Date.now() }),
    );
    return true;
  } catch {
    return false;
  }
}

function migrateLegacyThread(storage: Storage): AssistantThread | null {
  const raw = readItem(storage, LEGACY_MESSAGES_KEY);
  if (!raw) return null;

  const parsed = parseJson(raw);
  if (!Array.isArray(parsed)) return null;

  try {
    const messages = parsed as UIMessage[];
    const tiers: Record<string, AssistantTier> = {};

    for (const message of messages) {
      tiers[message.id] = "public";
    }

    const legacySession = readItem(storage, LEGACY_SESSION_KEY);
    const thread: AssistantThread = {
      version: 1,
      id: createId(),
      ownerId: null,
      publicSessionId:
        legacySession && SESSION_PATTERN.test(legacySession)
          ? legacySession
          : createId(),
      memberConversationId: null,
      messages,
      tiers,
      updatedAt: Date.now(),
    };

    if (storeThread(thread, storage)) {
      storage.removeItem(LEGACY_MESSAGES_KEY);
      storage.removeItem(LEGACY_SESSION_KEY);
    }

    return thread;
  } catch {
    return null;
  }
}

export function createThread(ownerId: string | null): AssistantThread {
  return {
    version: 1,
    id: createId(),
    ownerId,
    publicSessionId: createId(),
    memberConversationId: null,
    messages: [],
    tiers: {},
    updatedAt: Date.now(),
  };
}

export function readThread(storage?: Storage): AssistantThread | null {
  const store = getStorage(storage);
  if (!store) return null;

  const raw = readItem(store, ASSISTANT_THREAD_KEY);
  const parsed = raw ? parseJson(raw) : null;

  if (isAssistantThread(parsed)) return parsed;

  return migrateLegacyThread(store);
}

export function writeThread(thread: AssistantThread, storage?: Storage): void {
  const store = getStorage(storage);
  if (!store) return;

  storeThread(thread, store);
}

export function clearThread(storage?: Storage): void {
  const store = getStorage(storage);
  if (!store) return;

  try {
    store.removeItem(ASSISTANT_THREAD_KEY);
  } catch {
    return;
  }
}

export function resolveThreadForOwner(
  thread: AssistantThread | null,
  ownerId: string | null,
): { thread: AssistantThread; replaced: boolean } {
  if (!thread) return { thread: createThread(ownerId), replaced: true };
  if (ownerId === null) return { thread, replaced: false };
  if (thread.ownerId === null) {
    return { thread: { ...thread, ownerId }, replaced: false };
  }
  if (thread.ownerId === ownerId) return { thread, replaced: false };

  return { thread: createThread(ownerId), replaced: true };
}

export function withMessages(
  thread: AssistantThread,
  messages: UIMessage[],
  tier: AssistantTier,
): AssistantThread {
  const tiers: Record<string, AssistantTier> = {};

  for (const message of messages) {
    const existing = thread.tiers[message.id];
    tiers[message.id] = existing ?? tier;
  }

  return { ...thread, messages, tiers, updatedAt: Date.now() };
}

export function projectMessages(
  messages: UIMessage[],
  tiers: Record<string, AssistantTier>,
  tier: AssistantTier,
): UIMessage[] {
  if (tier === "member") return messages;

  return messages.filter((message) => tiers[message.id] !== "member");
}

export function normalizeThreadTiers(
  thread: AssistantThread,
): AssistantThread {
  const fallback: AssistantTier = thread.ownerId === null ? "public" : "member";
  const tiers: Record<string, AssistantTier> = { ...thread.tiers };
  let changed = false;

  for (const message of thread.messages) {
    if (tiers[message.id] !== undefined) continue;

    tiers[message.id] = fallback;
    changed = true;
  }

  return changed ? { ...thread, tiers } : thread;
}

export function countHiddenMessages(
  messages: UIMessage[],
  tiers: Record<string, AssistantTier>,
  tier: AssistantTier,
): number {
  if (tier === "member") return 0;

  let count = 0;

  for (const message of messages) {
    if (tiers[message.id] === "member") count += 1;
  }

  return count;
}

export function buildTranscriptItems(
  messages: UIMessage[],
  tiers: Record<string, AssistantTier>,
  tier: AssistantTier,
): AssistantTranscriptItem[] {
  if (tier === "member") {
    return messages.map((message): AssistantTranscriptItem => ({
      kind: "message",
      message,
    }));
  }

  const items: AssistantTranscriptItem[] = [];
  let hidden = 0;

  for (const message of messages) {
    if (tiers[message.id] === "member") {
      hidden += 1;
      continue;
    }

    if (hidden > 0) {
      items.push({ kind: "hidden", count: hidden });
      hidden = 0;
    }

    items.push({ kind: "message", message });
  }

  if (hidden > 0) items.push({ kind: "hidden", count: hidden });

  return items;
}
