"use client";

import { memo } from "react";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useNavStore } from "@/store/home/sidebar-store";
import { cn } from "@/utils/global/cn";
import { AnimatePresence, motion } from "framer-motion";
import {
  MoreHorizontal,
  Home,
  Kanban,
  Archive,
  Folder,
  Users,
  Settings,
} from "lucide-react";

// Explicit interface declaration to avoid `any` inference from unresolved imports
interface SidebarLink {
  route: string;
  label: string;
  imgURL: string;
  permission: string;
}

interface SidebarSection {
  id: string;
  title: string;
  links: SidebarLink[];
}

const iconMap: Record<string, React.ElementType> = {
  "/home": Home,
  "/home/kanban": Kanban,
  "/home/applicants": Archive,
  "/home/projects": Folder,
  "/home/members": Users,
  "/home/settings": Settings,
};

const LeftSidebarClient = ({
  sidebarData,
}: {
  sidebarData: SidebarSection[];
}) => {
  const { isToggleOpen } = useNavStore();
  const pathname = usePathname();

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
      className={cn(
        "fixed left-0 top-0 z-40 hidden h-screen flex-col overflow-hidden border-r border-[color:var(--cb-border)] bg-[color:var(--cb-bg)] lg:flex flex-shrink-0",
      )}
      role="complementary"
      aria-label="Main navigation sidebar"
      style={{
        minWidth: isToggleOpen ? "16rem" : "5rem",
        maxWidth: isToggleOpen ? "16rem" : "5rem",
        width: isToggleOpen ? "16rem" : "5rem",
      }}
    >
      {/* Logo — naka-cut kapag collapsed */}
      <div className="flex items-center justify-center px-4 pt-4">
        <Link href="/" className="flex w-full items-center overflow-hidden">
          <AnimatePresence>
            {isToggleOpen && (
              <motion.div
                initial={{ opacity: 0, x: -20 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -20 }}
                transition={{ duration: 0.3 }}
                className="flex items-center gap-2"
              >
                <Image
                  src="/assets/svgs/codebility-white.svg"
                  alt="Codebility Logo"
                  width={32}
                  height={32}
                  className="h-8 w-auto"
                />
              </motion.div>
            )}
          </AnimatePresence>
        </Link>
      </div>

      {/* Navigation */}
      <nav
        id="sidebar-navigation"
        className={cn(
          "flex flex-1 flex-col overflow-y-auto px-3 py-4",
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
            className="mb-5 w-full"
          >
            <AnimatePresence>
              {isToggleOpen ? (
                <motion.h4
                  id={`sidebar-section-${section.id}`}
                  initial={{ opacity: 0, x: -20 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: -20 }}
                  transition={{ duration: 0.3 }}
                  className="mb-2 px-3 text-[10px] font-semibold uppercase tracking-wider text-neutral-500 dark:text-neutral-400"
                >
                  {section.title}
                </motion.h4>
              ) : (
                <div
                  className="my-3 border-2 border-[color:var(--cb-border)]"
                  role="separator"
                  aria-hidden="true"
                />
              )}
            </AnimatePresence>

            <ul className="flex flex-col gap-1" role="list">
              {section.links.map((link) => {
                const isActive =
                  link.route === "/home"
                    ? pathname === "/home"
                    : pathname.startsWith(link.route);

                const Icon = iconMap[link.route] ?? Home;
                const hasImage = Boolean(link.imgURL);

                return (
                  <li key={link.route} role="none">
                    <Link
                      href={link.route}
                      className={cn(
                        "flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium transition-colors focus:outline-none focus:ring-2 focus:ring-[color:var(--cb-ring)]",
                        isActive
                          ? "bg-[#23153c] text-white ring-1 ring-purple-500/40"
                          : "text-neutral-400 hover:bg-[#18181b] hover:text-white",
                      )}
                      aria-current={isActive ? "page" : undefined}
                      aria-label={`Navigate to ${link.label}${isActive ? " (current page)" : ""}`}
                      title={!isToggleOpen ? link.label : undefined}
                    >
                      <div className="flex h-5 w-5 shrink-0 items-center justify-center">
                        {hasImage ? (
                          <Image
                            src={link.imgURL}
                            alt=""
                            width={18}
                            height={18}
                            className={cn(
                              isActive
                                ? "brightness-0 invert"
                                : "brightness-0 invert opacity-60",
                            )}
                            aria-hidden="true"
                            priority={isActive}
                          />
                        ) : (
                          <Icon
                            className={cn(
                              "h-[18px] w-[18px]",
                              isActive ? "text-white" : "text-neutral-400",
                            )}
                            aria-hidden="true"
                          />
                        )}
                      </div>
                      <span className={cn(isToggleOpen ? "block" : "hidden")}>
                        {link.label}
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>

      {/* Settings */}
      <div className="border-t border-[color:var(--cb-border)] px-3 py-3">
        <Link
          href="/home/settings"
          className={cn(
            "flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium transition-colors focus:outline-none focus:ring-2 focus:ring-[color:var(--cb-ring)]",
            pathname === "/home/settings"
              ? "bg-[#23153c] text-white"
              : "text-neutral-400 hover:bg-[#18181b] hover:text-white",
          )}
          aria-current={pathname === "/home/settings" ? "page" : undefined}
        >
          <div className="flex h-5 w-5 shrink-0 items-center justify-center">
            <Settings
              className="h-[18px] w-[18px] text-neutral-400"
              aria-hidden="true"
            />
          </div>
          <span className={cn(isToggleOpen ? "block" : "hidden")}>
            Settings
          </span>
        </Link>
      </div>

      {/* User Account */}
      <div className="border-t border-[color:var(--cb-border)] p-3">
        <div
          className={cn(
            "flex items-center gap-3 rounded-xl bg-[#18181b] px-2 py-2",
            isToggleOpen ? "justify-between" : "justify-center",
          )}
        >
          <div className="flex min-w-0 items-center gap-2">
            <div
              aria-hidden
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-purple-600 text-xs font-semibold text-white"
            >
              NB
            </div>
            <div className={cn("min-w-0", isToggleOpen ? "block" : "hidden")}>
              <p className="truncate text-xs font-semibold text-white">
                Nico Balbasar
              </p>
              <p className="truncate text-[10px] text-neutral-400">Admin</p>
            </div>
          </div>

          {isToggleOpen && (
            <button
              type="button"
              aria-label="Account menu"
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-neutral-400 transition-colors hover:bg-white/10 hover:text-white focus:outline-none focus:ring-2 focus:ring-[color:var(--cb-ring)]"
            >
              <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>
    </motion.aside>
  );
};

export default memo(LeftSidebarClient);
