import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import TaskStatusStepper from "@/components/home/kanban/TaskStatusStepper";

const columns = [
  { id: "column-1", name: "Todo", color: "default" as const },
  { id: "column-2", name: "In Progress", color: "blue" as const },
  { id: "column-3", name: "Done", color: "teal" as const },
];

const mobileColumns = [
  { id: "column-1", name: "Todo", color: "default" as const },
  { id: "column-2", name: "In Progress", color: "blue" as const },
  { id: "column-3", name: "Review", color: "violet" as const },
  { id: "column-4", name: "Done", color: "teal" as const },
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

  it("shows the mobile progress card with subtask progress, status, and step count", () => {
    render(
      <TaskStatusStepper
        columns={mobileColumns}
        activeColumnId="column-3"
        subtaskProgress={{ completed: 1, total: 2 }}
        onSelect={vi.fn()}
      />,
    );

    const group = screen.getByRole("radiogroup", { name: "Task status" });
    const card = group.parentElement;
    const header = screen.getByTestId("task-status-mobile-header");
    const footer = screen.getByTestId("task-status-mobile-footer");

    if (!card) throw new Error("Status card wrapper not found");

    expect(card).toHaveClass(
      "rounded-[16px]",
      "border",
      "border-[color:var(--cb-panel-field-border)]",
      "bg-[color:var(--cb-glass)]",
      "p-3.5",
      "sm:rounded-none",
      "sm:border-0",
      "sm:bg-transparent",
      "sm:p-0",
    );
    expect(header).toHaveClass("sm:hidden");
    expect(
      within(header).getByText("50% complete · 1 of 2 subtasks done"),
    ).toBeInTheDocument();
    expect(within(header).getByText("Status · Review")).toBeInTheDocument();

    const ring = header.firstElementChild as HTMLElement;

    expect(ring).toHaveClass(
      "h-11",
      "w-11",
      "rounded-full",
      "border-[3px]",
      "border-[color:var(--cb-board-review)]",
      "text-[color:var(--cb-board-review)]",
    );
    expect(ring.querySelector("svg")).not.toBeNull();
    expect(ring.querySelector(".animate-spin")).toBeNull();
    expect(footer).toHaveClass("sm:hidden");
    expect(within(footer).getByText("Review")).toBeInTheDocument();
    expect(within(footer).getByText("Step 3 of 4")).toBeInTheDocument();
  });

  it("renders tappable mobile segments with stable aria labels and active fill", () => {
    const onSelect = vi.fn();

    render(
      <TaskStatusStepper
        columns={mobileColumns}
        activeColumnId="column-3"
        onSelect={onSelect}
      />,
    );

    const group = screen.getByRole("radiogroup", { name: "Task status" });
    const radios = within(group).getAllByRole("radio");

    expect(radios.map((radio) => radio.getAttribute("aria-label"))).toEqual([
      "Todo",
      "In Progress",
      "Review",
      "Done",
    ]);

    radios.forEach((radio, index) => {
      const segment = radio.querySelector("span[aria-hidden='true']");

      expect(segment).toHaveClass(
        "h-1.5",
        "w-full",
        "rounded-full",
        "sm:hidden",
      );
      expect(segment).toHaveClass(
        index <= 2
          ? "bg-[color:var(--cb-white)]"
          : "bg-[color:var(--cb-glass-b)]",
      );
    });

    const firstRadio = radios[0];
    if (!firstRadio) throw new Error("Missing first mobile segment");

    const segmentLabel = within(firstRadio).getByText("Todo");
    expect(segmentLabel).toHaveClass(
      "text-[10px]",
      "leading-3",
      "sm:text-[12px]",
      "sm:leading-4",
    );
    expect(segmentLabel).not.toHaveClass("hidden");

    fireEvent.click(screen.getByRole("radio", { name: "Done" }));
    expect(onSelect).toHaveBeenCalledWith("column-4");
  });

  it("keeps the desktop circle, label, and connectors at sm and above", () => {
    render(
      <TaskStatusStepper
        columns={columns}
        activeColumnId="column-2"
        onSelect={vi.fn()}
      />,
    );

    const group = screen.getByRole("radiogroup", { name: "Task status" });
    const active = screen.getByRole("radio", { name: "In Progress" });
    const label = within(active).getByText("In Progress");
    const circle = label.previousElementSibling;
    const connector = active.parentElement?.querySelector("span.absolute");

    if (!(circle instanceof HTMLElement)) {
      throw new Error("Desktop status circle not found");
    }
    if (!(connector instanceof HTMLElement)) {
      throw new Error("Desktop status connector not found");
    }

    expect(group).toHaveClass(
      "scrollbar-hide",
      "overflow-x-auto",
      "flex",
      "w-full",
      "items-start",
      "pb-1",
    );
    expect(active.querySelector("span[aria-hidden='true']")).toHaveClass(
      "sm:hidden",
    );
    expect(circle).toHaveClass("hidden", "sm:flex", "h-[22px]", "w-[22px]");
    expect(label).toHaveClass(
      "w-full",
      "max-w-full",
      "truncate",
      "text-[10px]",
      "leading-3",
      "sm:text-[12px]",
      "sm:leading-4",
    );
    expect(label).not.toHaveClass("hidden");
    expect(connector).toHaveClass("hidden", "sm:block");
  });

  it("shows a spinner in the mobile header while pending and keeps controls focusable", () => {
    render(
      <TaskStatusStepper
        columns={mobileColumns}
        activeColumnId="column-3"
        pending
        onSelect={vi.fn()}
      />,
    );

    const header = screen.getByTestId("task-status-mobile-header");
    const ring = header.firstElementChild as HTMLElement;
    const spinner = ring.querySelector(".animate-spin");

    expect(spinner).not.toBeNull();
    expect(spinner?.tagName.toLowerCase()).toBe("svg");
    expect(
      within(header).getByText("No subtasks yet"),
    ).toBeInTheDocument();
    expect(within(header).getByText("Status · Review")).toBeInTheDocument();
    expect(
      screen.getByRole("radiogroup", { name: "Task status" }),
    ).toHaveAttribute("aria-busy", "true");
    for (const radio of screen.getAllByRole("radio")) {
      expect(radio).not.toBeDisabled();
      expect(radio).toHaveAttribute("aria-disabled", "true");
    }
  });

  it("dims the mobile segments and keeps the summary for view-only users", () => {
    render(
      <TaskStatusStepper
        columns={mobileColumns}
        activeColumnId="column-3"
        disabled
        onSelect={vi.fn()}
      />,
    );

    const group = screen.getByRole("radiogroup", { name: "Task status" });

    expect(group).toHaveClass("opacity-70");
    expect(screen.getByTestId("task-status-mobile-header")).toHaveTextContent(
      "Status · Review",
    );
    expect(screen.getByTestId("task-status-mobile-footer")).toHaveTextContent(
      "Step 3 of 4",
    );
    for (const radio of screen.getAllByRole("radio")) {
      expect(radio).toBeDisabled();
    }
  });

  it("handles an active column that is missing from the list", () => {
    render(
      <TaskStatusStepper
        columns={mobileColumns}
        activeColumnId="column-missing"
        onSelect={vi.fn()}
      />,
    );

    const header = screen.getByTestId("task-status-mobile-header");
    const footer = screen.getByTestId("task-status-mobile-footer");
    const ring = header.firstElementChild as HTMLElement;

    expect(within(header).getByText("No subtasks yet")).toBeInTheDocument();
    expect(within(header).getByText("Status · Not set")).toBeInTheDocument();
    expect(ring).toHaveClass("border-[color:var(--cb-w60)]", "text-[color:var(--cb-w60)]");
    expect(within(footer).getByText("Not set")).toBeInTheDocument();
    expect(within(footer).getByText("Step 0 of 4")).toBeInTheDocument();

    const radios = screen.getAllByRole("radio");

    expect(radios[0]).toHaveAttribute("tabindex", "0");
    for (const radio of radios) {
      expect(
        radio.querySelector("span[aria-hidden='true']"),
      ).toHaveClass("bg-[color:var(--cb-glass-b)]");
    }
  });

  it("renders gracefully when the board has no columns", () => {
    render(
      <TaskStatusStepper
        columns={[]}
        activeColumnId="column-missing"
        onSelect={vi.fn()}
      />,
    );

    expect(screen.getByTestId("task-status-mobile-header")).toHaveTextContent(
      "No subtasks yet",
    );
    expect(screen.getByTestId("task-status-mobile-footer")).toHaveTextContent(
      "Step 0 of 0",
    );
    expect(screen.queryAllByRole("radio")).toHaveLength(0);
  });

  it.each([
    { completed: 0, total: 2, text: "0% complete · 0 of 2 subtasks done" },
    { completed: 2, total: 2, text: "100% complete · 2 of 2 subtasks done" },
    { completed: 1, total: 1, text: "100% complete · 1 of 1 subtask done" },
    { completed: 0, total: 1, text: "0% complete · 0 of 1 subtask done" },
  ])(
    "renders subtask progress for $completed of $total",
    ({ completed, total, text }) => {
      render(
        <TaskStatusStepper
          columns={mobileColumns}
          activeColumnId="column-2"
          subtaskProgress={{ completed, total }}
          onSelect={vi.fn()}
        />,
      );

      const header = screen.getByTestId("task-status-mobile-header");

      expect(within(header).getByText(text)).toBeInTheDocument();
      expect(within(header).getByText("Status · In Progress")).toBeInTheDocument();
      expect(screen.getByTestId("task-status-mobile-footer")).toHaveTextContent(
        "Step 2 of 4",
      );
    },
  );

  it("shows No subtasks yet for zero subtasks", () => {
    render(
      <TaskStatusStepper
        columns={mobileColumns}
        activeColumnId="column-3"
        subtaskProgress={{ completed: 0, total: 0 }}
        onSelect={vi.fn()}
      />,
    );

    expect(
      within(screen.getByTestId("task-status-mobile-header")).getByText(
        "No subtasks yet",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
  });
});
