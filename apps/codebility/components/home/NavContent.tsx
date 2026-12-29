"use client";

import { SheetClose } from "@codevs/ui/sheet";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { CurrentUserProfile } from "@/types/global/current-user";
import type { Sidebar } from "@/types/home/home";

export const NavContent = ({
  currentUser,
  sidebarData,
}: {
  currentUser: CurrentUserProfile | null;
  sidebarData: Sidebar[];
}) => {
  const pathname = usePathname();

  if (currentUser?.application_status !== "passed") return null;

  return (
    <nav
      className="flex h-full flex-col gap-2 pt-4"
      role="navigation"
      aria-label="Main navigation"
    >
      {sidebarData.map((item) => (
        <div
          key={item.id}
          role="group"
          aria-labelledby={`nav-section-${item.id}`}
        >
          <h4
            id={`nav-section-${item.id}`}
            className="text-gray text-sm uppercase"
          >
            {item.title}
          </h4>
          <ul className="mt-3" role="list">
            {item.links.map((link) => {
              const isActive =
                link.route === "/home"
                  ? pathname === link.route
                  : pathname.startsWith(link.route);

              return (
                <li key={link.route} role="none">
                  <SheetClose asChild>
                    <Link
                      href={link.route}
                      className={`${
                        isActive
                          ? "bg-[#1d1131] text-white"
                          : "text-dark300_light900 hover:bg-gray-100 dark:hover:bg-[#18181b]"
                      } flex items-center justify-start gap-4 rounded-xl bg-transparent p-4`}
                      aria-current={isActive ? "page" : undefined}
                      aria-label={`Navigate to ${link.label}${isActive ? " (current page)" : ""}`}
                    >
                      <Image
                        src={link.imgURL}
                        alt=""
                        width={20}
                        height={20}
                        className={`${isActive ? "brightness-0 invert" : "brightness-0 dark:invert"} h-5 w-5 object-contain`}
                        aria-hidden="true"
                      />
                      <span
                        className={`${isActive ? "base-normal" : "base-sm"}`}
                      >
                        {link.label}
                      </span>
                    </Link>
                  </SheetClose>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
};
