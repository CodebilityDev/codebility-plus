export type FastReadCommand =
  | { kind: "my-tasks" }
  | { kind: "due-today" }
  | { kind: "overdue" }
  | { kind: "projects" }
  | { kind: "identity" }
  | { kind: "activity" }
  | { kind: "search"; term: string };

export type FastReadToolName =
  | "getMyWork"
  | "listProjects"
  | "whoami"
  | "getActivity"
  | "searchTasks";

export interface FastReadToolCall {
  toolName: FastReadToolName;
  input: Record<string, unknown>;
}

const SEARCH_TERM_PATTERN = /^[a-z0-9][a-z0-9 _.-]{0,79}$/;
const TRAILING_PUNCTUATION = /[.!?]+$/;
const SEARCH_COMMAND = /^(?:search|find) tasks? (.+)$/;

function normalize(text: string): string {
  return text
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase()
    .replace(TRAILING_PUNCTUATION, "")
    .trim();
}

export function parseFastReadCommand(text: string): FastReadCommand | null {
  if (typeof text !== "string") return null;

  const normalized = normalize(text);
  if (!normalized) return null;

  if (normalized === "my tasks") return { kind: "my-tasks" };
  if (normalized === "due today" || normalized === "my tasks due today") {
    return { kind: "due-today" };
  }
  if (
    normalized === "overdue" ||
    normalized === "overdue tasks" ||
    normalized === "my overdue tasks"
  ) {
    return { kind: "overdue" };
  }
  if (normalized === "list projects" || normalized === "my projects") {
    return { kind: "projects" };
  }
  if (normalized === "whoami" || normalized === "my access") {
    return { kind: "identity" };
  }
  if (normalized === "recent activity") return { kind: "activity" };

  const search = SEARCH_COMMAND.exec(normalized);
  if (!search) return null;

  const term = (search[1] ?? "").trim();
  if (!SEARCH_TERM_PATTERN.test(term)) return null;

  return { kind: "search", term };
}

function isoDateOffset(days: number): string {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function taskFilterInput(input: Record<string, unknown>): Record<string, unknown> {
  return {
    assigneeIds: ["me"],
    limit: 10,
    orderBy: "dueDate",
    ...input,
  };
}

export function toFastReadToolCall(command: FastReadCommand): FastReadToolCall {
  switch (command.kind) {
    case "my-tasks":
      return { toolName: "getMyWork", input: {} };
    case "due-today": {
      const today = isoDateOffset(0);
      return {
        toolName: "searchTasks",
        input: taskFilterInput({ dueAfter: today, dueBefore: today }),
      };
    }
    case "overdue":
      return {
        toolName: "searchTasks",
        input: taskFilterInput({ dueBefore: isoDateOffset(-1) }),
      };
    case "projects":
      return { toolName: "listProjects", input: {} };
    case "identity":
      return { toolName: "whoami", input: {} };
    case "activity":
      return { toolName: "getActivity", input: {} };
    case "search":
      return { toolName: "searchTasks", input: { text: command.term } };
  }
}
