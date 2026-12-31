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
  { id: "column-3", name: "For Review", color: "violet" as const },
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

  it("queues rapid arrow and Home/End moves within the same render", () => {
    const onSelect = vi.fn();

    render(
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
    expect(document.activeElement).toBe(inProgress);

    fireEvent.keyDown(inProgress, { key: "ArrowLeft" });
    expect(onSelect).toHaveBeenLastCalledWith("column-1");
    expect(document.activeElement).toBe(todo);

    fireEvent.keyDown(todo, { key: "End" });
    expect(onSelect).toHaveBeenLastCalledWith("column-3");
    expect(document.activeElement).toBe(done);

    fireEvent.keyDown(done, { key: "Home" });
    expect(onSelect).toHaveBeenLastCalledWith("column-1");
    expect(document.activeElement).toBe(todo);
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
      expect(radio).not.toHaveAttribute("aria-disabled");
    }

    fireEvent.click(screen.getByRole("radio", { name: "Done" }));
    fireEvent.keyDown(screen.getByRole("radio", { name: "Todo" }), {
      key: "ArrowRight",
    });
    expect(onSelect).not.toHaveBeenCalled();
  });

  it("keeps pending status interactive while busy and spinning", () => {
    const onSelect = vi.fn();
    const { rerender } = render(
      <TaskStatusStepper
        columns={columns}
        activeColumnId="column-2"
        pending
        onSelect={onSelect}
      />,
    );

    const group = screen.getByRole("radiogroup", { name: "Task status" });
    const todo = screen.getByRole("radio", { name: "Todo" });
    const inProgress = screen.getByRole("radio", { name: "In Progress" });
    const done = screen.getByRole("radio", { name: "Done" });

    expect(group).toHaveAttribute("aria-busy", "true");
    expect(group).not.toHaveClass("opacity-70");
    expect(inProgress).toHaveAttribute("aria-checked", "true");
    expect(inProgress.querySelector(".animate-spin")).not.toBeNull();
    for (const radio of [todo, inProgress, done]) {
      expect(radio).not.toBeDisabled();
      expect(radio).not.toHaveAttribute("aria-disabled");
    }

    fireEvent.click(todo);
    expect(onSelect).toHaveBeenLastCalledWith("column-1");
    fireEvent.click(done);
    expect(onSelect).toHaveBeenLastCalledWith("column-3");

    inProgress.focus();
    fireEvent.keyDown(inProgress, { key: "ArrowRight" });
    expect(onSelect).toHaveBeenLastCalledWith("column-3");
    expect(document.activeElement).toBe(done);

    rerender(
      <TaskStatusStepper
        columns={columns}
        activeColumnId="column-3"
        pending
        onSelect={onSelect}
      />,
    );

    expect(done).toHaveFocus();
    expect(done).toHaveAttribute("aria-checked", "true");
    expect(done.querySelector(".animate-spin")).not.toBeNull();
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

  it("truncates long column names inside their status pill without overflowing", () => {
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
    const label = within(step).getByText(longName);

    expect(step).toHaveAttribute("title", longName);
    expect(step).toHaveClass(
      "w-auto",
      "max-w-[160px]",
      "min-w-0",
      "sm:w-full",
    );
    expect(label).toHaveClass("w-auto", "max-w-full", "truncate", "sm:w-full");
    expect(label).not.toHaveClass("hidden");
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
      "items-center",
      "gap-1",
      "pb-1",
      "sm:items-start",
      "sm:gap-0",
    );
    expect(active).toHaveClass(
      "min-h-8",
      "w-auto",
      "max-w-[160px]",
      "rounded-full",
      "sm:min-h-10",
      "sm:w-full",
      "sm:flex-col",
      "sm:rounded-[10px]",
      "sm:border-0",
      "sm:bg-transparent",
      "sm:px-1.5",
      "sm:py-0.5",
    );
    expect(circle).toHaveClass("hidden", "sm:flex", "h-[22px]", "w-[22px]");
    expect(label).toHaveClass(
      "w-auto",
      "max-w-full",
      "truncate",
      "text-[11px]",
      "leading-4",
      "sm:w-full",
      "sm:text-[12px]",
    );
    expect(label).not.toHaveClass("hidden");
    expect(connector).toHaveClass("hidden", "sm:block");
    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
  });

  it("shows the mobile subtask header, progressbar, and active status", () => {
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
    const progressText = within(header).getByText(
      "50% complete · 1 of 2 subtasks done",
    );
    expect(progressText).toBeInTheDocument();
    expect(progressText).toHaveClass("text-[12px]", "leading-4");
    expect(progressText).not.toHaveClass("truncate");
    expect(within(header).getByText("Status · For Review")).toBeInTheDocument();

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

    const progressbar = screen.getByRole("progressbar", {
      name: "Subtask progress",
    });
    const fill = progressbar.firstElementChild as HTMLElement;

    expect(progressbar).toHaveAttribute("aria-valuemin", "0");
    expect(progressbar).toHaveAttribute("aria-valuemax", "2");
    expect(progressbar).toHaveAttribute("aria-valuenow", "1");
    expect(progressbar).toHaveAttribute(
      "aria-valuetext",
      "50% complete · 1 of 2 subtasks done",
    );
    expect(progressbar).toHaveClass(
      "mb-3",
      "h-1.5",
      "w-full",
      "overflow-hidden",
      "rounded-full",
      "bg-[color:var(--cb-glass-b)]",
      "sm:hidden",
    );
    expect(fill).toHaveStyle({ width: "50%" });
    expect(fill).toHaveClass("bg-[color:var(--cb-white)]");
    expect(within(group).queryByRole("progressbar")).not.toBeInTheDocument();
    expect(
      screen.queryByTestId("task-status-mobile-footer"),
    ).not.toBeInTheDocument();
    expect(screen.queryByText(/Step \d+ of \d+/)).not.toBeInTheDocument();
  });

  it.each([
    { completed: 0, total: 2, text: "0% complete · 0 of 2 subtasks done", width: "0%" },
    { completed: 1, total: 2, text: "50% complete · 1 of 2 subtasks done", width: "50%" },
    { completed: 2, total: 2, text: "100% complete · 2 of 2 subtasks done", width: "100%" },
    { completed: 1, total: 1, text: "100% complete · 1 of 1 subtask done", width: "100%" },
    { completed: 0, total: 1, text: "0% complete · 0 of 1 subtask done", width: "0%" },
  ])(
    "renders subtask progress for $completed of $total",
    ({ completed, total, text, width }) => {
      render(
        <TaskStatusStepper
          columns={columns}
          activeColumnId="column-2"
          subtaskProgress={{ completed, total }}
          onSelect={vi.fn()}
        />,
      );

      const header = screen.getByTestId("task-status-mobile-header");
      const progressbar = screen.getByRole("progressbar", {
        name: "Subtask progress",
      });
      const fill = progressbar.firstElementChild as HTMLElement;

      expect(within(header).getByText(text)).toBeInTheDocument();
      expect(progressbar).toHaveAttribute("aria-valuemin", "0");
      expect(progressbar).toHaveAttribute("aria-valuemax", String(total));
      expect(progressbar).toHaveAttribute("aria-valuenow", String(completed));
      expect(progressbar).toHaveAttribute("aria-valuetext", text);
      expect(fill).toHaveStyle({ width });
    },
  );

  it("shows No subtasks yet and omits the progressbar for zero subtasks", () => {
    const { rerender } = render(
      <TaskStatusStepper
        columns={mobileColumns}
        activeColumnId="column-3"
        subtaskProgress={{ completed: 0, total: 0 }}
        onSelect={vi.fn()}
      />,
    );

    const header = screen.getByTestId("task-status-mobile-header");

    expect(within(header).getByText("No subtasks yet")).toBeInTheDocument();
    expect(within(header).getByText("Status · For Review")).toBeInTheDocument();
    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
    expect(
      screen.queryByTestId("task-status-mobile-footer"),
    ).not.toBeInTheDocument();

    rerender(
      <TaskStatusStepper
        columns={mobileColumns}
        activeColumnId="column-3"
        onSelect={vi.fn()}
      />,
    );

    expect(screen.getByTestId("task-status-mobile-header")).toHaveTextContent(
      "No subtasks yet",
    );
    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
  });

  it("renders compact labelled status pills with stable aria labels and active highlight", () => {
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
    const todo = screen.getByRole("radio", { name: "Todo" });
    const review = screen.getByRole("radio", { name: "For Review" });

    expect(radios.map((radio) => radio.getAttribute("aria-label"))).toEqual([
      "Todo",
      "In Progress",
      "For Review",
      "Done",
    ]);
    expect(radios.map((radio) => radio.textContent)).toEqual([
      "Todo",
      "In Progress",
      "For Review",
      "Done",
    ]);

    for (const radio of radios) {
      expect(radio).toHaveClass(
        "min-h-8",
        "w-auto",
        "max-w-[160px]",
        "shrink-0",
        "rounded-full",
        "border",
        "px-2",
        "sm:min-h-10",
        "sm:w-full",
        "sm:flex-col",
        "sm:rounded-[10px]",
        "sm:border-0",
        "sm:bg-transparent",
      );
    }

    expect(todo).toHaveAttribute("aria-checked", "false");
    expect(todo).toHaveClass(
      "border-[color:var(--cb-panel-field-border)]",
      "bg-[color:var(--cb-panel-field-bg)]",
    );
    expect(review).toHaveAttribute("aria-checked", "true");
    expect(review).toHaveClass(
      "border-[color:var(--cb-selected-border)]",
      "bg-[color:var(--cb-selected-fill)]",
    );

    const reviewLabel = within(review).getByText("For Review");

    expect(reviewLabel).not.toHaveClass("hidden");
    expect(reviewLabel).toHaveClass("w-auto", "sm:w-full", "truncate");
    expect(within(group).queryByRole("progressbar")).not.toBeInTheDocument();
    expect(
      screen.queryByTestId("task-status-mobile-footer"),
    ).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("radio", { name: "Done" }));
    expect(onSelect).toHaveBeenCalledWith("column-4");
  });

  it("shows the pending spinner in the mobile header while pills stay tappable", () => {
    const onSelect = vi.fn();

    render(
      <TaskStatusStepper
        columns={mobileColumns}
        activeColumnId="column-3"
        pending
        subtaskProgress={{ completed: 1, total: 2 }}
        onSelect={onSelect}
      />,
    );

    const header = screen.getByTestId("task-status-mobile-header");
    const ring = header.firstElementChild as HTMLElement;
    const spinner = ring.querySelector(".animate-spin");
    const group = screen.getByRole("radiogroup", { name: "Task status" });

    expect(spinner).not.toBeNull();
    expect(spinner?.tagName.toLowerCase()).toBe("svg");
    expect(
      within(header).getByText("50% complete · 1 of 2 subtasks done"),
    ).toBeInTheDocument();
    expect(within(header).getByText("Status · For Review")).toBeInTheDocument();
    expect(group).toHaveAttribute("aria-busy", "true");
    for (const radio of screen.getAllByRole("radio")) {
      expect(radio).not.toBeDisabled();
      expect(radio).not.toHaveAttribute("aria-disabled");
    }

    const review = screen.getByRole("radio", { name: "For Review" });
    const done = screen.getByRole("radio", { name: "Done" });

    fireEvent.click(done);
    expect(onSelect).toHaveBeenLastCalledWith("column-4");

    review.focus();
    fireEvent.keyDown(review, { key: "ArrowRight" });
    expect(onSelect).toHaveBeenLastCalledWith("column-4");
    expect(document.activeElement).toBe(done);
  });

  it("dims mobile pills and keeps the summary for view-only users", () => {
    const onSelect = vi.fn();

    render(
      <TaskStatusStepper
        columns={mobileColumns}
        activeColumnId="column-3"
        disabled
        subtaskProgress={{ completed: 1, total: 2 }}
        onSelect={onSelect}
      />,
    );

    const group = screen.getByRole("radiogroup", { name: "Task status" });
    const header = screen.getByTestId("task-status-mobile-header");
    const done = screen.getByRole("radio", { name: "Done" });
    const todo = screen.getByRole("radio", { name: "Todo" });

    expect(group).toHaveClass("opacity-70");
    expect(header).toHaveTextContent("50% complete · 1 of 2 subtasks done");
    expect(header).toHaveTextContent("Status · For Review");
    expect(
      screen.getByRole("progressbar", { name: "Subtask progress" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByTestId("task-status-mobile-footer"),
    ).not.toBeInTheDocument();
    for (const radio of screen.getAllByRole("radio")) {
      expect(radio).toBeDisabled();
      expect(radio).not.toHaveAttribute("aria-disabled");
    }

    fireEvent.click(done);
    fireEvent.keyDown(todo, { key: "ArrowRight" });
    expect(onSelect).not.toHaveBeenCalled();
  });

  it("handles an active column missing from the list while keeping subtask progress", () => {
    render(
      <TaskStatusStepper
        columns={mobileColumns}
        activeColumnId="column-missing"
        subtaskProgress={{ completed: 1, total: 2 }}
        onSelect={vi.fn()}
      />,
    );

    const header = screen.getByTestId("task-status-mobile-header");
    const ring = header.firstElementChild as HTMLElement;
    const radios = screen.getAllByRole("radio");

    expect(header).toHaveTextContent("50% complete · 1 of 2 subtasks done");
    expect(header).toHaveTextContent("Status · Not set");
    expect(ring).toHaveClass(
      "border-[color:var(--cb-w60)]",
      "text-[color:var(--cb-w60)]",
    );
    expect(
      screen.getByRole("progressbar", { name: "Subtask progress" }),
    ).toBeInTheDocument();
    expect(radios[0]).toHaveAttribute("tabindex", "0");
    for (const radio of radios) {
      expect(radio).toHaveAttribute("aria-checked", "false");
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

    const header = screen.getByTestId("task-status-mobile-header");

    expect(header).toHaveTextContent("No subtasks yet");
    expect(header).toHaveTextContent("Status · Not set");
    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
    expect(screen.queryAllByRole("radio")).toHaveLength(0);
    expect(
      screen.queryByTestId("task-status-mobile-footer"),
    ).not.toBeInTheDocument();
  });
});
