import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { KanbanTaskCardFace } from "@/components/home/kanban/KanbanTaskCard";
import type { KanbanTaskAssignee } from "@/types/home/kanban/kanban";

const assignee: KanbanTaskAssignee = {
  id: "codev-1",
  firstName: "Caryl",
  lastName: "Agdeppa",
  imageUrl: null,
  displayPosition: null,
};

describe("KanbanTaskCardFace", () => {
  it("renders ticket code, assignee, and checklist progress", () => {
    render(
      <KanbanTaskCardFace
        title="Progress task"
        columnName="In Progress"
        ticketCode="CBP-240"
        points={20}
        assignee={assignee}
        codevId="codev-1"
        checklistTotal={4}
        checklistDone={2}
      />,
    );

    expect(screen.getByText("CBP-240")).toBeInTheDocument();
    expect(screen.getByText("Progress task")).toBeInTheDocument();
    expect(
      screen.getByRole("img", { name: "Caryl Agdeppa" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Subtasks")).toBeInTheDocument();
    expect(screen.getByText("2/4")).toBeInTheDocument();

    const progress = screen.getByRole("progressbar", {
      name: "Subtask progress",
    });

    expect(progress).toHaveAttribute("aria-valuemin", "0");
    expect(progress).toHaveAttribute("aria-valuemax", "4");
    expect(progress).toHaveAttribute("aria-valuenow", "2");
    expect(progress).toHaveAttribute(
      "aria-valuetext",
      "2 of 4 subtasks complete",
    );
  });

  it("hides progress without subtasks and shows the assigned placeholder", () => {
    render(
      <KanbanTaskCardFace
        title="Unassigned task"
        columnName="Todo"
        codevId="codev-1"
      />,
    );

    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
    expect(
      screen.getByRole("img", { name: "Assigned" }),
    ).toBeInTheDocument();
  });

  it("renders the mobile task actions button and stops the card click", () => {
    const onOpenActions = vi.fn();

    render(
      <div onClick={onOpenActions}>
        <KanbanTaskCardFace
          title="Actions task"
          columnName="Todo"
          onOpenActions={onOpenActions}
        />
      </div>,
    );

    fireEvent.click(
      screen.getByRole("button", { name: "Task actions for Actions task" }),
    );

    expect(onOpenActions).toHaveBeenCalledTimes(1);
  });
});
