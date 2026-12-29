"use client";

import Image from "next/image";
import Link from "next/link";
import { ChevronUp } from "lucide-react";

import { signOut } from "@/actions/global/auth-session";
import { menuItems } from "@/constants/home/home";
import { clearNavUser } from "@/lib/global/nav-user-loader";
import { defaultAvatar } from "@/public/assets/images/index";
import { IconLogout } from "@/public/assets/svgs/index";
import type { CurrentUserProfile } from "@/types/global/current-user";
import { cn } from "@/utils/global/cn";

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@codevs/ui/dropdown-menu";

interface AccountSessionMenuProps {
  currentUser: CurrentUserProfile | null;
  collapsed?: boolean;
  onNavigate?: () => void;
}

export default function AccountSessionMenu({
  currentUser,
  collapsed = false,
  onNavigate,
}: AccountSessionMenuProps) {
  if (!currentUser) return null;

  const fullName =
    [currentUser.first_name, currentUser.last_name]
      .filter(Boolean)
      .join(" ") || "Account";
  const email = currentUser.email_address;
  const avatar = currentUser.image_url ?? defaultAvatar;

  async function handleSignOut() {
    try {
      await signOut();
    } finally {
      clearNavUser();
    }
  }

  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label={`User menu for ${fullName} (${email})`}
          aria-haspopup="menu"
          className={cn(
            "focus:outline-none focus:ring-2 focus:ring-[color:var(--cb-ring)]",
            collapsed
              ? "mx-auto flex h-10 w-10 items-center justify-center rounded-full transition-opacity hover:opacity-90"
              : "flex w-full items-center gap-3 rounded-xl bg-gray-100 px-2 py-2 text-left transition-colors hover:bg-gray-200/70 dark:bg-[#18181b] dark:hover:bg-[#23153c]",
          )}
        >
          <span className="from-customViolet-300 to-customBlue-500 relative block h-9 w-9 shrink-0 overflow-hidden rounded-full bg-gradient-to-b p-[1.5px]">
            <Image
              src={avatar}
              alt={`${fullName} profile picture`}
              width={36}
              height={36}
              className="h-full w-full rounded-full object-cover"
              title={`${fullName}'s Avatar`}
            />
          </span>
          {!collapsed && (
            <>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-xs font-semibold text-gray-900 dark:text-white">
                  {fullName}
                </span>
                <span className="block truncate text-[10px] text-gray-500 dark:text-neutral-400">
                  {email}
                </span>
              </span>
              <ChevronUp
                className="h-4 w-4 shrink-0 text-gray-500 dark:text-neutral-400"
                aria-hidden="true"
              />
            </>
          )}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        side={collapsed ? "right" : "top"}
        align={collapsed ? "end" : "start"}
        sideOffset={8}
        className="w-56 border-gray-200 bg-white shadow-lg dark:border-gray-700 dark:bg-gray-800"
        role="menu"
        aria-label="User account options"
      >
        <DropdownMenuLabel className="flex flex-col gap-0.5 px-2 py-1.5 font-normal">
          <span className="truncate text-sm font-semibold text-gray-900 dark:text-gray-100">
            {fullName}
          </span>
          <span className="truncate text-xs text-gray-500 dark:text-gray-400">
            {email}
          </span>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        {menuItems.map((item) => (
          <DropdownMenuItem
            key={item.label}
            asChild
            className="cursor-pointer gap-2 px-2 py-2"
          >
            <Link
              href={item.href}
              aria-label={`Go to ${item.label} page`}
              onClick={onNavigate}
            >
              <item.icon
                className="h-4 w-4 invert dark:invert-0"
                aria-hidden="true"
              />
              {item.label}
            </Link>
          </DropdownMenuItem>
        ))}
        <DropdownMenuItem
          onClick={handleSignOut}
          className="cursor-pointer gap-2 px-2 py-2"
          aria-label="Sign out of your account"
        >
          <IconLogout
            className="h-4 w-4 invert dark:invert-0"
            aria-hidden="true"
          />
          Logout
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
