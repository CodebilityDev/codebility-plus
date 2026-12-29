"use client";

import { useNavStore } from "@/store/home/sidebar-store";
import type { DynamicMainContentProps } from "@/types/home/home";

export default function DynamicMainContent({
  children,
}: DynamicMainContentProps) {
  const { isToggleOpen } = useNavStore();

  const marginClass = isToggleOpen ? "lg:ml-64" : "lg:ml-16";

  return (
    <main
      className={`background-lightsection_darksection flex-1 overflow-y-auto overflow-x-hidden pt-14 lg:pt-0 ${marginClass}`}
    >
      {children}
    </main>
  );
}
