"use client";

import { Skeleton } from "@codevs/ui/skeleton";
import { useNavStore } from "@/store/home/sidebar-store";
import { cn } from "@/utils/global/cn";

const sectionCounts = [1, 1, 3];

export default function SidebarSkeleton() {
  const { isToggleOpen } = useNavStore();

  return (
    <aside
      aria-busy="true"
      aria-label="Loading navigation"
      className={cn(
        "fixed left-0 top-0 z-40 hidden h-screen flex-col border-r border-gray-200/50 bg-white/80 backdrop-blur-xl dark:border-gray-800/50 dark:bg-gray-950/90 lg:flex flex-shrink-0",
        isToggleOpen ? "w-64" : "w-16",
      )}
    >
      <div
        className={cn(
          "flex pt-4",
          isToggleOpen
            ? "items-center justify-between px-4"
            : "flex-col items-center gap-3 px-3",
        )}
      >
        {isToggleOpen && <Skeleton className="h-8 w-[110px]" />}
        <Skeleton className="h-9 w-9 rounded-lg" />
      </div>
      <nav
        className={cn(
          "flex flex-1 flex-col overflow-y-auto py-4",
          isToggleOpen ? "px-3" : "px-2",
        )}
        aria-hidden="true"
      >
        {sectionCounts.map((linkCount, sectionIndex) => (
          <div key={sectionIndex} className="mb-5 w-full">
            {isToggleOpen ? (
              <Skeleton className="mb-2 ml-3 h-3 w-16" />
            ) : (
              <div className="mx-auto my-2 h-px w-9 bg-border" />
            )}
            <ul className="flex flex-col gap-1">
              {Array.from({ length: linkCount }, (_, index) => (
                <li key={index}>
                  <div
                    className={cn(
                      "flex items-center",
                      isToggleOpen
                        ? "h-9 gap-3 rounded-xl px-3 py-2"
                        : "mx-auto h-9 w-9 justify-center rounded-xl",
                    )}
                  >
                    <Skeleton className="h-5 w-5 rounded" />
                    {isToggleOpen && <Skeleton className="h-4 w-24" />}
                  </div>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </nav>
    </aside>
  );
}
