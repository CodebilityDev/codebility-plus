"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Folder, Home, Inbox, Kanban, Users } from "lucide-react";
import type { ElementType } from "react";

import { cn } from "@/utils/global/cn";
import type { Sidebar } from "@/types/home/home";

export const sidebarIconMap: Record<string, ElementType> = {
  "/home": Home,
  "/home/kanban": Kanban,
  "/home/applicants": Inbox,
  "/home/projects": Folder,
  "/home/members": Users,
};

interface SidebarNavProps {
  sidebarData: Sidebar[];
  collapsed?: boolean;
  onNavigate?: () => void;
  id?: string;
  idPrefix?: string;
}

export default function SidebarNav({
  sidebarData,
  collapsed = false,
  onNavigate,
  id,
  idPrefix = "sidebar-section-",
}: SidebarNavProps) {
  const pathname = usePathname();

  return (
    <nav
      id={id}
      className={cn(
        "flex min-h-0 flex-1 flex-col overflow-y-auto overflow-x-hidden py-4",
        collapsed ? "px-2" : "px-3",
      )}
      role="navigation"
      aria-label="Main navigation"
    >
      {sidebarData.map((section) => {
        const sectionLabelId = idPrefix + section.id;

        return (
          <div
            key={section.id}
            role="group"
            aria-labelledby={collapsed ? undefined : sectionLabelId}
            aria-label={collapsed ? section.title : undefined}
            className="mb-7 w-full"
          >
            {collapsed ? (
              <div
                className="mx-auto my-2 w-9 border-t border-gray-200/60 dark:border-gray-800/60"
                role="separator"
                aria-hidden="true"
              />
            ) : (
              <h4
                id={sectionLabelId}
                className="mb-2 px-3 text-[10px] font-semibold uppercase tracking-wider text-gray-500 dark:text-neutral-500"
              >
                {section.title}
              </h4>
            )}

            <ul className="flex w-full flex-col gap-1" role="list">
              {section.links.map((link) => {
                const isActive =
                  link.route === "/home"
                    ? pathname === link.route
                    : pathname.startsWith(link.route);
                const Icon = sidebarIconMap[link.route] ?? Home;

                return (
                  <li key={link.route} className="w-full">
                    <Link
                      href={link.route}
                      onClick={onNavigate}
                      className={cn(
                        "flex items-center rounded-xl text-sm font-medium transition-colors focus:outline-none focus:ring-2 focus:ring-[color:var(--cb-ring)]",
                        collapsed
                          ? "mx-auto h-9 w-9 justify-center p-0"
                          : "w-full justify-start gap-3 px-3 py-2.5",
                        isActive
                          ? "bg-[#1d1131] text-white"
                          : "text-gray-600 hover:bg-gray-100 hover:text-gray-900 dark:text-neutral-400 dark:hover:bg-[#18181b] dark:hover:text-white",
                      )}
                      aria-current={isActive ? "page" : undefined}
                      aria-label={`Navigate to ${link.label}${isActive ? " (current page)" : ""}`}
                      title={collapsed ? link.label : undefined}
                    >
                      <span className="flex h-5 w-5 shrink-0 items-center justify-center">
                        <Icon
                          className={cn(
                            "h-[18px] w-[18px]",
                            isActive
                              ? "text-[#d8b4fe]"
                              : "text-gray-500 dark:text-neutral-400",
                          )}
                          aria-hidden="true"
                        />
                      </span>
                      <span className={cn(collapsed ? "hidden" : "block")}>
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
  );
}
