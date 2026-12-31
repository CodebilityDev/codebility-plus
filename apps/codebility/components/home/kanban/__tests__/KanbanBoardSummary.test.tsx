import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

const { state } = vi.hoisted(() => ({
  state: {
    columnsById: {
      todo: { id: "todo", name: "Todo", position: 1000, updatedAt: null, color: "default" },
      doing: { id: "doing", name: "In Progress", position: 2000, updatedAt: null, color: "blue" },
      done: { id: "done", name: "Done", position: 3000, updatedAt: null, color: "default" },
    },
    columnOrder: ["todo", "doing", "done"],
    taskTotalsByColumn: {
      todo: { cards: 5, points: 40 },
      doing: { cards: 2, points: 15 },
      done: { cards: 1, points: 65 },
    },
  },
}));

vi.mock("@/providers/home/kanban/KanbanStoreProvider", () => ({
  useKanbanStore: (selector: (value: typeof state) => unknown) => selector(state),
}));

vi.mock("@codevs/ui", () => ({
  cn: (...values: unknown[]) => values.filter(Boolean).join(" "),
}));

import KanbanBoardSummary from "@/components/home/kanban/KanbanBoardSummary";

function expectMetrics() {
  expect(screen.getByText("120")).toBeInTheDocument();
  expect(screen.getByText("65")).toBeInTheDocument();
  expect(screen.getByText("55")).toBeInTheDocument();
  expect(screen.getByText("54%")).toBeInTheDocument();
  expect(screen.getByText("Committed")).toBeInTheDocument();
  expect(screen.getByText("Accepted")).toBeInTheDocument();
  expect(screen.getByText("Remaining")).toBeInTheDocument();
  expect(screen.getByText("Burned")).toBeInTheDocument();
}

describe("KanbanBoardSummary", () => {
  it("renders the compact single-row summary with four metrics and dividers", () => {
    render(<KanbanBoardSummary compact />);

    expectMetrics();

    const section = screen.getByRole("region", { name: "Board summary" });
    expect(section).toHaveClass(
      "px-3",
      "py-2.5",
      "dark:border-[color:var(--cb-border)]",
      "dark:bg-[image:var(--cb-board-stats-gradient)]",
    );
    expect(section).not.toHaveClass("p-4");
    expect(section).not.toHaveClass("sm:p-[21px_27px]");

    const committedValue = screen.getByText("120");
    expect(committedValue).toHaveClass("text-[17px]", "leading-5");
    expect(committedValue.parentElement).toHaveClass("gap-0.5");
    const committedCaption = screen.getByText("Committed");
    expect(committedCaption).toHaveClass(
      "text-[11px]",
      "leading-4",
      "dark:text-[color:var(--cb-w60)]",
    );

    const grid = section.firstElementChild;
    expect(grid).toHaveClass("grid", "grid-cols-4");
    expect(grid?.children).toHaveLength(4);
    expect(grid?.children[0]).not.toHaveClass("border-l");
    for (const metric of Array.from(grid?.children ?? []).slice(1)) {
      expect(metric).toHaveClass(
        "border-l",
        "pl-2",
        "dark:border-[color:var(--cb-border)]",
      );
    }
    expect(section.querySelectorAll("svg")).toHaveLength(0);
  });

  it("keeps the default summary layout with icon boxes and roomier padding", () => {
    render(<KanbanBoardSummary />);

    expectMetrics();

    const section = screen.getByRole("region", { name: "Board summary" });
    expect(section).toHaveClass("p-4", "sm:p-[21px_27px]");
    expect(section).not.toHaveClass("px-3");
    expect(section).not.toHaveClass("py-2.5");

    expect(screen.getByText("120")).toHaveClass("text-[24px]", "leading-[30px]");
    expect(screen.getByText("Committed")).toHaveClass(
      "text-[13px]",
      "leading-[18px]",
    );

    const grid = section.firstElementChild;
    expect(grid).toHaveClass("grid", "grid-cols-2", "lg:flex");
    expect(grid).not.toHaveClass("grid-cols-4");
    expect(grid?.children).toHaveLength(7);
    expect(section.querySelectorAll("svg")).toHaveLength(4);
    expect(section.querySelectorAll("span.h-10.w-10")).toHaveLength(4);
  });
});
