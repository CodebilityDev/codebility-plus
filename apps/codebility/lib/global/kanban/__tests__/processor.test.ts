import { describe, expect, it } from "vitest";

import { buildCreateTaskInsert } from "@/lib/global/kanban/processor";

const taskId = "11111111-1111-4111-8111-111111111111";
const columnId = "22222222-2222-4222-8222-222222222222";

function parseColumns(text: string): string[] {
  const match = /^insert into tasks \(([^)]+)\) values/.exec(text);
  const columns = match?.[1];
  if (!columns) throw new Error("Unexpected insert SQL: " + text);
  return columns.split(", ");
}

describe("buildCreateTaskInsert", () => {
  it("inserts title once when optional fields are present", () => {
    const insert = buildCreateTaskInsert(
      {
        taskId,
        columnId,
        title: "Queue test",
        description: "Temporary task",
        priority: "high",
        points: 0,
      },
      1000,
    );
    const columns = parseColumns(insert.text);

    expect(columns).toEqual([
      "id",
      "kanban_column_id",
      "title",
      "position",
      "description",
      "priority",
      "points",
    ]);
    expect(new Set(columns).size).toBe(columns.length);
    expect(insert.values).toEqual([
      taskId,
      columnId,
      "Queue test",
      1000,
      "Temporary task",
      "high",
      0,
    ]);
    expect(insert.text).toContain("values ($1, $2, $3, $4, $5, $6, $7)");
  });

  it("inserts only the base columns when no optional fields are sent", () => {
    const insert = buildCreateTaskInsert(
      { taskId, columnId, title: "Minimal task" },
      1000,
    );

    expect(parseColumns(insert.text)).toEqual([
      "id",
      "kanban_column_id",
      "title",
      "position",
    ]);
    expect(insert.values).toEqual([
      taskId,
      columnId,
      "Minimal task",
      1000,
    ]);
  });

  it("includes optional task fields when provided", () => {
    const insert = buildCreateTaskInsert(
      {
        taskId,
        columnId,
        title: "Full task",
        deadline: "2026-12-31",
        sidekickIds: [taskId],
      },
      2000,
    );
    const columns = parseColumns(insert.text);

    expect(columns).toContain("deadline");
    expect(columns).toContain("sidekick_ids");
    expect(new Set(columns).size).toBe(columns.length);
    expect(insert.values).toContain("2026-12-31");
    expect(insert.values).toContainEqual([taskId]);
  });
});