import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { KanbanTask } from "@/types/home/kanban/kanban";
import { useKanbanMobileUiStore } from "@/hooks/global/use-kanban-mobile-ui";

const { state, onOpenMock, confirmDeleteColumnMock, loadMoreTasksMock } =
  vi.hoisted(() => {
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

  const tasks = [
    makeTask({ id: "task-1", title: "Fluid Image", priority: "high", ticketCode: "CBP-100" }),
    makeTask({ id: "task-2", title: "Careers Page", priority: "low", columnId: "doing" }),
    makeTask({ id: "task-3", title: "Max Width", priority: "urgent", columnId: "doing" }),
    makeTask({ id: "task-4", title: "Home Layout", priority: "low", columnId: "done" }),
  ];

  return {
    onOpenMock: vi.fn(),
    confirmDeleteColumnMock: vi.fn(),
    loadMoreTasksMock: vi.fn(),
    state: {
      columnOrder: ["todo", "doing", "done"],
      columnsById: {
        todo: { id: "todo", name: "Todo", position: 1000, updatedAt: null, color: "default" },
        doing: { id: "doing", name: "In Progress", position: 2000, updatedAt: null, color: "blue" },
        done: { id: "done", name: "Done", position: 3000, updatedAt: null, color: "default" },
      },
      taskIdsByColumn: { todo: ["task-1"], doing: ["task-2", "task-3"], done: ["task-4"] },
      tasksById: Object.fromEntries(tasks.map((task) => [task.id, task])),
      taskTotalsByColumn: {
        todo: { cards: 5, points: 100 },
        doing: { cards: 2, points: 40 },
        done: { cards: 1, points: 20 },
      },
      boardId: "board-1",
      projectId: "project-1",
    },
  };
});

vi.mock("@/components/home/kanban/KanbanColumn", () => ({
  default: (props: {
    columnId: string;
    mobile?: boolean;
    taskIdsOverride?: string[];
    emptyLabel?: string;
  }) => (
    <div
      data-testid="kanban-column"
      data-column-id={props.columnId}
      data-mobile={String(Boolean(props.mobile))}
      data-task-ids={JSON.stringify(props.taskIdsOverride ?? null)}
      data-empty-label={props.emptyLabel}
    />
  ),
}));

vi.mock("@/components/home/kanban/KanbanBoardSummary", () => ({
  default: () => <div data-testid="board-summary" />,
}));

vi.mock("@/components/home/kanban/KanbanMobileMembersSheet", () => ({
  default: (props: { open: boolean; projectId: string }) => (
    <div
      data-testid="members-sheet"
      data-open={String(props.open)}
      data-project={props.projectId}
    />
  ),
}));

vi.mock("@/hooks/global/use-modal", () => ({
  useModal: (selector: (value: { onOpen: typeof onOpenMock }) => unknown) =>
    selector({ onOpen: onOpenMock }),
}));

vi.mock("@/hooks/home/kanban/use-column-actions", () => ({
  useColumnActions: () => ({ confirmDeleteColumn: confirmDeleteColumnMock }),
}));

vi.mock("@/providers/home/kanban/KanbanStoreProvider", () => ({
  useKanbanStore: (selector: (value: typeof state) => unknown) => selector(state),
  useKanbanStoreApi: () => ({ loadMoreTasks: loadMoreTasksMock }),
}));

vi.mock("@codevs/ui", () => ({
  cn: (...values: unknown[]) => values.filter(Boolean).join(" "),
}));

vi.mock("@codevs/ui/dropdown-menu", async () => {
  const React = await import("react");
  const RadioContext = React.createContext<{
    onValueChange?: (value: string) => void;
  }>({});

  return {
    DropdownMenu: ({ children }: { children?: React.ReactNode }) => <div>{children}</div>,
    DropdownMenuTrigger: ({ children }: { children?: React.ReactNode }) => <>{children}</>,
    DropdownMenuContent: ({ children }: { children?: React.ReactNode }) => (
      <div>{children}</div>
    ),
    DropdownMenuItem: ({
      children,
      onSelect,
    }: {
      children?: React.ReactNode;
      onSelect?: () => void;
    }) => (
      <button type="button" role="menuitem" onClick={() => onSelect?.()}>
        {children}
      </button>
    ),
    DropdownMenuLabel: ({ children }: { children?: React.ReactNode }) => <div>{children}</div>,
    DropdownMenuSeparator: () => <hr />,
    DropdownMenuRadioGroup: ({
      children,
      onValueChange,
    }: {
      children?: React.ReactNode;
      onValueChange?: (value: string) => void;
    }) => (
      <RadioContext.Provider value={{ onValueChange }}>
        {children}
      </RadioContext.Provider>
    ),
    DropdownMenuRadioItem: ({
      children,
      value,
    }: {
      children?: React.ReactNode;
      value: string;
    }) => {
      const radio = React.useContext(RadioContext);
      return (
        <button
          type="button"
          role="menuitemradio"
          onClick={() => radio.onValueChange?.(value)}
        >
          {children}
        </button>
      );
    },
  };
});

import KanbanMobileBoard from "@/components/home/kanban/KanbanMobileBoard";

describe("KanbanMobileBoard", () => {
  beforeEach(() => {
    onOpenMock.mockReset();
    confirmDeleteColumnMock.mockReset();
    loadMoreTasksMock.mockReset();
    useKanbanMobileUiStore.setState({ searchQuery: "" });
  });

  it("shows whole-column totals, selects one column, and opens the column menu", () => {
    render(<KanbanMobileBoard canManage currentUserId="user-1" />);

    expect(screen.getByText("8 tasks")).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /Todo/ })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("tab", { name: /In Progress/ })).toHaveTextContent("2");
    expect(screen.getByTestId("kanban-column")).toHaveAttribute("data-column-id", "todo");
    expect(screen.getByTestId("kanban-column")).toHaveAttribute("data-mobile", "true");

    fireEvent.click(screen.getByRole("tab", { name: /In Progress/ }));
    expect(screen.getByTestId("kanban-column")).toHaveAttribute("data-column-id", "doing");
    expect(screen.getByRole("tab", { name: /In Progress/ })).toHaveAttribute("aria-selected", "true");

    fireEvent.click(screen.getByRole("menuitem", { name: "Add task" }));
    expect(onOpenMock).toHaveBeenLastCalledWith("taskCreateDrawer", {
      columnId: "doing",
    });

    fireEvent.click(screen.getByRole("menuitem", { name: "Edit column" }));
    expect(onOpenMock).toHaveBeenLastCalledWith("columnCreateDrawer", {
      boardId: "board-1",
      columnId: "doing",
    });

    fireEvent.click(screen.getByRole("menuitem", { name: "Delete column" }));
    expect(confirmDeleteColumnMock).toHaveBeenCalledWith("doing");

    fireEvent.click(screen.getByRole("menuitem", { name: "Add column" }));
    expect(onOpenMock).toHaveBeenLastCalledWith("columnCreateDrawer", {
      boardId: "board-1",
    });
  });

  it("filters loaded tasks with search and priority, and clears both", () => {
    render(<KanbanMobileBoard canManage={false} currentUserId="user-1" />);

    act(() => {
      useKanbanMobileUiStore.setState({ searchQuery: "fluid" });
    });

    expect(screen.getByText("1 task")).toBeInTheDocument();
    expect(screen.getByTestId("kanban-column")).toHaveAttribute(
      "data-task-ids",
      JSON.stringify(["task-1"]),
    );
    expect(loadMoreTasksMock).toHaveBeenCalledWith("todo");
    expect(screen.getByTestId("kanban-column")).toHaveAttribute(
      "data-empty-label",
      "No matching tasks",
    );

    fireEvent.click(screen.getByRole("button", { name: "Clear" }));
    expect(screen.getByText("8 tasks")).toBeInTheDocument();
    expect(screen.getByTestId("kanban-column")).toHaveAttribute(
      "data-task-ids",
      "null",
    );

    fireEvent.click(screen.getByRole("menuitemradio", { name: "Low" }));
    expect(screen.getByText("2 tasks")).toBeInTheDocument();
    expect(screen.getByTestId("kanban-column")).toHaveAttribute(
      "data-task-ids",
      "[]",
    );

    fireEvent.click(screen.getByRole("tab", { name: /In Progress/ }));
    expect(screen.getByTestId("kanban-column")).toHaveAttribute(
      "data-task-ids",
      JSON.stringify(["task-2"]),
    );
  });

  it("toggles the board summary and opens the members sheet without showing a count", () => {
    render(<KanbanMobileBoard canManage={false} currentUserId="user-1" />);

    expect(screen.queryByTestId("board-summary")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Show board summary" }));
    expect(screen.getByTestId("board-summary")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Hide board summary" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );

    expect(screen.getByTestId("members-sheet")).toHaveAttribute("data-open", "false");
    fireEvent.click(screen.getByRole("button", { name: "Project members" }));
    expect(screen.getByTestId("members-sheet")).toHaveAttribute("data-open", "true");
    expect(screen.queryByRole("button", { name: "Board and column options" })).not.toBeInTheDocument();
  });
});
