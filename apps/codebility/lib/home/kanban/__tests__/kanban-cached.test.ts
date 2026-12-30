import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/cache", () => ({
  cacheLife: vi.fn(),
  cacheTag: vi.fn(),
}));

vi.mock("@/lib/global/kanban-task-totals", () => ({
  loadTaskTotalsByColumn: vi.fn((_client: unknown, columnIds: string[]) =>
    Promise.resolve(
      new Map(columnIds.map((id) => [id, { cards: 1, points: 10 }])),
    ),
  ),
}));

import {
  loadBoardSnapshot,
  loadKanbanColumnPage,
} from "@/lib/home/kanban/kanban-cached";

type TableRows = Record<string, Record<string, unknown>[]>;

function createSupabase(rows: TableRows) {
  const selected: { table: string; columns: string }[] = [];

  function from(table: string) {
    const filters: { key: string; values: unknown[] }[] = [];
    let columns = "";

    const builder = {
      select(nextColumns: string) {
        columns = nextColumns;
        selected.push({ table, columns });
        return builder;
      },
      eq(key: string, value: unknown) {
        filters.push({ key, values: [value] });
        return builder;
      },
      in(key: string, values: unknown[]) {
        filters.push({ key, values });
        return builder;
      },
      order() {
        return builder;
      },
      limit() {
        return builder;
      },
      maybeSingle() {
        return Promise.resolve({ data: matchingRows()[0] ?? null, error: null });
      },
      then(
        resolve: (value: { data: Record<string, unknown>[]; error: null }) => unknown,
      ) {
        return Promise.resolve({ data: matchingRows(), error: null }).then(resolve);
      },
    };

    function matchingRows() {
      return (rows[table] ?? []).filter((row) =>
        filters.every((filter) => filter.values.includes(row[filter.key])),
      );
    }

    return builder;
  }

  return { client: { from }, selected };
}

function fixtureRows(): TableRows {
  const project = {
    id: "project-1",
    name: "Codebility Portal",
    status: null,
    project_code: "CBP",
    start_date: null,
    end_date: null,
    kanban_display: true,
  };
  const column = {
    id: "column-1",
    name: "Todo",
    position: 1000,
    board_id: "board-1",
    updated_at: null,
    color: "default",
  };

  return {
    kanban_sprints: [
      {
        id: "sprint-1",
        name: "Main Sprint",
        start_at: "2026-01-01",
        end_at: "2026-01-14",
        board_id: "board-1",
        project_id: "project-1",
        kanban_boards: {
          id: "board-1",
          name: "Board",
          project_id: "project-1",
          kanban_columns: [column],
          projects: project,
        },
      },
    ],
    kanban_boards: [{ id: "board-1", name: "Board", project_id: "project-1" }],
    kanban_columns: [column],
    projects: [project],
    tasks: [
      {
        id: "task-1",
        title: "Huge task",
        description: "<p>" + "x".repeat(5000) + "</p>",
        kanban_column_id: "column-1",
        position: 1000,
        priority: "high",
        codev_id: "user-1",
        due_date: null,
        updated_at: null,
        version: 1,
        difficulty: "medium",
        points: 20,
        type: "FEATURE",
        skill_category_id: null,
        deadline: null,
        sidekick_ids: [],
        pr_link: null,
        task_variant: "regular",
        labels: [],
        card_color: "default",
        is_archive: false,
        task_ticket_codes: [{ ticket_code: "CBP-100" }],
        codev: {
          id: "user-1",
          first_name: "Ada",
          last_name: "Lovelace",
          image_url: null,
          display_position: null,
        },
        task_checklist_items: [{ done: true }],
      },
    ],
  };
}

function expectNoDescriptionSelection(
  selected: { table: string; columns: string }[],
) {
  const taskSelections = selected.filter((entry) => entry.table === "tasks");
  expect(taskSelections.length).toBeGreaterThan(0);

  for (const selection of taskSelections) {
    const columns = selection.columns.split(",").map((column) => column.trim());
    expect(columns).not.toContain("description");
  }
}

describe("Kanban board snapshots", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("loads card metadata without task descriptions", async () => {
    const { client, selected } = createSupabase(fixtureRows());
    const snapshot = await loadBoardSnapshot(client as never, "sprint-1");

    expect(snapshot).not.toBeNull();
    expectNoDescriptionSelection(selected);
    expect(snapshot?.tasks).toHaveLength(1);
    expect(snapshot?.tasks[0]).toMatchObject({
      id: "task-1",
      title: "Huge task",
      description: null,
      ticketCode: "CBP-100",
      checklistTotal: 1,
      checklistDone: 1,
    });
    expect(snapshot?.tasks[0]?.assignee?.firstName).toBe("Ada");
  });

  it("does not request descriptions for paginated column pages", async () => {
    const { client, selected } = createSupabase(fixtureRows());
    const page = await loadKanbanColumnPage(client as never, "column-1", null);

    expectNoDescriptionSelection(selected);
    expect(page.tasks[0]).toMatchObject({
      id: "task-1",
      description: null,
      ticketCode: "CBP-100",
    });
  });
});
