"use client";

import Image from "next/image";
import Link from "next/link";
import { Menu } from "lucide-react";

import { NavContent } from "@/components/home/NavContent";
import AccountSessionMenu from "@/components/home/AccountSessionMenu";
import Theme from "@/components/home/Theme";
import useHideSidebarOnResize from "@/hooks/home/useHideSidebarOnResize";
import type { CurrentUserProfile } from "@/types/global/current-user";
import type { Sidebar } from "@/types/home/home";

import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@codevs/ui/sheet";

const MobileNav = ({
  currentUser,
  sidebarData,
}: {
  currentUser: CurrentUserProfile | null;
  sidebarData: Sidebar[];
}) => {
  const { isSheetOpen, setIsSheetOpen } = useHideSidebarOnResize();

  return (
    <Sheet open={isSheetOpen} onOpenChange={setIsSheetOpen}>
      <SheetTrigger asChild>
        <button
          type="button"
          className="fixed left-4 top-4 z-40 flex h-10 w-10 items-center justify-center rounded-xl border border-gray-200 bg-white/90 text-gray-700 shadow-sm backdrop-blur transition-colors hover:bg-gray-100 focus:outline-none focus:ring-2 focus:ring-[color:var(--cb-ring)] dark:border-gray-800 dark:bg-gray-950/90 dark:text-gray-100 dark:hover:bg-gray-900 lg:hidden"
          aria-label="Open navigation menu"
          aria-expanded={isSheetOpen}
          aria-controls="mobile-navigation"
          onClick={() => setIsSheetOpen(true)}
        >
          <Menu className="h-5 w-5" aria-hidden="true" />
          <span className="sr-only">Open mobile navigation menu</span>
        </button>
      </SheetTrigger>
      <SheetContent
        id="mobile-navigation"
        side="left"
        className="flex flex-col overflow-y-auto border-r border-gray-200/50 bg-white/95 backdrop-blur-xl dark:border-gray-800/50 dark:bg-gray-950/95"
      >
        <SheetHeader className="sr-only">
          <SheetTitle>Mobile Navigation Menu</SheetTitle>
          <SheetDescription>
            Navigate through the application pages using the links below
          </SheetDescription>
        </SheetHeader>
        <div className="mb-4">
          <Link
            href="/"
            className="flex items-center gap-1"
            aria-label="Go to Homepage"
          >
            <Image
              src="/assets/svgs/codebility-violet.svg"
              width={147}
              height={30}
              alt="Codebility"
            />
          </Link>
        </div>
        <div className="min-h-0 flex-1">
          <NavContent currentUser={currentUser} sidebarData={sidebarData} />
        </div>
        <div className="mt-4 border-t border-gray-200/60 pt-4 dark:border-gray-800/60">
          <div className="mb-3 flex items-center justify-between px-1">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-gray-500 dark:text-neutral-400">
              Theme
            </span>
            <Theme />
          </div>
          <AccountSessionMenu
            currentUser={currentUser}
            onNavigate={() => setIsSheetOpen(false)}
          />
        </div>
      </SheetContent>
    </Sheet>
  );
};

export default MobileNav;
