import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { useKanbanMobileUiStore } from "@/hooks/global/use-kanban-mobile-ui";
import type {
  KanbanFilterOptions,
  KanbanTaskFilters,
} from "@/types/home/kanban/kanban";
import {
  EMPTY_KANBAN_TASK_FILTERS,
  UNASSIGNED_ASSIGNEE_FILTER,
} from "@/utils/home/kanban/filters";

const mocks = vi.hoisted(() => {
  const options = {
    assignees: [
      {
        id: "member-1",
        firstName: "Ada",
        lastName: "Lovelace",
        imageUrl: null,
        displayPosition: "Frontend Developer",
        username: "ada",
      },
      {
        id: "member-2",
        firstName: "Grace",
        lastName: "Hopper",
        imageUrl: null,
        displayPosition: null,
        username: null,
      },
    ],
    skillCategories: [
      { id: "skill-1", name: "Frontend" },
      { id: "skill-2", name: "Backend" },
    ],
  } satisfies KanbanFilterOptions;

  const state = {
    projectId: "project-1",
    filters: {
      search: "",
      assigneeId: null,
      priority: null,
      difficulty: null,
      type: null,
      skillCategoryId: null,
    } as KanbanTaskFilters,
    filtering: false,
    taskTotalsByColumn: {
      todo: { cards: 5, points: 100 },
      doing: { cards: 2, points: 40 },
      done: { cards: 1, points: 20 },
    } as Record<string, { cards: number; points: number }>,
  };

  return {
    options,
    state,
    api: { setFilter: vi.fn(), clearFilters: vi.fn() },
    modal: { isOpen: true, onClose: vi.fn() },
    getKanbanFilterOptions: vi.fn(),
  };
});

vi.mock("@/actions/home/kanban/filters", () => ({
  getKanbanFilterOptions: mocks.getKanbanFilterOptions,
}));

vi.mock("@/hooks/global/use-modal", () => ({
  useModal: (selector: (state: typeof mocks.modal) => unknown) =>
    selector(mocks.modal),
}));

vi.mock("@/providers/home/kanban/KanbanStoreProvider", () => ({
  useKanbanStore: (selector: (state: typeof mocks.state) => unknown) =>
    selector(mocks.state),
  useKanbanStoreApi: () => mocks.api,
}));

vi.mock("@codevs/ui", () => ({
  cn: (...values: unknown[]) => values.filter(Boolean).join(" "),
}));

vi.mock("@codevs/ui/sheet", () => ({
  Sheet: ({
    open,
    onOpenChange,
    children,
  }: {
    open: boolean;
    onOpenChange?: (open: boolean) => void;
    children?: ReactNode;
  }) =>
    open ? (
      <div>
        <button type="button" onClick={() => onOpenChange?.(false)}>
          Dismiss sheet
        </button>
        {children}
      </div>
    ) : null,
  SheetContent: ({
    children,
    side,
  }: {
    children?: ReactNode;
    side?: string;
  }) => (
    <div role="dialog" data-side={side}>
      {children}
    </div>
  ),
  SheetDescription: ({ children }: { children?: ReactNode }) => (
    <p>{children}</p>
  ),
  SheetHeader: ({ children }: { children?: ReactNode }) => (
    <div>{children}</div>
  ),
  SheetTitle: ({ children }: { children?: ReactNode }) => <h2>{children}</h2>,
}));

import KanbanFiltersDrawer from "@/components/home/kanban/KanbanFiltersDrawer";

function renderOpenDrawer() {
  return render(<KanbanFiltersDrawer />);
}

describe("KanbanFiltersDrawer", () => {
  beforeEach(() => {
    mocks.state.projectId = "project-1";
    mocks.state.filters = { ...EMPTY_KANBAN_TASK_FILTERS };
    mocks.state.filtering = false;
    mocks.state.taskTotalsByColumn = {
      todo: { cards: 5, points: 100 },
      doing: { cards: 2, points: 40 },
      done: { cards: 1, points: 20 },
    };
    mocks.modal.isOpen = true;
    mocks.modal.onClose.mockReset();
    mocks.api.setFilter.mockReset();
    mocks.api.clearFilters.mockReset();
    mocks.getKanbanFilterOptions.mockReset().mockResolvedValue(mocks.options);
    useKanbanMobileUiStore.setState({ searchQuery: "" });
  });

  it("renders every filter field with its options and loads options once", async () => {
    renderOpenDrawer();

    expect(screen.getByRole("dialog")).toHaveAttribute("data-side", "right");
    expect(screen.getByRole("heading", { name: "Filters" })).toBeInTheDocument();
    expect(
      screen.getByText("Results update as filters change."),
    ).toBeInTheDocument();

    const search = screen.getByRole("searchbox", {
      name: "Search tasks by name",
    });
    expect(search).toHaveAttribute("placeholder", "Search tasks by name");

    const assignee = screen.getByRole("combobox", { name: "Assignee" });
    const priority = screen.getByRole("combobox", { name: "Priority" });
    const difficulty = screen.getByRole("combobox", { name: "Difficulty" });
    const taskType = screen.getByRole("combobox", { name: "Task Type" });
    const skillCategory = screen.getByRole("combobox", { name: "Skill Category" });

    expect(
      within(assignee).getByRole("option", { name: "All assignees" }),
    ).toHaveValue("");
    expect(
      within(assignee).getByRole("option", { name: "Unassigned" }),
    ).toHaveValue(UNASSIGNED_ASSIGNEE_FILTER);

    expect(
      within(priority).getByRole("option", { name: "All priorities" }),
    ).toHaveValue("");
    for (const level of ["urgent", "high", "medium", "low"]) {
      const label = level.charAt(0).toUpperCase() + level.slice(1);
      expect(
        within(priority).getByRole("option", { name: label }),
      ).toHaveValue(level);
    }

    expect(
      within(difficulty).getByRole("option", { name: "All difficulties" }),
    ).toHaveValue("");
    for (const level of ["easy", "medium", "hard", "expert", "legendary"]) {
      const label = level.charAt(0).toUpperCase() + level.slice(1);
      expect(
        within(difficulty).getByRole("option", { name: label }),
      ).toHaveValue(level);
    }

    expect(
      within(taskType).getByRole("option", { name: "All task types" }),
    ).toHaveValue("");
    for (const [value, label] of [
      ["FEATURE", "Feature"],
      ["BUG", "Bug"],
      ["IMPROVEMENT", "Improvement"],
      ["DOCUMENTATION", "Documentation"],
    ] as const) {
      expect(
        within(taskType).getByRole("option", { name: label }),
      ).toHaveValue(value);
    }

    expect(
      within(skillCategory).getByRole("option", { name: "All skill categories" }),
    ).toHaveValue("");
    expect(mocks.getKanbanFilterOptions).toHaveBeenCalledTimes(1);
    expect(mocks.getKanbanFilterOptions).toHaveBeenCalledWith("project-1");

    expect(await screen.findByRole("option", { name: "Ada Lovelace" })).toHaveValue(
      "member-1",
    );
    expect(screen.getByRole("option", { name: "Grace Hopper" })).toHaveValue(
      "member-2",
    );
    expect(screen.getByRole("option", { name: "Frontend" })).toHaveValue(
      "skill-1",
    );
    expect(screen.getByRole("option", { name: "Backend" })).toHaveValue(
      "skill-2",
    );

    fireEvent.change(search, { target: { value: "ship" } });
    expect(useKanbanMobileUiStore.getState().searchQuery).toBe("ship");
    expect(mocks.getKanbanFilterOptions).toHaveBeenCalledTimes(1);
  });

  it("renders nothing and skips fetching options while closed", () => {
    mocks.modal.isOpen = false;

    const { container } = render(<KanbanFiltersDrawer />);

    expect(container).toBeEmptyDOMElement();
    expect(mocks.getKanbanFilterOptions).not.toHaveBeenCalled();
  });

  it("keeps cached options when closed and reopened", async () => {
    const { rerender } = renderOpenDrawer();

    expect(await screen.findByRole("option", { name: "Ada Lovelace" })).toBeInTheDocument();

    mocks.modal.isOpen = false;
    rerender(<KanbanFiltersDrawer />);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(mocks.getKanbanFilterOptions).toHaveBeenCalledTimes(1);

    mocks.modal.isOpen = true;
    rerender(<KanbanFiltersDrawer />);
    expect(screen.getByRole("option", { name: "Ada Lovelace" })).toBeInTheDocument();
    expect(mocks.getKanbanFilterOptions).toHaveBeenCalledTimes(1);
  });

  it("writes the search text to the global store and clears it", () => {
    renderOpenDrawer();

    const search = screen.getByRole("searchbox", {
      name: "Search tasks by name",
    });

    fireEvent.change(search, { target: { value: "ship mobile" } });
    expect(useKanbanMobileUiStore.getState().searchQuery).toBe("ship mobile");
    expect(search).toHaveValue("ship mobile");

    fireEvent.click(screen.getByRole("button", { name: "Clear search" }));
    expect(useKanbanMobileUiStore.getState().searchQuery).toBe("");
    expect(search).toHaveValue("");
    expect(
      screen.queryByRole("button", { name: "Clear search" }),
    ).not.toBeInTheDocument();

    fireEvent.change(search, { target: { value: "draft" } });
    fireEvent.change(search, { target: { value: "" } });
    expect(useKanbanMobileUiStore.getState().searchQuery).toBe("");
  });

  it("calls setFilter with each field value and resets cleared fields to null", async () => {
    renderOpenDrawer();

    await screen.findByRole("option", { name: "Ada Lovelace" });

    const assignee = screen.getByRole("combobox", { name: "Assignee" });
    const priority = screen.getByRole("combobox", { name: "Priority" });
    const difficulty = screen.getByRole("combobox", { name: "Difficulty" });
    const taskType = screen.getByRole("combobox", { name: "Task Type" });
    const skillCategory = screen.getByRole("combobox", { name: "Skill Category" });

    fireEvent.change(assignee, { target: { value: "member-1" } });
    expect(mocks.api.setFilter).toHaveBeenLastCalledWith("assigneeId", "member-1");
    fireEvent.change(assignee, { target: { value: UNASSIGNED_ASSIGNEE_FILTER } });
    expect(mocks.api.setFilter).toHaveBeenLastCalledWith(
      "assigneeId",
      UNASSIGNED_ASSIGNEE_FILTER,
    );
    fireEvent.change(assignee, { target: { value: "" } });
    expect(mocks.api.setFilter).toHaveBeenLastCalledWith("assigneeId", null);

    fireEvent.change(priority, { target: { value: "urgent" } });
    expect(mocks.api.setFilter).toHaveBeenLastCalledWith("priority", "urgent");
    fireEvent.change(priority, { target: { value: "" } });
    expect(mocks.api.setFilter).toHaveBeenLastCalledWith("priority", null);

    fireEvent.change(difficulty, { target: { value: "hard" } });
    expect(mocks.api.setFilter).toHaveBeenLastCalledWith("difficulty", "hard");
    fireEvent.change(difficulty, { target: { value: "" } });
    expect(mocks.api.setFilter).toHaveBeenLastCalledWith("difficulty", null);

    fireEvent.change(taskType, { target: { value: "BUG" } });
    expect(mocks.api.setFilter).toHaveBeenLastCalledWith("type", "BUG");
    fireEvent.change(taskType, { target: { value: "" } });
    expect(mocks.api.setFilter).toHaveBeenLastCalledWith("type", null);

    fireEvent.change(skillCategory, { target: { value: "skill-2" } });
    expect(mocks.api.setFilter).toHaveBeenLastCalledWith(
      "skillCategoryId",
      "skill-2",
    );
    fireEvent.change(skillCategory, { target: { value: "" } });
    expect(mocks.api.setFilter).toHaveBeenLastCalledWith(
      "skillCategoryId",
      null,
    );
  });

  it("reflects the store filter values in the selects", async () => {
    mocks.state.filters = {
      ...EMPTY_KANBAN_TASK_FILTERS,
      search: "ship",
      assigneeId: "member-2",
      priority: "high",
      difficulty: "expert",
      type: "FEATURE",
      skillCategoryId: "skill-1",
    };
    useKanbanMobileUiStore.setState({ searchQuery: "ship" });

    renderOpenDrawer();

    await screen.findByRole("option", { name: "Ada Lovelace" });

    expect(screen.getByRole("combobox", { name: "Assignee" })).toHaveValue(
      "member-2",
    );
    expect(screen.getByRole("combobox", { name: "Priority" })).toHaveValue("high");
    expect(screen.getByRole("combobox", { name: "Difficulty" })).toHaveValue(
      "expert",
    );
    expect(screen.getByRole("combobox", { name: "Task Type" })).toHaveValue(
      "FEATURE",
    );
    expect(screen.getByRole("combobox", { name: "Skill Category" })).toHaveValue(
      "skill-1",
    );
    expect(screen.getByRole("searchbox", { name: "Search tasks by name" })).toHaveValue(
      "ship",
    );
  });

  it("shows the summed result count and the updating status while filtering", async () => {
    const { rerender } = renderOpenDrawer();

    await screen.findByRole("option", { name: "Ada Lovelace" });
    expect(screen.getByText("Showing 8 tasks")).toBeInTheDocument();
    expect(screen.queryByText("Updating tasks...")).not.toBeInTheDocument();

    mocks.state.filtering = true;
    rerender(<KanbanFiltersDrawer />);
    const updating = screen.getByText("Updating tasks...");
    expect(updating).toHaveAttribute("role", "status");
    expect(updating.querySelector("svg")).toHaveClass("animate-spin");

    mocks.state.filtering = false;
    mocks.state.taskTotalsByColumn = { todo: { cards: 1, points: 10 } };
    rerender(<KanbanFiltersDrawer />);
    expect(screen.getByText("Showing 1 task")).toBeInTheDocument();
    expect(screen.queryByText("Updating tasks...")).not.toBeInTheDocument();
    expect(mocks.getKanbanFilterOptions).toHaveBeenCalledTimes(1);
  });

  it("shows the active filter count and clears search before clearing store filters", async () => {
    mocks.state.filters = {
      ...EMPTY_KANBAN_TASK_FILTERS,
      search: "ship",
      priority: "high",
      assigneeId: UNASSIGNED_ASSIGNEE_FILTER,
    };
    useKanbanMobileUiStore.setState({ searchQuery: "ship" });

    const { rerender } = renderOpenDrawer();

    await screen.findByRole("option", { name: "Ada Lovelace" });
    expect(screen.getByText("3 active filters")).toBeInTheDocument();

    const clearAll = screen.getByRole("button", { name: "Clear all" });
    expect(clearAll).toBeEnabled();

    let searchAtClear: string | null = null;
    mocks.api.clearFilters.mockImplementation(() => {
      searchAtClear = useKanbanMobileUiStore.getState().searchQuery;
    });

    fireEvent.click(clearAll);
    expect(useKanbanMobileUiStore.getState().searchQuery).toBe("");
    expect(searchAtClear).toBe("");
    expect(mocks.api.clearFilters).toHaveBeenCalledTimes(1);

    mocks.state.filters = { ...EMPTY_KANBAN_TASK_FILTERS, priority: "high" };
    rerender(<KanbanFiltersDrawer />);
    expect(screen.getByText("1 active filter")).toBeInTheDocument();

    mocks.state.filters = { ...EMPTY_KANBAN_TASK_FILTERS };
    rerender(<KanbanFiltersDrawer />);
    expect(screen.getByText("0 active filters")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Clear all" })).toBeDisabled();
  });

  it("shows a loading state for options and then renders the assignees", async () => {
    let resolveOptions: (value: KanbanFilterOptions) => void = () => undefined;
    mocks.getKanbanFilterOptions.mockReturnValue(
      new Promise<KanbanFilterOptions>((resolve) => {
        resolveOptions = resolve;
      }),
    );

    renderOpenDrawer();

    const loading = screen.getByText("Loading filter options...");
    expect(loading).toHaveAttribute("role", "status");
    expect(loading.querySelector("svg")).toHaveClass("animate-spin");
    expect(
      screen.queryByRole("option", { name: "Ada Lovelace" }),
    ).not.toBeInTheDocument();

    await act(async () => {
      resolveOptions(mocks.options);
      await Promise.resolve();
    });

    expect(await screen.findByRole("option", { name: "Ada Lovelace" })).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.queryByText("Loading filter options...")).not.toBeInTheDocument();
    });
    expect(mocks.getKanbanFilterOptions).toHaveBeenCalledTimes(1);
  });

  it("shows an options error and retries when asked", async () => {
    mocks.getKanbanFilterOptions
      .mockRejectedValueOnce(new Error("options failed"))
      .mockResolvedValueOnce(mocks.options);

    renderOpenDrawer();

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Could not load filter options.");
    expect(mocks.getKanbanFilterOptions).toHaveBeenCalledTimes(1);
    expect(
      screen.queryByRole("option", { name: "Ada Lovelace" }),
    ).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Try again" }));

    expect(await screen.findByRole("option", { name: "Ada Lovelace" })).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    });
    expect(mocks.getKanbanFilterOptions).toHaveBeenCalledTimes(2);
    expect(mocks.getKanbanFilterOptions).toHaveBeenLastCalledWith("project-1");
  });

  it("closes through the close button and the sheet change handler", async () => {
    renderOpenDrawer();

    await screen.findByRole("option", { name: "Ada Lovelace" });

    fireEvent.click(screen.getByRole("button", { name: "Close filters" }));
    expect(mocks.modal.onClose).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: "Dismiss sheet" }));
    expect(mocks.modal.onClose).toHaveBeenCalledTimes(2);
  });
});
