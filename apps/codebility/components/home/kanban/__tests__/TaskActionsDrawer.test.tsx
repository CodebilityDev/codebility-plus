import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { KanbanTask } from "@/types/home/kanban/kanban";

const mocks = vi.hoisted(() => {
  const task: KanbanTask = {
    id: "task-1",
    title: "Ship mobile actions",
    description: "Drawer work",
    columnId: "column-1",
    position: 1000,
    priority: "high",
    codevId: "user-1",
    dueDate: null,
    updatedAt: "2026-12-29T10:00:00.000Z",
    version: 1,
    difficulty: "medium",
    points: 20,
    type: "FEATURE",
    skillCategoryId: "skill-1",
    deadline: null,
    sidekickIds: [],
    prLink: null,
    taskVariant: "regular",
    cardColor: "default",
    labels: [],
    ticketCode: "CBP-120",
    assignee: {
      id: "user-1",
      firstName: "Ada",
      lastName: "Lovelace",
      imageUrl: null,
      displayPosition: null,
    },
  };

  const createState = () => ({
    tasksById: { [task.id]: task } as Record<string, KanbanTask>,
    columnsById: {
      "column-1": {
        id: "column-1",
        name: "Todo",
        position: 1000,
        updatedAt: null,
        color: "default" as const,
      },
      "column-2": {
        id: "column-2",
        name: "In Progress",
        position: 2000,
        updatedAt: null,
        color: "blue" as const,
      },
      "column-3": {
        id: "column-3",
        name: "Done",
        position: 3000,
        updatedAt: null,
        color: "teal" as const,
      },
    },
    columnOrder: ["column-1", "column-2", "column-3"],
    taskIdsByColumn: {
      "column-1": [task.id],
      "column-2": ["task-9", "task-8"],
      "column-3": [],
    } as Record<string, string[]>,
    projectId: "project-1",
  });

  const store = { state: createState() };
  const api = {
    getState: () => store.state,
    moveTask: vi.fn(),
    updateTask: vi.fn(),
    applyTaskPatch: vi.fn(),
    deleteTask: vi.fn(),
  };
  const modal = {
    isOpen: true,
    data: { taskId: task.id },
    onOpen: vi.fn(),
    onClose: vi.fn(),
  };

  return {
    task,
    createState,
    store,
    api,
    modal,
    assignTaskToSelf: vi.fn(),
    invalidateTaskPanel: vi.fn(),
  };
});

vi.mock("@/actions/home/kanban/tasks", () => ({
  assignTaskToSelf: mocks.assignTaskToSelf,
}));

vi.mock("@/hooks/global/use-modal", () => ({
  useModal: (selector: (state: typeof mocks.modal) => unknown) =>
    selector(mocks.modal),
}));

vi.mock("@/providers/home/kanban/KanbanStoreProvider", () => ({
  useKanbanStore: (selector: (state: typeof mocks.store.state) => unknown) =>
    selector(mocks.store.state),
  useKanbanStoreApi: () => mocks.api,
}));

vi.mock("@/utils/home/kanban/task-panel-cache", () => ({
  invalidateTaskPanel: mocks.invalidateTaskPanel,
}));

vi.mock("@codevs/ui", () => ({
  cn: (...values: unknown[]) => values.filter(Boolean).join(" "),
}));

vi.mock("@codevs/ui/drawer", () => ({
  Drawer: ({ children }: { children?: ReactNode }) => <div>{children}</div>,
  DrawerContent: ({
    children,
    side,
    className,
  }: {
    children?: ReactNode;
    side?: string;
    className?: string;
  }) => (
    <div role="dialog" data-side={side} className={className}>
      {children}
    </div>
  ),
  DrawerDescription: ({ children }: { children?: ReactNode }) => (
    <p>{children}</p>
  ),
  DrawerHeader: ({ children }: { children?: ReactNode }) => (
    <div>{children}</div>
  ),
  DrawerTitle: ({ children }: { children?: ReactNode }) => <h2>{children}</h2>,
}));

import TaskActionsDrawer from "@/components/home/kanban/TaskActionsDrawer";

describe("TaskActionsDrawer", () => {
  beforeEach(() => {
    mocks.store.state = mocks.createState();
    mocks.modal.isOpen = true;
    mocks.modal.data = { taskId: mocks.task.id };
    mocks.modal.onOpen.mockReset();
    mocks.modal.onClose.mockReset();
    mocks.api.moveTask.mockReset().mockResolvedValue({ ok: true });
    mocks.api.updateTask.mockReset().mockResolvedValue({ ok: true });
    mocks.api.applyTaskPatch.mockReset();
    mocks.api.deleteTask.mockReset().mockResolvedValue({ ok: true });
    mocks.assignTaskToSelf.mockReset();
    mocks.invalidateTaskPanel.mockReset();
  });

  it("renders every column with the current column checked in a bottom drawer", () => {
    render(<TaskActionsDrawer canManage currentUserId="manager-1" />);

    expect(screen.getByRole("dialog")).toHaveAttribute("data-side", "bottom");
    expect(
      screen.getByRole("heading", { name: "Task actions" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Ship mobile actions")).toBeInTheDocument();

    expect(
      screen.getByRole("radiogroup", { name: "Move to column" }),
    ).toBeInTheDocument();

    expect(screen.getByRole("radio", { name: "Todo" })).toHaveAttribute(
      "aria-checked",
      "true",
    );
    expect(screen.getByRole("radio", { name: "In Progress" })).toHaveAttribute(
      "aria-checked",
      "false",
    );
    expect(screen.getByRole("radio", { name: "Done" })).toHaveAttribute(
      "aria-checked",
      "false",
    );
    expect(screen.getByRole("radio", { name: "High" })).toHaveAttribute(
      "aria-checked",
      "true",
    );
    expect(screen.getByRole("radio", { name: "Todo" })).toHaveAttribute(
      "tabindex",
      "0",
    );
    expect(screen.getByRole("radio", { name: "In Progress" })).toHaveAttribute(
      "tabindex",
      "-1",
    );
    expect(screen.getByRole("radio", { name: "Done" })).toHaveAttribute(
      "tabindex",
      "-1",
    );
    expect(screen.getByRole("radio", { name: "High" })).toHaveAttribute(
      "tabindex",
      "0",
    );
    expect(screen.getByRole("radio", { name: "Urgent" })).toHaveAttribute(
      "tabindex",
      "-1",
    );
    expect(screen.getByRole("radio", { name: "Low" })).toHaveAttribute(
      "tabindex",
      "-1",
    );
    expect(
      screen.getByRole("button", { name: "Close task actions" }),
    ).toBeInTheDocument();
  });

  it("keeps the first option tabbable when the current value is missing from a group", () => {
    mocks.store.state = {
      ...mocks.createState(),
      tasksById: {
        "task-1": {
          ...mocks.task,
          columnId: "column-missing",
          priority: "critical",
        },
      },
    };

    render(<TaskActionsDrawer canManage currentUserId="manager-1" />);

    expect(screen.getByRole("radio", { name: "Todo" })).toHaveAttribute(
      "tabindex",
      "0",
    );
    expect(screen.getByRole("radio", { name: "In Progress" })).toHaveAttribute(
      "tabindex",
      "-1",
    );
    expect(screen.getByRole("radio", { name: "Urgent" })).toHaveAttribute(
      "tabindex",
      "0",
    );
    expect(screen.getByRole("radio", { name: "High" })).toHaveAttribute(
      "tabindex",
      "-1",
    );
  });

  it("moves the task to the top of another column with its loaded anchor and closes", async () => {
    render(<TaskActionsDrawer canManage currentUserId="manager-1" />);

    fireEvent.click(screen.getByRole("radio", { name: "In Progress" }));

    await waitFor(() => {
      expect(mocks.api.moveTask).toHaveBeenCalledWith({
        taskId: "task-1",
        toColumnId: "column-2",
        targetIndex: 0,
        beforeTaskId: null,
        afterTaskId: "task-9",
      });
    });
    expect(mocks.modal.onClose).toHaveBeenCalled();
  });

  it("moves into an empty column without an after anchor", async () => {
    render(<TaskActionsDrawer canManage currentUserId="manager-1" />);

    fireEvent.click(screen.getByRole("radio", { name: "Done" }));

    await waitFor(() => {
      expect(mocks.api.moveTask).toHaveBeenCalledWith({
        taskId: "task-1",
        toColumnId: "column-3",
        targetIndex: 0,
        beforeTaskId: null,
        afterTaskId: null,
      });
    });
    expect(mocks.modal.onClose).toHaveBeenCalled();
  });

  it("moves focus and selection through columns with arrow keys and End", async () => {
    const { rerender } = render(
      <TaskActionsDrawer canManage currentUserId="manager-1" />,
    );

    const applyMove = (columnId: string) => {
      mocks.store.state = {
        ...mocks.createState(),
        tasksById: { "task-1": { ...mocks.task, columnId } },
        taskIdsByColumn: {
          "column-1": [],
          "column-2":
            columnId === "column-2" ? ["task-1", "task-9"] : ["task-9"],
          "column-3": columnId === "column-3" ? ["task-1"] : [],
        },
      };
      rerender(<TaskActionsDrawer canManage currentUserId="manager-1" />);
    };

    const todo = screen.getByRole("radio", { name: "Todo" });
    const inProgress = screen.getByRole("radio", { name: "In Progress" });
    const done = screen.getByRole("radio", { name: "Done" });

    todo.focus();
    fireEvent.keyDown(todo, { key: "ArrowRight" });

    expect(document.activeElement).toBe(inProgress);
    expect(mocks.api.moveTask).toHaveBeenLastCalledWith({
      taskId: "task-1",
      toColumnId: "column-2",
      targetIndex: 0,
      beforeTaskId: null,
      afterTaskId: "task-9",
    });

    await waitFor(() => {
      expect(mocks.modal.onClose).toHaveBeenCalledTimes(1);
    });

    applyMove("column-2");
    inProgress.focus();

    expect(inProgress).toHaveAttribute("tabindex", "0");
    expect(todo).toHaveAttribute("tabindex", "-1");

    fireEvent.keyDown(inProgress, { key: "End" });

    expect(document.activeElement).toBe(done);
    expect(mocks.api.moveTask).toHaveBeenLastCalledWith({
      taskId: "task-1",
      toColumnId: "column-3",
      targetIndex: 0,
      beforeTaskId: null,
      afterTaskId: null,
    });

    await waitFor(() => {
      expect(mocks.modal.onClose).toHaveBeenCalledTimes(2);
    });

    applyMove("column-3");
    done.focus();

    fireEvent.keyDown(done, { key: "ArrowRight" });

    expect(mocks.api.moveTask).toHaveBeenCalledTimes(2);
    expect(document.activeElement).toBe(done);

    fireEvent.keyDown(done, { key: "ArrowLeft" });

    expect(document.activeElement).toBe(inProgress);
    expect(mocks.api.moveTask).toHaveBeenLastCalledWith({
      taskId: "task-1",
      toColumnId: "column-2",
      targetIndex: 0,
      beforeTaskId: null,
      afterTaskId: "task-9",
    });

    await waitFor(() => {
      expect(mocks.modal.onClose).toHaveBeenCalledTimes(3);
    });
  });

  it("updates the priority and closes on success", async () => {
    render(<TaskActionsDrawer canManage currentUserId="manager-1" />);

    fireEvent.click(screen.getByRole("radio", { name: "Urgent" }));

    await waitFor(() => {
      expect(mocks.api.updateTask).toHaveBeenCalledWith("task-1", {
        priority: "urgent",
      });
    });
    expect(mocks.modal.onClose).toHaveBeenCalled();
  });

  it("moves focus and selection through priorities with arrow keys, Home, and End", async () => {
    const { rerender } = render(
      <TaskActionsDrawer canManage currentUserId="manager-1" />,
    );

    const applyPriority = (priority: string) => {
      mocks.store.state = {
        ...mocks.createState(),
        tasksById: {
          "task-1": { ...mocks.task, priority },
        },
      };
      rerender(<TaskActionsDrawer canManage currentUserId="manager-1" />);
    };

    const urgent = screen.getByRole("radio", { name: "Urgent" });
    const high = screen.getByRole("radio", { name: "High" });
    const low = screen.getByRole("radio", { name: "Low" });

    high.focus();
    fireEvent.keyDown(high, { key: "ArrowUp" });

    expect(document.activeElement).toBe(urgent);
    expect(mocks.api.updateTask).toHaveBeenLastCalledWith("task-1", {
      priority: "urgent",
    });

    await waitFor(() => {
      expect(mocks.modal.onClose).toHaveBeenCalledTimes(1);
    });

    applyPriority("urgent");
    urgent.focus();

    expect(urgent).toHaveAttribute("tabindex", "0");
    expect(high).toHaveAttribute("tabindex", "-1");

    fireEvent.keyDown(urgent, { key: "End" });

    expect(document.activeElement).toBe(low);
    expect(mocks.api.updateTask).toHaveBeenLastCalledWith("task-1", {
      priority: "low",
    });

    await waitFor(() => {
      expect(mocks.modal.onClose).toHaveBeenCalledTimes(2);
    });

    applyPriority("low");
    low.focus();

    fireEvent.keyDown(low, { key: "ArrowDown" });

    expect(mocks.api.updateTask).toHaveBeenCalledTimes(2);
    expect(document.activeElement).toBe(low);

    fireEvent.keyDown(low, { key: "Home" });

    expect(document.activeElement).toBe(urgent);
    expect(mocks.api.updateTask).toHaveBeenLastCalledWith("task-1", {
      priority: "urgent",
    });

    await waitFor(() => {
      expect(mocks.modal.onClose).toHaveBeenCalledTimes(3);
    });
  });

  it("disables move and priority controls while pending and shows move errors inline", async () => {
    let resolveMove: (result: { ok: boolean; error?: string }) => void =
      () => undefined;

    mocks.api.moveTask.mockReturnValue(
      new Promise<{ ok: boolean; error?: string }>((resolve) => {
        resolveMove = resolve;
      }),
    );

    render(<TaskActionsDrawer canManage currentUserId="manager-1" />);

    fireEvent.click(screen.getByRole("radio", { name: "In Progress" }));

    for (const radio of screen.getAllByRole("radio")) {
      expect(radio).toBeDisabled();
    }

    fireEvent.keyDown(screen.getByRole("radio", { name: "Done" }), {
      key: "ArrowRight",
    });
    fireEvent.keyDown(screen.getByRole("radio", { name: "Urgent" }), {
      key: "End",
    });
    expect(mocks.api.moveTask).toHaveBeenCalledTimes(1);
    expect(mocks.api.updateTask).not.toHaveBeenCalled();

    resolveMove({ ok: false, error: "Move rejected" });

    expect(await screen.findByRole("alert")).toHaveTextContent("Move rejected");
    expect(mocks.modal.onClose).not.toHaveBeenCalled();
    await waitFor(() => {
      expect(screen.getByRole("radio", { name: "In Progress" })).toBeEnabled();
    });
  });

  it("shows priority errors without closing", async () => {
    mocks.api.updateTask.mockResolvedValue({
      ok: false,
      error: "Priority rejected",
    });

    render(<TaskActionsDrawer canManage currentUserId="manager-1" />);

    fireEvent.click(screen.getByRole("radio", { name: "Low" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Priority rejected",
    );
    expect(mocks.modal.onClose).not.toHaveBeenCalled();
  });

  it("opens the delete warning as a manager and deletes the task from its callback", () => {
    render(<TaskActionsDrawer canManage currentUserId="manager-1" />);

    fireEvent.click(screen.getByRole("button", { name: "Delete task" }));

    expect(mocks.modal.onOpen).toHaveBeenCalledWith(
      "deleteWarningModal",
      undefined,
      undefined,
      expect.any(Function),
    );

    const callback = mocks.modal.onOpen.mock.calls[0]?.[3] as
      | (() => void)
      | undefined;

    callback?.();

    expect(mocks.api.deleteTask).toHaveBeenCalledWith("task-1");
    expect(mocks.modal.onClose).not.toHaveBeenCalled();
  });

  it("opens the full task panel for assignee management as a manager", () => {
    render(<TaskActionsDrawer canManage currentUserId="manager-1" />);

    fireEvent.click(screen.getByRole("button", { name: "Edit assignees" }));

    expect(mocks.modal.onOpen).toHaveBeenCalledWith("taskCreateDrawer", {
      taskId: "task-1",
    });
  });

  it("keeps move and priority disabled and hides delete for a view-only member", () => {
    render(<TaskActionsDrawer canManage={false} currentUserId="viewer-1" />);

    for (const radio of screen.getAllByRole("radio")) {
      expect(radio).toBeDisabled();
    }
    fireEvent.keyDown(screen.getByRole("radio", { name: "Todo" }), {
      key: "End",
    });
    fireEvent.keyDown(screen.getByRole("radio", { name: "High" }), {
      key: "Home",
    });
    expect(mocks.api.moveTask).not.toHaveBeenCalled();
    expect(mocks.api.updateTask).not.toHaveBeenCalled();
    expect(
      screen.queryByRole("button", { name: "Delete task" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Edit assignees" }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Assign to me" })).toBeEnabled();
  });

  it("lets an assigned sidekick edit and shows the assigned indicator", () => {
    mocks.store.state = {
      ...mocks.createState(),
      tasksById: {
        "task-1": {
          ...mocks.task,
          codevId: "owner-1",
          sidekickIds: ["helper-1"],
          assignee: null,
        },
      },
    };

    render(<TaskActionsDrawer canManage={false} currentUserId="helper-1" />);

    expect(screen.getByText("Assigned to you")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Assign to me" }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "In Progress" })).toBeEnabled();
    expect(screen.getByRole("radio", { name: "Urgent" })).toBeEnabled();
    expect(
      screen.queryByRole("button", { name: "Delete task" }),
    ).not.toBeInTheDocument();
  });

  it("moves the task as an assigned non-manager sidekick", async () => {
    mocks.store.state = {
      ...mocks.createState(),
      tasksById: {
        "task-1": {
          ...mocks.task,
          codevId: "owner-1",
          sidekickIds: ["helper-1"],
          assignee: null,
        },
      },
    };
    mocks.api.moveTask.mockResolvedValue({ ok: true });

    render(<TaskActionsDrawer canManage={false} currentUserId="helper-1" />);

    fireEvent.click(screen.getByRole("radio", { name: "In Progress" }));

    await waitFor(() => {
      expect(mocks.api.moveTask).toHaveBeenCalledWith({
        taskId: "task-1",
        toColumnId: "column-2",
        targetIndex: 0,
        beforeTaskId: null,
        afterTaskId: "task-9",
      });
    });
    expect(mocks.modal.onClose).toHaveBeenCalled();
  });

  it("assigns the task to the current member and applies the returned task patch", async () => {
    const assignee = {
      id: "user-9",
      firstName: "Grace",
      lastName: "Hopper",
      imageUrl: null,
      displayPosition: null,
    };
    const assignedTask: KanbanTask = {
      ...mocks.task,
      codevId: "user-9",
      assignee,
    };

    mocks.assignTaskToSelf.mockResolvedValue({
      ok: true,
      task: assignedTask,
      assignee: { ...assignee, username: null },
    });

    render(<TaskActionsDrawer canManage={false} currentUserId="user-9" />);

    fireEvent.click(screen.getByRole("button", { name: "Assign to me" }));

    await waitFor(() => {
      expect(mocks.assignTaskToSelf).toHaveBeenCalledWith({ taskId: "task-1" });
      expect(mocks.api.applyTaskPatch).toHaveBeenCalledWith({
        tasks: [assignedTask],
      });
    });
    expect(mocks.invalidateTaskPanel).toHaveBeenCalledWith("task-1");
    expect(mocks.modal.onClose).toHaveBeenCalled();
  });

  it("shows an inline error when self-assignment fails", async () => {
    mocks.assignTaskToSelf.mockResolvedValue({
      ok: false,
      error: "Could not assign.",
    });

    render(<TaskActionsDrawer canManage={false} currentUserId="user-9" />);

    fireEvent.click(screen.getByRole("button", { name: "Assign to me" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Could not assign.",
    );
    expect(mocks.api.applyTaskPatch).not.toHaveBeenCalled();
    expect(mocks.modal.onClose).not.toHaveBeenCalled();
  });

  it("renders nothing when the task was deleted while the drawer was open", () => {
    mocks.modal.data = { taskId: "missing-task" };

    const { container } = render(
      <TaskActionsDrawer canManage currentUserId="manager-1" />,
    );

    expect(container).toBeEmptyDOMElement();
  });

  it("keeps the sheet content-sized and scrolls the capped inner container", () => {
    render(<TaskActionsDrawer canManage currentUserId="manager-1" />);

    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveClass(
      "h-auto",
      "!rounded-t-[20px]",
      "pb-[calc(16px+env(safe-area-inset-bottom))]",
    );
    expect(dialog).not.toHaveClass("overflow-y-auto");
    expect(dialog.className).not.toMatch(/(^|\s)max-h-/);

    const scroller = dialog.firstElementChild as HTMLElement | null;
    expect(scroller).toHaveClass(
      "flex",
      "max-h-[calc(82dvh_-_1.5rem)]",
      "flex-col",
      "overflow-y-auto",
      "overscroll-contain",
    );
    expect(scroller).toContainElement(
      screen.getByRole("heading", { name: "Task actions" }),
    );
    expect(scroller).toContainElement(
      screen.getByRole("button", { name: "Delete task" }),
    );
  });
});
