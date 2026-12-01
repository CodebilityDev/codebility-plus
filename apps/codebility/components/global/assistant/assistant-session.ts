import type { UIMessage } from "ai";

const SESSION_KEY = "codebility.assistant.session";
const MESSAGES_KEY = "codebility.assistant.messages";
const SESSION_PATTERN = /^[A-Za-z0-9_-]{16,128}$/;

function createSessionId() {
  return crypto.randomUUID().replace(/-/g, "");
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
