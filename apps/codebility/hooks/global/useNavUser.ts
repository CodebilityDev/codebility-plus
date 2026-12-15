"use client";

import { NAV_USER_PROFILE_KEY } from "@/constants/global/marketing";
import { useLocalStorageValue } from "@/hooks/global/useLocalStorageValue";
import { getNavUserPromise } from "@/lib/global/nav-user-loader";
import type { NavUserProfile } from "@/types/global/database";

function loadNavUser() {
  void getNavUserPromise();
}

export function useNavUser(): NavUserProfile | null {
  return useLocalStorageValue<NavUserProfile>(
    NAV_USER_PROFILE_KEY,
    loadNavUser,
  );
}
