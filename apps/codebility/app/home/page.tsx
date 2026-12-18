import Link from "next/link";
import { AnnouncementsSection } from "@/components/home/AnnouncementsSection";
import { MyProjectsSection } from "@/components/home/MyProjectsSection";
import { MyTasksSection } from "@/components/home/MyTasksSection";
import { TeamActivitySection } from "@/components/home/TeamActivitySection";

export default function HomePage() {
  return (
    <div className="mx-auto flex w-full max-w-screen-xl flex-col gap-6 p-4 lg:p-8">
      {/* Welcome Header */}
      <div>
        <h1 className="text-2xl font-bold text-gray-900 dark:text-white">
          Welcome back, Nico
        </h1>
        <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
          You&apos;re running 3 projects this sprint with 8 applicants waiting
          and 2 reviews due before Monday. Here&apos;s your week at a glance.
        </p>
      </div>

      {/* My Projects — full width, 3 cards */}
      <MyProjectsSection />

      {/* My Tasks + Team Activity row */}
      <div className="flex flex-col gap-4">
        {/* Open Kanban link on the upper-right */}
        <div className="flex items-center justify-end">
          <Link
            href="/home/kanban"
            className="text-xs font-medium text-purple-500 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-500"
          >
            Open Kanban →
          </Link>
        </div>

        {/* Two-column grid with items-start for top-edge alignment */}
        <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[1.4fr_1fr]">
          <MyTasksSection />
          <div className="flex flex-col gap-6 lg:mt-[2.25rem]">
            <TeamActivitySection />
            <AnnouncementsSection />
          </div>
        </div>
      </div>
    </div>
  );
}
