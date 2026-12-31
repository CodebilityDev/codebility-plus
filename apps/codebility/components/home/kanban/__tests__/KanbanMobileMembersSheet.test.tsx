import { act, fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { AssigneeOption } from "@/types/home/kanban/kanban";

interface HookValue {
  members: AssigneeOption[];
  isLoading: boolean;
  isFetchingNextPage: boolean;
  hasNextPage: boolean;
  fetchNextPage: () => Promise<void>;
  error: string | null;
  retry: () => void;
}

const {
  useProjectMembersInfiniteMock,
  fetchNextPageMock,
  retryMock,
  members,
} = vi.hoisted(() => ({
  useProjectMembersInfiniteMock: vi.fn<
    (query: string, projectId: string, enabled: boolean) => HookValue
  >(),
  fetchNextPageMock: vi.fn<() => Promise<void>>(),
  retryMock: vi.fn<() => void>(),
  members: [
    {
      id: "member-1",
      firstName: "Ada",
      lastName: "Lovelace",
      imageUrl: null,
      displayPosition: "Frontend Developer",
    },
    {
      id: "member-2",
      firstName: "Grace",
      lastName: "Hopper",
      imageUrl: null,
      displayPosition: "Engineering Manager",
    },
  ] satisfies AssigneeOption[],
}));

vi.mock("@/hooks/home/kanban/use-project-members-infinite", () => ({
  useProjectMembersInfinite: (
    query: string,
    projectId: string,
    enabled: boolean,
  ) => useProjectMembersInfiniteMock(query, projectId, enabled),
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

function hookValue(overrides: Partial<HookValue> = {}): HookValue {
  return {
    members,
    isLoading: false,
    isFetchingNextPage: false,
    hasNextPage: false,
    fetchNextPage: fetchNextPageMock,
    error: null,
    retry: retryMock,
    ...overrides,
  };
}

function renderSheet({
  open = true,
  onOpenChange = vi.fn(),
}: {
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
} = {}) {
  return render(
    <KanbanMobileMembersSheet
      open={open}
      onOpenChange={onOpenChange}
      projectId="project-1"
    />,
  );
}

function stubIntersectionObserver() {
  const instances: {
    observe: ReturnType<typeof vi.fn>;
    disconnect: ReturnType<typeof vi.fn>;
    trigger: (isIntersecting: boolean) => void;
  }[] = [];

  class MockIntersectionObserver {
    root = null;
    rootMargin = "";
    thresholds = [];
    observe = vi.fn();
    unobserve = vi.fn();
    disconnect = vi.fn();
    takeRecords = vi.fn(() => []);

    constructor(callback: IntersectionObserverCallback) {
      instances.push({
        observe: this.observe,
        disconnect: this.disconnect,
        trigger: (isIntersecting) => {
          callback(
            [{ isIntersecting } as IntersectionObserverEntry],
            this,
          );
        },
      });
    }
  }

  vi.stubGlobal("IntersectionObserver", MockIntersectionObserver);

  return instances;
}

describe("KanbanMobileMembersSheet", () => {
  beforeEach(() => {
    useProjectMembersInfiniteMock.mockReset();
    fetchNextPageMock.mockReset().mockResolvedValue(undefined);
    retryMock.mockReset();
    useProjectMembersInfiniteMock.mockReturnValue(hookValue());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("lists project members and passes search changes to the hook without a member count", () => {
    const onOpenChange = vi.fn();

    renderSheet({ onOpenChange });

    expect(screen.getByRole("heading", { name: "Members" })).toBeInTheDocument();
    expect(screen.getByText("Ada Lovelace")).toBeInTheDocument();
    expect(screen.getByText("Frontend Developer")).toBeInTheDocument();
    expect(screen.getByText("Grace Hopper")).toBeInTheDocument();
    expect(screen.getByText("Engineering Manager")).toBeInTheDocument();
    expect(screen.queryByText(/@/)).not.toBeInTheDocument();
    expect(screen.queryByText(/\d+\s+members/i)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Load more" })).not.toBeInTheDocument();
    expect(useProjectMembersInfiniteMock).toHaveBeenLastCalledWith(
      "",
      "project-1",
      true,
    );

    fireEvent.change(
      screen.getByRole("searchbox", { name: "Search project members" }),
      { target: { value: "ada" } },
    );

    expect(useProjectMembersInfiniteMock).toHaveBeenLastCalledWith(
      "ada",
      "project-1",
      true,
    );

    fireEvent.change(
      screen.getByRole("searchbox", { name: "Search project members" }),
      { target: { value: "" } },
    );

    expect(useProjectMembersInfiniteMock).toHaveBeenLastCalledWith(
      "",
      "project-1",
      true,
    );
  });

  it("resets the search query when closed", () => {
    const onOpenChange = vi.fn();

    const { rerender } = renderSheet({ onOpenChange });

    fireEvent.change(
      screen.getByRole("searchbox", { name: "Search project members" }),
      { target: { value: "ada" } },
    );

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

    expect(useProjectMembersInfiniteMock).toHaveBeenLastCalledWith(
      "",
      "project-1",
      true,
    );
  });

  it("renders loading and empty states", () => {
    useProjectMembersInfiniteMock.mockReturnValue(
      hookValue({ members: [], isLoading: true }),
    );

    const { rerender } = renderSheet();

    expect(screen.getByRole("status")).toHaveTextContent("Loading members...");

    useProjectMembersInfiniteMock.mockReturnValue(
      hookValue({ members: [], isLoading: false }),
    );
    rerender(
      <KanbanMobileMembersSheet
        open
        onOpenChange={vi.fn()}
        projectId="project-1"
      />,
    );

    expect(screen.getByText("No members found.")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("shows the initial error with a retry action", () => {
    useProjectMembersInfiniteMock.mockReturnValue(
      hookValue({ members: [], error: "Could not load members." }),
    );

    renderSheet();

    expect(screen.getByRole("alert")).toHaveTextContent(
      "Could not load members.",
    );

    fireEvent.click(screen.getByRole("button", { name: "Try again" }));

    expect(retryMock).toHaveBeenCalledTimes(1);
  });

  it("loads more members through the button and shows the loading-more state", () => {
    useProjectMembersInfiniteMock.mockReturnValue(
      hookValue({ hasNextPage: true }),
    );

    const { rerender } = renderSheet();

    const loadMore = screen.getByRole("button", { name: "Load more" });
    fireEvent.click(loadMore);

    expect(fetchNextPageMock).toHaveBeenCalledTimes(1);

    useProjectMembersInfiniteMock.mockReturnValue(
      hookValue({ hasNextPage: true, isFetchingNextPage: true }),
    );
    rerender(
      <KanbanMobileMembersSheet
        open
        onOpenChange={vi.fn()}
        projectId="project-1"
      />,
    );

    expect(screen.getByRole("status")).toHaveTextContent(
      "Loading more members...",
    );
    expect(
      screen.queryByRole("button", { name: "Load more" }),
    ).not.toBeInTheDocument();
    expect(screen.getByText("Ada Lovelace")).toBeInTheDocument();

    useProjectMembersInfiniteMock.mockReturnValue(
      hookValue({ hasNextPage: false }),
    );
    rerender(
      <KanbanMobileMembersSheet
        open
        onOpenChange={vi.fn()}
        projectId="project-1"
      />,
    );

    expect(
      screen.queryByRole("button", { name: "Load more" }),
    ).not.toBeInTheDocument();
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("requests the next page when the scroll sentinel becomes visible", () => {
    const observers = stubIntersectionObserver();
    useProjectMembersInfiniteMock.mockReturnValue(
      hookValue({ hasNextPage: true }),
    );

    const { unmount } = renderSheet();

    expect(observers).toHaveLength(1);
    expect(observers[0]?.observe).toHaveBeenCalledTimes(1);

    act(() => {
      observers[0]?.trigger(false);
    });
    expect(fetchNextPageMock).not.toHaveBeenCalled();

    act(() => {
      observers[0]?.trigger(true);
    });
    expect(fetchNextPageMock).toHaveBeenCalledTimes(1);

    unmount();
    expect(observers[0]?.disconnect).toHaveBeenCalledTimes(1);
  });

  it("keeps the Load more button as a fallback when IntersectionObserver is unavailable", () => {
    expect(typeof IntersectionObserver).toBe("undefined");
    useProjectMembersInfiniteMock.mockReturnValue(
      hookValue({ hasNextPage: true }),
    );

    renderSheet();

    fireEvent.click(screen.getByRole("button", { name: "Load more" }));

    expect(fetchNextPageMock).toHaveBeenCalledTimes(1);
  });

  it("shows a load-more error with retry while keeping the loaded members", () => {
    useProjectMembersInfiniteMock.mockReturnValue(
      hookValue({ error: "Next page failed" }),
    );

    renderSheet();

    expect(screen.getByText("Ada Lovelace")).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent("Next page failed");
    expect(
      screen.queryByRole("button", { name: "Load more" }),
    ).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Try again" }));

    expect(retryMock).toHaveBeenCalledTimes(1);
  });
});
