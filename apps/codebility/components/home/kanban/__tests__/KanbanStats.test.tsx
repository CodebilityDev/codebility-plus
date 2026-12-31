import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { KanbanStats } from "@/components/home/kanban/KanbanStats";
import KanbanStatsSkeleton from "@/components/home/kanban/KanbanStatsSkeleton";

function expectMetric(label: string, value: number) {
  const list = screen.getByRole("list");
  const labelNode = within(list).getByText(label);
  const item = labelNode.closest("li");

  if (!item) throw new Error(`Missing metric item for ${label}`);

  expect(within(item).getByText(String(value))).toBeInTheDocument();
}

describe("KanbanStats", () => {
  it("renders total and status counts from the stats prop", () => {
    render(
      <KanbanStats
        stats={{ total: 12, in_progress: 4, pending: 5, completed: 3 }}
      />,
    );

    expect(
      screen.getByRole("region", { name: "Project summary metrics" }),
    ).toBeInTheDocument();
    expect(screen.getAllByRole("listitem")).toHaveLength(4);
    expectMetric("Projects", 12);
    expectMetric("In progress", 4);
    expectMetric("Pending", 5);
    expectMetric("Completed", 3);
  });

  it("updates the rendered values when the stats prop changes", () => {
    const { rerender } = render(
      <KanbanStats
        stats={{ total: 1, in_progress: 0, pending: 0, completed: 0 }}
      />,
    );

    expectMetric("Projects", 1);

    rerender(
      <KanbanStats
        stats={{ total: 7, in_progress: 1, pending: 2, completed: 4 }}
      />,
    );

    expectMetric("Projects", 7);
    expectMetric("In progress", 1);
    expectMetric("Pending", 2);
    expectMetric("Completed", 4);
  });

  it("uses a compact four-column strip on mobile and hides the icon tiles", () => {
    render(
      <KanbanStats
        stats={{ total: 39, in_progress: 5, pending: 18, completed: 16 }}
      />,
    );

    const list = screen.getByRole("list");
    const items = screen.getAllByRole("listitem");
    const icon = items[0]?.querySelector('[aria-hidden="true"]');

    expect(list).toHaveClass(
      "grid-cols-4",
      "gap-1",
      "sm:grid-cols-2",
      "sm:gap-3",
      "lg:grid-cols-4",
    );
    expect(items[0]).toHaveClass(
      "flex-col",
      "items-center",
      "text-center",
      "sm:flex-row",
      "sm:justify-between",
      "sm:text-left",
    );
    expect(icon).toHaveClass("hidden", "sm:flex");
  });

  it("renders a matching compact stats skeleton", () => {
    const { container } = render(<KanbanStatsSkeleton />);
    const grid = container.querySelector(".grid");

    expect(container.firstElementChild).toHaveAttribute(
      "aria-hidden",
      "true",
    );
    expect(grid).toHaveClass(
      "grid-cols-4",
      "sm:grid-cols-2",
      "lg:grid-cols-4",
    );
    expect(container.querySelector('[aria-hidden="true"]')).toBeInTheDocument();
  });
});
