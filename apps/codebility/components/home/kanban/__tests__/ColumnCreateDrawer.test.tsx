import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { InputHTMLAttributes, LabelHTMLAttributes, ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { renameColumnMock, createColumnMock, confirmDeleteColumnMock, modal } =
  vi.hoisted(() => {
    const data: { boardId: string; columnId?: string } = {
      boardId: "board-1",
      columnId: "column-1",
    };

    return {
    renameColumnMock: vi.fn(),
    createColumnMock: vi.fn(),
    confirmDeleteColumnMock: vi.fn(),
    modal: {
      isOpen: true,
      data,
      onClose: vi.fn(),
      onOpen: vi.fn(),
    },
  };
  });

vi.mock("@/hooks/global/use-modal", () => ({
  useModal: () => modal,
}));

vi.mock("@/hooks/home/kanban/use-column-actions", () => ({
  useColumnActions: () => ({
    renameColumn: renameColumnMock,
    confirmDeleteColumn: confirmDeleteColumnMock,
  }),
}));

vi.mock("@/providers/home/kanban/KanbanStoreProvider", () => ({
  useKanbanStore: (selector: (state: unknown) => unknown) =>
    selector({
      columnsById: {
        "column-1": {
          id: "column-1",
          name: "Todo",
          position: 1000,
          updatedAt: null,
          color: "default",
        },
      },
    }),
  useKanbanStoreApi: () => ({ createColumn: createColumnMock }),
}));

vi.mock("@codevs/ui/sheet", () => ({
  Sheet: ({ children }: { children?: ReactNode }) => <div>{children}</div>,
  SheetContent: ({ children }: { children?: ReactNode }) => (
    <div role="dialog">{children}</div>
  ),
  SheetHeader: ({ children }: { children?: ReactNode }) => <div>{children}</div>,
  SheetTitle: ({ children }: { children?: ReactNode }) => <h2>{children}</h2>,
}));

vi.mock("@codevs/ui/input", () => ({
  Input: (props: InputHTMLAttributes<HTMLInputElement>) => <input {...props} />,
}));

vi.mock("@codevs/ui/label", () => ({
  Label: (props: LabelHTMLAttributes<HTMLLabelElement>) => <label {...props} />,
}));

import ColumnCreateDrawer from "@/components/home/kanban/ColumnCreateDrawer";

describe("ColumnCreateDrawer", () => {
  beforeEach(() => {
    modal.data = { boardId: "board-1", columnId: "column-1" };
    renameColumnMock.mockReset();
    createColumnMock.mockReset();
    confirmDeleteColumnMock.mockReset();
    modal.onClose.mockReset();
  });

  it("renames an existing column with the selected color", async () => {
    render(<ColumnCreateDrawer />);

    expect(screen.getByRole("heading", { name: "Edit column" })).toBeInTheDocument();
    expect(screen.getByLabelText("Name")).toHaveValue("Todo");
    expect(screen.getByRole("radio", { name: "Default column color" })).toHaveAttribute(
      "aria-checked",
      "true",
    );

    fireEvent.click(screen.getByRole("radio", { name: "Blue column color" }));
    expect(screen.getByRole("radio", { name: "Blue column color" })).toHaveAttribute(
      "aria-checked",
      "true",
    );
    expect(screen.getByText("Blue")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Ready" } });
    fireEvent.click(screen.getByRole("button", { name: "Save column" }));

    await waitFor(() => {
      expect(renameColumnMock).toHaveBeenCalledWith("column-1", "Ready", "blue");
    });
    expect(modal.onClose).toHaveBeenCalled();
  });

  it("creates a new column and confirms deletion of an existing one", () => {
    modal.data = { boardId: "board-1" };
    const { rerender } = render(<ColumnCreateDrawer />);

    expect(screen.getByRole("heading", { name: "New column" })).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /Delete column/ }),
    ).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Backlog" } });
    fireEvent.click(screen.getByRole("button", { name: "Create column" }));
    expect(createColumnMock).toHaveBeenCalledWith("Backlog", "default");

    modal.data = { boardId: "board-1", columnId: "column-1" };
    rerender(<ColumnCreateDrawer />);
    fireEvent.click(screen.getByRole("button", { name: /Delete column/ }));
    expect(confirmDeleteColumnMock).toHaveBeenCalledWith("column-1");
  });
});
