import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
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
  getAssigneesByIdsMock,
  members,
} = vi.hoisted(() => ({
  useProjectMembersInfiniteMock: vi.fn<
    (query: string, projectId: string, enabled: boolean) => HookValue
  >(),
  fetchNextPageMock: vi.fn<() => Promise<void>>(),
  retryMock: vi.fn<() => void>(),
  getAssigneesByIdsMock: vi.fn(),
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
    {
      id: "member-3",
      firstName: "Alan",
      lastName: "Turing",
      imageUrl: null,
      displayPosition: null,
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

vi.mock("@/actions/home/kanban/assignees", () => ({
  getAssigneesByIds: getAssigneesByIdsMock,
}));

vi.mock("@codevs/ui/avatar", () => ({
  Avatar: ({
    children,
    className,
    "aria-hidden": ariaHidden,
  }: {
    children?: ReactNode;
    className?: string;
    "aria-hidden"?: boolean | "true";
  }) => (
    <span aria-hidden={ariaHidden} className={className}>
      {children}
    </span>
  ),
  AvatarImage: () => null,
  AvatarFallback: ({ children }: { children?: ReactNode }) => (
    <span>{children}</span>
  ),
}));

vi.mock("@codevs/ui/popover", async () => {
  const React = await import("react");
  const OpenContext = React.createContext<{
    open: boolean;
    setOpen: (open: boolean) => void;
  }>({ open: false, setOpen: () => undefined });

  function Popover({
    open = false,
    onOpenChange,
    children,
  }: {
    open?: boolean;
    onOpenChange?: (open: boolean) => void;
    children?: ReactNode;
  }) {
    return (
      <OpenContext.Provider
        value={{
          open: Boolean(open),
          setOpen: (next) => onOpenChange?.(next),
        }}
      >
        {children}
      </OpenContext.Provider>
    );
  }

  function PopoverTrigger({ children }: { children?: ReactNode }) {
    const { open, setOpen } = React.useContext(OpenContext);

    if (
      !React.isValidElement<{ onClick?: (event: unknown) => void }>(children)
    ) {
      return <>{children}</>;
    }

    return React.cloneElement(children, {
      onClick: (event: unknown) => {
        children.props.onClick?.(event);
        setOpen(!open);
      },
    });
  }

  function PopoverContent({
    children,
    "aria-label": ariaLabel,
    portalContainer,
  }: {
    children?: ReactNode;
    "aria-label"?: string;
    portalContainer?: Element | null;
  }) {
    const { open } = React.useContext(OpenContext);

    return open ? (
      <div
        role="dialog"
        aria-label={ariaLabel}
        data-portal-target={
          portalContainer
            ? (portalContainer.getAttribute("data-testid") ??
              portalContainer.tagName)
            : "none"
        }
      >
        {children}
      </div>
    ) : null;
  }

  return { Popover, PopoverTrigger, PopoverContent };
});

import TaskAssigneePicker from "@/components/home/kanban/TaskAssigneePicker";

interface PickerProps {
  label?: string;
  multiple?: boolean;
  projectId?: string;
  disabledIds?: string[];
  value?: string[];
  disabled?: boolean;
  initialAssignees?: AssigneeOption[];
  onChange?: (ids: string[]) => void;
}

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

function renderPicker({
  label = "primary assignee",
  multiple = true,
  projectId = "project-1",
  disabledIds,
  value = [],
  disabled = false,
  initialAssignees,
  onChange = vi.fn(),
}: PickerProps = {}) {
  const createElement = () => (
    <TaskAssigneePicker
      label={label}
      multiple={multiple}
      projectId={projectId}
      disabledIds={disabledIds}
      value={value}
      onChange={onChange}
      disabled={disabled}
      initialAssignees={initialAssignees}
    />
  );
  const result = render(createElement());

  return {
    onChange,
    rerender: () => result.rerender(createElement()),
    unmount: result.unmount,
  };
}

function openPicker(label = "primary assignee") {
  fireEvent.click(screen.getByRole("button", { name: `Add ${label}` }));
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

describe("TaskAssigneePicker", () => {
  beforeEach(() => {
    useProjectMembersInfiniteMock.mockReset();
    useProjectMembersInfiniteMock.mockReturnValue(hookValue());
    fetchNextPageMock.mockReset().mockResolvedValue(undefined);
    retryMock.mockReset();
    getAssigneesByIdsMock.mockReset().mockResolvedValue([]);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("shows the first page with names and roles only while the popover is open", () => {
    renderPicker();

    expect(useProjectMembersInfiniteMock).toHaveBeenLastCalledWith(
      "",
      "project-1",
      false,
    );
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    openPicker();

    expect(useProjectMembersInfiniteMock).toHaveBeenLastCalledWith(
      "",
      "project-1",
      true,
    );
    const dialog = screen.getByRole("dialog", {
      name: "Select primary assignee",
    });

    expect(within(dialog).getByText("Ada Lovelace")).toBeInTheDocument();
    expect(within(dialog).getByText("Frontend Developer")).toBeInTheDocument();
    expect(within(dialog).getByText("Grace Hopper")).toBeInTheDocument();
    expect(within(dialog).getByText("Engineering Manager")).toBeInTheDocument();
    expect(within(dialog).getByText("Alan Turing")).toBeInTheDocument();
    expect(within(dialog).queryByText(/@/)).not.toBeInTheDocument();
    expect(
      screen.getByPlaceholderText("Search by name or username"),
    ).toBeInTheDocument();
  });

  it("passes search input to the infinite hook and keeps the popover open", () => {
    renderPicker();
    openPicker();

    fireEvent.change(screen.getByLabelText("Search primary assignee"), {
      target: { value: "ada" },
    });

    expect(useProjectMembersInfiniteMock).toHaveBeenLastCalledWith(
      "ada",
      "project-1",
      true,
    );
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("shows the loading skeleton while the first page is loading", () => {
    useProjectMembersInfiniteMock.mockReturnValue(
      hookValue({ members: [], isLoading: true }),
    );

    renderPicker();
    openPicker();

    expect(screen.getByRole("status", { name: "Loading assignees" })).toBeInTheDocument();
    expect(screen.queryByText("No users found")).not.toBeInTheDocument();
  });

  it("loads the next page from the Load more fallback and shows loading more", () => {
    useProjectMembersInfiniteMock.mockReturnValue(
      hookValue({ hasNextPage: true }),
    );

    const { rerender } = renderPicker();
    openPicker();

    fireEvent.click(screen.getByRole("button", { name: "Load more" }));
    expect(fetchNextPageMock).toHaveBeenCalledTimes(1);

    useProjectMembersInfiniteMock.mockReturnValue(
      hookValue({ hasNextPage: true, isFetchingNextPage: true }),
    );
    rerender();

    expect(screen.getByRole("status")).toHaveTextContent(
      "Loading more assignees...",
    );
    expect(
      screen.queryByRole("button", { name: "Load more" }),
    ).not.toBeInTheDocument();
    expect(screen.getByText("Ada Lovelace")).toBeInTheDocument();
    expect(screen.getByRole("dialog")).toBeInTheDocument();

    useProjectMembersInfiniteMock.mockReturnValue(
      hookValue({ hasNextPage: false }),
    );
    rerender();

    expect(
      screen.queryByRole("button", { name: "Load more" }),
    ).not.toBeInTheDocument();
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("requests the next page when the list sentinel becomes visible", () => {
    const observers = stubIntersectionObserver();
    useProjectMembersInfiniteMock.mockReturnValue(
      hookValue({ hasNextPage: true }),
    );

    const { unmount } = renderPicker();
    openPicker();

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

  it("shows the initial error with retry when the first page fails", () => {
    useProjectMembersInfiniteMock.mockReturnValue(
      hookValue({ members: [], error: "Could not load members." }),
    );

    renderPicker();
    openPicker();

    expect(screen.getByRole("alert")).toHaveTextContent(
      "Could not load members.",
    );
    expect(screen.queryByText("No users found")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(retryMock).toHaveBeenCalledTimes(1);
  });

  it("shows a load-more error with retry while keeping loaded assignees", () => {
    useProjectMembersInfiniteMock.mockReturnValue(
      hookValue({ error: "Next page failed", hasNextPage: false }),
    );

    renderPicker();
    openPicker();

    expect(screen.getByText("Ada Lovelace")).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent("Next page failed");
    expect(
      screen.queryByRole("button", { name: "Load more" }),
    ).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(retryMock).toHaveBeenCalledTimes(1);
  });

  it("toggles multiple selections, respects disabledIds, and keeps the popover open", () => {
    const { onChange } = renderPicker({
      value: ["member-1"],
      disabledIds: ["member-3"],
    });
    openPicker();

    const grace = screen.getByRole("button", { name: /Grace Hopper/ });
    const ada = screen.getByRole("button", { name: /^Ada Lovelace/ });
    const alan = screen.getByRole("button", { name: /Alan Turing/ });

    expect(alan).toBeDisabled();
    expect(ada).toHaveAttribute("aria-pressed", "true");
    expect(grace).toHaveAttribute("aria-pressed", "false");
    expect(alan).toHaveAttribute("aria-pressed", "false");
    expect(
      screen.getByRole("button", { name: "Remove Ada Lovelace" }),
    ).toBeInTheDocument();

    fireEvent.click(grace);
    expect(onChange).toHaveBeenLastCalledWith(["member-1", "member-2"]);
    expect(screen.getByRole("dialog")).toBeInTheDocument();

    fireEvent.click(ada);
    expect(onChange).toHaveBeenLastCalledWith([]);
    expect(screen.getByRole("dialog")).toBeInTheDocument();

    fireEvent.click(alan);
    expect(onChange).toHaveBeenCalledTimes(2);
  });

  it("replaces the selection in single-select mode", () => {
    const { onChange } = renderPicker({
      multiple: false,
      value: ["member-1"],
    });
    openPicker();

    fireEvent.click(screen.getByRole("button", { name: /Grace Hopper/ }));

    expect(onChange).toHaveBeenLastCalledWith(["member-2"]);
  });

  it("clears the search when the picker closes and reopens", () => {
    renderPicker();
    openPicker();

    const search = screen.getByLabelText("Search primary assignee");

    fireEvent.change(search, { target: { value: "ada" } });
    expect(useProjectMembersInfiniteMock).toHaveBeenLastCalledWith(
      "ada",
      "project-1",
      true,
    );

    fireEvent.click(screen.getByRole("button", { name: "Add primary assignee" }));

    expect(
      screen.queryByRole("dialog", { name: "Select primary assignee" }),
    ).not.toBeInTheDocument();
    expect(useProjectMembersInfiniteMock).toHaveBeenLastCalledWith(
      "",
      "project-1",
      false,
    );

    openPicker();

    expect(screen.getByLabelText("Search primary assignee")).toHaveValue(
      "",
    );
  });

  it("looks up selected assignees missing from the page through getAssigneesByIds", async () => {
    getAssigneesByIdsMock.mockResolvedValue([
      {
        id: "selected-api-1",
        firstName: "Katherine",
        lastName: "Johnson",
        imageUrl: null,
        displayPosition: "Mathematician",
      },
    ]);

    const { rerender } = renderPicker({ value: ["selected-api-1"] });

    await waitFor(() => {
      expect(getAssigneesByIdsMock).toHaveBeenCalledWith(
        ["selected-api-1"],
        "project-1",
      );
    });

    const remove = await screen.findByRole("button", {
      name: "Remove Katherine Johnson",
    });

    expect(within(remove).getByText("KJ")).toBeInTheDocument();

    rerender();

    expect(getAssigneesByIdsMock).toHaveBeenCalledTimes(1);
  });

  it("resolves initialAssignees for selected avatars without an API lookup", () => {
    renderPicker({
      value: ["selected-initial-1"],
      initialAssignees: [
        {
          id: "selected-initial-1",
          firstName: "Dorothy",
          lastName: "Vaughan",
          imageUrl: null,
          displayPosition: "Supervisor",
        },
      ],
    });

    expect(
      screen.getByRole("button", { name: "Remove Dorothy Vaughan" }),
    ).toBeInTheDocument();
    expect(getAssigneesByIdsMock).not.toHaveBeenCalled();
  });

  it("portals its list inside the enclosing dialog", () => {
    render(
      <div role="dialog" data-testid="task-drawer">
        <TaskAssigneePicker
          label="primary assignee"
          multiple={false}
          projectId="project-1"
          value={[]}
          onChange={vi.fn()}
        />
      </div>,
    );

    openPicker();

    expect(
      screen.getByRole("dialog", { name: "Select primary assignee" }),
    ).toHaveAttribute("data-portal-target", "task-drawer");
  });
});
