"use client";

import { memo } from "react";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Folder, Home, Inbox, Kanban, MoreHorizontal, Settings, Users } from "lucide-react";
import { menuItems } from "@/constants/home/home";
import { useNavStore } from "@/store/home/sidebar-store";
import { cn } from "@/utils/global/cn";
import type { CurrentUserProfile } from "@/types/global/current-user";
import type { Sidebar } from "@/types/home/home";

interface LeftSidebarClientProps {
  sidebarData: Sidebar[];
  currentUser: CurrentUserProfile | null;
}

const iconMap: Record<string, React.ElementType> = {
  "/home": Home,
  "/home/kanban": Kanban,
  "/home/applicants": Inbox,
  "/home/projects": Folder,
  "/home/members": Users,
};

const LeftSidebarClient = ({
  sidebarData,
  currentUser,
}: LeftSidebarClientProps) => {
  const { isToggleOpen, toggleNav } = useNavStore();
  const pathname = usePathname();
  const fullName = [currentUser?.first_name, currentUser?.last_name]
    .filter(Boolean)
    .join(" ");
  const displayName = fullName || "Account";
  const initials =
    [currentUser?.first_name, currentUser?.last_name]
      .map((name) => name?.[0])
      .join("")
      .toUpperCase() || "AC";

  return (
    <aside
      className={cn(
        "fixed left-0 top-0 z-40 hidden h-screen flex-col border-r border-gray-200/50 bg-white/80 backdrop-blur-xl dark:border-gray-800/50 dark:bg-gray-950/90 lg:flex flex-shrink-0",
        isToggleOpen ? "w-64" : "w-16",
      )}
      role="complementary"
      aria-label="Main navigation sidebar"
    >
      <div
        className={cn(
          "flex pt-4",
          isToggleOpen
            ? "items-center justify-between px-4"
            : "flex-col items-center gap-3 px-3",
        )}
      >
        {isToggleOpen && (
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
        )}

        <button
          type="button"
          onClick={toggleNav}
          aria-label={isToggleOpen ? "Collapse sidebar" : "Expand sidebar"}
          aria-expanded={isToggleOpen}
          aria-controls="sidebar-navigation"
          className={cn(
            "flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border transition-colors active:scale-95 focus:outline-none focus:ring-2 focus:ring-[color:var(--cb-ring)]",
            "border-gray-200 bg-white text-gray-700 hover:bg-gray-100",
            "dark:border-purple-500/40 dark:bg-[#18181b] dark:text-white dark:hover:bg-[#23153c]",
          )}
        >
          <Image
            src="/assets/svgs/icon-codebility.svg"
            alt=""
            width={22}
            height={22}
            className={cn(
              "h-[22px] w-[22px] transition-transform duration-300 ease-in-out",
              isToggleOpen && "rotate-180",
            )}
            aria-hidden="true"
          />
        </button>
      </div>

      <nav
        id="sidebar-navigation"
        className={cn(
          "flex flex-1 flex-col overflow-y-auto overflow-x-hidden py-4",
          isToggleOpen ? "px-3" : "px-2",
        )}
        role="navigation"
        aria-label="Main navigation"
      >
        {sidebarData.map((section) => {
          const sectionLabelId = "sidebar-section-" + section.id;

          return (
            <div
              key={section.id}
              role="group"
              aria-labelledby={isToggleOpen ? sectionLabelId : undefined}
              aria-label={isToggleOpen ? undefined : section.title}
              className="mb-5 w-full"
            >
              {isToggleOpen ? (
                <h4
                  id={sectionLabelId}
                  className="mb-2 px-3 text-[10px] font-semibold uppercase tracking-wider text-gray-500 dark:text-neutral-400"
                >
                  {section.title}
                </h4>
              ) : (
                <div
                  className="mx-auto my-2 w-9 border-t border-gray-200/60 dark:border-gray-800/60"
                  role="separator"
                  aria-hidden="true"
                />
              )}

              <ul className="flex w-full flex-col gap-1" role="list">
                {section.links.map((link) => {
                  const isActive =
                    link.route === "/home"
                      ? pathname === link.route
                      : pathname.startsWith(link.route);
                  const Icon = iconMap[link.route] ?? Home;

                  return (
                    <li key={link.route} className="w-full">
                      <Link
                        href={link.route}
                        className={cn(
                          "flex items-center rounded-xl text-sm font-medium transition-colors focus:outline-none focus:ring-2 focus:ring-[color:var(--cb-ring)]",
                          isToggleOpen
                            ? "w-full justify-start gap-3 px-3 py-2"
                            : "mx-auto h-9 w-9 justify-center p-0",
                          isActive
                            ? "bg-gradient-to-r from-purple-600 to-cyan-500 text-white ring-1 ring-purple-500/40"
                            : "text-gray-600 hover:bg-gray-100 hover:text-gray-900 dark:text-neutral-400 dark:hover:bg-[#18181b] dark:hover:text-white",
                        )}
                        aria-current={isActive ? "page" : undefined}
                        aria-label={`Navigate to ${link.label}${isActive ? " (current page)" : ""}`}
                        title={!isToggleOpen ? link.label : undefined}
                      >
                        <span className="flex h-5 w-5 shrink-0 items-center justify-center">
                          <Icon
                            className={cn(
                              "h-[18px] w-[18px]",
                              isActive
                                ? "text-white"
                                : "text-gray-500 dark:text-neutral-400",
                            )}
                            aria-hidden="true"
                          />
                        </span>
                        <span className={cn(isToggleOpen ? "block" : "hidden")}>
                          {link.label}
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}
      </nav>

      <div className="border-t border-gray-200/50 px-3 py-3 dark:border-gray-800/50">
        {menuItems.map((item) => {
          const isActive =
            pathname === item.href || pathname.startsWith(item.href + "/");

          return (
            <Link
              key={item.href}
              href={item.href}
              className={cn(
                "flex items-center rounded-xl text-sm font-medium transition-colors focus:outline-none focus:ring-2 focus:ring-[color:var(--cb-ring)]",
                isToggleOpen
                  ? "w-full justify-start gap-3 px-3 py-2"
                  : "mx-auto h-9 w-9 justify-center p-0",
                isActive
                  ? "bg-gradient-to-r from-purple-600 to-cyan-500 text-white"
                  : "text-gray-600 hover:bg-gray-100 hover:text-gray-900 dark:text-neutral-400 dark:hover:bg-[#18181b] dark:hover:text-white",
              )}
              aria-current={isActive ? "page" : undefined}
              aria-label={`Navigate to ${item.label}${isActive ? " (current page)" : ""}`}
              title={!isToggleOpen ? item.label : undefined}
            >
              <span className="flex h-5 w-5 shrink-0 items-center justify-center">
                <Settings
                  className={cn(
                    "h-[18px] w-[18px]",
                    isActive
                      ? "text-white"
                      : "text-gray-500 dark:text-neutral-400",
                  )}
                  aria-hidden="true"
                />
              </span>
              <span className={cn(isToggleOpen ? "block" : "hidden")}>
                {item.label}
              </span>
            </Link>
          );
        })}
      </div>

      <div className="border-t border-gray-200/50 p-3 dark:border-gray-800/50">
        <div
          className={cn(
            "flex items-center rounded-xl bg-gray-100 dark:bg-[#18181b]",
            isToggleOpen
              ? "w-full justify-between gap-3 px-2 py-2"
              : "mx-auto h-9 w-9 justify-center p-0",
          )}
        >
          <div
            className={cn(
              "flex min-w-0 items-center gap-2",
              !isToggleOpen && "justify-center",
            )}
          >
            <span
              aria-hidden="true"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-purple-600 text-xs font-semibold text-white"
            >
              {initials}
            </span>
            <span className={cn("min-w-0", isToggleOpen ? "block" : "hidden")}>
              <span className="block truncate text-xs font-semibold text-gray-900 dark:text-white">
                {displayName}
              </span>
              <span className="block truncate text-[10px] text-gray-500 dark:text-neutral-400">
                {currentUser?.email_address ?? "Member"}
              </span>
            </span>
          </div>

          {isToggleOpen && (
            <button
              type="button"
              aria-label="Account menu"
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-gray-500 transition-colors hover:bg-gray-200 hover:text-gray-900 focus:outline-none focus:ring-2 focus:ring-[color:var(--cb-ring)] dark:text-neutral-400 dark:hover:bg-white/10 dark:hover:text-white"
            >
              <MoreHorizontal className="h-4" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>
    </aside>
  );
};

export default memo(LeftSidebarClient);
