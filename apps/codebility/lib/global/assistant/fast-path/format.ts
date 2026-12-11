import type { AssistantEnvelope } from "@/lib/global/assistant/tooling/contracts";
import type { FastReadCommand } from "@/lib/global/assistant/fast-path/commands";

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function asText(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function asNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function plural(count: number, singular: string, pluralForm?: string): string {
  return count + " " + (count === 1 ? singular : (pluralForm ?? singular + "s"));
}

function taskLine(value: unknown): string {
  const task = asRecord(value);
  const title = asText(task.title) ?? asText(task.taskId) ?? "Untitled task";
  const details: string[] = [];

  const priority = asText(task.priority);
  if (priority) details.push(priority);

  const dueDate = asText(task.dueDate);
  details.push(dueDate ? "due " + dueDate : "no due date");

  return "- " + title + " (" + details.join(", ") + ")";
}

function formatIdentity(data: unknown): string {
  const record = asRecord(data);
  const displayName =
    asText(record.displayName) ?? asText(record.codevId) ?? "Unknown member";
  const email = asText(record.email);
  const roleName = asText(record.roleName);
  const roleId = asNumber(record.roleId);
  const projectIds = record.projectIds;
  const permissions = asArray(record.permissions)
    .map((value) => asText(value))
    .filter((value): value is string => value !== null);

  const lines = [
    "You are " + displayName + (email ? " <" + email + ">" : "") + ".",
  ];

  if (roleName) {
    lines.push(
      "Role: " + roleName + (roleId !== null ? " (" + roleId + ")" : "") + ".",
    );
  }

  if (projectIds === null) {
    lines.push("Access: full access to every project.");
  } else {
    lines.push("Access: " + plural(asArray(projectIds).length, "project") + ".");
  }

  lines.push(
    "Permissions: " + (permissions.length ? permissions.join(", ") : "none") + ".",
  );
  lines.push(
    "Can manage tasks: " + (record.canManageTasks === true ? "yes" : "no") + ".",
  );

  const timezone = asText(record.timezone);
  if (timezone) lines.push("Timezone: " + timezone + ".");

  return lines.join("\n");
}

function formatProjects(data: unknown): string {
  const projects = asArray(asRecord(data).projects).map(asRecord);

  if (projects.length === 0) return "No projects found.";

  const lines = ["You have access to " + plural(projects.length, "project") + "."];

  for (const project of projects) {
    const name = asText(project.name) ?? asText(project.projectId) ?? "Untitled project";
    const status = asText(project.status);
    const tagline = asText(project.tagline);
    const memberCount = asNumber(project.memberCount);
    const sprintCount = asNumber(project.sprintCount);
    const stats: string[] = [];

    if (memberCount !== null) stats.push(plural(memberCount, "member"));
    if (sprintCount !== null) stats.push(plural(sprintCount, "sprint"));

    let line = "- " + name + (status ? " (" + status + ")" : "");
    if (tagline) line += ": " + tagline;
    if (stats.length) line += " [" + stats.join(", ") + "]";

    lines.push(line);
  }

  return lines.join("\n");
}

function formatMyWork(data: unknown): string {
  const record = asRecord(data);
  const counts = asRecord(record.counts);
  const total = asNumber(counts.total) ?? 0;
  const overdue = asNumber(counts.overdue) ?? 0;
  const dueToday = asNumber(counts.dueToday) ?? 0;
  const dueThisWeek = asNumber(counts.dueThisWeek) ?? 0;
  const topTasks = asArray(record.topTasks);
  const suggestions = asArray(record.suggestions)
    .map((value) => asText(value))
    .filter((value): value is string => value !== null);

  const lines = [
    "You have " +
      plural(total, "open task") +
      ": " +
      overdue +
      " overdue, " +
      dueToday +
      " due today, " +
      dueThisWeek +
      " due this week.",
  ];

  if (topTasks.length) {
    lines.push("Top tasks:");
    for (const task of topTasks) lines.push(taskLine(task));
  }

  if (record.hasMore === true) lines.push("More tasks match than shown.");

  if (suggestions.length) {
    lines.push("Suggestions:");
    for (const suggestion of suggestions) lines.push("- " + suggestion);
  }

  return lines.join("\n");
}

function formatTaskCollection(
  title: string,
  data: unknown,
  envelope: AssistantEnvelope<unknown>,
  emptyText: string,
): string {
  const tasks = asArray(asRecord(data).tasks);
  const totalCount = asNumber(envelope.page?.totalCount);
  const found = totalCount ?? tasks.length;

  if (found === 0) return emptyText;

  const shown = tasks.length < found ? ", showing " + tasks.length : "";
  const lines = [title + " (" + plural(found, "task") + shown + "):"];

  for (const task of tasks) lines.push(taskLine(task));

  return lines.join("\n");
}

function formatActivity(data: unknown): string {
  const activity = asArray(asRecord(data).activity).map(asRecord);

  if (activity.length === 0) return "No recent activity found.";

  const lines = ["Recent activity (" + activity.length + "):"];

  for (const entry of activity) {
    const createdAt = asText(entry.createdAt);
    const type = asText(entry.type) ?? "activity";
    const taskId = asText(entry.taskId);
    const actorId = asText(entry.actorId);

    let line = "- " + (createdAt ? createdAt + " " : "") + type;
    if (taskId) line += " on task " + taskId;
    if (actorId) line += " by " + actorId;

    lines.push(line);
  }

  return lines.join("\n");
}

function formatSearch(
  command: Extract<FastReadCommand, { kind: "search" }>,
  data: unknown,
  envelope: AssistantEnvelope<unknown>,
): string {
  const tasks = asArray(asRecord(data).tasks);
  const totalCount = asNumber(envelope.page?.totalCount);
  const found = totalCount ?? tasks.length;

  if (found === 0) return 'No tasks found matching "' + command.term + '".';

  const shown =
    tasks.length < found ? ", showing " + tasks.length : "";
  const lines = [
    "Found " +
      plural(found, "task") +
      ' matching "' +
      command.term +
      '"' +
      shown +
      ":",
  ];

  for (const task of tasks) lines.push(taskLine(task));

  return lines.join("\n");
}

export function formatFastReadResult(
  command: FastReadCommand,
  envelope: AssistantEnvelope<unknown>,
): string {
  const data = envelope.data;

  switch (command.kind) {
    case "my-tasks":
      return formatMyWork(data);
    case "due-today":
      return formatTaskCollection(
        "Tasks due today",
        data,
        envelope,
        "No tasks are due today.",
      );
    case "overdue":
      return formatTaskCollection(
        "Overdue tasks",
        data,
        envelope,
        "No overdue tasks.",
      );
    case "projects":
      return formatProjects(data);
    case "identity":
      return formatIdentity(data);
    case "activity":
      return formatActivity(data);
    case "search":
      return formatSearch(command, data, envelope);
  }
}
