"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Settings } from "lucide-react";

import { menuItems } from "@/constants/home/home";
import { cn } from "@/utils/global/cn";

interface SidebarUtilityLinksProps {
  collapsed?: boolean;
  onNavigate?: () => void;
}

export default function SidebarUtilityLinks({
  collapsed = false,
  onNavigate,
}: SidebarUtilityLinksProps) {
  const pathname = usePathname();

  return (
    <div className="flex w-full flex-col gap-1">
      {menuItems.map((item) => {
        const isActive =
          pathname === item.href || pathname.startsWith(`${item.href}/`);

        return (
          <Link
            key={item.href}
            href={item.href}
            onClick={onNavigate}
            className={cn(
              "flex items-center rounded-xl text-sm font-medium transition-colors focus:outline-none focus:ring-2 focus:ring-[color:var(--cb-ring)]",
              collapsed
                ? "mx-auto h-11 w-11 justify-center p-0"
                : "h-12 w-full justify-start gap-3 px-3",
              isActive
                ? "bg-[#1d1131] text-white"
                : "text-gray-600 hover:bg-gray-100 hover:text-gray-900 dark:text-neutral-400 dark:hover:bg-[#18181b] dark:hover:text-white",
            )}
            aria-current={isActive ? "page" : undefined}
            aria-label={`Navigate to ${item.label}${isActive ? " (current page)" : ""}`}
            title={collapsed ? item.label : undefined}
          >
            <span className="flex h-5 w-5 shrink-0 items-center justify-center">
              <Settings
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
              {item.label}
            </span>
          </Link>
        );
      })}
    </div>
  );
}
