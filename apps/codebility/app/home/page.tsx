import Link from "next/link";
import { Suspense } from "react";
import H1 from "@/components/global/layout/H1";
import { AnnouncementsSection } from "@/components/home/AnnouncementsSection";
import { MyProjectsSection } from "@/components/home/MyProjectsSection";
import { MyTasksSection } from "@/components/home/MyTasksSection";
import { TeamActivitySection } from "@/components/home/TeamActivitySection";
import pathsConfig from "@/constants/global/paths";
import { getCurrentCodev } from "@/lib/global/current-codev";

function WelcomeMessage({ firstName }: { firstName?: string }) {
  return (
    <div>
      <H1 className="mb-1 text-2xl font-bold tracking-tight">
        Welcome back{firstName ? `, ${firstName}` : ""}
      </H1>
      <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">
        You&apos;re running 3 projects this sprint with 8 applicants waiting and
        2 reviews due before Monday. Here&apos;s your week at a glance.
      </p>
    </div>
  );
}

async function WelcomeHeader() {
  const currentUser = await getCurrentCodev();

  return <WelcomeMessage firstName={currentUser?.first_name ?? undefined} />;
}

export default function HomePage() {
  return (
    <div className="mx-auto flex w-full max-w-screen-xl flex-col gap-6 p-4 lg:p-8">
      <Suspense fallback={<WelcomeMessage />}>
        <WelcomeHeader />
      </Suspense>

      <MyProjectsSection />

      <div className="flex flex-col gap-4">
        <div className="flex items-center justify-end">
          <Link
            href={pathsConfig.app.kanban}
            className="text-xs font-medium text-purple-500 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-500"
          >
            Open Kanban →
          </Link>
        </div>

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
