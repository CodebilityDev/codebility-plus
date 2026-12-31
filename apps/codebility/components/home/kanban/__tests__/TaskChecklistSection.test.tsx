import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ComponentProps } from "react";
import { describe, expect, it, vi } from "vitest";

import TaskChecklistSection from "@/components/home/kanban/TaskChecklistSection";

type ChecklistProps = ComponentProps<typeof TaskChecklistSection>;

function renderSection(overrides: Partial<ChecklistProps> = {}) {
  const props: ChecklistProps = {
    items: [],
    taskVariant: "regular",
    onAdd: vi.fn().mockResolvedValue({ ok: true }),
    onToggle: vi.fn().mockResolvedValue({ ok: true }),
    onHashChange: vi.fn(),
    onHashCommit: vi.fn().mockResolvedValue({ ok: true }),
    onDelete: vi.fn().mockResolvedValue({ ok: true }),
    ...overrides,
  };

  render(<TaskChecklistSection {...props} />);

  return props;
}

describe("TaskChecklistSection", () => {
  it("keeps the desktop icon and label while hiding the label on mobile", () => {
    renderSection();

    const button = screen.getByRole("button", { name: "Add subtask" });
    const label = screen.getByText("Add subtask");

    expect(button).toHaveAttribute("aria-label", "Add subtask");
    expect(button).toContainElement(label);
    expect(button.querySelector("svg")).not.toBeNull();
    expect(label).toHaveClass("hidden", "sm:inline");
    expect(button).toHaveClass(
      "w-[var(--cb-panel-field-height)]",
      "px-0",
      "sm:w-auto",
      "sm:gap-1.5",
      "sm:px-3.5",
    );
  });

  it("disables adding until the input has a non-empty label", () => {
    renderSection();

    const button = screen.getByRole("button", { name: "Add subtask" });
    expect(button).toBeDisabled();

    fireEvent.change(screen.getByPlaceholderText("Add a subtask"), {
      target: { value: "  " },
    });
    expect(button).toBeDisabled();

    fireEvent.change(screen.getByPlaceholderText("Add a subtask"), {
      target: { value: "Write tests" },
    });
    expect(button).toBeEnabled();
  });

  it("shows a validation error for empty input without calling onAdd", async () => {
    const { onAdd } = renderSection();
    const input = screen.getByPlaceholderText("Add a subtask");

    fireEvent.keyDown(input, { key: "Enter" });

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Enter a subtask.",
    );
    expect(onAdd).not.toHaveBeenCalled();
  });

  it("calls onAdd with the trimmed label and clears the input on success", async () => {
    const onAdd = vi.fn().mockResolvedValue({ ok: true });

    renderSection({ onAdd });

    const input = screen.getByPlaceholderText("Add a subtask");

    fireEvent.change(input, { target: { value: "  Write tests  " } });
    fireEvent.click(screen.getByRole("button", { name: "Add subtask" }));

    await waitFor(() => expect(onAdd).toHaveBeenCalledWith("Write tests"));
    await waitFor(() => expect(input).toHaveValue(""));
  });

  it("shows a spinner and disables the add button while adding", async () => {
    let resolveAdd: (result: { ok: true }) => void = vi.fn();
    const onAdd = vi.fn(
      () =>
        new Promise<{ ok: true }>((resolve) => {
          resolveAdd = resolve;
        }),
    );

    renderSection({ onAdd });

    fireEvent.change(screen.getByPlaceholderText("Add a subtask"), {
      target: { value: "Write tests" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Add subtask" }));

    const button = screen.getByRole("button", { name: "Add subtask" });

    expect(button).toBeDisabled();
    expect(button.querySelector(".animate-spin")).not.toBeNull();
    expect(screen.getByText("Add subtask")).toHaveClass("hidden", "sm:inline");

    await act(async () => {
      resolveAdd({ ok: true });
      await Promise.resolve();
    });

    expect(button.querySelector(".animate-spin")).toBeNull();
    expect(screen.getByPlaceholderText("Add a subtask")).toHaveValue("");
  });
});
