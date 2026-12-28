import KanbanBreadcrumb from "@/components/home/kanban/KanbanBreadcrumb";
import KanbanSprintsPageSkeleton from "@/components/home/kanban/KanbanSprintsPageSkeleton";
import pathsConfig from "@/constants/global/paths";

export default function KanbanSprintsLoading() {
  return (
    <div className="mx-auto flex w-full max-w-screen-xl flex-col gap-6 p-4 lg:p-8">
      <KanbanBreadcrumb
        items={[{ label: "Kanban", href: pathsConfig.app.kanban }]}
      />
      <KanbanSprintsPageSkeleton />
    </div>
  );
}
