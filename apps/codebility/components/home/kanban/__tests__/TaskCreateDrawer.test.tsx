import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type {
  InputHTMLAttributes,
  LabelHTMLAttributes,
  ReactNode,
} from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { KanbanTask, TaskPanelData } from "@/types/home/kanban/kanban";
import { clearTaskPanelCache } from "@/utils/home/kanban/task-panel-cache";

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

  return {
    getTaskPanelDataMock: vi.fn(),
    moveTaskMock: vi.fn(),
    modal: {
      isOpen: true,
      data: { taskId: "task-1" },
      onClose: () => undefined,
      onOpen: () => undefined,
    },
    store: {
      task,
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
        },
        columnOrder: ["column-1", "column-2"],
        taskIdsByColumn: { "column-1": ["task-1"], "column-2": ["task-9"] },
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

vi.mock("@/providers/home/kanban/KanbanStoreProvider", () => {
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
      selector(store.state),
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
  DrawerDescription: ({ children }: { children?: ReactNode }) => <p>{children}</p>,
  DrawerHeader: ({ children }: { children?: ReactNode }) => <div>{children}</div>,
  DrawerTitle: ({ children }: { children?: ReactNode }) => <h2>{children}</h2>,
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

function loadedPanel(updatedAt = "2026-12-29T10:00:00.000Z"): TaskPanelData {
  return {
    task: { ...store.task, title: "Server task", updatedAt },
    checklist: [],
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
  });

  it("opens the existing task form immediately while details load", async () => {
    let resolveRequest: (value: TaskPanelData) => void = () => undefined;
    getTaskPanelDataMock.mockReturnValue(
      new Promise<TaskPanelData>((resolve) => {
        resolveRequest = resolve;
      }),
    );

    render(<TaskCreateDrawer canManage currentUserId="user-1" />);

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

  it("moves the task to the top of another column from the panel", async () => {
    getTaskPanelDataMock.mockResolvedValue(loadedPanel());

    render(<TaskCreateDrawer canManage currentUserId="user-1" />);

    const columnSelect = screen
      .getAllByRole("combobox")
      .find((select) =>
        within(select).queryByRole("option", { name: "In Progress" }),
      );

    expect(columnSelect).toBeDefined();

    if (!columnSelect) throw new Error("Column select not found");

    fireEvent.change(columnSelect, { target: { value: "column-2" } });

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
});
