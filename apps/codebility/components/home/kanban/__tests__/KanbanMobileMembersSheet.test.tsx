import { fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { AssigneeOption } from "@/types/home/kanban/kanban";

const { useAssigneeCandidatesMock, candidates } = vi.hoisted(() => ({
  useAssigneeCandidatesMock: vi.fn<
    (
      query: string,
      projectId: string,
      enabled: boolean,
    ) => {
      candidates: AssigneeOption[];
      isLoading: boolean;
      error: string | null;
    }
  >(),
  candidates: [
    {
      id: "member-1",
      firstName: "Ada",
      lastName: "Lovelace",
      imageUrl: null,
      displayPosition: "Frontend Developer",
      username: "ada",
    },
    {
      id: "member-2",
      firstName: "Grace",
      lastName: "Hopper",
      imageUrl: null,
      displayPosition: null,
      username: null,
    },
  ] satisfies AssigneeOption[],
}));

vi.mock("@/hooks/home/kanban/use-assignee-candidates", () => ({
  useAssigneeCandidates: (query: string, projectId: string, enabled: boolean) =>
    useAssigneeCandidatesMock(query, projectId, enabled),
}));

vi.mock("@codevs/ui/sheet", () => ({
  Sheet: ({
    open,
    onOpenChange,
    children,
  }: {
    open: boolean;
    onOpenChange?: (open: boolean) => void;
    children?: ReactNode;
  }) =>
    open ? (
      <div>
        <button type="button" onClick={() => onOpenChange?.(false)}>
          Close sheet
        </button>
        {children}
      </div>
    ) : null,
  SheetContent: ({ children }: { children?: ReactNode }) => (
    <div role="dialog">{children}</div>
  ),
  SheetDescription: ({ children }: { children?: ReactNode }) => <p>{children}</p>,
  SheetHeader: ({ children }: { children?: ReactNode }) => <div>{children}</div>,
  SheetTitle: ({ children }: { children?: ReactNode }) => <h2>{children}</h2>,
}));

import KanbanMobileMembersSheet from "@/components/home/kanban/KanbanMobileMembersSheet";

describe("KanbanMobileMembersSheet", () => {
  beforeEach(() => {
    useAssigneeCandidatesMock.mockReset();
    useAssigneeCandidatesMock.mockReturnValue({
      candidates,
      isLoading: false,
      error: null,
    });
  });

  it("lists project members and searches without showing a member count", () => {
    const onOpenChange = vi.fn();

    render(
      <KanbanMobileMembersSheet
        open
        onOpenChange={onOpenChange}
        projectId="project-1"
      />,
    );

    expect(screen.getByRole("heading", { name: "Members" })).toBeInTheDocument();
    expect(screen.getByText("Ada Lovelace")).toBeInTheDocument();
    expect(screen.getByText("@ada")).toBeInTheDocument();
    expect(screen.getByText("Grace Hopper")).toBeInTheDocument();
    expect(screen.queryByText(/\d+\s+members/i)).not.toBeInTheDocument();
    expect(useAssigneeCandidatesMock).toHaveBeenLastCalledWith(
      "",
      "project-1",
      true,
    );

    fireEvent.change(screen.getByRole("searchbox", { name: "Search project members" }), {
      target: { value: "ada" },
    });
    expect(useAssigneeCandidatesMock).toHaveBeenLastCalledWith(
      "ada",
      "project-1",
      true,
    );
  });

  it("resets the search query when closed", () => {
    const onOpenChange = vi.fn();

    const { rerender } = render(
      <KanbanMobileMembersSheet
        open
        onOpenChange={onOpenChange}
        projectId="project-1"
      />,
    );

    fireEvent.change(screen.getByRole("searchbox", { name: "Search project members" }), {
      target: { value: "ada" },
    });

    fireEvent.click(screen.getByRole("button", { name: "Close sheet" }));
    expect(onOpenChange).toHaveBeenCalledWith(false);

    rerender(
      <KanbanMobileMembersSheet
        open={false}
        onOpenChange={onOpenChange}
        projectId="project-1"
      />,
    );
    rerender(
      <KanbanMobileMembersSheet
        open
        onOpenChange={onOpenChange}
        projectId="project-1"
      />,
    );

    expect(useAssigneeCandidatesMock).toHaveBeenLastCalledWith(
      "",
      "project-1",
      true,
    );
  });

  it("renders loading and empty states", () => {
    useAssigneeCandidatesMock.mockReturnValue({
      candidates: [],
      isLoading: true,
      error: null,
    });

    const { rerender } = render(
      <KanbanMobileMembersSheet open onOpenChange={vi.fn()} projectId="project-1" />,
    );

    expect(screen.getByRole("status")).toHaveTextContent("Loading members...");

    useAssigneeCandidatesMock.mockReturnValue({
      candidates: [],
      isLoading: false,
      error: "Could not load members.",
    });

    rerender(
      <KanbanMobileMembersSheet open onOpenChange={vi.fn()} projectId="project-1" />,
    );

    expect(screen.getByRole("alert")).toHaveTextContent("Could not load members.");
  });
});
