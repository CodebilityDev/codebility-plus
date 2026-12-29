"use client";

import { Suspense } from "react";

import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";

import ErrorBoundary from "@/components/global/feedback/ErrorBoundary";
import SectionError from "@/components/global/feedback/SectionError";
import KanbanBoardSkeleton from "@/components/home/kanban/KanbanBoardSkeleton";
import { reportError } from "@/lib/global/error-reporting";

const KanbanBoard = dynamic(
  () => import("@/components/home/kanban/KanbanBoard"),
  {
    ssr: false,
    loading: () => <KanbanBoardFallback />,
  },
);

function KanbanBoardFallback() {
  return (
    <div className="flex min-h-0 flex-1 px-4 pb-4">
      <KanbanBoardSkeleton />
    </div>
  );
}

export default function KanbanBoardStage({
  canManage,
  currentUserId,
}: {
  canManage: boolean;
  currentUserId: string | null;
}) {
  const pathname = usePathname();

  return (
    <ErrorBoundary
      fallback={
        <div className="px-4 py-4">
          <SectionError title="The board could not load" />
        </div>
      }
      onError={(error) => {
        reportError(error, {
          source: "section",
          boundary: "KanbanBoardStage",
          route: pathname,
          section: "kanban-board",
        });
      }}
    >
      <Suspense fallback={<KanbanBoardFallback />}>
        <KanbanBoard canManage={canManage} currentUserId={currentUserId} />
      </Suspense>
    </ErrorBoundary>
  );
}
