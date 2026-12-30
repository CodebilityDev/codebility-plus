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

function matchesIlike(value: unknown, pattern: string) {
  if (typeof value !== "string") return false;
  const text = value;

  function matches(textIndex: number, patternIndex: number): boolean {
    if (patternIndex === pattern.length) return textIndex === text.length;
    const character = pattern.charAt(patternIndex);

    if (character === "\\") {
      const literal = pattern.charAt(patternIndex + 1);
      return (
        textIndex < text.length &&
        text.charAt(textIndex).toLowerCase() === literal.toLowerCase() &&
        matches(textIndex + 1, patternIndex + 2)
      );
    }

    if (character === "%") {
      for (let next = textIndex; next <= text.length; next += 1) {
        if (matches(next, patternIndex + 1)) return true;
      }
      return false;
    }

    if (character === "_") {
      return textIndex < text.length && matches(textIndex + 1, patternIndex + 1);
    }

    return (
      textIndex < text.length &&
      text.charAt(textIndex).toLowerCase() === character.toLowerCase() &&
      matches(textIndex + 1, patternIndex + 1)
    );
  }

  return matches(0, 0);
}

function createSupabase(rows: TableRows) {
  const selected: { table: string; columns: string }[] = [];

  function from(table: string) {
    const filters: ((row: Record<string, unknown>) => boolean)[] = [];
    const orders: { key: string; ascending: boolean }[] = [];
    let limit: number | null = null;
    let range: { from: number; to: number } | null = null;

    const builder = {
      select(nextColumns: string) {
        selected.push({ table, columns: nextColumns });
        return builder;
      },
      eq(key: string, value: unknown) {
        filters.push((row) => row[key] === value);
        return builder;
      },
      in(key: string, values: unknown[]) {
        filters.push((row) => values.includes(row[key]));
        return builder;
      },
      ilike(key: string, pattern: string) {
        filters.push((row) => matchesIlike(row[key], pattern));
        return builder;
      },
      is(key: string, value: unknown) {
        filters.push((row) => (row[key] ?? null) === value);
        return builder;
      },
      order(key: string, options?: { ascending?: boolean }) {
        orders.push({ key, ascending: options?.ascending ?? true });
        return builder;
      },
      limit(value: number) {
        limit = value;
        return builder;
      },
      range(from: number, to: number) {
        range = { from, to };
        return builder;
      },
      or() {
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
      let result = (rows[table] ?? []).filter((row) =>
        filters.every((filter) => filter(row)),
      );

      if (orders.length > 0) {
        result = [...result].sort((first, second) => {
          for (const order of orders) {
            const rawFirst = first[order.key];
            const rawSecond = second[order.key];
            if (rawFirst === rawSecond) continue;
            if (rawFirst === null || rawFirst === undefined) {
              return order.ascending ? -1 : 1;
            }
            if (rawSecond === null || rawSecond === undefined) {
              return order.ascending ? 1 : -1;
            }
            const firstValue = rawFirst as string | number;
            const secondValue = rawSecond as string | number;
            const comparison =
              typeof firstValue === "number" && typeof secondValue === "number"
                ? firstValue - secondValue
                : String(firstValue).localeCompare(String(secondValue));
            if (comparison !== 0) return order.ascending ? comparison : -comparison;
          }
          return 0;
        });
      }

      if (range) {
        result = result.slice(range.from, range.to + 1);
      }

      if (limit !== null) {
        result = result.slice(0, limit);
      }

      return result;
    }

    return builder;
  }

  return { client: { from }, selected };
}

function makeTask(overrides: Record<string, unknown> = {}) {
  return {
    id: "task-1",
    title: "Task",
    description: null,
    kanban_column_id: "column-1",
    position: 1000,
    priority: "high",
    codev_id: null,
    due_date: null,
    updated_at: null,
    version: 1,
    difficulty: "medium",
    points: 10,
    type: "FEATURE",
    skill_category_id: null,
    deadline: null,
    sidekick_ids: [],
    pr_link: null,
    task_variant: "regular",
    labels: [],
    card_color: "default",
    is_archive: false,
    task_ticket_codes: [],
    codev: null,
    task_checklist_items: [],
    ...overrides,
  };
}

function fixtureRows(tasks?: Record<string, unknown>[]): TableRows {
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
    tasks: tasks ?? [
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

function matchingTasks(count: number, priority: "high" | "low") {
  return Array.from({ length: count }, (_, index) =>
    makeTask({
      id: priority === "high" ? "match-" + String(index + 1) : "other-" + String(index + 1),
      position: (index + 1) * 1000,
      priority,
      points: priority === "high" ? 10 : 50,
    }),
  );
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

  it("applies escaped search and unassigned assignee filters together", async () => {
    const { client } = createSupabase(
      fixtureRows([
        makeTask({ id: "task-match", title: "Ship 100%_done", position: 1000 }),
        makeTask({
          id: "task-wildcard",
          title: "Ship 100%Xdone",
          position: 2000,
        }),
        makeTask({
          id: "task-assigned",
          title: "Ship 100%_done",
          codev_id: "user-1",
          position: 3000,
        }),
        makeTask({
          id: "task-other",
          title: "Unrelated task",
          position: 4000,
        }),
      ]),
    );

    const snapshot = await loadBoardSnapshot(client as never, "sprint-1", {
      search: "  100%_done  ",
      assigneeId: "unassigned",
      priority: null,
      difficulty: null,
      type: null,
      skillCategoryId: null,
    });

    expect(snapshot?.tasks.map((task) => task.id)).toEqual(["task-match"]);
    expect(snapshot?.taskTotalsByColumn?.["column-1"]).toEqual({
      cards: 1,
      points: 10,
    });
  });

  it("applies assignee, priority, difficulty, type, and skill category filters with AND", async () => {
    const matching = {
      codev_id: "user-1",
      priority: "high",
      difficulty: "hard",
      type: "BUG",
      skill_category_id: "skill-1",
    };
    const { client } = createSupabase(
      fixtureRows([
        makeTask({ id: "task-match", position: 1000, ...matching }),
        makeTask({
          id: "task-assignee",
          position: 2000,
          ...matching,
          codev_id: "user-2",
        }),
        makeTask({
          id: "task-priority",
          position: 3000,
          ...matching,
          priority: "low",
        }),
        makeTask({
          id: "task-difficulty",
          position: 4000,
          ...matching,
          difficulty: "easy",
        }),
        makeTask({
          id: "task-type",
          position: 5000,
          ...matching,
          type: "FEATURE",
        }),
        makeTask({
          id: "task-skill",
          position: 6000,
          ...matching,
          skill_category_id: "skill-2",
        }),
      ]),
    );

    const page = await loadKanbanColumnPage(client as never, "column-1", null, {
      search: "",
      assigneeId: "user-1",
      priority: "high",
      difficulty: "hard",
      type: "BUG",
      skillCategoryId: "skill-1",
    });

    expect(page.tasks.map((task) => task.id)).toEqual(["task-match"]);
    expect(page.totals).toEqual({ cards: 1, points: 10 });
  });

  it("uses filtered totals for the board and keeps the cursor closed when all matches fit", async () => {
    const { client } = createSupabase(
      fixtureRows([...matchingTasks(15, "high"), ...matchingTasks(5, "low")]),
    );

    const snapshot = await loadBoardSnapshot(client as never, "sprint-1", {
      search: "",
      assigneeId: null,
      priority: "high",
      difficulty: null,
      type: null,
      skillCategoryId: null,
    });

    expect(snapshot?.tasks).toHaveLength(15);
    expect(snapshot?.taskTotalsByColumn?.["column-1"]).toEqual({
      cards: 15,
      points: 150,
    });
    expect(snapshot?.nextTaskCursorByColumn?.["column-1"]).toBeNull();
  });

  it("counts all matching board tasks and opens the cursor past the first page", async () => {
    const { client } = createSupabase(
      fixtureRows([...matchingTasks(16, "high"), ...matchingTasks(4, "low")]),
    );

    const snapshot = await loadBoardSnapshot(client as never, "sprint-1", {
      search: "",
      assigneeId: null,
      priority: "high",
      difficulty: null,
      type: null,
      skillCategoryId: null,
    });

    expect(snapshot?.tasks).toHaveLength(15);
    expect(snapshot?.taskTotalsByColumn?.["column-1"]).toEqual({
      cards: 16,
      points: 160,
    });
    expect(snapshot?.nextTaskCursorByColumn?.["column-1"]).toEqual({
      position: 15000,
      id: "match-15",
    });
  });

  it("uses filtered totals for column pages and suppresses the cursor when all matches fit", async () => {
    const { client } = createSupabase(
      fixtureRows([...matchingTasks(15, "high"), ...matchingTasks(5, "low")]),
    );

    const page = await loadKanbanColumnPage(client as never, "column-1", null, {
      search: "",
      assigneeId: null,
      priority: "high",
      difficulty: null,
      type: null,
      skillCategoryId: null,
    });

    expect(page.tasks).toHaveLength(15);
    expect(page.totals).toEqual({ cards: 15, points: 150 });
    expect(page.nextCursor).toBeNull();
  });

  it("counts all matching column tasks and opens the page cursor past the first page", async () => {
    const { client } = createSupabase(
      fixtureRows([...matchingTasks(16, "high"), ...matchingTasks(4, "low")]),
    );

    const page = await loadKanbanColumnPage(client as never, "column-1", null, {
      search: "",
      assigneeId: null,
      priority: "high",
      difficulty: null,
      type: null,
      skillCategoryId: null,
    });

    expect(page.tasks).toHaveLength(15);
    expect(page.totals).toEqual({ cards: 16, points: 160 });
    expect(page.nextCursor).toEqual({ position: 15000, id: "match-15" });
  });
});
