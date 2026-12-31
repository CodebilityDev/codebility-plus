import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import type {
  InputHTMLAttributes,
  LabelHTMLAttributes,
  ReactNode,
} from "react";
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import type {
  KanbanChecklistItem,
  KanbanTask,
  TaskPanelData,
} from "@/types/home/kanban/kanban";
import {
  clearTaskPanelCache,
  getCachedTaskPanel,
} from "@/utils/home/kanban/task-panel-cache";

const { getTaskPanelDataMock, moveTaskMock, modal, store } = vi.hoisted(() => {
  const task: KanbanTask = {
    id: "task-1",
    title: "Existing task",
    description: "Existing description",
    columnId: "column-1",
    position: 1000,
    priority: "high",
    codevId: "user-1",
    dueDate: null,
    updatedAt: "2026-12-29T10:00:00.000Z",
    version: 1,
    difficulty: "medium",
    points: 20,
    type: "BUG",
    skillCategoryId: "skill-1",
    deadline: null,
    sidekickIds: [],
    prLink: null,
    taskVariant: "regular",
    cardColor: "default",
    labels: [],
    ticketCode: "CBP-100",
    assignee: {
      id: "user-1",
      firstName: "Ada",
      lastName: "Lovelace",
      imageUrl: null,
      displayPosition: null,
    },
  };

  const modal: {
    isOpen: boolean;
    data: Record<string, string>;
    onClose: () => void;
    onOpen: () => void;
  } = {
    isOpen: true,
    data: { taskId: "task-1" },
    onClose: () => undefined,
    onOpen: () => undefined,
  };

  const listeners = new Set<() => void>();

  return {
    getTaskPanelDataMock: vi.fn(),
    moveTaskMock: vi.fn(),
    modal,
    store: {
      task,
      subscribe: (listener: () => void) => {
        listeners.add(listener);
        return () => {
          listeners.delete(listener);
        };
      },
      notify() {
        for (const listener of listeners) listener();
      },
      state: {
        tasksById: { "task-1": task },
        columnsById: {
          "column-1": {
            id: "column-1",
            name: "Todo",
            position: 1000,
            updatedAt: null,
            color: "default",
          },
          "column-2": {
            id: "column-2",
            name: "In Progress",
            position: 2000,
            updatedAt: null,
            color: "blue",
          },
          "column-3": {
            id: "column-3",
            name: "Done",
            position: 3000,
            updatedAt: null,
            color: "teal",
          },
        },
        columnOrder: ["column-1", "column-2", "column-3"],
        taskIdsByColumn: {
          "column-1": ["task-1"],
          "column-2": ["task-9"],
          "column-3": [] as string[],
        },
        projectId: "project-1",
      },
    },
  };
});

vi.mock("next/dynamic", () => ({
  default: () => () => null,
}));

vi.mock("@/actions/home/kanban/task-panel", () => ({
  getTaskPanelData: getTaskPanelDataMock,
}));

vi.mock("@/actions/home/kanban/checklist", () => ({
  addTaskChecklistItem: vi.fn(),
  deleteTaskChecklistItem: vi.fn(),
  updateTaskChecklistItem: vi.fn(),
}));

vi.mock("@/actions/home/kanban/task-assets", () => ({
  deleteTaskAttachment: vi.fn(),
  uploadTaskAttachment: vi.fn(),
}));

vi.mock("@/actions/home/kanban/tasks", () => ({
  assignTaskToSelf: vi.fn(),
}));

vi.mock("@/hooks/global/use-modal", () => ({
  useModal: (selector: (state: typeof modal) => unknown) => selector(modal),
}));

vi.mock("@/providers/home/kanban/KanbanStoreProvider", async () => {
  const React = await import("react");
  const api = {
    getState: () => store.state,
    updateTask: vi.fn(),
    applyChecklistProgress: vi.fn(),
    applyTaskPatch: vi.fn(),
    deleteTask: vi.fn(),
    moveTask: moveTaskMock,
  };

  return {
    useKanbanStore: (selector: (state: typeof store.state) => unknown) =>
      React.useSyncExternalStore(
        store.subscribe,
        () => selector(store.state),
        () => selector(store.state),
      ),
    useKanbanStoreApi: () => api,
  };
});

vi.mock("@/components/home/kanban/TaskChecklistSection", () => ({
  default: ({ loading }: { loading?: boolean }) => (
    <div
      data-testid="task-checklist"
      data-loading={String(Boolean(loading))}
    />
  ),
}));

vi.mock("@/components/home/kanban/TaskAttachmentsSection", () => ({
  default: ({ loading }: { loading?: boolean }) => (
    <div
      data-testid="task-attachments"
      data-loading={String(Boolean(loading))}
    />
  ),
}));

vi.mock("@/components/home/kanban/TaskPanelSkeleton", () => ({
  default: () => <div data-testid="task-panel-skeleton" />,
  TaskPanelEditorSkeleton: () => <div data-testid="task-editor-skeleton" />,
  TaskPanelPickerSkeleton: () => null,
}));

vi.mock("@codevs/ui", () => ({
  cn: (...values: unknown[]) => values.filter(Boolean).join(" "),
}));

vi.mock("@codevs/ui/drawer", () => ({
  Drawer: ({ children }: { children?: ReactNode }) => <div>{children}</div>,
  DrawerClose: ({ children }: { children?: ReactNode }) => <>{children}</>,
  DrawerContent: ({ children }: { children?: ReactNode }) => (
    <div role="dialog">{children}</div>
  ),
  DrawerDescription: ({
    children,
    className,
  }: {
    children?: ReactNode;
    className?: string;
  }) => <p className={className}>{children}</p>,
  DrawerHeader: ({ children }: { children?: ReactNode }) => <div>{children}</div>,
  DrawerTitle: ({
    children,
    className,
    title,
  }: {
    children?: ReactNode;
    className?: string;
    title?: string;
  }) => (
    <h2 className={className} title={title}>
      {children}
    </h2>
  ),
}));

vi.mock("@codevs/ui/input", () => ({
  Input: (props: InputHTMLAttributes<HTMLInputElement>) => <input {...props} />,
}));

vi.mock("@codevs/ui/label", () => ({
  Label: (props: LabelHTMLAttributes<HTMLLabelElement>) => <label {...props} />,
}));

vi.mock("@codevs/ui/select", async () => {
  const React = await import("react");

  function SelectItem({
    children,
    value,
  }: {
    children?: ReactNode;
    value: string;
  }) {
    return <option value={value}>{children}</option>;
  }

  function collectItems(
    nodes: ReactNode,
    items: React.ReactElement<{ children?: ReactNode; value?: string }>[],
  ) {
    React.Children.forEach(nodes, (node) => {
      if (
        !React.isValidElement<{ children?: ReactNode; value?: string }>(node)
      ) {
        return;
      }
      if (node.type === SelectItem) {
        items.push(node);
        return;
      }
      if (node.props.children !== undefined) {
        collectItems(node.props.children, items);
      }
    });
  }

  return {
    Select: ({
      children,
      value,
      onValueChange,
      disabled,
    }: {
      children?: ReactNode;
      value?: string;
      onValueChange?: (value: string) => void;
      disabled?: boolean;
    }) => {
      const items: React.ReactElement<{
        children?: ReactNode;
        value?: string;
      }>[] = [];
      collectItems(children, items);

      return (
        <select
          value={value ?? ""}
          disabled={disabled}
          onChange={(event) => onValueChange?.(event.target.value)}
        >
          {items.map((item) => (
            <SelectItem
              key={String(item.props.value)}
              value={String(item.props.value)}
            >
              {item.props.children}
            </SelectItem>
          ))}
        </select>
      );
    },
    SelectContent: () => null,
    SelectItem,
    SelectTrigger: () => null,
    SelectValue: () => null,
  };
});

import TaskCreateDrawer from "@/components/home/kanban/TaskCreateDrawer";

const scrollIntoViewMock = vi.fn();
const originalScrollIntoView = Object.getOwnPropertyDescriptor(
  HTMLElement.prototype,
  "scrollIntoView",
);

beforeAll(() => {
  HTMLElement.prototype.scrollIntoView = scrollIntoViewMock;
});

afterAll(() => {
  if (originalScrollIntoView) {
    Object.defineProperty(
      HTMLElement.prototype,
      "scrollIntoView",
      originalScrollIntoView,
    );
  } else {
    delete (HTMLElement.prototype as { scrollIntoView?: unknown })
      .scrollIntoView;
  }
});

function checklistItem(id: string, done: boolean): KanbanChecklistItem {
  return {
    id,
    taskId: "task-1",
    label: id,
    done,
    commitHash: null,
    position: 1000,
  };
}

function loadedPanel(
  updatedAt = "2026-12-29T10:00:00.000Z",
  checklist: KanbanChecklistItem[] = [],
): TaskPanelData {
  return {
    task: { ...store.task, title: "Server task", updatedAt },
    checklist,
    attachments: [],
    assignees: [],
    skillCategories: [{ id: "skill-1", name: "Frontend" }],
  };
}

describe("TaskCreateDrawer", () => {
  beforeEach(() => {
    clearTaskPanelCache();
    getTaskPanelDataMock.mockReset();
    moveTaskMock.mockReset();
    moveTaskMock.mockResolvedValue({ ok: true });
    modal.data = { taskId: "task-1" };
    store.state.tasksById["task-1"] = store.task;
    store.state.taskIdsByColumn["column-1"] = ["task-1"];
    store.state.taskIdsByColumn["column-2"] = ["task-9"];
    store.state.taskIdsByColumn["column-3"] = [];
  });

  it("opens the existing task form immediately while details load", async () => {
    let resolveRequest: (value: TaskPanelData) => void = () => undefined;
    getTaskPanelDataMock.mockReturnValue(
      new Promise<TaskPanelData>((resolve) => {
        resolveRequest = resolve;
      }),
    );

    render(<TaskCreateDrawer canManage currentUserId="user-1" />);

    expect(
      screen.getByRole("heading", { level: 2, name: "Existing task" }),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Editing:/i)).not.toBeInTheDocument();
    const titleInput = screen.getByLabelText(/Task Title/i);

    expect(titleInput).toHaveValue("Existing task");
    expect(titleInput).toBeEnabled();
    expect(screen.queryByTestId("task-panel-skeleton")).not.toBeInTheDocument();
    expect(screen.getByTestId("task-checklist")).toHaveAttribute(
      "data-loading",
      "true",
    );
    expect(screen.getByTestId("task-attachments")).toHaveAttribute(
      "data-loading",
      "true",
    );
    expect(screen.getByTestId("task-editor-skeleton")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();

    fireEvent.change(titleInput, { target: { value: "Edited while loading" } });

    resolveRequest(loadedPanel());

    await waitFor(() => {
      expect(screen.getByTestId("task-checklist")).toHaveAttribute(
        "data-loading",
        "false",
      );
    });
    expect(screen.getByLabelText(/Task Title/i)).toHaveValue(
      "Edited while loading",
    );
    expect(
      screen.queryByTestId("task-editor-skeleton"),
    ).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save" })).toBeEnabled();
  });

  it("shows the task title as the heading without an Editing pill or Column field", async () => {
    getTaskPanelDataMock.mockResolvedValue(loadedPanel());

    render(<TaskCreateDrawer canManage currentUserId="user-1" />);

    expect(
      screen.getByRole("heading", { level: 2, name: "Existing task" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("heading", { name: "Edit Task" }),
    ).not.toBeInTheDocument();
    expect(screen.queryByText(/Editing:/i)).not.toBeInTheDocument();
    expect(screen.queryByText("View only")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Column")).not.toBeInTheDocument();
    for (const combobox of screen.getAllByRole("combobox")) {
      expect(
        within(combobox).queryByRole("option", { name: "In Progress" }),
      ).not.toBeInTheDocument();
    }
    expect(
      screen.getByRole("radiogroup", { name: "Task status" }),
    ).toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByTestId("task-checklist")).toHaveAttribute(
        "data-loading",
        "false",
      );
    });
  });

  it("truncates long task titles in the panel header", async () => {
    const longTitle = "Fluid Image responsive hero section polish and spacing pass";

    store.state.tasksById["task-1"] = { ...store.task, title: longTitle };
    getTaskPanelDataMock.mockResolvedValue(loadedPanel());

    render(<TaskCreateDrawer canManage currentUserId="user-1" />);

    const heading = screen.getByRole("heading", { level: 2, name: longTitle });

    expect(heading).toHaveClass("truncate");
    expect(heading).toHaveAttribute("title", longTitle);

    await waitFor(() => {
      expect(screen.getByTestId("task-checklist")).toHaveAttribute(
        "data-loading",
        "false",
      );
    });
  });

  it("moves the task to the top of another column from the status stepper", async () => {
    getTaskPanelDataMock.mockResolvedValue(loadedPanel());

    render(<TaskCreateDrawer canManage currentUserId="user-1" />);

    const inProgress = await screen.findByRole("radio", {
      name: "In Progress",
    });

    await waitFor(() => expect(inProgress).toBeEnabled());
    expect(screen.getByRole("radio", { name: "Todo" })).toHaveAttribute(
      "aria-checked",
      "true",
    );
    expect(getCachedTaskPanel("task-1")).not.toBeNull();

    fireEvent.click(inProgress);

    await waitFor(() => {
      expect(moveTaskMock).toHaveBeenCalledWith({
        taskId: "task-1",
        toColumnId: "column-2",
        targetIndex: 0,
        beforeTaskId: null,
        afterTaskId: "task-9",
      });
    });
    await waitFor(() => {
      expect(getCachedTaskPanel("task-1")).toBeNull();
      expect(screen.getByRole("radio", { name: "In Progress" })).toBeEnabled();
    });
  });

  it("moves into an empty target column with no after anchor", async () => {
    getTaskPanelDataMock.mockResolvedValue(loadedPanel());

    render(<TaskCreateDrawer canManage currentUserId="user-1" />);

    const done = await screen.findByRole("radio", { name: "Done" });

    await waitFor(() => expect(done).toBeEnabled());

    fireEvent.click(done);

    await waitFor(() => {
      expect(moveTaskMock).toHaveBeenCalledWith({
        taskId: "task-1",
        toColumnId: "column-3",
        targetIndex: 0,
        beforeTaskId: null,
        afterTaskId: null,
      });
    });
  });

  it("does not move the task when the current status is clicked", async () => {
    getTaskPanelDataMock.mockResolvedValue(loadedPanel());

    render(<TaskCreateDrawer canManage currentUserId="user-1" />);

    const todo = await screen.findByRole("radio", { name: "Todo" });

    await waitFor(() => expect(todo).toBeEnabled());

    fireEvent.click(todo);

    expect(moveTaskMock).not.toHaveBeenCalled();
  });

  it("moves the task to the next column with the keyboard", async () => {
    getTaskPanelDataMock.mockResolvedValue(loadedPanel());

    render(<TaskCreateDrawer canManage currentUserId="user-1" />);

    const todo = await screen.findByRole("radio", { name: "Todo" });

    await waitFor(() => expect(todo).toBeEnabled());
    todo.focus();
    fireEvent.keyDown(todo, { key: "ArrowRight" });

    await waitFor(() => {
      expect(moveTaskMock).toHaveBeenCalledWith({
        taskId: "task-1",
        toColumnId: "column-2",
        targetIndex: 0,
        beforeTaskId: null,
        afterTaskId: "task-9",
      });
    });
  });

  it("lets an assigned non-manager move the task from the status stepper", async () => {
    getTaskPanelDataMock.mockResolvedValue(loadedPanel());

    render(<TaskCreateDrawer canManage={false} currentUserId="user-1" />);

    const done = await screen.findByRole("radio", { name: "Done" });

    await waitFor(() => expect(done).toBeEnabled());
    expect(screen.getByRole("button", { name: "Save" })).toBeEnabled();
    expect(screen.queryByText("View only")).not.toBeInTheDocument();

    fireEvent.click(done);

    await waitFor(() => {
      expect(moveTaskMock).toHaveBeenCalledWith({
        taskId: "task-1",
        toColumnId: "column-3",
        targetIndex: 0,
        beforeTaskId: null,
        afterTaskId: null,
      });
    });
  });

  it("moves the active mark optimistically and rolls it back when the move fails", async () => {
    getTaskPanelDataMock.mockResolvedValue(loadedPanel());
    let resolveMove: (result: { ok: boolean; error?: string }) => void =
      () => undefined;

    moveTaskMock.mockImplementation(() => {
      store.state.tasksById["task-1"] = {
        ...store.task,
        columnId: "column-2",
      };

      return new Promise<{ ok: boolean; error?: string }>((resolve) => {
        resolveMove = resolve;
      });
    });

    render(<TaskCreateDrawer canManage currentUserId="user-1" />);

    const inProgress = await screen.findByRole("radio", {
      name: "In Progress",
    });

    await waitFor(() => expect(inProgress).toBeEnabled());

    fireEvent.click(inProgress);

    await waitFor(() => {
      expect(
        screen.getByRole("radio", { name: "In Progress" }),
      ).toHaveAttribute("aria-checked", "true");
      expect(screen.getByRole("radio", { name: "Todo" })).toHaveAttribute(
        "aria-checked",
        "false",
      );
    });

    store.state.tasksById["task-1"] = store.task;
    resolveMove({ ok: false, error: "Move rejected" });

    expect(await screen.findByRole("alert")).toHaveTextContent("Move rejected");
    await waitFor(() => {
      expect(screen.getByRole("radio", { name: "Todo" })).toHaveAttribute(
        "aria-checked",
        "true",
      );
      expect(
        screen.getByRole("radio", { name: "In Progress" }),
      ).toHaveAttribute("aria-checked", "false");
    });
  });

  it("shows the default error and re-enables controls when the move promise rejects", async () => {
    getTaskPanelDataMock.mockResolvedValue(loadedPanel());
    moveTaskMock.mockRejectedValue(new Error("network"));

    render(<TaskCreateDrawer canManage currentUserId="user-1" />);

    const inProgress = await screen.findByRole("radio", {
      name: "In Progress",
    });

    await waitFor(() => expect(inProgress).toBeEnabled());

    fireEvent.click(inProgress);

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Could not move the task. Try again.",
    );
    await waitFor(() => {
      expect(screen.getByRole("radio", { name: "In Progress" })).toBeEnabled();
      expect(screen.getByRole("button", { name: "Save" })).toBeEnabled();
    });
    expect(moveTaskMock).toHaveBeenCalledTimes(1);
  });

  it("marks status controls busy while moving and surfaces move errors", async () => {
    let resolveMove: (result: { ok: boolean; error?: string }) => void =
      () => undefined;

    getTaskPanelDataMock.mockResolvedValue(loadedPanel());
    moveTaskMock.mockReturnValue(
      new Promise<{ ok: boolean; error?: string }>((resolve) => {
        resolveMove = resolve;
      }),
    );

    render(<TaskCreateDrawer canManage currentUserId="user-1" />);

    const inProgress = await screen.findByRole("radio", {
      name: "In Progress",
    });

    await waitFor(() => expect(inProgress).toBeEnabled());

    fireEvent.click(inProgress);

    const group = screen.getByRole("radiogroup", { name: "Task status" });

    await waitFor(() => {
      expect(group).toHaveAttribute("aria-busy", "true");
    });
    for (const radio of within(group).getAllByRole("radio")) {
      expect(radio).not.toBeDisabled();
    }
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();

    resolveMove({ ok: false, error: "Move rejected" });

    expect(await screen.findByRole("alert")).toHaveTextContent("Move rejected");
    await waitFor(() => {
      expect(screen.getByRole("radio", { name: "In Progress" })).toBeEnabled();
      expect(screen.getByRole("button", { name: "Save" })).toBeEnabled();
    });
    expect(moveTaskMock).toHaveBeenCalledTimes(1);
  });

  it("queues a second status move while the first is still pending", async () => {
    getTaskPanelDataMock.mockResolvedValue(loadedPanel());
    let resolveFirst: (result: { ok: boolean; error?: string }) => void =
      () => undefined;
    let resolveSecond: (result: { ok: boolean; error?: string }) => void =
      () => undefined;

    moveTaskMock
      .mockImplementationOnce(() => {
        store.state.tasksById["task-1"] = {
          ...store.task,
          columnId: "column-2",
        };
        store.state.taskIdsByColumn["column-1"] = [];
        store.state.taskIdsByColumn["column-2"] = ["task-1", "task-9"];
        store.notify();
        return new Promise<{ ok: boolean; error?: string }>((resolve) => {
          resolveFirst = resolve;
        });
      })
      .mockImplementationOnce(() => {
        store.state.tasksById["task-1"] = {
          ...store.task,
          columnId: "column-3",
        };
        store.state.taskIdsByColumn["column-2"] = ["task-9"];
        store.state.taskIdsByColumn["column-3"] = ["task-1"];
        store.notify();
        return new Promise<{ ok: boolean; error?: string }>((resolve) => {
          resolveSecond = resolve;
        });
      });

    render(<TaskCreateDrawer canManage currentUserId="user-1" />);

    const inProgress = await screen.findByRole("radio", {
      name: "In Progress",
    });
    await waitFor(() => expect(inProgress).toBeEnabled());

    fireEvent.click(inProgress);

    await waitFor(() => {
      expect(moveTaskMock).toHaveBeenCalledTimes(1);
      expect(
        screen.getByRole("radio", { name: "In Progress" }),
      ).toHaveAttribute("aria-checked", "true");
    });

    const done = screen.getByRole("radio", { name: "Done" });
    expect(done).toBeEnabled();
    fireEvent.click(done);

    await waitFor(() => {
      expect(moveTaskMock).toHaveBeenCalledTimes(2);
      expect(screen.getByRole("radio", { name: "Done" })).toHaveAttribute(
        "aria-checked",
        "true",
      );
    });

    expect(moveTaskMock).toHaveBeenNthCalledWith(1, {
      taskId: "task-1",
      toColumnId: "column-2",
      targetIndex: 0,
      beforeTaskId: null,
      afterTaskId: "task-9",
    });
    expect(moveTaskMock).toHaveBeenNthCalledWith(2, {
      taskId: "task-1",
      toColumnId: "column-3",
      targetIndex: 0,
      beforeTaskId: null,
      afterTaskId: null,
    });

    const group = screen.getByRole("radiogroup", { name: "Task status" });
    expect(group).toHaveAttribute("aria-busy", "true");
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();

    await act(async () => {
      resolveFirst({ ok: true });
      await Promise.resolve();
    });

    expect(group).toHaveAttribute("aria-busy", "true");
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();

    await act(async () => {
      resolveSecond({ ok: true });
      await Promise.resolve();
    });

    await waitFor(() => {
      expect(group).not.toHaveAttribute("aria-busy", "true");
      expect(screen.getByRole("button", { name: "Save" })).toBeEnabled();
    });
  });

  it("shows subtask progress from the loaded checklist", async () => {
    getTaskPanelDataMock.mockResolvedValue(
      loadedPanel("2026-12-29T10:00:00.000Z", [
        checklistItem("item-1", true),
        checklistItem("item-2", true),
        checklistItem("item-3", false),
      ]),
    );

    render(<TaskCreateDrawer canManage currentUserId="user-1" />);

    await waitFor(() => {
      expect(screen.getByTestId("task-checklist")).toHaveAttribute(
        "data-loading",
        "false",
      );
    });

    const progress = screen.getByRole("progressbar", {
      name: "Subtask progress",
    });
    expect(progress).toHaveAttribute("aria-valuemin", "0");
    expect(progress).toHaveAttribute("aria-valuemax", "3");
    expect(progress).toHaveAttribute("aria-valuenow", "2");
    expect(screen.getByTestId("task-status-mobile-header")).toHaveTextContent(
      "67% complete · 2 of 3 subtasks done",
    );
  });

  it("shows board subtask counts while the panel is still loading", async () => {
    store.state.tasksById["task-1"] = {
      ...store.task,
      checklistDone: 1,
      checklistTotal: 4,
    };
    let resolveRequest: (value: TaskPanelData) => void = () => undefined;
    getTaskPanelDataMock.mockReturnValue(
      new Promise<TaskPanelData>((resolve) => {
        resolveRequest = resolve;
      }),
    );

    render(<TaskCreateDrawer canManage currentUserId="user-1" />);

    const progress = screen.getByRole("progressbar", {
      name: "Subtask progress",
    });
    expect(progress).toHaveAttribute("aria-valuemax", "4");
    expect(progress).toHaveAttribute("aria-valuenow", "1");
    expect(screen.getByTestId("task-status-mobile-header")).toHaveTextContent(
      "25% complete · 1 of 4 subtasks done",
    );

    resolveRequest(loadedPanel());

    await waitFor(() => {
      expect(screen.getByTestId("task-checklist")).toHaveAttribute(
        "data-loading",
        "false",
      );
    });
    expect(
      screen.queryByRole("progressbar", { name: "Subtask progress" }),
    ).not.toBeInTheDocument();
    expect(screen.getByTestId("task-status-mobile-header")).toHaveTextContent(
      "No subtasks yet",
    );
  });

  it("keeps board subtask counts when panel details fail to load", async () => {
    store.state.tasksById["task-1"] = {
      ...store.task,
      checklistDone: 2,
      checklistTotal: 5,
    };
    getTaskPanelDataMock.mockRejectedValue(new Error("network"));

    render(<TaskCreateDrawer canManage currentUserId="user-1" />);

    expect(
      await screen.findByText("Could not load task details. Try again."),
    ).toBeInTheDocument();

    const progress = screen.getByRole("progressbar", {
      name: "Subtask progress",
    });
    expect(progress).toHaveAttribute("aria-valuemax", "5");
    expect(progress).toHaveAttribute("aria-valuenow", "2");
    expect(screen.getByTestId("task-status-mobile-header")).toHaveTextContent(
      "40% complete · 2 of 5 subtasks done",
    );
  });

  it("shows the current status with disabled controls for view-only users", async () => {
    getTaskPanelDataMock.mockResolvedValue(loadedPanel());

    render(<TaskCreateDrawer canManage={false} currentUserId="viewer-1" />);

    expect(
      screen.getByRole("heading", { level: 2, name: "Existing task" }),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Editing:/i)).not.toBeInTheDocument();
    expect(screen.getByText("View only")).toBeInTheDocument();
    expect(screen.getByText("Task details")).toHaveClass("sr-only");

    const group = screen.getByRole("radiogroup", { name: "Task status" });

    expect(group).toBeInTheDocument();
    expect(group).toHaveClass("opacity-70");
    expect(screen.getByRole("radio", { name: "Todo" })).toHaveAttribute(
      "aria-checked",
      "true",
    );

    await waitFor(() => {
      expect(screen.getByTestId("task-checklist")).toHaveAttribute(
        "data-loading",
        "false",
      );
    });
    for (const radio of within(group).getAllByRole("radio")) {
      expect(radio).toBeDisabled();
    }

    fireEvent.click(screen.getByRole("radio", { name: "In Progress" }));

    expect(moveTaskMock).not.toHaveBeenCalled();
    expect(
      screen.queryByRole("button", { name: "Save" }),
    ).not.toBeInTheDocument();
  });

  it("keeps the create heading and target column without a status stepper", async () => {
    modal.data = { columnId: "column-1" };
    getTaskPanelDataMock.mockResolvedValue({
      task: null,
      checklist: [],
      attachments: [],
      assignees: [],
      skillCategories: [{ id: "skill-1", name: "Frontend" }],
    });

    render(<TaskCreateDrawer canManage currentUserId="user-1" />);

    expect(
      screen.getByRole("heading", { level: 2, name: "Add New Task" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Adding to: Todo")).toBeInTheDocument();
    expect(
      screen.queryByRole("radiogroup", { name: "Task status" }),
    ).not.toBeInTheDocument();
    expect(screen.queryByText(/Editing:/i)).not.toBeInTheDocument();
    expect(screen.queryByText("View only")).not.toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Create Task" }),
    ).toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByTestId("task-checklist")).toHaveAttribute(
        "data-loading",
        "false",
      );
    });
  });
});
