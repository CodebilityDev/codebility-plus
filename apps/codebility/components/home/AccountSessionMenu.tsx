"use client";

import Image from "next/image";
import { MoreHorizontal, Moon } from "lucide-react";
import { useTheme } from "next-themes";

import { signOut } from "@/actions/global/auth-session";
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
import { Switch } from "@codevs/ui/switch";

interface AccountSessionMenuProps {
  currentUser: CurrentUserProfile | null;
  roleName?: string | null;
  collapsed?: boolean;
  menuSide?: "top" | "right" | "bottom";
  menuAlign?: "start" | "end";
  triggerClassName?: string;
}

function formatRoleName(
  roleName: string | null | undefined,
  internalStatus: string | null,
): string {
  const role = roleName?.trim();
  if (role) return role;

  const status = internalStatus?.trim();
  if (!status) return "Member";

  return status.charAt(0) + status.slice(1).toLowerCase();
}

export default function AccountSessionMenu({
  currentUser,
  roleName,
  collapsed = false,
  menuSide,
  menuAlign,
  triggerClassName,
}: AccountSessionMenuProps) {
  const { resolvedTheme, setTheme } = useTheme();

  if (!currentUser) return null;

  const fullName =
    [currentUser.first_name, currentUser.last_name]
      .filter(Boolean)
      .join(" ") || "Account";
  const email = currentUser.email_address;
  const avatar = currentUser.image_url ?? defaultAvatar;
  const roleLabel = formatRoleName(roleName, currentUser.internal_status);
  const isDark = resolvedTheme === "dark";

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
          aria-label={`Account menu for ${fullName}`}
          aria-haspopup="menu"
          className={cn(
            "focus:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--cb-ring)]",
            collapsed
              ? "mx-auto flex h-11 w-11 items-center justify-center rounded-full transition-opacity hover:opacity-90"
              : "flex h-12 w-full items-center gap-3 rounded-xl bg-gray-100 px-2 text-left transition-colors hover:bg-gray-200/70 dark:bg-[#101010] dark:hover:bg-[#18181b]",
            triggerClassName,
          )}
        >
          <span className="relative block h-8 w-8 shrink-0 overflow-hidden rounded-full bg-gray-200 dark:bg-[#232323]">
            <Image
              src={avatar}
              alt={`${fullName} profile picture`}
              width={32}
              height={32}
              className="h-full w-full object-cover"
              title={`${fullName}'s Avatar`}
            />
          </span>
          {!collapsed && (
            <>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[13px] leading-4 font-semibold text-gray-900 dark:text-white">
                  {fullName}
                </span>
                <span className="block truncate text-[11px] leading-4 text-gray-500 dark:text-neutral-500">
                  {roleLabel}
                </span>
              </span>
              <MoreHorizontal
                className="h-4 w-4 shrink-0 text-gray-500 dark:text-neutral-400"
                aria-hidden="true"
              />
            </>
          )}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        side={menuSide ?? (collapsed ? "right" : "top")}
        align={menuAlign ?? (collapsed ? "end" : "start")}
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
        <div className="flex items-center justify-between gap-4 px-2 py-2">
          <span className="flex items-center gap-2 text-sm text-gray-700 dark:text-gray-200">
            <Moon
              className="h-4 w-4 text-gray-500 dark:text-gray-400"
              aria-hidden="true"
            />
            Dark mode
          </span>
          <Switch
            checked={isDark}
            onCheckedChange={(checked) => setTheme(checked ? "dark" : "light")}
            className="data-[state=checked]:bg-[#9747ff] data-[state=unchecked]:bg-gray-300 dark:data-[state=unchecked]:bg-[#3f3f46] [&>span]:bg-white"
            aria-label="Dark mode"
          />
        </div>
        <DropdownMenuSeparator />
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
