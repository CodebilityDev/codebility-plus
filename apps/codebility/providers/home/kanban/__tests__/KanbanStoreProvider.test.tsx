import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { KanbanBoardSnapshot, KanbanTask } from "@/types/home/kanban/kanban";

const {
  getFilteredKanbanBoardMock,
  getKanbanSnapshotMock,
  getKanbanColumnPageMock,
  useKanbanPersistenceMock,
  moveTaskMock,
} = vi.hoisted(() => ({
  getFilteredKanbanBoardMock: vi.fn(),
  getKanbanSnapshotMock: vi.fn(),
  getKanbanColumnPageMock: vi.fn(),
  useKanbanPersistenceMock: vi.fn(),
  moveTaskMock: vi.fn(),
}));

vi.mock("@/actions/home/kanban/filters", () => ({
  getFilteredKanbanBoard: getFilteredKanbanBoardMock,
}));

vi.mock("@/actions/home/kanban/board", () => ({
  getKanbanSnapshot: getKanbanSnapshotMock,
  getKanbanColumnPage: getKanbanColumnPageMock,
}));

vi.mock("@/actions/home/kanban/tasks", () => ({
  createTask: vi.fn(),
  deleteTask: vi.fn(),
  moveTask: moveTaskMock,
  updateTask: vi.fn(),
}));

vi.mock("@/actions/home/kanban/columns", () => ({
  createColumn: vi.fn(),
  deleteColumn: vi.fn(),
  updateColumn: vi.fn(),
}));

vi.mock("@/hooks/home/kanban/use-kanban-persistence", () => ({
  useKanbanPersistence: (options: unknown) => {
    useKanbanPersistenceMock(options);
    return { hydrated: true, cachedRecord: null };
  },
}));

import {
  KanbanStoreProvider,
  useKanbanStore,
  useKanbanStoreApi,
} from "@/providers/home/kanban/KanbanStoreProvider";
import { useKanbanMobileUiStore } from "@/hooks/global/use-kanban-mobile-ui";

function makeTask(overrides: Partial<KanbanTask> & { id: string }): KanbanTask {
  return {
    title: "Task",
    description: null,
    columnId: "todo",
    position: 1000,
    priority: "medium",
    codevId: null,
    dueDate: null,
    updatedAt: null,
    version: 1,
    difficulty: "medium",
    points: 20,
    type: "FEATURE",
    skillCategoryId: null,
    deadline: null,
    sidekickIds: [],
    prLink: null,
    taskVariant: "regular",
    labels: [],
    ticketCode: null,
    assignee: null,
    ...overrides,
  };
}

const taskOne = makeTask({ id: "task-1", title: "Fluid Image", priority: "high" });
const taskTwo = makeTask({ id: "task-2", title: "Careers Page", priority: "low", columnId: "doing", position: 2000 });
const taskThree = makeTask({ id: "task-3", title: "Home Layout", priority: "high", position: 3000 });

function snapshot(overrides: Partial<KanbanBoardSnapshot> = {}): KanbanBoardSnapshot {
  return {
    boardId: "board-1",
    boardName: "Board",
    projectId: "project-1",
    projectName: "Project",
    sprintId: "sprint-1",
    sprintName: "Sprint",
    columns: [
      { id: "todo", name: "Todo", position: 1000, updatedAt: null, color: "default" },
      { id: "doing", name: "In Progress", position: 2000, updatedAt: null, color: "default" },
    ],
    tasks: [taskOne, taskTwo, taskThree],
    taskTotalsByColumn: { todo: { cards: 2, points: 30 }, doing: { cards: 1, points: 10 } },
    nextTaskCursorByColumn: { todo: null, doing: null },
    ...overrides,
  };
}

const initialSnapshot = snapshot();
const filteredSnapshot = snapshot({
  tasks: [taskOne],
  taskTotalsByColumn: { todo: { cards: 1, points: 20 }, doing: { cards: 0, points: 0 } },
});

function Harness() {
  const filters = useKanbanStore((state) => state.filters);
  const filtering = useKanbanStore((state) => state.filtering);
  const totals = useKanbanStore((state) => state.taskTotalsByColumn);
  const taskIds = useKanbanStore((state) => state.taskIdsByColumn);
  const api = useKanbanStoreApi();

  return (
    <div>
      <span data-testid="filters">{JSON.stringify(filters)}</span>
      <span data-testid="filtering">{String(filtering)}</span>
      <span data-testid="totals">{JSON.stringify(totals)}</span>
      <span data-testid="task-ids">{JSON.stringify(taskIds)}</span>
      <button type="button" onClick={() => api.setFilter("priority", "high")}>
        high
      </button>
      <button type="button" onClick={() => api.setFilter("priority", "low")}>
        low
      </button>
      <button type="button" onClick={() => api.clearFilters()}>
        clear filters
      </button>
      <button type="button" onClick={() => void api.loadMoreTasks("todo")}>
        load more
      </button>
      <button
        type="button"
        onClick={() =>
          void api.moveTask({
            taskId: "task-1",
            toColumnId: "doing",
            targetIndex: 0,
            beforeTaskId: null,
            afterTaskId: null,
          })
        }
      >
        move task
      </button>
      <button
        type="button"
        onClick={() =>
          api.applyRemoteEvent({
            kind: "move",
            move: {
              taskId: "task-1",
              toColumnId: "doing",
              beforeTaskId: null,
              afterTaskId: null,
            },
          })
        }
      >
        remote move
      </button>
    </div>
  );
}

function renderProvider() {
  return render(
    <KanbanStoreProvider snapshot={initialSnapshot} userId="user-1">
      <Harness />
    </KanbanStoreProvider>,
  );
}

function latestWriteEnabled() {
  const calls = useKanbanPersistenceMock.mock.calls;
  const last = calls[calls.length - 1]?.[0] as { writeEnabled?: boolean } | undefined;
  return last?.writeEnabled;
}

describe("KanbanStoreProvider server filters", () => {
  beforeEach(() => {
    getFilteredKanbanBoardMock.mockReset();
    getKanbanSnapshotMock.mockReset();
    getKanbanColumnPageMock.mockReset();
    useKanbanPersistenceMock.mockReset();
    moveTaskMock.mockReset();
    moveTaskMock.mockResolvedValue({ ok: true });
    getFilteredKanbanBoardMock.mockResolvedValue(filteredSnapshot);
    getKanbanSnapshotMock.mockResolvedValue(initialSnapshot);
    useKanbanMobileUiStore.setState({ searchQuery: "" });
  });

  it("debounces filter changes and applies the server response", async () => {
    renderProvider();

    fireEvent.click(screen.getByRole("button", { name: "high" }));
    await waitFor(() => {
      expect(screen.getByTestId("filters")).toHaveTextContent('"priority":"high"');
      expect(screen.getByTestId("filtering")).toHaveTextContent("true");
    });

    fireEvent.click(screen.getByRole("button", { name: "low" }));
    await new Promise((resolve) => setTimeout(resolve, 150));
    expect(getFilteredKanbanBoardMock).not.toHaveBeenCalled();

    getFilteredKanbanBoardMock.mockResolvedValueOnce({
      ...filteredSnapshot,
      tasks: [taskOne],
    });

    await waitFor(() => {
      expect(getFilteredKanbanBoardMock).toHaveBeenCalledTimes(1);
    });
    expect(getFilteredKanbanBoardMock).toHaveBeenCalledWith({
      sprintId: "sprint-1",
      filters: {
        search: "",
        assigneeId: null,
        priority: "low",
        difficulty: null,
        type: null,
        skillCategoryId: null,
      },
    });

    await waitFor(() => {
      expect(screen.getByTestId("filtering")).toHaveTextContent("false");
      expect(screen.getByTestId("totals")).toHaveTextContent(
        '"todo":{"cards":1,"points":20}',
      );
    });
    expect(screen.getByTestId("task-ids")).toHaveTextContent(
      '"todo":["task-1"]',
    );
    expect(latestWriteEnabled()).toBe(false);
  });

  it("sends the search query to the server after the debounce", async () => {
    renderProvider();

    useKanbanMobileUiStore.getState().setSearchQuery("fluid");

    await waitFor(() => {
      expect(getFilteredKanbanBoardMock).toHaveBeenCalledWith({
        sprintId: "sprint-1",
        filters: {
          search: "fluid",
          assigneeId: null,
          priority: null,
          difficulty: null,
          type: null,
          skillCategoryId: null,
        },
      });
    });
  });

  it("refetches the unfiltered board when filters are cleared", async () => {
    renderProvider();
    fireEvent.click(screen.getByRole("button", { name: "high" }));
    await waitFor(() => {
      expect(getFilteredKanbanBoardMock).toHaveBeenCalledTimes(1);
    });
    await waitFor(() => {
      expect(screen.getByTestId("filtering")).toHaveTextContent("false");
    });

    fireEvent.click(screen.getByRole("button", { name: "clear filters" }));

    await waitFor(() => {
      expect(getKanbanSnapshotMock).toHaveBeenCalledWith("sprint-1");
    });
    await waitFor(() => {
      expect(screen.getByTestId("filters")).toHaveTextContent(
        '"priority":null',
      );
      expect(screen.getByTestId("totals")).toHaveTextContent(
        '"todo":{"cards":2,"points":30}',
      );
    });
    expect(latestWriteEnabled()).toBe(true);
  });

  it("passes applied filters when loading the next column page", async () => {
    getFilteredKanbanBoardMock.mockResolvedValueOnce(
      snapshot({
        tasks: [taskOne],
        taskTotalsByColumn: { todo: { cards: 2, points: 30 }, doing: { cards: 0, points: 0 } },
        nextTaskCursorByColumn: {
          todo: { position: 1000, id: "task-1" },
          doing: null,
        },
      }),
    );
    getKanbanColumnPageMock.mockResolvedValueOnce({
      tasks: [taskThree],
      nextCursor: null,
      totals: { cards: 2, points: 30 },
    });

    renderProvider();
    fireEvent.click(screen.getByRole("button", { name: "high" }));
    await waitFor(() => {
      expect(screen.getByTestId("filtering")).toHaveTextContent("false");
    });

    fireEvent.click(screen.getByRole("button", { name: "load more" }));

    await waitFor(() => {
      expect(getKanbanColumnPageMock).toHaveBeenCalledWith({
        sprintId: "sprint-1",
        columnId: "todo",
        cursor: { position: 1000, id: "task-1" },
        filters: {
          search: "",
          assigneeId: null,
          priority: "high",
          difficulty: null,
          type: null,
          skillCategoryId: null,
        },
      });
    });
    await waitFor(() => {
      expect(screen.getByTestId("task-ids")).toHaveTextContent(
        '"todo":["task-1","task-3"]',
      );
    });
  });

  it("refetches the filtered board after a mutation completes", async () => {
    renderProvider();
    fireEvent.click(screen.getByRole("button", { name: "high" }));
    await waitFor(() => {
      expect(getFilteredKanbanBoardMock).toHaveBeenCalledTimes(1);
      expect(screen.getByTestId("filtering")).toHaveTextContent("false");
    });

    fireEvent.click(screen.getByRole("button", { name: "move task" }));

    await waitFor(() => {
      expect(getFilteredKanbanBoardMock).toHaveBeenCalledTimes(2);
    });
    expect(getFilteredKanbanBoardMock).toHaveBeenLastCalledWith({
      sprintId: "sprint-1",
      filters: {
        search: "",
        assigneeId: null,
        priority: "high",
        difficulty: null,
        type: null,
        skillCategoryId: null,
      },
    });
  });

  it("refreshes the filtered board for remote events instead of applying them locally", async () => {
    renderProvider();
    fireEvent.click(screen.getByRole("button", { name: "high" }));
    await waitFor(() => {
      expect(getFilteredKanbanBoardMock).toHaveBeenCalledTimes(1);
      expect(screen.getByTestId("filtering")).toHaveTextContent("false");
    });

    fireEvent.click(screen.getByRole("button", { name: "remote move" }));

    await waitFor(() => {
      expect(getFilteredKanbanBoardMock).toHaveBeenCalledTimes(2);
    });
    expect(getFilteredKanbanBoardMock).toHaveBeenLastCalledWith({
      sprintId: "sprint-1",
      filters: {
        search: "",
        assigneeId: null,
        priority: "high",
        difficulty: null,
        type: null,
        skillCategoryId: null,
      },
    });
  });
});
