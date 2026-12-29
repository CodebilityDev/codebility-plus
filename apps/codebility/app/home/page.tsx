import Link from "next/link";
import { Suspense } from "react";

import { AnnouncementsSection } from "@/components/home/AnnouncementsSection";
import { CalendarSection } from "@/components/home/CalendarSection";
import { WelcomeHeaderSkeleton } from "@/components/home/DashboardSkeletons";
import HomeWelcomeHeader from "@/components/home/HomeWelcomeHeader";
import { MyProjectsSection } from "@/components/home/MyProjectsSection";
import { MyTasksSection } from "@/components/home/MyTasksSection";
import { TeamActivitySection } from "@/components/home/TeamActivitySection";
import pathsConfig from "@/constants/global/paths";

export default function HomePage() {
  return (
    <div className="mx-auto flex w-full max-w-screen-xl flex-col gap-6 p-4 lg:p-8">
      <Suspense fallback={<WelcomeHeaderSkeleton />}>
        <HomeWelcomeHeader />
      </Suspense>

      <MyProjectsSection />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1.4fr_1fr]">
        <div className="flex flex-col gap-6">
          <MyTasksSection />
          <CalendarSection />
        </div>
        <div className="flex flex-col">
          <div className="mb-3 flex h-6 items-center justify-end">
            <Link
              href={pathsConfig.app.kanban}
              className="text-xs font-medium text-purple-500 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-500"
            >
              Open Kanban →
            </Link>
          </div>
          <div className="flex flex-col gap-6">
            <TeamActivitySection />
            <AnnouncementsSection />
          </div>
        </div>
      </div>
    </div>
  );
}
