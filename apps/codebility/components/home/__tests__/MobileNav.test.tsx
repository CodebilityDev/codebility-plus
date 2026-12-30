import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { AnchorHTMLAttributes, ReactNode } from "react";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { useKanbanMobileUiStore } from "@/hooks/global/use-kanban-mobile-ui";
import type { CurrentUserProfile } from "@/types/global/current-user";
import type { Sidebar } from "@/types/home/home";

const { backMock, pushMock, pathnameMock } = vi.hoisted(() => ({
  backMock: vi.fn(),
  pushMock: vi.fn(),
  pathnameMock: { current: "/home" },
}));

vi.mock("next/navigation", () => ({
  usePathname: () => pathnameMock.current,
  useRouter: () => ({ back: backMock, push: pushMock }),
}));

vi.mock("next/link", () => ({
  default: ({
    href,
    children,
    onClick,
    ...props
  }: AnchorHTMLAttributes<HTMLAnchorElement> & {
    href: string;
    children?: ReactNode;
  }) => (
    <a
      href={href}
      onClick={(event) => {
        event.preventDefault();
        onClick?.(event);
      }}
      {...props}
    >
      {children}
    </a>
  ),
}));

vi.mock("next/image", () => ({
  default: ({ src, alt }: { src: string; alt: string }) => (
    <span data-src={src} data-alt={alt} />
  ),
}));

vi.mock("@/components/home/AccountSessionMenu", () => ({
  default: ({
    currentUser,
    roleName,
  }: {
    currentUser: CurrentUserProfile | null;
    roleName?: string | null;
  }) => (
    <div
      data-testid="account-session-menu"
      data-email={currentUser?.email_address ?? ""}
      data-role={roleName ?? ""}
    />
  ),
}));

import MobileNav from "@/components/home/MobileNav";

const profile: CurrentUserProfile = {
  id: "user-1",
  first_name: "Ada",
  last_name: "Lovelace",
  email_address: "ada@example.com",
  image_url: null,
  role_id: 1,
  application_status: "passed",
  internal_status: "admin",
  availability_status: true,
};

const memberSidebar: Sidebar[] = [
  {
    id: "menu",
    title: "Menu",
    links: [
      {
        route: "/home",
        imgURL: "/assets/svgs/icon-dashboard.svg",
        label: "Home",
        permission: "dashboard",
      },
    ],
  },
  {
    id: "work",
    title: "Work",
    links: [
      {
        route: "/home/kanban",
        imgURL: "/assets/svgs/icon-kanban.svg",
        label: "Kanban",
        permission: "kanban",
      },
    ],
  },
];

const adminSidebar: Sidebar[] = [
  ...memberSidebar,
  {
    id: "management",
    title: "Management",
    links: [
      {
        route: "/home/applicants",
        imgURL: "/assets/svgs/icon-applicant.svg",
        label: "Applicants",
        permission: "applicants",
      },
      {
        route: "/home/projects",
        imgURL: "/assets/svgs/icon-kanban.svg",
        label: "Projects",
        permission: "projects",
      },
      {
        route: "/home/members",
        imgURL: "/assets/svgs/icon-interns.svg",
        label: "Members",
        permission: "dashboard",
      },
    ],
  },
];

function setHistoryLength(length: number) {
  Object.defineProperty(window.history, "length", {
    configurable: true,
    get: () => length,
  });
}

function navElement(sidebarData: Sidebar[] = adminSidebar) {
  return (
    <MobileNav
      currentUser={profile}
      sidebarData={sidebarData}
      roleName="Admin"
    />
  );
}

function renderWithPath(
  pathname: string,
  sidebarData: Sidebar[] = adminSidebar,
) {
  pathnameMock.current = pathname;
  return render(navElement(sidebarData));
}

function getBottomNav() {
  return screen.getByRole("navigation", { name: "Mobile navigation" });
}

beforeAll(() => {
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    writable: true,
    value: (query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }),
  });
});

beforeEach(() => {
  pathnameMock.current = "/home";
  backMock.mockReset();
  pushMock.mockReset();
  setHistoryLength(1);
  useKanbanMobileUiStore.setState({ searchQuery: "" });
});

afterAll(() => {
  Reflect.deleteProperty(window.history, "length");
});

describe("MobileNav bottom navigation", () => {
  it("renders the permission-filtered sidebar links plus Settings", () => {
    renderWithPath("/home");

    const nav = getBottomNav();
    const links = within(nav).getAllByRole("link");

    expect(links.map((link) => link.getAttribute("href"))).toEqual([
      "/home",
      "/home/kanban",
      "/home/applicants",
      "/home/projects",
      "/home/members",
      "/home/account-settings",
    ]);
    expect(
      within(nav).getByRole("link", {
        name: "Navigate to Home (current page)",
      }),
    ).toHaveAttribute("aria-current", "page");
    expect(
      within(nav).getByRole("link", { name: "Navigate to Settings" }),
    ).toHaveAttribute("href", "/home/account-settings");
  });

  it("renders only the sidebar data it receives and no dead routes", () => {
    renderWithPath("/home", memberSidebar);

    const nav = getBottomNav();

    expect(
      within(nav)
        .getAllByRole("link")
        .map((link) => link.getAttribute("href")),
    ).toEqual(["/home", "/home/kanban", "/home/account-settings"]);
    expect(within(nav).queryByText("My Tasks")).not.toBeInTheDocument();
    expect(within(nav).queryByText("Inbox")).not.toBeInTheDocument();
    expect(
      within(nav).queryByRole("link", { name: /My Tasks|Inbox/ }),
    ).not.toBeInTheDocument();
  });

  it("falls back to the default icon for an unmapped sidebar route", () => {
    renderWithPath("/home/custom", [
      {
        id: "custom",
        title: "Custom",
        links: [
          {
            route: "/home/custom",
            imgURL: "/assets/svgs/icon-dashboard.svg",
            label: "Custom",
            permission: "dashboard",
          },
        ],
      },
    ]);

    const nav = getBottomNav();
    const link = within(nav).getByRole("link", {
      name: "Navigate to Custom (current page)",
    });

    expect(link).toHaveAttribute("aria-current", "page");
    expect(link.querySelector("svg")).toHaveClass("h-[18px]", "w-[18px]");
  });

  it("marks nested section routes and the Settings route active", () => {
    const { rerender } = renderWithPath("/home/kanban/project-1/sprint-1");
    let nav = getBottomNav();

    expect(
      within(nav).getByRole("link", {
        name: "Navigate to Kanban (current page)",
      }),
    ).toHaveAttribute("aria-current", "page");
    expect(
      within(nav).getByRole("link", { name: "Navigate to Home" }),
    ).not.toHaveAttribute("aria-current");
    expect(
      within(nav).getByRole("link", { name: "Navigate to Settings" }),
    ).not.toHaveAttribute("aria-current");

    pathnameMock.current = "/home/account-settings";
    rerender(navElement());
    nav = getBottomNav();

    expect(
      within(nav).getByRole("link", {
        name: "Navigate to Settings (current page)",
      }),
    ).toHaveAttribute("aria-current", "page");
    expect(
      within(nav).getByRole("link", { name: "Navigate to Kanban" }),
    ).not.toHaveAttribute("aria-current");
  });

  it("keeps six admin items compact enough for a 377px viewport", () => {
    renderWithPath("/home");

    const nav = getBottomNav();
    const items = within(nav).getAllByRole("listitem");

    expect(items).toHaveLength(6);
    for (const item of items) {
      expect(item).toHaveClass("min-w-0", "flex-1");
    }
    expect(nav).toHaveClass(
      "fixed",
      "bottom-0",
      "z-40",
      "pb-[env(safe-area-inset-bottom)]",
      "lg:hidden",
    );
    expect(within(nav).getByRole("list")).toHaveClass("h-16");

    const applicantsLink = within(nav).getByRole("link", {
      name: "Navigate to Applicants",
    });
    expect(applicantsLink).toHaveClass("min-w-0", "overflow-hidden");
    expect(within(applicantsLink).getByText("Applicants")).toHaveClass(
      "text-[10px]",
      "truncate",
    );
    expect(applicantsLink.querySelector("svg")).toHaveClass(
      "h-[18px]",
      "w-[18px]",
    );
  });
});

describe("MobileNav top bar", () => {
  it.each([
    ["/home", "Home"],
    ["/home/kanban", "Kanban"],
    ["/home/kanban/project-1/sprint-1", "Codebility Board"],
    ["/home/kanban/project-1/sprint-1/task/CBP-1", "Codebility Board"],
    ["/home/applicants", "Applicants"],
    ["/home/projects", "Projects"],
    ["/home/members", "Members"],
    ["/home/account-settings", "Account settings"],
    ["/home/unknown", "Codebility"],
  ])("shows the mobile title for %s", (pathname, title) => {
    renderWithPath(pathname);

    expect(screen.getByRole("heading", { name: title })).toHaveClass(
      "text-[15px]",
      "font-semibold",
      "truncate",
    );
  });

  it("lays out the fixed top bar with a safe-area offset and room for two controls", () => {
    renderWithPath("/home/kanban/project-1/sprint-1");

    const header = screen.getByRole("banner");

    expect(header).toHaveClass(
      "fixed",
      "top-0",
      "z-40",
      "pt-[env(safe-area-inset-top)]",
      "lg:hidden",
    );
    expect(header.firstElementChild).toHaveClass(
      "h-14",
      "grid-cols-[5rem_minmax(0,1fr)_5rem]",
    );
  });
});

describe("MobileNav search", () => {
  it.each([
    "/home",
    "/home/kanban",
    "/home/kanban/project-1",
    "/home/applicants",
  ])("does not show search on %s", (pathname) => {
    renderWithPath(pathname);

    expect(
      screen.queryByRole("button", { name: "Search tasks" }),
    ).not.toBeInTheDocument();
    expect(screen.queryByRole("searchbox")).not.toBeInTheDocument();
  });

  it("toggles the inline search, updates the store, and clears with the X", () => {
    renderWithPath("/home/kanban/project-1/sprint-2");

    const toggle = screen.getByRole("button", { name: "Search tasks" });
    expect(toggle).toHaveAttribute("aria-expanded", "false");

    fireEvent.click(toggle);

    const input = screen.getByRole("searchbox", { name: "Search tasks" });

    expect(input).toHaveAttribute("placeholder", "Search tasks");
    expect(input).toHaveFocus();
    expect(
      screen.queryByRole("heading", { name: "Codebility Board" }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Search tasks" }),
    ).toHaveAttribute("aria-expanded", "true");

    fireEvent.change(input, { target: { value: "auth" } });

    expect(useKanbanMobileUiStore.getState().searchQuery).toBe("auth");
    expect(input).toHaveValue("auth");

    fireEvent.click(screen.getByRole("button", { name: "Clear search" }));

    expect(useKanbanMobileUiStore.getState().searchQuery).toBe("");
    expect(input).toHaveValue("");
    expect(
      screen.queryByRole("button", { name: "Clear search" }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole("searchbox", { name: "Search tasks" })).toBeInTheDocument();
  });

  it("closes search and clears the query on Escape", () => {
    renderWithPath("/home/kanban/project-1/sprint-2");
    fireEvent.click(screen.getByRole("button", { name: "Search tasks" }));
    const input = screen.getByRole("searchbox", { name: "Search tasks" });
    fireEvent.change(input, { target: { value: "billing" } });

    fireEvent.keyDown(input, { key: "Escape" });

    expect(useKanbanMobileUiStore.getState().searchQuery).toBe("");
    expect(
      screen.queryByRole("searchbox", { name: "Search tasks" }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Codebility Board" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Search tasks" }),
    ).toHaveAttribute("aria-expanded", "false");
  });

  it("closes search and clears the query with the toggle button", () => {
    renderWithPath("/home/kanban/project-1/sprint-2");
    fireEvent.click(screen.getByRole("button", { name: "Search tasks" }));
    fireEvent.change(
      screen.getByRole("searchbox", { name: "Search tasks" }),
      { target: { value: "billing" } },
    );

    fireEvent.click(screen.getByRole("button", { name: "Search tasks" }));

    expect(useKanbanMobileUiStore.getState().searchQuery).toBe("");
    expect(
      screen.queryByRole("searchbox", { name: "Search tasks" }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Codebility Board" }),
    ).toBeInTheDocument();
  });

  it("clears the query and closes search when the route changes", () => {
    const { rerender } = renderWithPath("/home/kanban/project-1/sprint-2");
    fireEvent.click(screen.getByRole("button", { name: "Search tasks" }));
    fireEvent.change(
      screen.getByRole("searchbox", { name: "Search tasks" }),
      { target: { value: "billing" } },
    );
    expect(useKanbanMobileUiStore.getState().searchQuery).toBe("billing");

    pathnameMock.current = "/home/kanban/project-2/sprint-9";
    rerender(navElement());

    expect(useKanbanMobileUiStore.getState().searchQuery).toBe("");
    expect(
      screen.queryByRole("searchbox", { name: "Search tasks" }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Codebility Board" }),
    ).toBeInTheDocument();

    pathnameMock.current = "/home/applicants";
    rerender(navElement());

    expect(
      screen.getByRole("heading", { name: "Applicants" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Search tasks" }),
    ).not.toBeInTheDocument();
  });
});

describe("MobileNav back and menu controls", () => {
  it("shows a brand link to /home instead of a back button on the home route", () => {
    renderWithPath("/home");

    const header = screen.getByRole("banner");

    expect(
      within(header).getByRole("link", { name: "Codebility home" }),
    ).toHaveAttribute("href", "/home");
    expect(
      within(header).queryByRole("button", { name: "Go back" }),
    ).not.toBeInTheDocument();
  });

  it("goes back when history exists", () => {
    setHistoryLength(2);
    renderWithPath("/home/applicants");

    fireEvent.click(screen.getByRole("button", { name: "Go back" }));

    expect(backMock).toHaveBeenCalledTimes(1);
    expect(pushMock).not.toHaveBeenCalled();
  });

  it("falls back to /home when there is no history", () => {
    setHistoryLength(1);
    renderWithPath("/home/applicants");

    fireEvent.click(screen.getByRole("button", { name: "Go back" }));

    expect(pushMock).toHaveBeenCalledWith("/home");
    expect(backMock).not.toHaveBeenCalled();
  });

  it("opens the navigation sheet with sidebar links, utility links, and the account menu", async () => {
    renderWithPath("/home");

    const menuButton = screen.getByRole("button", {
      name: "Open navigation menu",
    });

    expect(menuButton).toHaveAttribute("aria-controls", "mobile-navigation");
    expect(menuButton).toHaveAttribute("aria-expanded", "false");

    fireEvent.click(menuButton);

    const dialog = await screen.findByRole("dialog");

    expect(dialog).toHaveAttribute("id", "mobile-navigation");
    expect(menuButton).toHaveAttribute("aria-expanded", "true");
    expect(
      within(dialog).getByRole("navigation", { name: "Main navigation" }),
    ).toBeInTheDocument();
    expect(
      within(dialog).getByRole("link", { name: "Navigate to Applicants" }),
    ).toHaveAttribute("href", "/home/applicants");
    expect(
      within(dialog).getByRole("link", { name: "Navigate to Settings" }),
    ).toHaveAttribute("href", "/home/account-settings");

    const accountMenu = within(dialog).getByTestId("account-session-menu");

    expect(accountMenu).toHaveAttribute("data-role", "Admin");
    expect(accountMenu).toHaveAttribute("data-email", "ada@example.com");

    fireEvent.click(
      within(dialog).getByRole("link", { name: "Navigate to Applicants" }),
    );

    await waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });
  });

  it("shows the menu control on every route, including board detail", () => {
    renderWithPath("/home/kanban/project-1/sprint-1");

    expect(
      screen.getByRole("button", { name: "Open navigation menu" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Search tasks" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Go back" })).toBeInTheDocument();
  });
});
