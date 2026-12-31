"use client";

import { useClientValue } from "@/hooks/global/useClientValue";
import { useMediaQuery } from "@/hooks/global/useMediaQuery";

const DESKTOP_QUERY = "(min-width: 768px)";
const getMounted = () => true;

export function useKanbanListLayout() {
  const mounted = useClientValue(getMounted, false);
  const isDesktop = useMediaQuery(DESKTOP_QUERY);

  return { mounted, isDesktop };
}
