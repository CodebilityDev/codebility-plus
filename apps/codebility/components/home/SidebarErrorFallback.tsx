"use client";

import { useNavStore } from "@/store/home/sidebar-store";
import { cn } from "@/utils/global/cn";

export default function SidebarErrorFallback() {
  const { isToggleOpen } = useNavStore();

  return (
    <div
      aria-hidden="true"
      className={cn(
        "fixed left-0 top-0 z-40 hidden h-screen border-r border-gray-200/50 bg-gray-100 dark:border-gray-800/50 dark:bg-gray-800 lg:block",
        isToggleOpen ? "w-64" : "w-16",
      )}
    />
  );
}
