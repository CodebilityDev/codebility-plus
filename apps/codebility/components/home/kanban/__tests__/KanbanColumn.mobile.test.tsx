import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { state, onOpenMock, loadMoreTasksMock } = vi.hoisted(() => ({
  onOpenMock: vi.fn(),
  loadMoreTasksMock: vi.fn(),
  state: {
    columnsById: {
      todo: {
        id: "todo",
        name: "Todo",
        position: 1000,
        updatedAt: null,
        color: "default" as const,
      },
    },
    taskIdsByColumn: { todo: ["task-1", "task-2"] },
    taskTotalsByColumn: { todo: { cards: 2, points: 40 } },
    nextTaskCursorByColumn: { todo: null },
    boardId: "board-1",
    taskIds: ["task-1", "task-2"],
    filters: {
      search: "",
      assigneeId: null,
      priority: null,
      difficulty: null,
      type: null,
      skillCategoryId: null,
    },
  },
}));

vi.mock("@dnd-kit/core", () => ({
  useDndContext: () => ({ active: null }),
  useDroppable: () => ({ setNodeRef: vi.fn(), isOver: false }),
}));

vi.mock("@tanstack/react-virtual", () => ({
  defaultRangeExtractor: () => [],
  useVirtualizer: (options: { count: number }) => ({
    getVirtualItems: () =>
      Array.from({ length: options.count }, (_, index) => ({
        index,
        start: index * 117,
      })),
    getTotalSize: () => options.count * 117,
    measureElement: vi.fn(),
  }),
}));

vi.mock("@/components/home/kanban/KanbanTaskCard", () => ({
  default: (props: { taskId: string; mobile?: boolean }) => (
    <li
      data-testid={`task-card-${props.taskId}`}
      data-mobile={String(Boolean(props.mobile))}
    />
  ),
}));

vi.mock("@/hooks/global/use-modal", () => ({
  useModal: (selector: (value: { onOpen: typeof onOpenMock }) => unknown) =>
    selector({ onOpen: onOpenMock }),
}));

vi.mock("@/hooks/home/kanban/use-column-actions", () => ({
  useColumnActions: () => ({ confirmDeleteColumn: vi.fn() }),
}));

vi.mock("@/providers/home/kanban/KanbanStoreProvider", () => ({
  useKanbanStore: (selector: (value: typeof state) => unknown) => selector(state),
  useKanbanStoreApi: () => ({ loadMoreTasks: loadMoreTasksMock }),
}));

vi.mock("@codevs/ui", () => ({
  cn: (...values: unknown[]) => values.filter(Boolean).join(" "),
}));

import KanbanColumn from "@/components/home/kanban/KanbanColumn";

describe("KanbanColumn mobile mode", () => {
  beforeEach(() => {
    onOpenMock.mockReset();
    loadMoreTasksMock.mockReset();
  });

  it("hides the desktop header, passes mobile cards, and shows the add task tile to managers", () => {
    render(
      <KanbanColumn
        columnId="todo"
        canManage
        currentUserId="user-1"
        mobile
      />,
    );

    expect(screen.queryByRole("heading", { name: "Todo" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Edit column Todo" })).not.toBeInTheDocument();
    expect(screen.getByTestId("task-card-task-1")).toHaveAttribute("data-mobile", "true");
    expect(screen.getByTestId("task-card-task-2")).toHaveAttribute("data-mobile", "true");

    fireEvent.click(screen.getByRole("button", { name: "Add task" }));
    expect(onOpenMock).toHaveBeenCalledWith("taskCreateDrawer", { columnId: "todo" });
  });

  it("keeps the add task tile and header actions hidden for ordinary members", () => {
    render(
      <KanbanColumn
        columnId="todo"
        canManage={false}
        currentUserId="user-1"
        mobile
      />,
    );

    expect(screen.queryByRole("button", { name: "Add task" })).not.toBeInTheDocument();
    expect(screen.getByTestId("task-card-task-1")).toBeInTheDocument();
  });

  it("uses the filtered task override and shows the empty message instead of paginating", () => {
    render(
      <KanbanColumn
        columnId="todo"
        canManage={false}
        currentUserId="user-1"
        mobile
        taskIdsOverride={[]}
        emptyLabel="No matching tasks"
      />,
    );

    expect(screen.getByText("No matching tasks")).toBeInTheDocument();
    expect(screen.queryByTestId("task-card-task-1")).not.toBeInTheDocument();
    expect(loadMoreTasksMock).not.toHaveBeenCalled();
  });

  it("keeps the desktop header and non-mobile cards when mobile is not set", () => {
    render(
      <KanbanColumn
        columnId="todo"
        canManage
        currentUserId="user-1"
      />,
    );

    expect(screen.getByRole("heading", { name: "Todo" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Edit column Todo" })).toBeInTheDocument();
    expect(screen.getByTestId("task-card-task-1")).toHaveAttribute("data-mobile", "false");
    expect(screen.queryByRole("button", { name: "Add task" })).not.toBeInTheDocument();
  });

  it("makes the mobile column full-bleed with aligned card gutters and leaves the desktop column framed", () => {
    const mobile = render(
      <KanbanColumn
        columnId="todo"
        canManage
        currentUserId="user-1"
        mobile
      />,
    );

    const mobileRegion = screen.getByRole("region", { name: "Todo column" });
    expect(mobileRegion).toHaveClass("w-full", "rounded-none", "border-x-0");
    expect(mobileRegion).not.toHaveClass("w-[var(--cb-board-column-width)]");
    expect(mobileRegion).not.toHaveClass(
      "rounded-[var(--cb-board-column-radius)]",
    );
    expect(mobileRegion).toContainElement(
      screen.getByRole("button", { name: "Add task" }),
    );

    const mobileContent =
      screen.getByTestId("task-card-task-1").parentElement?.parentElement;
    expect(mobileContent).toHaveClass("px-4", "pt-2");
    expect(mobileContent).not.toHaveClass("px-3");
    expect(mobileContent).not.toHaveClass("px-[13px]");

    mobile.unmount();

    render(
      <KanbanColumn columnId="todo" canManage currentUserId="user-1" />,
    );

    const desktopRegion = screen.getByRole("region", { name: "Todo column" });
    expect(desktopRegion).toHaveClass(
      "w-[var(--cb-board-column-width)]",
      "rounded-[var(--cb-board-column-radius)]",
    );
    expect(desktopRegion).not.toHaveClass("rounded-none");
    expect(desktopRegion).not.toHaveClass("border-x-0");

    const desktopContent =
      screen.getByTestId("task-card-task-1").parentElement?.parentElement;
    expect(desktopContent).toHaveClass("px-[13px]");
    expect(desktopContent).not.toHaveClass("px-4");
  });
});
