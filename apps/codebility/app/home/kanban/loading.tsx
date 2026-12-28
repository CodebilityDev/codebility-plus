import H1 from "@/components/global/layout/H1";
import KanbanProjectsSkeleton from "@/components/home/kanban/KanbanProjectsSkeleton";

export default function KanbanProjectsLoading() {
  return (
    <div className="mx-auto flex w-full max-w-screen-xl flex-col gap-6 p-4 lg:p-8">
      <div>
        <H1 className="mb-1 text-2xl font-bold tracking-tight">Kanban</H1>
        <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">
          All projects you have access to. Open a project to manage its sprints.
        </p>
      </div>
      <KanbanProjectsSkeleton />
    </div>
  );
}
