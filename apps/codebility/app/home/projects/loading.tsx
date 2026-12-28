import H1 from "@/components/global/layout/H1";
import ProjectsSkeleton from "@/components/home/projects/ProjectsSkeleton";

export default function ProjectsLoading() {
  return (
    <div className="mx-auto flex w-full max-w-screen-xl flex-col gap-6 p-4 lg:p-8">
      <div>
        <H1 className="mb-1 text-2xl font-bold tracking-tight">Projects</H1>
        <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">
          Search, filter, and open any project board.
        </p>
      </div>
      <ProjectsSkeleton />
    </div>
  );
}
