import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { useKanbanMobileUiStore } from "@/hooks/global/use-kanban-mobile-ui";

const mocks = vi.hoisted(() => ({
  state: { filtering: false },
}));

vi.mock("@/providers/home/kanban/KanbanStoreProvider", () => ({
  useKanbanStore: (selector: (state: typeof mocks.state) => unknown) =>
    selector(mocks.state),
}));

vi.mock("@codevs/ui", () => ({
  cn: (...values: unknown[]) => values.filter(Boolean).join(" "),
}));

import KanbanSearchButton from "@/components/home/kanban/KanbanSearchButton";

describe("KanbanSearchButton", () => {
  beforeEach(() => {
    mocks.state.filtering = false;
    useKanbanMobileUiStore.setState({ searchQuery: "" });
  });

  it("renders a collapsed search button without the inline input", () => {
    render(<KanbanSearchButton />);

    const button = screen.getByRole("button", { name: "Search tasks" });

    expect(button).toHaveTextContent("Search");
    expect(button).toHaveAttribute("aria-expanded", "false");
    expect(button).not.toHaveAttribute("aria-controls");
    expect(button).toHaveAttribute("aria-busy", "false");
    expect(button).toHaveAttribute("title", "Search tasks");
    expect(button).not.toHaveClass("bg-gray-100");
    expect(button.querySelector("svg")).not.toHaveClass("animate-spin");
    expect(
      screen.queryByRole("searchbox", { name: "Search tasks by name" }),
    ).not.toBeInTheDocument();
  });

  it("opens the inline input, focuses it, and writes to the global search store", () => {
    render(<KanbanSearchButton />);

    const button = screen.getByRole("button", { name: "Search tasks" });
    fireEvent.click(button);

    const input = screen.getByRole("searchbox", {
      name: "Search tasks by name",
    });

    expect(button).toHaveAttribute("aria-expanded", "true");
    expect(button).toHaveAttribute("aria-controls", input.id);
    expect(button).toHaveAttribute("title", "Search tasks");
    expect(input).toHaveAttribute("placeholder", "Search tasks by name");
    expect(input).toHaveFocus();

    fireEvent.change(input, { target: { value: "ship mobile" } });
    expect(useKanbanMobileUiStore.getState().searchQuery).toBe("ship mobile");
    expect(input).toHaveValue("ship mobile");

    act(() => {
      useKanbanMobileUiStore.setState({ searchQuery: "draft" });
    });
    expect(input).toHaveValue("draft");
  });

  it("clears the query from inside the input and keeps the field open", () => {
    useKanbanMobileUiStore.setState({ searchQuery: "ship" });
    render(<KanbanSearchButton />);

    fireEvent.click(screen.getByRole("button", { name: "Search tasks" }));
    const input = screen.getByRole("searchbox", {
      name: "Search tasks by name",
    });

    expect(input).toHaveValue("ship");
    fireEvent.click(screen.getByRole("button", { name: "Clear search" }));

    expect(useKanbanMobileUiStore.getState().searchQuery).toBe("");
    expect(input).toHaveValue("");
    expect(
      screen.queryByRole("button", { name: "Clear search" }),
    ).not.toBeInTheDocument();
    expect(input).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Search tasks" }),
    ).toHaveAttribute("aria-expanded", "true");
  });

  it("keeps a whitespace-only query inactive while still offering the clear control", () => {
    useKanbanMobileUiStore.setState({ searchQuery: "   " });
    render(<KanbanSearchButton />);

    const button = screen.getByRole("button", { name: "Search tasks" });

    expect(button).toHaveAttribute("title", "Search tasks");
    expect(button).not.toHaveAttribute("aria-describedby");
    expect(button).not.toHaveClass("bg-gray-100");
    expect(
      button.querySelector('[data-search-active="true"]'),
    ).not.toBeInTheDocument();
    expect(screen.queryByText("Search active")).not.toBeInTheDocument();

    fireEvent.click(button);
    const input = screen.getByRole("searchbox", {
      name: "Search tasks by name",
    });

    expect(input).toHaveValue("   ");
    expect(button).toHaveAttribute("title", "Search tasks");
    expect(button).not.toHaveAttribute("aria-describedby");
    expect(
      button.querySelector('[data-search-active="true"]'),
    ).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Clear search" }));

    expect(useKanbanMobileUiStore.getState().searchQuery).toBe("");
    expect(input).toHaveValue("");
    expect(
      screen.queryByRole("button", { name: "Clear search" }),
    ).not.toBeInTheDocument();
  });

  it("exposes an accessible active-search description while keeping the Search tasks name", () => {
    useKanbanMobileUiStore.setState({ searchQuery: "  ship  " });
    render(<KanbanSearchButton />);

    const button = screen.getByRole("button", { name: "Search tasks" });
    const describedBy = button.getAttribute("aria-describedby");

    expect(describedBy).toBe("kanban-search-active");
    const description = document.getElementById(describedBy ?? "");
    expect(description).toHaveTextContent("Search active");
    expect(description).toHaveClass("sr-only");
    expect(button).toHaveAttribute("title", "Search tasks (active search)");
    expect(button).toHaveClass("bg-gray-100", "text-gray-900");
    expect(
      button.querySelector('[data-search-active="true"]'),
    ).toBeInTheDocument();
  });

  it("closes on Escape, returns focus to the button, and keeps the query active", () => {
    render(<KanbanSearchButton />);

    const button = screen.getByRole("button", { name: "Search tasks" });
    fireEvent.click(button);
    const input = screen.getByRole("searchbox", {
      name: "Search tasks by name",
    });
    fireEvent.change(input, { target: { value: "ship" } });
    fireEvent.keyDown(input, { key: "Escape" });

    expect(
      screen.queryByRole("searchbox", { name: "Search tasks by name" }),
    ).not.toBeInTheDocument();
    expect(button).toHaveAttribute("aria-expanded", "false");
    expect(button).not.toHaveAttribute("aria-controls");
    expect(button).toHaveFocus();
    expect(useKanbanMobileUiStore.getState().searchQuery).toBe("ship");
    expect(button).toHaveAttribute("title", "Search tasks (active search)");
    expect(button).toHaveClass("bg-gray-100", "text-gray-900");
    expect(button.querySelector('[data-search-active="true"]')).toBeInTheDocument();
  });

  it("toggles the input closed with the button and hints at an active query while closed", () => {
    useKanbanMobileUiStore.setState({ searchQuery: "ship" });
    render(<KanbanSearchButton />);

    const button = screen.getByRole("button", { name: "Search tasks" });

    expect(button).toHaveAttribute("aria-expanded", "false");
    expect(button).toHaveAttribute("title", "Search tasks (active search)");
    expect(button).toHaveClass(
      "bg-gray-100",
      "text-gray-900",
      "dark:bg-[color:var(--cb-glass-hover)]",
      "dark:text-[color:var(--cb-white)]",
    );
    expect(button.querySelector('[data-search-active="true"]')).toBeInTheDocument();
    expect(
      screen.queryByRole("searchbox", { name: "Search tasks by name" }),
    ).not.toBeInTheDocument();

    fireEvent.click(button);
    const input = screen.getByRole("searchbox", {
      name: "Search tasks by name",
    });
    expect(input).toHaveValue("ship");

    fireEvent.click(button);
    expect(
      screen.queryByRole("searchbox", { name: "Search tasks by name" }),
    ).not.toBeInTheDocument();
    expect(button).toHaveAttribute("aria-expanded", "false");
    expect(useKanbanMobileUiStore.getState().searchQuery).toBe("ship");
    expect(button).toHaveFocus();
  });

  it("shows busy state from store filtering and restores the idle icon", () => {
    useKanbanMobileUiStore.setState({ searchQuery: "build" });
    mocks.state.filtering = true;

    const { rerender } = render(<KanbanSearchButton />);
    const button = screen.getByRole("button", { name: "Search tasks" });

    expect(button).toHaveAttribute("aria-busy", "true");
    expect(button.querySelector("svg")).toHaveClass("animate-spin");
    expect(button.querySelectorAll("svg")).toHaveLength(1);
    expect(button.querySelector('[data-search-active="true"]')).toBeInTheDocument();

    mocks.state.filtering = false;
    rerender(<KanbanSearchButton />);

    expect(button).toHaveAttribute("aria-busy", "false");
    expect(button.querySelector("svg")).not.toHaveClass("animate-spin");
    expect(button.querySelectorAll("svg")).toHaveLength(1);
  });
});
