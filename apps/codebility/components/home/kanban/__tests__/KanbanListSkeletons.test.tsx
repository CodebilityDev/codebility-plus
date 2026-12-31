import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import KanbanListSkeleton from "@/components/home/kanban/KanbanListSkeleton";
import KanbanProjectListSkeleton from "@/components/home/kanban/KanbanProjectListSkeleton";

describe("Kanban list skeletons", () => {
  it("renders mobile card and desktop table placeholders for projects", () => {
    const { container } = render(<KanbanProjectListSkeleton />);

    expect(container.firstElementChild).toHaveAttribute("aria-busy", "true");
    expect(screen.getByText("Loading project list")).toBeInTheDocument();
    expect(screen.getByRole("table")).toBeInTheDocument();
    expect(container.querySelector('[class~="md:hidden"]')).not.toBeNull();
    expect(container.querySelector('[class~="md:block"]')).not.toBeNull();
  });

  it("renders mobile card and desktop table placeholders for sprints", () => {
    const { container } = render(<KanbanListSkeleton />);

    expect(container.firstElementChild).toHaveAttribute("aria-busy", "true");
    expect(screen.getByText("Loading sprint list")).toBeInTheDocument();
    expect(screen.getByRole("table")).toBeInTheDocument();
    expect(container.querySelector('[class~="md:hidden"]')).not.toBeNull();
    expect(container.querySelector('[class~="md:block"]')).not.toBeNull();
  });
});
