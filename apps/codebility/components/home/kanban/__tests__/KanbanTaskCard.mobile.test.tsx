import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { state, onOpenMock, useDraggableMock, task } = vi.hoisted(() => {
  const task = {
    id: "task-1",
    title: "Actions task",
    description: null,
    columnId: "column-1",
    position: 1000,
    priority: "high",
    codevId: "user-1",
    dueDate: null,
    updatedAt: null,
    version: 1,
    difficulty: "medium",
    points: 20,
    type: "FEATURE",
    skillCategoryId: null,
    deadline: null,
    sidekickIds: [] as string[],
    prLink: null,
    taskVariant: "regular" as const,
    labels: [],
    ticketCode: "CBP-100",
    assignee: null,
  };

  return {
    task,
    onOpenMock: vi.fn(),
    useDraggableMock: vi.fn(),
    state: {
      tasksById: { "task-1": task },
      pending: {},
    },
  };
});

vi.mock("@dnd-kit/core", () => ({
  useDraggable: (options: unknown) => {
    useDraggableMock(options);
    return {
      attributes: { role: "button", tabIndex: 0 },
      listeners: { onPointerDown: vi.fn() },
      setNodeRef: vi.fn(),
      isDragging: false,
    };
  },
  useDroppable: () => ({ setNodeRef: vi.fn() }),
}));

vi.mock("@/hooks/global/use-modal", () => ({
  useModal: (selector: (value: { onOpen: typeof onOpenMock }) => unknown) =>
    selector({ onOpen: onOpenMock }),
}));

vi.mock("@/providers/home/kanban/KanbanStoreProvider", () => ({
  useKanbanStore: (selector: (value: typeof state) => unknown) => selector(state),
}));

vi.mock("@/components/home/kanban/kanban-task-panel-prefetch", () => ({
  prefetchTaskPanelData: vi.fn(),
}));

vi.mock("@codevs/ui", () => ({
  cn: (...values: unknown[]) => values.filter(Boolean).join(" "),
}));

import KanbanTaskCard from "@/components/home/kanban/KanbanTaskCard";

function renderCard(overrides: {
  mobile?: boolean;
  canManage?: boolean;
  currentUserId?: string | null;
} = {}) {
  return render(
    <ul>
      <KanbanTaskCard
        taskId="task-1"
        columnId="column-1"
        columnName="Todo"
        index={0}
        start={0}
        measureRef={vi.fn()}
        canManage={overrides.canManage ?? true}
        currentUserId={overrides.currentUserId ?? "user-1"}
        mobile={overrides.mobile}
      />
    </ul>,
  );
}

describe("KanbanTaskCard mobile behavior", () => {
  beforeEach(() => {
    onOpenMock.mockReset();
    useDraggableMock.mockReset();
    task.codevId = "user-1";
  });

  it("disables dragging on mobile and opens quick actions without opening the panel", () => {
    renderCard({ mobile: true });

    expect(useDraggableMock.mock.calls[0]?.[0]).toMatchObject({ disabled: true });

    fireEvent.click(
      screen.getByRole("button", { name: "Task actions for Actions task" }),
    );

    expect(onOpenMock).toHaveBeenCalledTimes(1);
    expect(onOpenMock).toHaveBeenCalledWith("taskActionsDrawer", {
      taskId: "task-1",
    });

    fireEvent.click(screen.getByLabelText("Task Actions task"));
    expect(onOpenMock).toHaveBeenLastCalledWith("taskCreateDrawer", {
      taskId: "task-1",
    });
  });

  it("keeps dragging on desktop and hides the mobile action button", () => {
    renderCard({ mobile: false });

    expect(useDraggableMock.mock.calls[0]?.[0]).toMatchObject({ disabled: false });
    expect(
      screen.queryByRole("button", { name: "Task actions for Actions task" }),
    ).not.toBeInTheDocument();
  });

  it("hides quick actions for mobile users who cannot edit the task", () => {
    task.codevId = "someone-else";
    renderCard({ mobile: true, canManage: false, currentUserId: "user-1" });

    expect(
      screen.queryByRole("button", { name: "Task actions for Actions task" }),
    ).not.toBeInTheDocument();
    expect(useDraggableMock.mock.calls[0]?.[0]).toMatchObject({ disabled: true });
  });
});
