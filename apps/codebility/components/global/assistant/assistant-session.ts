import type { UIMessage } from "ai";

const SESSION_KEY = "codebility.assistant.session";
const MESSAGES_KEY = "codebility.assistant.messages";
const MEMBER_MESSAGES_PREFIX = "codebility.assistant.member.";
const MEMBER_MESSAGES_LIMIT = 20;
const SESSION_PATTERN = /^[A-Za-z0-9_-]{16,128}$/;
const CONVERSATION_ID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

let memberConversationId: string | null = null;

function createSessionId() {
  return crypto.randomUUID().replace(/-/g, "");
}

function memberMessagesKey(conversationId: string) {
  return MEMBER_MESSAGES_PREFIX + conversationId;
}

function limitMessages(messages: UIMessage[]) {
  return messages.length > MEMBER_MESSAGES_LIMIT
    ? messages.slice(messages.length - MEMBER_MESSAGES_LIMIT)
    : messages;
}

function isQuotaExceeded(error: unknown) {
  if (typeof error !== "object" || error === null) return false;

  const name = (error as { name?: unknown }).name;

  return name === "QuotaExceededError" || name === "NS_ERROR_DOM_QUOTA_REACHED";
}

export function readAssistantSessionId() {
  const created = createSessionId();

  try {
    const stored = window.sessionStorage.getItem(SESSION_KEY);
    if (stored && SESSION_PATTERN.test(stored)) return stored;
    window.sessionStorage.setItem(SESSION_KEY, created);
    return created;
  } catch {
    return created;
  }
}

export function readAssistantMessages(): UIMessage[] {
  try {
    const raw = window.sessionStorage.getItem(MESSAGES_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed as UIMessage[];
  } catch {
    return [];
  }
}

export function clearAssistantMessages() {
  try {
    window.sessionStorage.removeItem(MESSAGES_KEY);
  } catch {
    return;
  }
}

export function writeAssistantMessages(messages: UIMessage[]) {
  try {
    window.sessionStorage.setItem(MESSAGES_KEY, JSON.stringify(messages));
  } catch {
    return;
  }
}

export function readMemberConversationId(): string | null {
  return memberConversationId;
}

export function writeMemberConversationId(conversationId: string) {
  if (!CONVERSATION_ID_PATTERN.test(conversationId)) return;

  memberConversationId = conversationId;
}

export function clearMemberConversationId() {
  memberConversationId = null;
}

export function readMemberMessages(conversationId: string): UIMessage[] {
  try {
    const raw = window.localStorage.getItem(memberMessagesKey(conversationId));
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return limitMessages(parsed as UIMessage[]);
  } catch {
    return [];
  }
}

export function writeMemberMessages(
  conversationId: string,
  messages: UIMessage[],
) {
  const key = memberMessagesKey(conversationId);

  try {
    let stored = limitMessages(messages);

    while (stored.length > 0) {
      try {
        window.localStorage.setItem(key, JSON.stringify(stored));
        return;
      } catch (error) {
        if (!isQuotaExceeded(error)) return;
        stored = stored.slice(1);
      }
    }

    window.localStorage.removeItem(key);
  } catch {
    return;
  }
}

export function clearMemberMessages(conversationId: string) {
  try {
    window.localStorage.removeItem(memberMessagesKey(conversationId));
  } catch {
    return;
  }
}
