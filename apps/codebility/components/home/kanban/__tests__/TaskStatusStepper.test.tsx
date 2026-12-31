import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import TaskStatusStepper from "@/components/home/kanban/TaskStatusStepper";

const columns = [
  { id: "column-1", name: "Todo", color: "default" as const },
  { id: "column-2", name: "In Progress", color: "blue" as const },
  { id: "column-3", name: "Done", color: "teal" as const },
];

const scrollTargets: HTMLElement[] = [];
const scrollIntoViewMock = vi.fn(function recordScrollTarget(
  this: HTMLElement,
) {
  scrollTargets.push(this);
});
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

beforeEach(() => {
  scrollIntoViewMock.mockClear();
  scrollTargets.length = 0;
});

describe("TaskStatusStepper", () => {
  it("renders every column in order with one checked tab stop", () => {
    render(
      <TaskStatusStepper
        columns={columns}
        activeColumnId="column-2"
        onSelect={vi.fn()}
      />,
    );

    const group = screen.getByRole("radiogroup", { name: "Task status" });
    const todo = screen.getByRole("radio", { name: "Todo" });
    const active = screen.getByRole("radio", { name: "In Progress" });
    const done = screen.getByRole("radio", { name: "Done" });

    expect(
      within(group)
        .getAllByRole("radio")
        .map((radio) => radio.textContent),
    ).toEqual(["Todo", "In Progress", "Done"]);
    expect(todo).toHaveAttribute("aria-checked", "false");
    expect(todo).toHaveAttribute("tabindex", "-1");
    expect(active).toHaveAttribute("aria-checked", "true");
    expect(active).toHaveAttribute("tabindex", "0");
    expect(done).toHaveAttribute("aria-checked", "false");
    expect(done).toHaveAttribute("tabindex", "-1");
  });

  it("selects another column and ignores the active one", () => {
    const onSelect = vi.fn();

    render(
      <TaskStatusStepper
        columns={columns}
        activeColumnId="column-1"
        onSelect={onSelect}
      />,
    );

    fireEvent.click(screen.getByRole("radio", { name: "Todo" }));
    expect(onSelect).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("radio", { name: "Done" }));
    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(onSelect).toHaveBeenCalledWith("column-3");
  });

  it("moves selection and focus with arrow keys, Home, and End", () => {
    const onSelect = vi.fn();

    const { rerender } = render(
      <TaskStatusStepper
        columns={columns}
        activeColumnId="column-1"
        onSelect={onSelect}
      />,
    );

    const todo = screen.getByRole("radio", { name: "Todo" });
    const inProgress = screen.getByRole("radio", { name: "In Progress" });
    const done = screen.getByRole("radio", { name: "Done" });

    todo.focus();

    fireEvent.keyDown(todo, { key: "ArrowRight" });
    expect(onSelect).toHaveBeenLastCalledWith("column-2");
    rerender(
      <TaskStatusStepper
        columns={columns}
        activeColumnId="column-2"
        onSelect={onSelect}
      />,
    );
    expect(document.activeElement).toBe(inProgress);

    fireEvent.keyDown(inProgress, { key: "End" });
    expect(onSelect).toHaveBeenLastCalledWith("column-3");
    rerender(
      <TaskStatusStepper
        columns={columns}
        activeColumnId="column-3"
        onSelect={onSelect}
      />,
    );
    expect(document.activeElement).toBe(done);

    fireEvent.keyDown(done, { key: "Home" });
    expect(onSelect).toHaveBeenLastCalledWith("column-1");
    rerender(
      <TaskStatusStepper
        columns={columns}
        activeColumnId="column-1"
        onSelect={onSelect}
      />,
    );
    expect(document.activeElement).toBe(todo);

    fireEvent.keyDown(todo, { key: "ArrowLeft" });
    expect(onSelect).toHaveBeenLastCalledWith("column-3");
    expect(document.activeElement).toBe(done);
    expect(onSelect).toHaveBeenCalledTimes(4);
  });

  it("disables every status control and dims the row for view-only users", () => {
    const onSelect = vi.fn();

    render(
      <TaskStatusStepper
        columns={columns}
        activeColumnId="column-1"
        disabled
        onSelect={onSelect}
      />,
    );

    const group = screen.getByRole("radiogroup", { name: "Task status" });

    expect(group).toHaveClass("opacity-70");
    expect(group).not.toHaveAttribute("aria-busy");
    for (const radio of screen.getAllByRole("radio")) {
      expect(radio).toBeDisabled();
    }

    fireEvent.click(screen.getByRole("radio", { name: "Done" }));
    fireEvent.keyDown(screen.getByRole("radio", { name: "Todo" }), {
      key: "ArrowRight",
    });
    expect(onSelect).not.toHaveBeenCalled();
  });

  it("marks pending state busy, blocks selection, and spins the active mark", () => {
    const onSelect = vi.fn();

    render(
      <TaskStatusStepper
        columns={columns}
        activeColumnId="column-2"
        pending
        onSelect={onSelect}
      />,
    );

    const group = screen.getByRole("radiogroup", { name: "Task status" });
    const active = screen.getByRole("radio", { name: "In Progress" });

    expect(group).toHaveAttribute("aria-busy", "true");
    expect(group).not.toHaveClass("opacity-70");
    expect(active).toHaveAttribute("aria-checked", "true");
    expect(active.querySelector(".animate-spin")).not.toBeNull();
    for (const radio of screen.getAllByRole("radio")) {
      expect(radio).not.toBeDisabled();
      expect(radio).toHaveAttribute("aria-disabled", "true");
    }

    fireEvent.click(screen.getByRole("radio", { name: "Done" }));
    expect(onSelect).not.toHaveBeenCalled();
  });

  it("keeps keyboard focus through a pending move and resumes arrow navigation", () => {
    const onSelect = vi.fn();
    const { rerender } = render(
      <TaskStatusStepper
        columns={columns}
        activeColumnId="column-1"
        pending
        onSelect={onSelect}
      />,
    );

    const active = screen.getByRole("radio", { name: "Todo" });
    active.focus();

    expect(active).toHaveFocus();

    expect(fireEvent.keyDown(active, { key: "ArrowRight" })).toBe(false);
    expect(onSelect).not.toHaveBeenCalled();

    rerender(
      <TaskStatusStepper
        columns={columns}
        activeColumnId="column-1"
        onSelect={onSelect}
      />,
    );

    expect(active).toHaveFocus();

    fireEvent.keyDown(active, { key: "ArrowRight" });
    expect(onSelect).toHaveBeenCalledWith("column-2");
  });

  it("scrolls the active mark into view on open and when the active column changes", () => {
    const manyColumns = Array.from({ length: 6 }, (_, index) => ({
      id: `column-${index + 1}`,
      name: `Stage ${index + 1}`,
    }));

    const { rerender } = render(
      <TaskStatusStepper
        columns={manyColumns}
        activeColumnId="column-5"
        onSelect={vi.fn()}
      />,
    );

    expect(scrollIntoViewMock).toHaveBeenCalledTimes(1);
    expect(scrollIntoViewMock).toHaveBeenLastCalledWith({
      block: "nearest",
      inline: "center",
    });
    expect(scrollTargets[0]).toBe(
      screen.getByRole("radio", { name: "Stage 5" }),
    );

    rerender(
      <TaskStatusStepper
        columns={manyColumns}
        activeColumnId="column-2"
        onSelect={vi.fn()}
      />,
    );

    expect(scrollIntoViewMock).toHaveBeenCalledTimes(2);
    expect(scrollTargets[1]).toBe(
      screen.getByRole("radio", { name: "Stage 2" }),
    );
  });

  it("keeps many columns reachable in a horizontally scrollable row", () => {
    const manyColumns = Array.from({ length: 12 }, (_, index) => ({
      id: `column-${index + 1}`,
      name: `Stage ${index + 1}`,
    }));

    render(
      <TaskStatusStepper
        columns={manyColumns}
        activeColumnId="column-6"
        onSelect={vi.fn()}
      />,
    );

    const group = screen.getByRole("radiogroup", { name: "Task status" });
    const radios = within(group).getAllByRole("radio");

    expect(group).toHaveClass("overflow-x-auto");
    expect(radios).toHaveLength(12);
    expect(radios[11]).toHaveTextContent("Stage 12");
    expect(radios[5]).toHaveAttribute("aria-checked", "true");
  });

  it("truncates long column names inside their step without overflowing", () => {
    const longName = "Waiting for design review and QA sign off";

    render(
      <TaskStatusStepper
        columns={[
          { id: "column-1", name: longName },
          { id: "column-2", name: "Done" },
        ]}
        activeColumnId="column-1"
        onSelect={vi.fn()}
      />,
    );

    const step = screen.getByRole("radio", { name: longName });

    expect(step).toHaveAttribute("title", longName);
    expect(step).toHaveClass("w-full", "min-w-0");
    expect(within(step).getByText(longName)).toHaveClass(
      "w-full",
      "max-w-full",
      "truncate",
    );
  });
});
