import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { useKanbanColumnSwipe } from "@/hooks/home/kanban/use-kanban-column-swipe";

const COLUMN_ORDER = ["todo", "doing", "done"];

function SwipeSurface({
  activeColumnId,
  onSelectColumn,
  onOpenTask,
  columnOrder = COLUMN_ORDER,
}: {
  activeColumnId: string | null;
  onSelectColumn: (columnId: string) => void;
  onOpenTask: () => void;
  columnOrder?: string[];
}) {
  const handlers = useKanbanColumnSwipe({
    columnOrder,
    activeColumnId,
    onSelectColumn,
  });

  return (
    <div data-testid="surface" {...handlers}>
      <button type="button" onClick={onOpenTask}>
        Task card
      </button>
    </div>
  );
}

function swipe(target: Element, deltaX: number, deltaY = 0) {
  fireEvent.touchStart(target, {
    touches: [{ clientX: 200, clientY: 200 }],
  });
  fireEvent.touchEnd(target, {
    changedTouches: [{ clientX: 200 + deltaX, clientY: 200 + deltaY }],
  });
}

function tap(target: Element) {
  fireEvent.touchStart(target, {
    touches: [{ clientX: 200, clientY: 200 }],
  });
  fireEvent.touchEnd(target, {
    changedTouches: [{ clientX: 200, clientY: 200 }],
  });
  fireEvent.click(target, { detail: 1 });
}

function renderSurface({
  activeColumnId,
  columnOrder,
}: {
  activeColumnId: string | null;
  columnOrder?: string[];
}) {
  const onSelectColumn = vi.fn();
  const onOpenTask = vi.fn();

  const { unmount } = render(
    <SwipeSurface
      activeColumnId={activeColumnId}
      columnOrder={columnOrder}
      onSelectColumn={onSelectColumn}
      onOpenTask={onOpenTask}
    />,
  );

  return { onSelectColumn, onOpenTask, unmount };
}

describe("useKanbanColumnSwipe", () => {
  it("selects the next column on a left swipe and the previous column on a right swipe", () => {
    const { onSelectColumn } = renderSurface({ activeColumnId: "doing" });
    const surface = screen.getByTestId("surface");

    swipe(surface, -80, 20);
    expect(onSelectColumn).toHaveBeenLastCalledWith("done");

    swipe(surface, 80);
    expect(onSelectColumn).toHaveBeenLastCalledWith("todo");
    expect(onSelectColumn).toHaveBeenCalledTimes(2);
  });

  it("uses the column order it receives", () => {
    const { onSelectColumn } = renderSurface({
      activeColumnId: "review",
      columnOrder: ["backlog", "review", "shipped"],
    });

    swipe(screen.getByTestId("surface"), -80);
    expect(onSelectColumn).toHaveBeenCalledWith("shipped");

    swipe(screen.getByTestId("surface"), 80);
    expect(onSelectColumn).toHaveBeenLastCalledWith("backlog");
  });

  it("clamps at the first and last columns without wrapping", () => {
    const first = renderSurface({ activeColumnId: "todo" });
    swipe(screen.getByTestId("surface"), 90);
    expect(first.onSelectColumn).not.toHaveBeenCalled();
    first.unmount();

    const last = renderSurface({ activeColumnId: "done" });
    swipe(screen.getByTestId("surface"), -90);
    expect(last.onSelectColumn).not.toHaveBeenCalled();
  });

  it("ignores vertical and dominant-vertical gestures so the list can scroll", () => {
    const { onSelectColumn } = renderSurface({ activeColumnId: "doing" });
    const surface = screen.getByTestId("surface");

    swipe(surface, 0, 90);
    swipe(surface, 20, 120);
    swipe(surface, 60, 60);

    expect(onSelectColumn).not.toHaveBeenCalled();
  });

  it("ignores horizontal movement below the swipe threshold", () => {
    const { onSelectColumn } = renderSurface({ activeColumnId: "doing" });
    const surface = screen.getByTestId("surface");

    swipe(surface, -55);
    expect(onSelectColumn).not.toHaveBeenCalled();

    swipe(surface, -56);
    expect(onSelectColumn).toHaveBeenCalledWith("done");
  });

  it("suppresses the click after a swipe while leaving normal taps and presses working", () => {
    const { onSelectColumn, onOpenTask } = renderSurface({
      activeColumnId: "doing",
    });
    const card = screen.getByRole("button", { name: "Task card" });

    tap(card);
    expect(onOpenTask).toHaveBeenCalledTimes(1);

    swipe(card, -80);
    expect(onSelectColumn).toHaveBeenCalledWith("done");

    fireEvent.click(card, { detail: 1 });
    expect(onOpenTask).toHaveBeenCalledTimes(1);

    tap(card);
    expect(onOpenTask).toHaveBeenCalledTimes(2);
  });

  it("suppresses the click that follows a clamped edge swipe", () => {
    const { onSelectColumn, onOpenTask } = renderSurface({
      activeColumnId: "todo",
    });
    const card = screen.getByRole("button", { name: "Task card" });

    swipe(card, 90);
    expect(onSelectColumn).not.toHaveBeenCalled();

    fireEvent.click(card, { detail: 1 });
    expect(onOpenTask).not.toHaveBeenCalled();
  });

  it("lets a mouse click through after a swipe once a mouse pointer goes down", () => {
    const { onSelectColumn, onOpenTask } = renderSurface({
      activeColumnId: "doing",
    });
    const card = screen.getByRole("button", { name: "Task card" });

    swipe(card, -80);
    expect(onSelectColumn).toHaveBeenCalledWith("done");

    fireEvent.pointerDown(card, { pointerType: "mouse" });
    fireEvent.click(card, { detail: 1 });

    expect(onOpenTask).toHaveBeenCalledTimes(1);
  });

  it("keeps swipe click suppression for touch pointers and releases it for pen pointers", () => {
    const { onOpenTask } = renderSurface({ activeColumnId: "doing" });
    const card = screen.getByRole("button", { name: "Task card" });

    swipe(card, -80);
    fireEvent.pointerDown(card, { pointerType: "touch" });
    fireEvent.click(card, { detail: 1 });
    expect(onOpenTask).not.toHaveBeenCalled();

    swipe(card, -80);
    fireEvent.pointerDown(card, { pointerType: "pen" });
    fireEvent.click(card, { detail: 1 });
    expect(onOpenTask).toHaveBeenCalledTimes(1);
  });

  it("lets a keyboard activation through after a swipe and clears the stale guard", () => {
    const { onSelectColumn, onOpenTask } = renderSurface({
      activeColumnId: "doing",
    });
    const card = screen.getByRole("button", { name: "Task card" });

    swipe(card, -80);
    expect(onSelectColumn).toHaveBeenCalledWith("done");

    fireEvent.click(card, { detail: 0 });
    expect(onOpenTask).toHaveBeenCalledTimes(1);

    fireEvent.click(card, { detail: 1 });
    expect(onOpenTask).toHaveBeenCalledTimes(2);
  });

  it("clears the gesture when the browser cancels a scroll", () => {
    const { onSelectColumn } = renderSurface({ activeColumnId: "doing" });
    const surface = screen.getByTestId("surface");

    fireEvent.touchStart(surface, {
      touches: [{ clientX: 200, clientY: 200 }],
    });
    fireEvent.touchCancel(surface);
    fireEvent.touchEnd(surface, {
      changedTouches: [{ clientX: 100, clientY: 200 }],
    });

    expect(onSelectColumn).not.toHaveBeenCalled();
  });
});
