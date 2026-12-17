import { MyProjectsSection } from "@/components/home/MyProjectsSection";
import { MyTasksSection } from "@/components/home/MyTasksSection";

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

      {/* My Tasks */}
      <MyTasksSection />
    </div>
  );
}
