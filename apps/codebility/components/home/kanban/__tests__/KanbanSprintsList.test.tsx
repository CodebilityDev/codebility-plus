import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { KanbanListPage, SprintListItem } from "@/types/home/kanban/kanban";
import { KANBAN_LIST_PAGE_SIZE } from "@/constants/home/kanban/kanban";
import { formatShortDate } from "@/utils/global/date";

const { getKanbanProjectsPageMock, getKanbanSprintsPageMock } = vi.hoisted(() => ({
  getKanbanProjectsPageMock: vi.fn(),
  getKanbanSprintsPageMock: vi.fn(),
}));

vi.mock("@/actions/home/kanban/lists", () => ({
  getKanbanProjectsPage: getKanbanProjectsPageMock,
  getKanbanSprintsPage: getKanbanSprintsPageMock,
}));

import KanbanSprintsList from "@/components/home/kanban/KanbanSprintsList";

function sprint(
  id: string,
  overrides: Partial<SprintListItem> = {},
): SprintListItem {
  return {
    id,
    name: `Sprint ${id}`,
    startAt: "2026-01-01T00:00:00",
    endAt: "2026-01-10T00:00:00",
    hasBoard: true,
    ...overrides,
  };
}

function result(
  items: SprintListItem[],
  nextOffset: number | null,
): KanbanListPage<SprintListItem> {
  return { items, nextOffset };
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

describe("KanbanSprintsList", () => {
  beforeEach(() => {
    stubViewport(false);
    getKanbanSprintsPageMock.mockReset();
    getKanbanProjectsPageMock.mockReset();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("loads the first page and renders mobile cards plus the desktop table", async () => {
    getKanbanSprintsPageMock.mockResolvedValue(
      result(
        [
          sprint("one", {
            name: "Sprint One",
            startAt: "2026-01-01T00:00:00",
            endAt: "2026-01-10T00:00:00",
            hasBoard: true,
          }),
          sprint("two", {
            name: "Sprint Two",
            startAt: "2026-02-01T00:00:00",
            endAt: "2026-02-10T00:00:00",
            hasBoard: false,
          }),
        ],
        null,
      ),
    );

    render(
      <KanbanSprintsList projectId="project-1" refreshKey="sprints-render" />,
    );

    const region = screen.getByRole("region", { name: "Project sprints" });

    expect(region).toHaveAttribute("aria-busy", "true");

    await waitFor(() => {
      expect(getKanbanSprintsPageMock).toHaveBeenCalledWith({
        projectId: "project-1",
        query: "",
        offset: 0,
      });
    });
    await screen.findAllByText("Sprint One");

    const cardList = within(region).getByRole("list");
    const firstCard = within(cardList).getByRole("link", {
      name: /Sprint One/,
    });

    expect(firstCard).toHaveAttribute(
      "href",
      "/home/kanban/project-1/one",
    );
    expect(within(cardList).getByText("Ready")).toBeInTheDocument();
    expect(within(cardList).getByText("Not created")).toBeInTheDocument();
    expect(
      within(cardList).getByText(formatShortDate("2026-01-01T00:00:00")),
    ).toBeInTheDocument();
    expect(
      within(cardList).getByText(formatShortDate("2026-01-10T00:00:00")),
    ).toBeInTheDocument();

    const table = within(region).getByRole("table");

    expect(
      within(table).getByRole("link", { name: "Sprint One" }),
    ).toHaveAttribute("href", "/home/kanban/project-1/one");
    expect(within(table).getByText("Ready")).toBeInTheDocument();
    expect(within(table).getByText("Not created")).toBeInTheDocument();
    expect(
      within(region).getByRole("searchbox", { name: "Search sprints" }),
    ).toBeInTheDocument();
  });

  it("loads more sprints when the Load more button is clicked", async () => {
    getKanbanSprintsPageMock
      .mockResolvedValueOnce(
        result(
          [sprint("one", { name: "Sprint One" })],
          KANBAN_LIST_PAGE_SIZE,
        ),
      )
      .mockResolvedValueOnce(result([sprint("two", { name: "Sprint Two" })], null));

    render(
      <KanbanSprintsList projectId="project-1" refreshKey="sprints-more" />,
    );

    await screen.findAllByText("Sprint One");
    fireEvent.click(await screen.findByRole("button", { name: "Load more" }));

    await waitFor(() => {
      expect(getKanbanSprintsPageMock).toHaveBeenLastCalledWith({
        projectId: "project-1",
        query: "",
        offset: KANBAN_LIST_PAGE_SIZE,
      });
    });
    await screen.findAllByText("Sprint Two");
    expect(
      screen.queryByRole("button", { name: "Load more" }),
    ).not.toBeInTheDocument();
  });

  it("filters sprints through the server action and caches the previous query", async () => {
    getKanbanSprintsPageMock.mockImplementation(
      ({ query }: { projectId: string; query: string; offset: number }) =>
        Promise.resolve(
          query === ""
            ? result([sprint("one", { name: "Sprint One" })], null)
            : query === "zzz"
              ? result([], null)
              : result([sprint("two", { name: "Sprint Two" })], null),
        ),
    );

    render(
      <KanbanSprintsList projectId="project-1" refreshKey="sprints-filter" />,
    );

    await screen.findAllByText("Sprint One");
    const search = screen.getByRole("searchbox", { name: "Search sprints" });

    fireEvent.change(search, { target: { value: "  two  " } });

    await waitFor(
      () => {
        expect(getKanbanSprintsPageMock).toHaveBeenLastCalledWith({
          projectId: "project-1",
          query: "two",
          offset: 0,
        });
      },
      { timeout: 1500 },
    );
    await screen.findAllByText("Sprint Two");

    fireEvent.change(search, { target: { value: "zzz" } });

    await screen.findByText("No sprints found");
    expect(
      screen.getByText("Try a different sprint name."),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Clear search" }));

    expect(search).toHaveValue("");
    await screen.findAllByText("Sprint One");
    const sprintCalls = getKanbanSprintsPageMock.mock.calls.map(
      (call) =>
        call[0] as { projectId: string; query: string; offset: number },
    );
    expect(
      sprintCalls.filter((input) => input.query === ""),
    ).toHaveLength(1);
  });

  it("shows an error and retries when the first page fails", async () => {
    getKanbanSprintsPageMock
      .mockRejectedValueOnce(new Error("Sprints failed"))
      .mockResolvedValueOnce(result([sprint("one", { name: "Sprint One" })], null));

    render(
      <KanbanSprintsList projectId="project-1" refreshKey="sprints-error" />,
    );

    const alert = await screen.findByRole("alert");

    expect(alert).toHaveTextContent("Sprints failed");
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));

    await screen.findAllByText("Sprint One");
    expect(getKanbanSprintsPageMock).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("paginates the desktop table with Previous and Next", async () => {
    stubViewport(true);
    getKanbanSprintsPageMock
      .mockResolvedValueOnce(
        result(
          [sprint("one", { name: "Sprint One" })],
          KANBAN_LIST_PAGE_SIZE,
        ),
      )
      .mockResolvedValueOnce(
        result([sprint("two", { name: "Sprint Two" })], null),
      );

    render(
      <KanbanSprintsList projectId="project-1" refreshKey="sprints-desktop" />,
    );

    await screen.findAllByText("Sprint One");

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
      expect(getKanbanSprintsPageMock).toHaveBeenLastCalledWith({
        projectId: "project-1",
        query: "",
        offset: KANBAN_LIST_PAGE_SIZE,
      });
    });
    await screen.findAllByText("Sprint Two");
    expect(screen.getByText("Page 2")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Previous page" }),
    ).toBeEnabled();
    expect(screen.getByRole("button", { name: "Next page" })).toBeDisabled();

    fireEvent.click(screen.getByRole("button", { name: "Previous page" }));

    await screen.findAllByText("Sprint One");
    expect(getKanbanSprintsPageMock).toHaveBeenCalledTimes(2);
    expect(screen.getByText("Page 1")).toBeInTheDocument();
  });
});
