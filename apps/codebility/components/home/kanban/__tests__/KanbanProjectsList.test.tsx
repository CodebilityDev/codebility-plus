import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { KanbanListPage, ProjectListItem } from "@/types/home/kanban/kanban";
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

describe("KanbanProjectsList", () => {
  beforeEach(() => {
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
      .mockResolvedValueOnce(result([project("a", { name: "Alpha" })], 10))
      .mockResolvedValueOnce(result([project("b", { name: "Beta" })], null));

    render(<KanbanProjectsList refreshKey="projects-more" />);

    await screen.findAllByText("Alpha");
    fireEvent.click(await screen.findByRole("button", { name: "Load more" }));

    await waitFor(() => {
      expect(getKanbanProjectsPageMock).toHaveBeenLastCalledWith({
        query: "",
        offset: 10,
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
});
