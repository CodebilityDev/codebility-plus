import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { KanbanTaskFilters } from "@/types/home/kanban/kanban";
import { EMPTY_KANBAN_TASK_FILTERS } from "@/utils/home/kanban/filters";

const mocks = vi.hoisted(() => {
  function createFilters(): KanbanTaskFilters {
    return {
      search: "",
      assigneeId: null,
      priority: null,
      difficulty: null,
      type: null,
      skillCategoryId: null,
    };
  }

  return {
    onOpen: vi.fn(),
    state: {
      filters: createFilters(),
      filtering: false,
    },
  };
});

vi.mock("@/hooks/global/use-modal", () => ({
  useModal: (selector: (state: { onOpen: typeof mocks.onOpen }) => unknown) =>
    selector({ onOpen: mocks.onOpen }),
}));

vi.mock("@/providers/home/kanban/KanbanStoreProvider", () => ({
  useKanbanStore: (selector: (state: typeof mocks.state) => unknown) =>
    selector(mocks.state),
}));

vi.mock("@codevs/ui", () => ({
  cn: (...values: unknown[]) => values.filter(Boolean).join(" "),
}));

import KanbanFiltersButton from "@/components/home/kanban/KanbanFiltersButton";

describe("KanbanFiltersButton", () => {
  beforeEach(() => {
    mocks.onOpen.mockReset();
    mocks.state.filters = { ...EMPTY_KANBAN_TASK_FILTERS };
    mocks.state.filtering = false;
  });

  it("renders the compact icon variant and opens the filters drawer", () => {
    render(<KanbanFiltersButton />);

    const button = screen.getByRole("button", { name: "Filter tasks" });

    expect(button).toHaveClass("h-9", "w-9");
    expect(button).toHaveAttribute("aria-haspopup", "dialog");
    expect(button).toHaveAttribute("aria-busy", "false");
    expect(button).toHaveAttribute("title", "Filter tasks");
    expect(button).toHaveTextContent("");
    expect(button.querySelector("svg")).toBeInTheDocument();
    expect(button.querySelector("svg")).not.toHaveClass("animate-spin");
    expect(screen.queryByText("Filters")).not.toBeInTheDocument();
    expect(screen.queryByText("0")).not.toBeInTheDocument();

    fireEvent.click(button);
    expect(mocks.onOpen).toHaveBeenCalledWith("kanbanFiltersDrawer");
  });

  it("renders the labeled variant and opens the filters drawer", () => {
    render(<KanbanFiltersButton variant="labeled" />);

    const button = screen.getByRole("button", { name: "Filter tasks" });

    expect(button).toHaveTextContent("Filters");
    expect(button).not.toHaveAttribute("aria-busy", "true");

    fireEvent.click(button);
    expect(mocks.onOpen).toHaveBeenCalledWith("kanbanFiltersDrawer");
  });

  it("shows the active count badge and theme-aware active styling", () => {
    mocks.state.filters = {
      ...EMPTY_KANBAN_TASK_FILTERS,
      search: "build",
      priority: "high",
      assigneeId: "unassigned",
    };

    const { rerender } = render(<KanbanFiltersButton />);
    const iconButton = screen.getByRole("button", { name: "Filter tasks" });

    expect(within(iconButton).getByText("3")).toBeInTheDocument();
    expect(iconButton).toHaveAttribute("title", "Filter tasks (3 active)");
    expect(iconButton).toHaveClass(
      "bg-gray-100",
      "text-gray-900",
      "dark:bg-[color:var(--cb-glass-hover)]",
      "dark:text-[color:var(--cb-white)]",
    );

    rerender(<KanbanFiltersButton variant="labeled" />);
    const labeledButton = screen.getByRole("button", { name: "Filter tasks" });

    expect(within(labeledButton).getByText("Filters")).toBeInTheDocument();
    expect(within(labeledButton).getByText("3")).toBeInTheDocument();
    expect(labeledButton).toHaveAttribute("title", "Filter tasks (3 active)");
    expect(labeledButton).toHaveClass(
      "bg-gray-100",
      "text-gray-900",
      "dark:bg-[color:var(--cb-glass-hover)]",
      "dark:text-[color:var(--cb-white)]",
    );
  });

  it("uses idle styling when no filters are active", () => {
    render(<KanbanFiltersButton variant="labeled" />);

    const button = screen.getByRole("button", { name: "Filter tasks" });

    expect(button).toHaveAttribute("title", "Filter tasks");
    expect(button).toHaveClass(
      "text-gray-500",
      "dark:text-[color:var(--cb-w60)]",
      "hover:bg-gray-100",
    );
    expect(button).not.toHaveClass("bg-gray-100");
    expect(screen.queryByText("0")).not.toBeInTheDocument();
  });

  it("marks the button busy and shows a spinner while filtering", () => {
    mocks.state.filters = {
      ...EMPTY_KANBAN_TASK_FILTERS,
      search: "build",
      priority: "high",
    };
    mocks.state.filtering = true;

    const { rerender } = render(<KanbanFiltersButton />);
    const button = screen.getByRole("button", { name: "Filter tasks" });

    expect(button).toHaveAttribute("aria-busy", "true");
    expect(button).toHaveAttribute("title", "Filter tasks (2 active)");
    expect(within(button).getByText("2")).toBeInTheDocument();
    expect(button.querySelector("svg")).toHaveClass("animate-spin");
    expect(button.querySelectorAll("svg")).toHaveLength(1);

    mocks.state.filtering = false;
    rerender(<KanbanFiltersButton />);
    expect(button).toHaveAttribute("aria-busy", "false");
    expect(button.querySelector("svg")).not.toHaveClass("animate-spin");
    expect(within(button).getByText("2")).toBeInTheDocument();
  });
});
