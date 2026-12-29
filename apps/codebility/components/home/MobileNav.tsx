"use client";

import Image from "next/image";
import Link from "next/link";
import { Menu } from "lucide-react";

import AccountSessionMenu from "@/components/home/AccountSessionMenu";
import SidebarNav from "@/components/home/SidebarNav";
import SidebarUtilityLinks from "@/components/home/SidebarUtilityLinks";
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
  roleName,
}: {
  currentUser: CurrentUserProfile | null;
  sidebarData: Sidebar[];
  roleName: string | null;
}) => {
  const { isSheetOpen, setIsSheetOpen } = useHideSidebarOnResize();

  return (
    <>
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
          onNavigate={() => setIsSheetOpen(false)}
        />
        <div className="border-t border-gray-200/50 p-3 dark:border-gray-800/50">
          <SidebarUtilityLinks onNavigate={() => setIsSheetOpen(false)} />
          <div className="mt-2">
            <AccountSessionMenu currentUser={currentUser} roleName={roleName} />
          </div>
        </div>
      </SheetContent>
      </Sheet>
      <div className="fixed right-4 top-4 z-40 lg:hidden">
        <AccountSessionMenu
          currentUser={currentUser}
          roleName={roleName}
          collapsed
          menuSide="bottom"
          menuAlign="end"
          triggerClassName="h-10 w-10 border border-gray-200 bg-white/90 shadow-sm backdrop-blur dark:border-gray-800 dark:bg-gray-950/90"
        />
      </div>
    </>
  );
};

export default MobileNav;
