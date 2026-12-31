import { fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { useKanbanMobileUiStore } from "@/hooks/global/use-kanban-mobile-ui";

const { onOpenMock, store, modal } = vi.hoisted(() => ({
  onOpenMock: vi.fn(),
  modal: { isOpen: true, onOpen: vi.fn(), onClose: vi.fn() },
  store: {
    boardId: "board-1",
    columnOrder: ["todo", "doing"],
    columnsById: {
      todo: { id: "todo", name: "Todo", position: 1000, updatedAt: null, color: "default" },
      doing: { id: "doing", name: "In Progress", position: 2000, updatedAt: null, color: "blue" },
    },
  },
}));

vi.mock("@/hooks/global/use-modal", () => ({
  useModal: (selector: (state: typeof modal) => unknown) => selector(modal),
}));

vi.mock("@/providers/home/kanban/KanbanStoreProvider", () => ({
  useKanbanStore: (selector: (state: typeof store) => unknown) => selector(store),
}));

vi.mock("@codevs/ui/drawer", () => ({
  Drawer: ({ open, children }: { open: boolean; children?: ReactNode }) =>
    open ? <div>{children}</div> : null,
  DrawerContent: ({
    children,
    className,
  }: {
    children?: ReactNode;
    className?: string;
  }) => (
    <div role="dialog" className={className}>
      {children}
    </div>
  ),
  DrawerDescription: ({ children }: { children?: ReactNode }) => <p>{children}</p>,
  DrawerHeader: ({ children }: { children?: ReactNode }) => <div>{children}</div>,
  DrawerTitle: ({ children }: { children?: ReactNode }) => <h2>{children}</h2>,
}));

import KanbanQuickCreateDrawer from "@/components/home/kanban/KanbanQuickCreateDrawer";

describe("KanbanQuickCreateDrawer", () => {
  beforeEach(() => {
    onOpenMock.mockReset();
    modal.isOpen = true;
    modal.onOpen = onOpenMock;
    modal.onClose.mockReset();
    useKanbanMobileUiStore.setState({
      selectedColumnId: null,
      mobileCreateAction: { kind: "board" },
    });
  });

  it("opens task creation for the selected column and column creation for the board", () => {
    useKanbanMobileUiStore.setState({ selectedColumnId: "doing" });
    render(<KanbanQuickCreateDrawer canManage />);

    expect(screen.getByRole("heading", { name: "Create" })).toBeInTheDocument();
    expect(screen.getByText("Add to In Progress")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Add task/ }));
    expect(onOpenMock).toHaveBeenLastCalledWith("taskCreateDrawer", {
      columnId: "doing",
    });

    fireEvent.click(screen.getByRole("button", { name: /Add column/ }));
    expect(onOpenMock).toHaveBeenLastCalledWith("columnCreateDrawer", {
      boardId: "board-1",
    });
  });

  it("falls back to the first column and closes from the close button", () => {
    render(<KanbanQuickCreateDrawer canManage />);

    expect(screen.getByText("Add to Todo")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Close create menu" }));
    expect(modal.onClose).toHaveBeenCalled();
  });

  it("renders nothing without manager access", () => {
    render(<KanbanQuickCreateDrawer canManage={false} />);

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("keeps the sheet content-sized and scrolls the capped inner container", () => {
    render(<KanbanQuickCreateDrawer canManage />);

    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveClass(
      "h-auto",
      "!rounded-t-[20px]",
      "pb-[calc(16px+env(safe-area-inset-bottom))]",
    );
    expect(dialog).not.toHaveClass("overflow-y-auto");
    expect(dialog.className).not.toMatch(/(^|\s)max-h-/);

    const scroller = dialog.firstElementChild as HTMLElement | null;
    expect(scroller).toHaveClass(
      "flex",
      "max-h-[calc(82dvh_-_1.5rem)]",
      "flex-col",
      "overflow-y-auto",
      "overscroll-contain",
    );
    expect(scroller).toContainElement(
      screen.getByRole("heading", { name: "Create" }),
    );
    expect(scroller).toContainElement(
      screen.getByRole("button", { name: /Add task/ }),
    );
    expect(scroller).toContainElement(
      screen.getByRole("button", { name: /Add column/ }),
    );
  });
});
