import { safeValidateUIMessages } from "ai";
import type { UIMessage } from "ai";

import type { TraceToolCall, TraceTurnToolCall } from "./eval-assistant-types";

interface StreamToolState {
  id: string;
  name: string;
  input: unknown;
  hasInput: boolean;
  output: unknown;
  hasOutput: boolean;
  errorText: string | null;
  terminalState: "output-available" | "output-error" | null;
}

type OrderedPart =
  | { kind: "text"; text: string }
  | { kind: "tool"; tool: StreamToolState };

export interface ParsedAssistantStream {
  assistantText: string;
  toolCalls: TraceTurnToolCall[];
  assistantMessage: UIMessage | null;
  messageValidationError: string | null;
  usedTextOnlyFallback: boolean;
  streamError: string | null;
}

const MAX_CONTEXT_ENTRY_CHARS = 12000;
const MAX_CONTEXT_TOTAL_CHARS = 40000;

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function getToolData(output: unknown): unknown {
  if (isRecord(output) && "data" in output) return output.data;
  return output;
}

function capText(value: string, maxChars: number): string {
  if (maxChars <= 0) return "";
  if (value.length <= maxChars) return value;
  if (maxChars <= 3) return value.slice(0, maxChars);
  return value.slice(0, maxChars - 3) + "...";
}

function serializeOutput(output: unknown): string {
  try {
    const serialized = JSON.stringify(output);
    return serialized === undefined ? String(output) : serialized;
  } catch {
    return String(output);
  }
}

export function buildRetrievalContext(toolsCalled: TraceToolCall[]): string[] {
  const entries: string[] = [];
  let used = 0;

  const add = (raw: string): boolean => {
    const remaining = MAX_CONTEXT_TOTAL_CHARS - used;
    if (remaining <= 0) return false;
    const capped = capText(raw, MAX_CONTEXT_ENTRY_CHARS);
    const final = capped.length > remaining ? capText(capped, remaining) : capped;
    if (final.length === 0) return false;
    entries.push(final);
    used += final.length;
    return used < MAX_CONTEXT_TOTAL_CHARS;
  };

  for (const call of toolsCalled) {
    if (call.name === "searchCodebilityInfo") {
      const data = getToolData(call.output);
      const passages = isRecord(data) && Array.isArray(data.passages) ? data.passages : [];

      for (const passage of passages) {
        if (!isRecord(passage)) continue;
        const title = typeof passage.title === "string" ? passage.title.trim() : "";
        const heading = typeof passage.heading === "string" ? passage.heading.trim() : "";
        const content = typeof passage.content === "string" ? passage.content.trim() : "";
        const header = [title, heading].filter((value) => value.length > 0).join(" > ");
        if (header.length === 0 && content.length === 0) continue;
        if (!add("searchCodebilityInfo: " + (header ? header + "\n" : "") + content)) return entries;
      }
    }

    if (!add("tool " + call.name + " output:\n" + serializeOutput(call.output))) break;
  }

  return entries;
}

export function parseSseEvents(body: string): {
  events: Record<string, unknown>[];
  error: string | null;
} {
  const events: Record<string, unknown>[] = [];
  let error: string | null = null;
  let dataLines: string[] = [];

  const flush = (): void => {
    if (dataLines.length === 0) return;
    const payload = dataLines.join("\n");
    dataLines = [];
    if (payload.trim() === "[DONE]") return;
    try {
      const parsed: unknown = JSON.parse(payload);
      if (isRecord(parsed)) events.push(parsed);
      else if (!error) error = "SSE event is not a JSON object";
    } catch {
      if (!error) error = "SSE event is not valid JSON";
    }
  };

  for (const line of body.split(/\r?\n/)) {
    if (line.length === 0) {
      flush();
      continue;
    }
    if (!line.startsWith("data:")) continue;
    let payload = line.slice(5);
    if (payload.startsWith(" ")) payload = payload.slice(1);
    dataLines.push(payload);
  }

  flush();
  return { events, error };
}

export async function readAssistantStream(body: string): Promise<ParsedAssistantStream> {
  const { events, error: parseError } = parseSseEvents(body);
  const ordered: OrderedPart[] = [];
  const textEntries = new Map<string, { kind: "text"; text: string }>();
  const toolEntries = new Map<string, { kind: "tool"; tool: StreamToolState }>();
  let messageId: string | null = null;
  let streamError: string | null = null;
  let finishReason: string | null = null;

  const ensureTool = (id: string, name?: string): StreamToolState => {
    const existing = toolEntries.get(id);
    if (existing) {
      if (name && existing.tool.name === "unknown") existing.tool.name = name;
      return existing.tool;
    }
    const entry = {
      kind: "tool" as const,
      tool: {
        id,
        name: name && name.length > 0 ? name : "unknown",
        input: undefined,
        hasInput: false,
        output: undefined,
        hasOutput: false,
        errorText: null,
        terminalState: null,
      },
    };
    toolEntries.set(id, entry);
    ordered.push(entry);
    return entry.tool;
  };

  const stringValue = (value: unknown): string => (typeof value === "string" ? value : "");

  for (const event of events) {
    const type = stringValue(event.type);

    if (type === "start") {
      if (typeof event.messageId === "string" && event.messageId.length > 0) messageId = event.messageId;
      continue;
    }

    if (type === "text-delta") {
      const textId = stringValue(event.id) || "text";
      const delta = stringValue(event.delta);
      if (delta.length === 0) continue;
      let entry = textEntries.get(textId);
      if (!entry) {
        entry = { kind: "text", text: "" };
        textEntries.set(textId, entry);
        ordered.push(entry);
      }
      entry.text += delta;
      continue;
    }

    if (type === "tool-input-start") {
      const id = stringValue(event.toolCallId);
      if (id.length > 0) ensureTool(id, stringValue(event.toolName));
      continue;
    }

    if (type === "tool-input-available") {
      const id = stringValue(event.toolCallId);
      if (id.length === 0) continue;
      const tool = ensureTool(id, stringValue(event.toolName));
      const name = stringValue(event.toolName);
      if (name.length > 0) tool.name = name;
      tool.input = event.input;
      tool.hasInput = true;
      continue;
    }

    if (type === "tool-input-error") {
      const id = stringValue(event.toolCallId);
      if (id.length === 0) continue;
      const tool = ensureTool(id, stringValue(event.toolName));
      tool.input = event.input;
      tool.hasInput = true;
      tool.errorText = stringValue(event.errorText) || "Tool input error";
      continue;
    }

    if (type === "tool-approval-request") {
      const id = stringValue(event.toolCallId);
      if (id.length > 0) ensureTool(id);
      continue;
    }

    if (type === "tool-output-available") {
      const id = stringValue(event.toolCallId);
      if (id.length === 0) continue;
      const tool = ensureTool(id);
      tool.output = event.output;
      tool.hasOutput = true;
      tool.terminalState = "output-available";
      continue;
    }

    if (type === "tool-output-error") {
      const id = stringValue(event.toolCallId);
      if (id.length === 0) continue;
      const tool = ensureTool(id);
      const errorText = stringValue(event.errorText) || "Tool execution error";
      tool.errorText = errorText;
      tool.output = { error: errorText };
      tool.hasOutput = true;
      tool.terminalState = "output-error";
      continue;
    }

    if (type === "tool-output-denied") {
      const id = stringValue(event.toolCallId);
      if (id.length === 0) continue;
      const tool = ensureTool(id);
      tool.errorText = "Tool call denied";
      tool.output = { denied: true };
      tool.hasOutput = true;
      continue;
    }

    if (type === "error") {
      streamError = stringValue(event.errorText) || "Assistant stream error";
      continue;
    }

    if (type === "abort") {
      const reason = stringValue(event.reason);
      streamError = "Assistant stream aborted" + (reason ? ": " + reason : "");
      continue;
    }

    if (type === "finish") {
      finishReason = stringValue(event.finishReason) || null;
    }
  }

  if (finishReason === "error" && !streamError) streamError = "Assistant stream finished with error";
  if (!parseError && events.length === 0) {
    streamError = body.trim().length === 0 ? "empty assistant response" : "assistant response contained no SSE events";
  }
  if (parseError && !streamError) streamError = parseError;

  const textValues: string[] = [];
  const assistantParts: Record<string, unknown>[] = [];
  const toolCalls: TraceTurnToolCall[] = [];

  for (const part of ordered) {
    if (part.kind === "text") {
      if (part.text.length > 0) {
        textValues.push(part.text);
        assistantParts.push({ type: "text", text: part.text });
      }
      continue;
    }

    const tool = part.tool;
    toolCalls.push({
      id: tool.id,
      name: tool.name,
      input: tool.hasInput ? (tool.input === undefined ? null : tool.input) : null,
      output: tool.hasOutput ? (tool.output === undefined ? null : tool.output) : null,
    });

    if (tool.terminalState === "output-available") {
      assistantParts.push({
        type: "tool-" + tool.name,
        toolCallId: tool.id,
        state: "output-available",
        input: tool.hasInput ? (tool.input === undefined ? null : tool.input) : null,
        output: tool.output === undefined ? null : tool.output,
      });
    } else if (tool.terminalState === "output-error") {
      assistantParts.push({
        type: "tool-" + tool.name,
        toolCallId: tool.id,
        state: "output-error",
        input: tool.hasInput ? (tool.input === undefined ? null : tool.input) : null,
        errorText: tool.errorText ?? "Tool execution error",
      });
    }
  }

  const assistantText = textValues.join("\n");
  let assistantMessage: UIMessage | null = null;
  let messageValidationError: string | null = null;
  let usedTextOnlyFallback = false;
  const resolvedMessageId = messageId ?? crypto.randomUUID();

  if (assistantParts.length > 0) {
    const validation = await safeValidateUIMessages({
      messages: [{ id: resolvedMessageId, role: "assistant", parts: assistantParts }],
    });

    if (validation.success) {
      assistantMessage = validation.data[0] ?? null;
    } else {
      const fallbackParts = assistantText.length > 0 ? [{ type: "text", text: assistantText }] : [];
      const fallback = await safeValidateUIMessages({
        messages: [{ id: resolvedMessageId, role: "assistant", parts: fallbackParts }],
      });

      if (fallback.success) {
        assistantMessage = fallback.data[0] ?? null;
        usedTextOnlyFallback = true;
        messageValidationError = validation.error.message;
      } else {
        messageValidationError = validation.error.message + "; fallback: " + fallback.error.message;
      }
    }
  } else if (assistantText.length > 0) {
    const fallback = await safeValidateUIMessages({
      messages: [{ id: resolvedMessageId, role: "assistant", parts: [{ type: "text", text: assistantText }] }],
    });

    if (fallback.success) {
      assistantMessage = fallback.data[0] ?? null;
      usedTextOnlyFallback = true;
    } else {
      messageValidationError = fallback.error.message;
    }
  }

  return {
    assistantText,
    toolCalls,
    assistantMessage,
    messageValidationError,
    usedTextOnlyFallback,
    streamError,
  };
}
