

import { KanbanSprintsView } from "@/components/home/kanban/KanbanSprintsView";

interface KanbanSprintsPageProps {
  params: Promise<{ projectId: string }>;
}

export default async function KanbanSprintsPage({
  params,
}: KanbanSprintsPageProps) {
  const { projectId } = await params;

  return <KanbanSprintsView projectId={projectId} />;
}
