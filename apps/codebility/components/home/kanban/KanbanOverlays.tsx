"use client";

import type { ReactNode } from "react";
import { Suspense } from "react";

import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";

import ErrorBoundary from "@/components/global/feedback/ErrorBoundary";
import SectionError from "@/components/global/feedback/SectionError";
import { ModalSlot } from "@/components/global/modals/ModalSlot";
import { useModal } from "@/hooks/global/use-modal";
import { reportError } from "@/lib/global/error-reporting";

import { Button } from "@codevs/ui/button";

const SprintCreateDrawer = dynamic(
  () => import("@/components/home/kanban/SprintCreateDrawer"),
  { ssr: false, loading: () => null },
);

const TaskCreateDrawer = dynamic(
  () => import("@/components/home/kanban/TaskCreateDrawer"),
  { ssr: false, loading: () => null },
);

const ColumnCreateDrawer = dynamic(
  () => import("@/components/home/kanban/ColumnCreateDrawer"),
  { ssr: false, loading: () => null },
);

const TaskActionsDrawer = dynamic(
  () => import("@/components/home/kanban/TaskActionsDrawer"),
  { ssr: false, loading: () => null },
);

const KanbanQuickCreateDrawer = dynamic(
  () => import("@/components/home/kanban/KanbanQuickCreateDrawer"),
  { ssr: false, loading: () => null },
);

const KanbanFiltersDrawer = dynamic(
  () => import("@/components/home/kanban/KanbanFiltersDrawer"),
  { ssr: false, loading: () => null },
);

function LazyDrawer({ children }: { children: ReactNode }) {
  const onClose = useModal((state) => state.onClose);
  const pathname = usePathname();

  return (
    <ErrorBoundary
      fallback={
        <div className="fixed inset-y-0 right-0 z-50 flex w-full max-w-md flex-col gap-3 overflow-y-auto bg-background p-4 shadow-xl">
          <SectionError
            title="This dialog could not load"
            description="Close the dialog and try again."
          />
          <Button
            type="button"
            variant="outline"
            className="w-auto"
            onClick={onClose}
          >
            Close
          </Button>
        </div>
      }
      onError={(error) => {
        reportError(error, {
          source: "section",
          boundary: "KanbanOverlays",
          route: pathname,
          section: "kanban-overlays",
        });
      }}
    >
      <Suspense fallback={null}>{children}</Suspense>
    </ErrorBoundary>
  );
}

export default function KanbanOverlays({
  canManage,
  currentUserId,
}: {
  canManage: boolean;
  currentUserId: string | null;
}) {
  return (
    <>
      <ModalSlot type="sprintCreateDrawer">
        <LazyDrawer>
          <SprintCreateDrawer />
        </LazyDrawer>
      </ModalSlot>
      <ModalSlot type="taskCreateDrawer">
        <LazyDrawer>
          <TaskCreateDrawer
            canManage={canManage}
            currentUserId={currentUserId}
          />
        </LazyDrawer>
      </ModalSlot>
      <ModalSlot type="columnCreateDrawer">
        <LazyDrawer>
          <ColumnCreateDrawer />
        </LazyDrawer>
      </ModalSlot>
      <ModalSlot type="taskActionsDrawer">
        <LazyDrawer>
          <TaskActionsDrawer
            canManage={canManage}
            currentUserId={currentUserId}
          />
        </LazyDrawer>
      </ModalSlot>
      <ModalSlot type="quickCreateDrawer">
        <LazyDrawer>
          <KanbanQuickCreateDrawer canManage={canManage} />
        </LazyDrawer>
      </ModalSlot>
      <ModalSlot type="kanbanFiltersDrawer">
        <LazyDrawer>
          <KanbanFiltersDrawer />
        </LazyDrawer>
      </ModalSlot>
    </>
  );
}
