import type { UIMessage } from "ai";

export const ASSISTANT_GUARD_HEADER = "x-assistant-guard";
export const ASSISTANT_GUARD_BLOCKED_CODE = "guard-blocked";

const MUTATING_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

function parseOrigin(value: string | null): string | null {
  if (!value || value === "null") {
    return null;
  }

  try {
    return new URL(value).origin;
  } catch {
    return null;
  }
}

function requestOrigin(request: Request): string | null {
  try {
    return new URL(request.url).origin;
  } catch {
    return null;
  }
}

export function isSameOriginRequest(request: Request): boolean {
  if (!MUTATING_METHODS.has(request.method.toUpperCase())) {
    return true;
  }

  const fetchSite =
    request.headers.get("sec-fetch-site")?.trim().toLowerCase() ?? null;

  if (fetchSite === "cross-site") {
    return false;
  }

  const origin = request.headers.get("origin");

  if (origin === null) {
    return fetchSite === null;
  }

  const expected = requestOrigin(request);
  const provided = parseOrigin(origin);

  if (!expected || !provided) {
    return false;
  }

  return provided === expected;
}

type MessagePart = UIMessage["parts"][number];

function isToolPart(part: MessagePart): boolean {
  const type = (part as { type?: unknown }).type;
  return (
    type === "dynamic-tool" ||
    (typeof type === "string" && type.startsWith("tool-"))
  );
}

function isApprovalResponsePart(part: MessagePart): boolean {
  return (
    isToolPart(part) &&
    (part as { state?: unknown }).state === "approval-responded"
  );
}

export function extractApprovalContinuation(
  messages: UIMessage[],
): UIMessage | null {
  const lastMessage = messages[messages.length - 1];

  if (lastMessage?.role !== "assistant") {
    return null;
  }

  return lastMessage.parts.some(isApprovalResponsePart) ? lastMessage : null;
}

export function extractMessageText(message: UIMessage | undefined): string {
  if (!message || !Array.isArray(message.parts)) {
    return "";
  }

  return message.parts
    .filter((part) => part.type === "text")
    .map((part) => (part as { text?: unknown }).text)
    .filter((text): text is string => typeof text === "string")
    .join("\n")
    .trim();
}

export function extractLastUserText(messages: UIMessage[]): string {
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const message = messages[index];

    if (message?.role === "user") {
      return extractMessageText(message);
    }
  }

  return "";
}
