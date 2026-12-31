import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { KanbanListPage, ProjectListItem } from "@/types/home/kanban/kanban";
import { KANBAN_LIST_PAGE_SIZE } from "@/constants/home/kanban/kanban";
import { formatDateRange } from "@/utils/global/date";

const { getKanbanProjectsPageMock, getKanbanSprintsPageMock } = vi.hoisted(() => ({
  getKanbanProjectsPageMock: vi.fn(),
  getKanbanSprintsPageMock: vi.fn(),
}));

vi.mock("@/actions/home/kanban/lists", () => ({
  getKanbanProjectsPage: getKanbanProjectsPageMock,
  getKanbanSprintsPage: getKanbanSprintsPageMock,
}));

import KanbanProjectsList from "@/components/home/kanban/KanbanProjectsList";

function project(
  id: string,
  overrides: Partial<ProjectListItem> = {},
): ProjectListItem {
  return {
    id,
    name: `Project ${id}`,
    status: "inprogress",
    projectCode: `P-${id}`,
    startDate: "2026-01-01",
    endDate: "2026-02-01",
    ...overrides,
  };
}

function result(
  items: ProjectListItem[],
  nextOffset: number | null,
): KanbanListPage<ProjectListItem> {
  return { items, nextOffset };
}

function stubIntersectionObserver() {
  const instances: {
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
        disconnect: this.disconnect,
        trigger: (isIntersecting) => {
          callback([{ isIntersecting } as IntersectionObserverEntry], this);
        },
      });
    }
  }

  vi.stubGlobal("IntersectionObserver", MockIntersectionObserver);

  return instances;
}

function stubViewport(isDesktop: boolean) {
  vi.stubGlobal(
    "matchMedia",
    vi.fn((query: string) => ({
      matches: isDesktop,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  );
}

describe("KanbanProjectsList", () => {
  beforeEach(() => {
    stubViewport(false);
    getKanbanProjectsPageMock.mockReset();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("loads the first page and renders mobile cards plus the desktop table", async () => {
    getKanbanProjectsPageMock.mockResolvedValue(
      result(
        [
          project("a", { name: "Alpha", status: "completed", projectCode: "ALP" }),
          project("b", {
            name: "Beta",
            status: "pending",
            projectCode: null,
            startDate: "2026-03-01",
            endDate: "2026-04-01",
          }),
        ],
        null,
      ),
    );

    render(<KanbanProjectsList refreshKey="projects-render" />);

    const region = screen.getByRole("region", { name: "Kanban projects" });

    expect(region).toHaveAttribute("aria-busy", "true");

    await waitFor(() => {
      expect(getKanbanProjectsPageMock).toHaveBeenCalledWith({
        query: "",
        offset: 0,
      });
    });
    await screen.findAllByText("Alpha");

    const cardList = within(region).getByRole("list");
    const alphaCard = within(cardList).getByRole("link", { name: /Alpha/ });

    expect(alphaCard).toHaveAttribute("href", "/home/kanban/a");
    expect(within(cardList).getByText("Completed")).toBeInTheDocument();
    expect(within(cardList).getByText("ALP")).toBeInTheDocument();
    expect(
      within(cardList).getByText(
        formatDateRange("2026-01-01", "2026-02-01") ?? "",
      ),
    ).toBeInTheDocument();

    const table = within(region).getByRole("table");

    expect(within(table).getByRole("link", { name: "Alpha" })).toHaveAttribute(
      "href",
      "/home/kanban/a",
    );
    expect(within(table).getByText("Pending")).toBeInTheDocument();
    expect(within(table).getByText("—")).toBeInTheDocument();
    expect(
      within(region).getByRole("searchbox", { name: "Search projects" }),
    ).toBeInTheDocument();
  });

  it("loads more projects when the Load more button is clicked", async () => {
    getKanbanProjectsPageMock
      .mockResolvedValueOnce(
        result([project("a", { name: "Alpha" })], KANBAN_LIST_PAGE_SIZE),
      )
      .mockResolvedValueOnce(result([project("b", { name: "Beta" })], null));

    render(<KanbanProjectsList refreshKey="projects-more" />);

    await screen.findAllByText("Alpha");
    fireEvent.click(await screen.findByRole("button", { name: "Load more" }));

    await waitFor(() => {
      expect(getKanbanProjectsPageMock).toHaveBeenLastCalledWith({
        query: "",
        offset: KANBAN_LIST_PAGE_SIZE,
      });
    });
    await screen.findAllByText("Beta");
    expect(
      screen.queryByRole("button", { name: "Load more" }),
    ).not.toBeInTheDocument();
  });

  it("loads the next page automatically when the sentinel intersects", async () => {
    const observers = stubIntersectionObserver();
    getKanbanProjectsPageMock
      .mockResolvedValueOnce(result([project("a", { name: "Alpha" })], 1))
      .mockResolvedValueOnce(result([project("b", { name: "Beta" })], null));

    render(<KanbanProjectsList refreshKey="projects-observer" />);

    await screen.findAllByText("Alpha");
    await waitFor(() => {
      expect(observers.length).toBeGreaterThan(0);
    });

    act(() => observers[0]?.trigger(true));

    await waitFor(() => {
      expect(getKanbanProjectsPageMock).toHaveBeenLastCalledWith({
        query: "",
        offset: 1,
      });
    });
    await screen.findAllByText("Beta");
  });

  it("filters projects through the server action and caches the previous query", async () => {
    getKanbanProjectsPageMock.mockImplementation(
      ({ query }: { query: string; offset: number }) =>
        Promise.resolve(
          query === ""
            ? result([project("a", { name: "Alpha" })], null)
            : query === "zzz"
              ? result([], null)
              : result([project("b", { name: "Beta" })], null),
        ),
    );

    render(<KanbanProjectsList refreshKey="projects-filter" />);

    await screen.findAllByText("Alpha");
    const search = screen.getByRole("searchbox", { name: "Search projects" });

    fireEvent.change(search, { target: { value: "  beta  " } });

    await waitFor(
      () => {
        expect(getKanbanProjectsPageMock).toHaveBeenLastCalledWith({
          query: "beta",
          offset: 0,
        });
      },
      { timeout: 1500 },
    );
    await screen.findAllByText("Beta");

    fireEvent.change(search, { target: { value: "zzz" } });

    await screen.findByText("No projects found");
    expect(
      screen.getByText("Try a different project name or code."),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Clear search" }));

    expect(search).toHaveValue("");
    await screen.findAllByText("Alpha");
    const projectCalls = getKanbanProjectsPageMock.mock.calls.map(
      (call) => call[0] as { query: string; offset: number },
    );
    expect(
      projectCalls.filter((input) => input.query === ""),
    ).toHaveLength(1);
  });

  it("shows an error and retries when the first page fails", async () => {
    getKanbanProjectsPageMock
      .mockRejectedValueOnce(new Error("Projects failed"))
      .mockResolvedValueOnce(result([project("a", { name: "Alpha" })], null));

    render(<KanbanProjectsList refreshKey="projects-error" />);

    const alert = await screen.findByRole("alert");

    expect(alert).toHaveTextContent("Projects failed");
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));

    await screen.findAllByText("Alpha");
    expect(getKanbanProjectsPageMock).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("paginates the desktop table with Previous and Next", async () => {
    stubViewport(true);
    getKanbanProjectsPageMock
      .mockResolvedValueOnce(
        result([project("a", { name: "Alpha" })], KANBAN_LIST_PAGE_SIZE),
      )
      .mockResolvedValueOnce(result([project("b", { name: "Beta" })], null));

    render(<KanbanProjectsList refreshKey="projects-desktop" />);

    await screen.findAllByText("Alpha");

    const previous = await screen.findByRole("button", {
      name: "Previous page",
    });
    const next = screen.getByRole("button", { name: "Next page" });

    expect(previous).toBeDisabled();
    expect(next).toBeEnabled();
    expect(
      screen.queryByRole("button", { name: "Load more" }),
    ).not.toBeInTheDocument();
    expect(screen.getByText("Page 1")).toBeInTheDocument();

    fireEvent.click(next);

    await waitFor(() => {
      expect(getKanbanProjectsPageMock).toHaveBeenLastCalledWith({
        query: "",
        offset: KANBAN_LIST_PAGE_SIZE,
      });
    });
    await screen.findAllByText("Beta");
    expect(screen.getByText("Page 2")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Previous page" }),
    ).toBeEnabled();
    expect(screen.getByRole("button", { name: "Next page" })).toBeDisabled();

    fireEvent.click(screen.getByRole("button", { name: "Previous page" }));

    await screen.findAllByText("Alpha");
    expect(getKanbanProjectsPageMock).toHaveBeenCalledTimes(2);
    expect(screen.getByText("Page 1")).toBeInTheDocument();
  });

  it("resets desktop pagination when the search changes", async () => {
    stubViewport(true);
    getKanbanProjectsPageMock.mockImplementation(
      ({ query, offset }: { query: string; offset: number }) => {
        if (query === "beta") {
          return Promise.resolve(result([project("b", { name: "Beta" })], null));
        }

        return Promise.resolve(
          offset === 0
            ? result(
                [project("a", { name: "Alpha" })],
                KANBAN_LIST_PAGE_SIZE,
              )
            : result([project("c", { name: "Gamma" })], null),
        );
      },
    );

    render(<KanbanProjectsList refreshKey="projects-desktop-search" />);

    await screen.findAllByText("Alpha");
    fireEvent.click(screen.getByRole("button", { name: "Next page" }));
    await screen.findAllByText("Gamma");
    expect(screen.getByText("Page 2")).toBeInTheDocument();

    fireEvent.change(
      screen.getByRole("searchbox", { name: "Search projects" }),
      { target: { value: "beta" } },
    );

    await waitFor(
      () => {
        expect(getKanbanProjectsPageMock).toHaveBeenLastCalledWith({
          query: "beta",
          offset: 0,
        });
      },
      { timeout: 1500 },
    );
    await screen.findAllByText("Beta");
    expect(screen.getByText("Page 1")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Previous page" }),
    ).toBeDisabled();
    expect(screen.getByRole("button", { name: "Next page" })).toBeDisabled();
  });
});
