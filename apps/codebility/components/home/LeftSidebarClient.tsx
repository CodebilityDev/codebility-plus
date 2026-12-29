"use client";

import { memo } from "react";
import Image from "next/image";
import Link from "next/link";

import AccountSessionMenu from "@/components/home/AccountSessionMenu";
import MobileNav from "@/components/home/MobileNav";
import SidebarNav from "@/components/home/SidebarNav";
import SidebarUtilityLinks from "@/components/home/SidebarUtilityLinks";
import { useNavStore } from "@/store/home/sidebar-store";
import { cn } from "@/utils/global/cn";
import type { CurrentUserProfile } from "@/types/global/current-user";
import type { Sidebar } from "@/types/home/home";

interface LeftSidebarClientProps {
  sidebarData: Sidebar[];
  currentUser: CurrentUserProfile | null;
  roleName: string | null;
}

const LeftSidebarClient = ({
  sidebarData,
  currentUser,
  roleName,
}: LeftSidebarClientProps) => {
  const { isToggleOpen, toggleNav } = useNavStore();

  return (
    <>
      <MobileNav
        currentUser={currentUser}
        sidebarData={sidebarData}
        roleName={roleName}
      />
      <aside
        className={cn(
          "fixed left-0 top-0 z-40 hidden h-screen flex-shrink-0 flex-col border-r border-gray-200/50 bg-white/80 backdrop-blur-xl dark:border-gray-800/50 dark:bg-gray-950/90 lg:flex",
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
              "dark:border-purple-500/40 dark:bg-[#18181b] dark:text-white dark:hover:bg-[#23153b]",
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

        <SidebarNav
          id="sidebar-navigation"
          sidebarData={sidebarData}
          collapsed={!isToggleOpen}
        />

        <div
          className={cn(
            "border-t border-gray-200/50 dark:border-gray-800/50",
            isToggleOpen ? "p-3" : "px-2 py-3",
          )}
        >
          <SidebarUtilityLinks collapsed={!isToggleOpen} />
          <div className="mt-2">
            <AccountSessionMenu
              currentUser={currentUser}
              roleName={roleName}
              collapsed={!isToggleOpen}
            />
          </div>
        </div>
      </aside>
    </>
  );
};

export default memo(LeftSidebarClient);
