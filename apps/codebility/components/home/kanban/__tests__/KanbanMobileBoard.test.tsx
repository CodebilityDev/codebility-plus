import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import type { KanbanTask } from "@/types/home/kanban/kanban";
import { useKanbanMobileUiStore } from "@/hooks/global/use-kanban-mobile-ui";

const { state, onOpenMock, confirmDeleteColumnMock, clearFiltersMock, defaults } =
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

  const defaultColumnOrder: string[] = ["todo", "doing", "done"];
  const defaultColumnsById: Record<
    string,
    {
      id: string;
      name: string;
      position: number;
      updatedAt: string | null;
      color: string;
    }
  > = {
    todo: { id: "todo", name: "Todo", position: 1000, updatedAt: null, color: "default" },
    doing: { id: "doing", name: "In Progress", position: 2000, updatedAt: null, color: "blue" },
    done: { id: "done", name: "Done", position: 3000, updatedAt: null, color: "default" },
  };
  const defaultTaskIdsByColumn: Record<string, string[]> = {
    todo: ["task-1"],
    doing: ["task-2", "task-3"],
    done: ["task-4"],
  };
  const defaultTaskTotalsByColumn: Record<
    string,
    { cards: number; points: number }
  > = {
    todo: { cards: 5, points: 100 },
    doing: { cards: 2, points: 40 },
    done: { cards: 1, points: 20 },
  };

  return {
    onOpenMock: vi.fn(),
    confirmDeleteColumnMock: vi.fn(),
    clearFiltersMock: vi.fn(),
    defaults: {
      columnOrder: defaultColumnOrder,
      columnsById: defaultColumnsById,
      taskIdsByColumn: defaultTaskIdsByColumn,
      taskTotalsByColumn: defaultTaskTotalsByColumn,
    },
    state: {
      columnOrder: defaultColumnOrder,
      columnsById: defaultColumnsById,
      taskIdsByColumn: defaultTaskIdsByColumn,
      tasksById: Object.fromEntries(tasks.map((task) => [task.id, task])),
      taskTotalsByColumn: defaultTaskTotalsByColumn,
      boardId: "board-1",
      projectId: "project-1",
      filters: {
        search: "",
        assigneeId: null as string | null,
        priority: null as string | null,
        difficulty: null as string | null,
        type: null as string | null,
        skillCategoryId: null as string | null,
      },
      filtering: false,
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
    >
      <button
        type="button"
        onClick={() => {
          onOpenMock("taskCreateDrawer", { taskId: "task-1" });
        }}
      >
        Open task
      </button>
    </div>
  ),
}));

vi.mock("@/components/home/kanban/KanbanBoardSummary", () => ({
  default: (props: { compact?: boolean }) => (
    <div
      data-testid="board-summary"
      data-compact={String(Boolean(props.compact))}
    />
  ),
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
  useKanbanStoreApi: () => ({ clearFilters: clearFiltersMock }),
}));

vi.mock("@codevs/ui", () => ({
  cn: (...values: unknown[]) => values.filter(Boolean).join(" "),
}));

vi.mock("@codevs/ui/dropdown-menu", async () => {
  const React = await import("react");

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
  };
});

import KanbanMobileBoard from "@/components/home/kanban/KanbanMobileBoard";

const scrollIntoViewTargets: HTMLElement[] = [];
const scrollIntoViewMock = vi.fn(function recordScrollTarget(
  this: HTMLElement,
) {
  scrollIntoViewTargets.push(this);
});
const originalScrollIntoViewDescriptor = Object.getOwnPropertyDescriptor(
  HTMLElement.prototype,
  "scrollIntoView",
);

beforeAll(() => {
  HTMLElement.prototype.scrollIntoView = scrollIntoViewMock;
});

afterAll(() => {
  if (originalScrollIntoViewDescriptor) {
    Object.defineProperty(
      HTMLElement.prototype,
      "scrollIntoView",
      originalScrollIntoViewDescriptor,
    );
  } else {
    delete (HTMLElement.prototype as { scrollIntoView?: unknown }).scrollIntoView;
  }
});

function swipeColumn(deltaX: number, deltaY = 0) {
  const panel = screen.getByRole("tabpanel");
  fireEvent.touchStart(panel, {
    touches: [{ clientX: 200, clientY: 200 }],
  });
  fireEvent.touchEnd(panel, {
    changedTouches: [{ clientX: 200 + deltaX, clientY: 200 + deltaY }],
  });
}

function renderBoard() {
  render(<KanbanMobileBoard canManage currentUserId="user-1" />);

  return {
    activeColumnId: () =>
      screen.getByTestId("kanban-column").getAttribute("data-column-id"),
    selectedColumnId: () =>
      useKanbanMobileUiStore.getState().selectedColumnId,
  };
}

describe("KanbanMobileBoard", () => {
  beforeEach(() => {
    onOpenMock.mockReset();
    confirmDeleteColumnMock.mockReset();
    clearFiltersMock.mockReset();
    scrollIntoViewMock.mockClear();
    scrollIntoViewTargets.length = 0;
    state.columnOrder = defaults.columnOrder;
    state.columnsById = defaults.columnsById;
    state.taskIdsByColumn = defaults.taskIdsByColumn;
    state.filters = {
      search: "",
      assigneeId: null,
      priority: null,
      difficulty: null,
      type: null,
      skillCategoryId: null,
    };
    state.filtering = false;
    state.taskTotalsByColumn = defaults.taskTotalsByColumn;
    useKanbanMobileUiStore.setState({
      searchQuery: "",
      selectedColumnId: null,
      mobileCreateAction: null,
    });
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
    expect(useKanbanMobileUiStore.getState().selectedColumnId).toBe("doing");

    expect(
      screen.queryByRole("menuitem", { name: "Add task" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("menuitem", { name: "Add column" }),
    ).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("menuitem", { name: "Edit column" }));
    expect(onOpenMock).toHaveBeenLastCalledWith("columnCreateDrawer", {
      boardId: "board-1",
      columnId: "doing",
    });

    fireEvent.click(screen.getByRole("menuitem", { name: "Delete column" }));
    expect(confirmDeleteColumnMock).toHaveBeenCalledWith("doing");
  });

  it("renders server-filtered counts and clears filters through the store", () => {
    state.filters = { ...state.filters, search: "fluid", priority: "high" };
    state.taskTotalsByColumn = {
      todo: { cards: 1, points: 20 },
      doing: { cards: 0, points: 0 },
      done: { cards: 0, points: 0 },
    };

    render(<KanbanMobileBoard canManage={false} currentUserId="user-1" />);

    expect(screen.getByText("1 task")).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /Todo/ })).toHaveTextContent("1");
    expect(screen.getByTestId("kanban-column")).toHaveAttribute(
      "data-task-ids",
      "null",
    );
    expect(screen.getByTestId("kanban-column")).toHaveAttribute(
      "data-empty-label",
      "No matching tasks",
    );

    fireEvent.click(screen.getByRole("button", { name: "Clear" }));
    expect(clearFiltersMock).toHaveBeenCalledTimes(1);
  });

  it("shows server filter activity and opens the filters drawer", () => {
    state.filtering = true;

    render(<KanbanMobileBoard canManage={false} currentUserId="user-1" />);

    expect(screen.getByText("Updating tasks...")).toBeInTheDocument();
    const filterButton = screen.getByRole("button", { name: "Filter tasks" });

    expect(filterButton).toHaveAttribute("aria-busy", "true");
    fireEvent.click(filterButton);
    expect(onOpenMock).toHaveBeenCalledWith("kanbanFiltersDrawer");
  });

  it("toggles the board summary and opens the members sheet without showing a count", () => {
    render(<KanbanMobileBoard canManage={false} currentUserId="user-1" />);

    expect(screen.queryByTestId("board-summary")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Show board summary" }));
    const summary = screen.getByTestId("board-summary");
    expect(summary).toBeInTheDocument();
    expect(summary).toHaveAttribute("data-compact", "true");
    expect(summary.parentElement).toHaveClass("px-4");
    expect(screen.getByRole("button", { name: "Hide board summary" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );

    expect(screen.getByTestId("members-sheet")).toHaveAttribute("data-open", "false");
    fireEvent.click(screen.getByRole("button", { name: "Project members" }));
    expect(screen.getByTestId("members-sheet")).toHaveAttribute("data-open", "true");
    expect(screen.queryByRole("button", { name: "Column options" })).not.toBeInTheDocument();
  });

  it("keeps the meta top gap and 16px chip gutters while the column panel stays full-bleed with an 8px bottom gap", () => {
    renderBoard();

    expect(screen.getByTestId("kanban-mobile-meta")).toHaveClass(
      "pt-2.5",
      "px-4",
      "pb-3",
    );
    const chips = screen.getByRole("tablist", { name: "Board columns" });
    expect(chips).toHaveClass("px-4", "pb-2");
    expect(chips).not.toHaveClass("pb-3");

    const panel = screen.getByRole("tabpanel");
    expect(panel).toHaveClass("pb-3", "touch-pan-y");
    expect(panel).not.toHaveClass("px-4");
  });

  it("renders compact Taskflow-style column chips with a tone glyph and smaller badge", () => {
    renderBoard();

    const todoTab = screen.getByRole("tab", { name: /Todo/ });
    expect(todoTab).toHaveClass(
      "h-8",
      "gap-1.5",
      "px-2.5",
      "text-[12px]",
      "bg-[color:var(--cb-violet)]",
      "text-[color:var(--cb-on-action)]",
    );
    expect(todoTab).not.toHaveClass("h-9");
    expect(within(todoTab).getByText("5")).toHaveClass(
      "h-[18px]",
      "min-w-[18px]",
      "px-1",
      "text-[10px]",
    );
    const todoGlyph = todoTab.querySelector("svg");
    expect(todoGlyph).toHaveClass(
      "h-3.5",
      "w-3.5",
      "text-[color:var(--cb-on-action)]",
    );

    const doingTab = screen.getByRole("tab", { name: /In Progress/ });
    expect(doingTab).toHaveClass(
      "h-8",
      "border-gray-200",
      "bg-white/80",
      "text-gray-600",
      "dark:border-[color:var(--cb-border)]",
      "dark:bg-[color:var(--cb-glass)]",
      "dark:text-[color:var(--cb-w75)]",
    );
    expect(doingTab).not.toHaveClass("bg-[color:var(--cb-violet)]");
    expect(within(doingTab).getByText("2")).toHaveClass(
      "h-[18px]",
      "min-w-[18px]",
      "bg-gray-100",
      "text-[10px]",
    );
    expect(doingTab.querySelector("svg")).toHaveClass(
      "text-cyan-600",
      "dark:text-[color:var(--cb-cyan)]",
    );
  });

  it("swipes between columns in order, updates the active chip and store, and clamps at the ends", () => {
    const board = renderBoard();

    expect(board.activeColumnId()).toBe("todo");

    swipeColumn(-80, 20);
    expect(board.activeColumnId()).toBe("doing");
    expect(board.selectedColumnId()).toBe("doing");
    expect(
      screen.getByRole("tab", { name: /In Progress/ }),
    ).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("tab", { name: /Todo/ })).toHaveAttribute(
      "aria-selected",
      "false",
    );

    swipeColumn(-80);
    expect(board.activeColumnId()).toBe("done");
    expect(board.selectedColumnId()).toBe("done");

    swipeColumn(-80);
    expect(board.activeColumnId()).toBe("done");
    expect(board.selectedColumnId()).toBe("done");

    swipeColumn(80);
    expect(board.activeColumnId()).toBe("doing");
    expect(board.selectedColumnId()).toBe("doing");

    swipeColumn(80);
    expect(board.activeColumnId()).toBe("todo");
    expect(board.selectedColumnId()).toBe("todo");

    swipeColumn(80);
    expect(board.activeColumnId()).toBe("todo");
    expect(board.selectedColumnId()).toBe("todo");
  });

  it("ignores vertical gestures and horizontal gestures on the chip row", () => {
    const board = renderBoard();

    swipeColumn(10, 90);
    swipeColumn(70, 70);
    expect(board.activeColumnId()).toBe("todo");
    expect(board.selectedColumnId()).toBeNull();

    const inProgressTab = screen.getByRole("tab", { name: /In Progress/ });
    fireEvent.touchStart(inProgressTab, {
      touches: [{ clientX: 250, clientY: 200 }],
    });
    fireEvent.touchEnd(inProgressTab, {
      changedTouches: [{ clientX: 150, clientY: 200 }],
    });

    expect(board.activeColumnId()).toBe("todo");
    expect(board.selectedColumnId()).toBeNull();
  });

  it("suppresses a task click right after a swipe while taps and chip selection keep working", () => {
    const board = renderBoard();
    const findTaskButton = () =>
      screen.getByRole("button", { name: "Open task" });

    fireEvent.click(findTaskButton(), { detail: 1 });
    expect(onOpenMock).toHaveBeenCalledTimes(1);
    expect(onOpenMock).toHaveBeenLastCalledWith("taskCreateDrawer", {
      taskId: "task-1",
    });
    onOpenMock.mockClear();

    const tappedTask = findTaskButton();
    fireEvent.touchStart(tappedTask, {
      touches: [{ clientX: 200, clientY: 200 }],
    });
    fireEvent.touchEnd(tappedTask, {
      changedTouches: [{ clientX: 200, clientY: 200 }],
    });
    fireEvent.click(findTaskButton(), { detail: 1 });
    expect(onOpenMock).toHaveBeenCalledTimes(1);
    onOpenMock.mockClear();

    const swipedTask = findTaskButton();
    fireEvent.touchStart(swipedTask, {
      touches: [{ clientX: 250, clientY: 200 }],
    });
    fireEvent.touchEnd(swipedTask, {
      changedTouches: [{ clientX: 150, clientY: 200 }],
    });
    expect(board.activeColumnId()).toBe("doing");

    fireEvent.click(findTaskButton(), { detail: 1 });
    expect(onOpenMock).not.toHaveBeenCalled();

    fireEvent.click(findTaskButton(), { detail: 1 });
    expect(onOpenMock).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("tab", { name: /Done/ }));
    expect(board.activeColumnId()).toBe("done");
    expect(board.selectedColumnId()).toBe("done");
  });

  it("scrolls the selected chip into view when a swipe or tab selects a distant column", () => {
    state.columnOrder = ["todo", "doing", "review", "qa", "done"];
    state.columnsById = {
      ...state.columnsById,
      review: {
        id: "review",
        name: "Review",
        position: 2500,
        updatedAt: null,
        color: "default",
      },
      qa: {
        id: "qa",
        name: "QA",
        position: 2800,
        updatedAt: null,
        color: "default",
      },
    };
    state.taskIdsByColumn = {
      ...state.taskIdsByColumn,
      review: [],
      qa: [],
    };
    state.taskTotalsByColumn = {
      todo: { cards: 1, points: 20 },
      doing: { cards: 1, points: 20 },
      review: { cards: 0, points: 0 },
      qa: { cards: 0, points: 0 },
      done: { cards: 1, points: 20 },
    };

    const board = renderBoard();
    scrollIntoViewMock.mockClear();
    scrollIntoViewTargets.length = 0;

    swipeColumn(-80);
    expect(board.activeColumnId()).toBe("doing");
    expect(scrollIntoViewMock).toHaveBeenCalledTimes(1);
    expect(scrollIntoViewMock).toHaveBeenLastCalledWith({
      block: "nearest",
      inline: "nearest",
    });
    expect(scrollIntoViewTargets[0]).toBe(
      screen.getByRole("tab", { name: /In Progress/ }),
    );

    scrollIntoViewMock.mockClear();
    scrollIntoViewTargets.length = 0;

    fireEvent.click(screen.getByRole("tab", { name: /Done/ }));
    expect(board.activeColumnId()).toBe("done");
    expect(scrollIntoViewMock).toHaveBeenCalledTimes(1);
    expect(scrollIntoViewTargets[0]).toBe(
      screen.getByRole("tab", { name: /Done/ }),
    );
  });
});
