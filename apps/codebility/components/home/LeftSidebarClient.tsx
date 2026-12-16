"use client";

import { memo } from "react";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useNavStore } from "@/store/home/sidebar-store";
import { cn } from "@/utils/global/cn";
import { AnimatePresence, motion } from "framer-motion";
import type { SidebarSidebarLink as SidebarLink } from "@/types/home/home";
import type { Sidebar } from "@/types/home/home";

const LeftSidebarClient = ({ sidebarData }: { sidebarData: Sidebar[] }) => {
  const { isToggleOpen, toggleNav } = useNavStore();
  const pathname = usePathname();

  const isStaging = process.env.NEXT_PUBLIC_APP_BASE_URL?.includes("staging");

  const sidebarVariants = {
    closed: {
      width: "5rem",
      transition: { duration: 0.3, ease: "easeInOut" },
    },
    open: {
      width: "16rem",
      transition: { duration: 0.3, ease: "easeInOut" },
    },
  };

  return (
    <motion.aside
      initial={false}
      animate={isToggleOpen ? "open" : "closed"}
      variants={sidebarVariants}
      className="fixed left-0 top-0 z-40 hidden h-screen flex-col overflow-hidden bg-white/80 backdrop-blur-xl dark:bg-gray-950/90 border-r border-gray-200/50 dark:border-gray-800/50 lg:flex flex-shrink-0"
      role="complementary"
      aria-label="Main navigation sidebar"
      style={{
        minWidth: isToggleOpen ? "16rem" : "5rem",
        maxWidth: isToggleOpen ? "16rem" : "5rem",
        width: isToggleOpen ? "16rem" : "5rem",
      }}
    >
      {/* Logo and Toggle Button */}
      <div className="flex items-center justify-center px-4 pt-2">
        <div className="flex w-full items-center">
          <Link href="/" className="flex-grow overflow-hidden">
            <AnimatePresence>
              {isToggleOpen && (
                <motion.div
                  initial={{ opacity: 0, x: -20 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: -20 }}
                  transition={{ duration: 0.3 }}
                  className="flex items-center gap-2"
                >
                  <div>
                    <Image
                      src="/assets/svgs/codebility-black.svg"
                      alt="Codebility Logo"
                      width={32}
                      height={32}
                      className="h-8 w-auto dark:hidden"
                    />
                    <Image
                      src="/assets/svgs/codebility-white.svg"
                      alt="Codebility Logo"
                      width={32}
                      height={32}
                      className="hidden h-8 w-auto dark:block"
                    />
                  </div>
                  {isStaging && (
                    <span className="bg-orange-500 text-white text-xs font-semibold px-2 py-1 rounded-full">
                      STAGING
                    </span>
                  )}
                </motion.div>
              )}
            </AnimatePresence>
          </Link>
        </div>

        <motion.button
          onClick={toggleNav}
          whileTap={{ scale: 0.95 }}
          className="z-50 rounded p-2 text-gray-600 hover:text-black focus:outline-none focus:ring-2 focus:ring-offset-2 dark:text-gray-400 dark:hover:text-white"
          aria-label={isToggleOpen ? "Collapse sidebar" : "Expand sidebar"}
          aria-expanded={isToggleOpen ? "true" : "false"}
          aria-controls="sidebar-navigation"
        >
          <motion.div
            animate={{ rotate: isToggleOpen ? 180 : 0 }}
            transition={{ duration: 0.3 }}
            style={{ width: "30px", height: "30px" }}
          >
            <Image
              src="/assets/svgs/icon-codebility.svg"
              alt=""
              width={50}
              height={50}
              style={{ width: "100%", height: "100%" }}
              aria-hidden="true"
            />
          </motion.div>
          <span className="sr-only">
            {isToggleOpen ? "Collapse" : "Expand"} navigation sidebar
          </span>
        </motion.button>
      </div>

      {/* Sidebar Links */}
      <nav
        id="sidebar-navigation"
        className={cn(
          "flex flex-1 flex-col overflow-y-auto px-3 py-2",
          isToggleOpen ? "" : "items-center justify-center",
        )}
        role="navigation"
        aria-label="Main navigation"
      >
        {sidebarData.map((section) => (
          <div
            key={section.id}
            role="group"
            aria-labelledby={`sidebar-section-${section.id}`}
          >
            <AnimatePresence>
              {isToggleOpen ? (
                <motion.h4
                  id={`sidebar-section-${section.id}`}
                  initial={{ opacity: 0, x: -20 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: -20 }}
                  transition={{ duration: 0.3 }}
                  className="mb-1 mt-4 px-2 text-[10px] font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400"
                >
                  {section.title}
                </motion.h4>
              ) : (
                <div
                  className="my-3 border-2 border-gray-200 dark:border-gray-700"
                  role="separator"
                  aria-hidden="true"
                />
              )}
            </AnimatePresence>

            <ul className="flex flex-col gap-1" role="list">
              {section.links.map((link: SidebarLink) => {
                const isActive =
                  link.route === "/home"
                    ? pathname === "/home"
                    : pathname.startsWith(link.route);

                return (
                  <li key={link.route} role="none">
                    <Link
                      href={link.route}
                      className={cn(
                        "flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors focus:outline-none focus:ring-2 focus:ring-offset-2",
                        isActive
                          ? "bg-gradient-to-r from-purple-800 via-customBlue-900 to-sky-500 text-white"
                          : "text-gray-600 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-800",
                      )}
                      aria-current={isActive ? "page" : undefined}
                      aria-label={`Navigate to ${link.label}${isActive ? " (current page)" : ""}`}
                      title={!isToggleOpen ? link.label : undefined}
                    >
                      <div className="flex h-5 w-5 shrink-0 items-center justify-center">
                        <Image
                          src={link.imgURL}
                          alt=""
                          width={18}
                          height={18}
                          className={cn(
                            isActive
                              ? "brightness-0 invert"
                              : "brightness-0 dark:invert",
                          )}
                          aria-hidden="true"
                          priority={isActive}
                        />
                      </div>
                      <span className={cn(isToggleOpen ? "block" : "hidden")}>
                        {link.label}
                      </span>
                      {!isToggleOpen && (
                        <span className="sr-only">{link.label}</span>
                      )}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>

      {/* Settings link — hiwalay sa ibaba */}
      <div className="border-t border-gray-200/50 px-3 py-2 dark:border-gray-800/50">
        <Link
          href="/home/settings"
          className={cn(
            "flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors focus:outline-none focus:ring-2 focus:ring-offset-2",
            pathname === "/home/settings"
              ? "bg-gradient-to-r from-purple-800 via-customBlue-900 to-sky-500 text-white"
              : "text-gray-600 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-800",
          )}
          aria-current={pathname === "/home/settings" ? "page" : undefined}
        >
          <div className="flex h-5 w-5 shrink-0 items-center justify-center">
            <Image
              src="/assets/svgs/settings.svg"
              alt=""
              width={18}
              height={18}
              className={cn(
                pathname === "/home/settings"
                  ? "brightness-0 invert"
                  : "brightness-0 dark:invert",
              )}
              aria-hidden="true"
            />
          </div>
          <span className={cn(isToggleOpen ? "block" : "hidden")}>
            Settings
          </span>
        </Link>
      </div>

      {/* User area sa ibaba */}
      <div className="border-t border-gray-200/50 p-3 dark:border-gray-800/50">
        <div className="flex items-center gap-3">
          <div
            aria-hidden
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-purple-600 text-sm font-semibold text-white"
          >
            NB
          </div>
          <div className={cn("min-w-0", isToggleOpen ? "block" : "hidden")}>
            <p className="truncate text-sm font-medium text-gray-900 dark:text-white">
              Nico Balasa
            </p>
            <p className="truncate text-xs text-gray-500 dark:text-gray-400">
              Admin
            </p>
          </div>
        </div>
      </div>
    </motion.aside>
  );
};

export default memo(LeftSidebarClient);
