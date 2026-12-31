"use client";

import { useEffect, useRef, useState } from "react";
import type { KeyboardEvent } from "react";
import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  ArrowLeft,
  Home,
  Menu,
  Plus,
  Search,
  Settings,
  X,
} from "lucide-react";

import AccountSessionMenu from "@/components/home/AccountSessionMenu";
import SidebarNav, { sidebarIconMap } from "@/components/home/SidebarNav";
import SidebarUtilityLinks from "@/components/home/SidebarUtilityLinks";
import { menuItems } from "@/constants/home/home";
import { useModal } from "@/hooks/global/use-modal";
import useHideSidebarOnResize from "@/hooks/home/useHideSidebarOnResize";
import { useKanbanMobileUiStore } from "@/hooks/global/use-kanban-mobile-ui";
import type { CurrentUserProfile } from "@/types/global/current-user";
import type { Sidebar } from "@/types/home/home";
import { cn } from "@/utils/global/cn";
import {
  getMobilePageTitle,
  isKanbanBoardDetailPath,
  normalizeMobilePath,
} from "@/utils/home/mobile-navigation";

import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@codevs/ui/sheet";

const ICON_BUTTON_CLASS =
  "flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-gray-700 transition-colors hover:bg-gray-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--cb-ring)] dark:text-gray-100 dark:hover:bg-gray-900";
const PRIMARY_BOTTOM_ROUTES = ["/home", "/home/kanban", "/home/projects"];

function MobileTopBar({ pathname }: { pathname: string }) {
  const router = useRouter();
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const searchToggleRef = useRef<HTMLButtonElement>(null);
  const restoreSearchFocusRef = useRef(false);
  const searchQuery = useKanbanMobileUiStore((state) => state.searchQuery);
  const setSearchQuery = useKanbanMobileUiStore(
    (state) => state.setSearchQuery,
  );
  const clearSearch = useKanbanMobileUiStore((state) => state.clearSearch);

  const normalizedPath = normalizeMobilePath(pathname);
  const title = getMobilePageTitle(normalizedPath);
  const isHome = normalizedPath === "/home";
  const isBoardDetail = isKanbanBoardDetailPath(normalizedPath);
  const isSearchActive = isSearchOpen && isBoardDetail;

  useEffect(() => {
    return () => {
      clearSearch();
    };
  }, [clearSearch]);

  useEffect(() => {
    if (isSearchOpen || !restoreSearchFocusRef.current) return;

    restoreSearchFocusRef.current = false;
    searchToggleRef.current?.focus();
  }, [isSearchOpen]);

  const closeSearch = () => {
    restoreSearchFocusRef.current = true;
    setIsSearchOpen(false);
    clearSearch();
  };

  const handleBack = () => {
    if (window.history.length > 1) {
      router.back();
      return;
    }
    router.push("/home");
  };

  const handleSearchToggle = () => {
    if (isSearchOpen) {
      closeSearch();
      return;
    }
    setIsSearchOpen(true);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key === "Escape" && isSearchOpen) {
      event.preventDefault();
      closeSearch();
    }
  };

  return (
    <header
      onKeyDown={handleKeyDown}
      className="fixed inset-x-0 top-0 z-40 border-b border-gray-200/50 bg-white/95 pt-[env(safe-area-inset-top)] backdrop-blur-xl dark:border-gray-800/50 dark:bg-gray-950/95 lg:hidden"
    >
      <div
        className={cn(
          "grid h-14 items-center px-2 sm:px-3",
          isSearchActive
            ? "grid-cols-[3rem_minmax(0,1fr)]"
            : "grid-cols-[5rem_minmax(0,1fr)_5rem]",
        )}
      >
        <div className="flex items-center">
          {isHome && !isSearchActive ? (
            <Link
              href="/home"
              aria-label="Codebility home"
              className="flex h-10 w-10 items-center justify-center rounded-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--cb-ring)]"
            >
              <Image
                src="/assets/svgs/icon-codebility.svg"
                alt=""
                width={28}
                height={28}
                className="h-7 w-7"
                aria-hidden="true"
              />
            </Link>
          ) : (
            <button
              type="button"
              onClick={isSearchActive ? closeSearch : handleBack}
              aria-label={isSearchActive ? "Close search" : "Go back"}
              className={ICON_BUTTON_CLASS}
            >
              <ArrowLeft className="h-5 w-5" aria-hidden="true" />
            </button>
          )}
        </div>

        <div className="min-w-0">
          {isSearchActive ? (
            <div className="relative flex w-full min-w-0 items-center">
              <Search
                className="pointer-events-none absolute left-2.5 h-4 w-4 text-gray-400 dark:text-neutral-500"
                aria-hidden="true"
              />
              <input
                id="mobile-kanban-search"
                type="text"
                role="searchbox"
                inputMode="search"
                enterKeyHint="search"
                autoFocus
                value={searchQuery}
                onChange={(event) => setSearchQuery(event.target.value)}
                placeholder="Search tasks"
                aria-label="Search tasks"
                className="h-10 w-full min-w-0 rounded-xl border border-gray-200 bg-gray-50 pl-8 pr-8 text-[15px] text-gray-900 placeholder:text-gray-400 focus:border-[color:var(--cb-ring)] focus:outline-none focus:ring-2 focus:ring-[color:var(--cb-ring)] dark:border-gray-800 dark:bg-gray-900 dark:text-white dark:placeholder:text-neutral-500"
              />
              {searchQuery ? (
                <button
                  type="button"
                  onClick={clearSearch}
                  onMouseDown={(event) => event.preventDefault()}
                  aria-label="Clear search"
                  className="absolute right-1 flex h-8 w-8 items-center justify-center rounded-lg text-gray-500 transition-colors hover:bg-gray-200 hover:text-gray-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--cb-ring)] dark:text-neutral-400 dark:hover:bg-gray-800 dark:hover:text-white"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              ) : null}
            </div>
          ) : (
            <h1 className="truncate text-center text-[15px] font-semibold leading-none text-gray-900 dark:text-white">
              {title}
            </h1>
          )}
        </div>

        {isSearchActive ? null : (
          <div className="flex items-center justify-end">
            {isBoardDetail ? (
              <button
                ref={searchToggleRef}
                type="button"
                onClick={handleSearchToggle}
                aria-label="Search tasks"
                aria-expanded={isSearchOpen}
                className={ICON_BUTTON_CLASS}
              >
                <Search className="h-5 w-5" aria-hidden="true" />
              </button>
            ) : null}
            <SheetTrigger asChild>
              <button
                type="button"
                aria-label="Open navigation menu"
                aria-controls="mobile-navigation"
                className={ICON_BUTTON_CLASS}
              >
                <Menu className="h-5 w-5" aria-hidden="true" />
              </button>
            </SheetTrigger>
          </div>
        )}
      </div>
    </header>
  );
}

const MobileNav = ({
  currentUser,
  sidebarData,
  roleName,
}: {
  currentUser: CurrentUserProfile | null;
  sidebarData: Sidebar[];
  roleName: string | null;
}) => {
  const pathname = usePathname();
  const { isSheetOpen, setIsSheetOpen } = useHideSidebarOnResize();
  const onOpen = useModal((state) => state.onOpen);
  const mobileCreateAction = useKanbanMobileUiStore(
    (state) => state.mobileCreateAction,
  );
  const normalizedPath = normalizeMobilePath(pathname);
  const closeSheet = () => setIsSheetOpen(false);

  const sidebarLinks = sidebarData.flatMap((section) => section.links);
  const bottomLinks = [
    ...PRIMARY_BOTTOM_ROUTES.flatMap((route) => {
      const link = sidebarLinks.find((entry) => entry.route === route);

      return link
        ? [
            {
              href: link.route,
              label: link.label,
              Icon: sidebarIconMap[link.route] ?? Home,
              isActive:
                link.route === "/home"
                  ? normalizedPath === link.route
                  : normalizedPath.startsWith(link.route),
            },
          ]
        : [];
    }),
    ...menuItems.map((item) => ({
      href: item.href,
      label: item.label,
      Icon: Settings,
      isActive:
        normalizedPath === item.href ||
        normalizedPath.startsWith(`${item.href}/`),
    })),
  ];
  const projectsIndex = bottomLinks.findIndex(
    (link) => link.href === "/home/projects",
  );
  const splitIndex = projectsIndex >= 0 ? projectsIndex : 2;
  const leftBottomLinks = bottomLinks.slice(0, splitIndex);
  const rightBottomLinks = bottomLinks.slice(splitIndex);
  const navItems = [
    ...leftBottomLinks.map((link) => ({ kind: "link" as const, link })),
    ...(mobileCreateAction ? [{ kind: "create" as const }] : []),
    ...rightBottomLinks.map((link) => ({ kind: "link" as const, link })),
  ];

  function handleCreate() {
    if (!mobileCreateAction) return;

    if (mobileCreateAction.kind === "sprint") {
      onOpen("sprintCreateDrawer", {
        projectId: mobileCreateAction.projectId,
        canCreate: true,
      });
      return;
    }

    onOpen("quickCreateDrawer");
  }

  return (
    <Sheet open={isSheetOpen} onOpenChange={setIsSheetOpen}>
      <MobileTopBar key={pathname} pathname={pathname} />
      <SheetContent
        id="mobile-navigation"
        side="left"
        className="flex w-64 flex-col gap-0 overflow-hidden border-r border-gray-200/50 bg-white/95 p-0 backdrop-blur-xl sm:max-w-64 dark:border-gray-800/50 dark:bg-gray-950/95"
      >
        <SheetHeader className="sr-only">
          <SheetTitle>Mobile Navigation Menu</SheetTitle>
          <SheetDescription>
            Navigate through the application pages using the links below
          </SheetDescription>
        </SheetHeader>
        <div className="flex items-center px-4 pt-4">
          <Link
            href="/"
            className="flex items-center overflow-hidden"
            aria-label="Codebility home"
          >
            <Image
              src="/assets/svgs/codebility-black.svg"
              alt="Codebility Logo"
              width={110}
              height={32}
              className="h-8 w-auto dark:hidden"
            />
            <Image
              src="/assets/svgs/codebility-white.svg"
              alt="Codebility Logo"
              width={110}
              height={32}
              className="hidden h-8 w-auto dark:block"
            />
          </Link>
        </div>
        <SidebarNav
          sidebarData={sidebarData}
          idPrefix="mobile-section-"
          onNavigate={closeSheet}
        />
        <div className="border-t border-gray-200/50 p-3 dark:border-gray-800/50">
          <SidebarUtilityLinks onNavigate={closeSheet} />
          <div className="mt-2">
            <AccountSessionMenu currentUser={currentUser} roleName={roleName} />
          </div>
        </div>
      </SheetContent>
      <nav
        aria-label="Mobile navigation"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-gray-200/50 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl dark:border-gray-800/50 dark:bg-gray-950/95 lg:hidden"
      >
        <ul className="flex h-16 items-stretch" role="list">
          {navItems.map((item) => {
            if (item.kind === "create") {
              const createLabel =
                mobileCreateAction?.kind === "sprint"
                  ? "Create sprint"
                  : "Add task or column";

              return (
                <li
                  key="create"
                  className="flex w-16 shrink-0 items-center justify-center"
                >
                  <button
                    type="button"
                    onClick={handleCreate}
                    aria-label={createLabel}
                    aria-haspopup="dialog"
                    className="flex h-11 w-11 -translate-y-1 items-center justify-center rounded-full bg-[color:var(--cb-violet)] text-[color:var(--cb-on-action)] shadow-[0_8px_20px_rgb(151_71_255/0.35)] transition-colors hover:bg-[color:var(--cb-violet-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--cb-focus-ring)] focus-visible:ring-offset-2 focus-visible:ring-offset-white dark:ring-offset-gray-950"
                  >
                    <Plus
                      aria-hidden="true"
                      className="h-6 w-6"
                      strokeWidth={2.2}
                    />
                  </button>
                </li>
              );
            }

            const { href, label, Icon, isActive } = item.link;

            return (
              <li key={href} className="min-w-0 flex-1">
                <Link
                  href={href}
                  aria-current={isActive ? "page" : undefined}
                  aria-label={`Navigate to ${label}${isActive ? " (current page)" : ""}`}
                  className={cn(
                    "flex h-full min-w-0 flex-col items-center justify-center gap-0.5 overflow-hidden px-0 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[color:var(--cb-ring)]",
                    isActive
                      ? "text-[#1d1131] dark:text-[#d8b4fe]"
                      : "text-gray-500 hover:text-gray-900 dark:text-neutral-400 dark:hover:text-white",
                  )}
                >
                  <Icon className="h-[18px] w-[18px] shrink-0" aria-hidden="true" />
                  <span className="max-w-full truncate text-[10px] font-medium leading-none">
                    {label}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </Sheet>
  );
};

export default MobileNav;
