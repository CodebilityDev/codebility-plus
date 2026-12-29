"use client";

import { memo, useCallback, useState } from "react";
import { useDraggable, useDroppable } from "@dnd-kit/core";
import { UserRound } from "lucide-react";

import { cn } from "@codevs/ui";

import { useModal } from "@/hooks/global/use-modal";
import { useKanbanStore } from "@/providers/home/kanban/KanbanStoreProvider";
import type { KanbanTaskAssignee } from "@/types/home/kanban/kanban";

const PRIORITY_DOT_CLASSES: Record<string, string> = {
  urgent: "bg-rose-400 shadow-[0_0_0_3px_rgba(251,113,133,0.22)]",
  high: "bg-amber-400 shadow-[0_0_0_3px_rgba(251,191,36,0.22)]",
  medium: "bg-yellow-300 shadow-[0_0_0_3px_rgba(253,224,71,0.2)]",
  low: "bg-slate-300 shadow-[0_0_0_3px_rgba(203,213,225,0.2)]",
};

const DEFAULT_PRIORITY_DOT_CLASS = "bg-white/35";

function getInitials(firstName: string, lastName: string) {
  const first = firstName.trim().charAt(0);
  const last = lastName.trim().charAt(0);
  return `${first}${last}`.toUpperCase() || "?";
}

function AssigneeAvatar({
  assignee,
  assigned,
}: {
  assignee: KanbanTaskAssignee | null;
  assigned: boolean;
}) {
  const [failedImage, setFailedImage] = useState<string | null>(null);

  if (assignee) {
    const fullName =
      `${assignee.firstName} ${assignee.lastName}`.trim() || "Assignee";
    const imageUrl = assignee.imageUrl;

    if (imageUrl && failedImage !== imageUrl) {
      return (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={imageUrl}
          alt={fullName}
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => setFailedImage(imageUrl)}
          className="h-5 w-5 shrink-0 rounded-full object-cover ring-1 ring-white/30"
        />
      );
    }

    return (
      <span
        role="img"
        aria-label={fullName}
        title={fullName}
        className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-white/20 text-[9px] font-semibold uppercase leading-none text-white ring-1 ring-white/30"
      >
        <span aria-hidden="true">
          {getInitials(assignee.firstName, assignee.lastName)}
        </span>
      </span>
    );
  }

  if (assigned) {
    return (
      <span
        role="img"
        aria-label="Assigned"
        className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-white/15 text-white/80 ring-1 ring-white/25"
      >
        <UserRound aria-hidden="true" className="h-3 w-3" />
      </span>
    );
  }

  return null;
}

interface KanbanTaskCardFaceProps {
  title: string;
  priority: string | null;
  ticketCode?: string | null;
  points?: number | null;
  assignee?: KanbanTaskAssignee | null;
  codevId?: string | null;
  pending?: boolean;
  dragging?: boolean;
}

export function KanbanTaskCardFace({
  title,
  priority,
  ticketCode = null,
  points = null,
  assignee = null,
  codevId = null,
  pending = false,
  dragging = false,
}: KanbanTaskCardFaceProps) {
  const normalizedPriority = priority?.trim().toLowerCase() ?? "";
  const dotClass = normalizedPriority
    ? (PRIORITY_DOT_CLASSES[normalizedPriority] ?? DEFAULT_PRIORITY_DOT_CLASS)
    : DEFAULT_PRIORITY_DOT_CLASS;
  const hasPoints = points !== null;
  const showAvatar = Boolean(assignee ?? codevId);
  const hasTopRow = ticketCode !== null || normalizedPriority !== "";
  const hasBottomRow = hasPoints || showAvatar;

  return (
    <div
      className={cn(
        "relative w-full rounded-xl border border-white/10 bg-gradient-to-br from-[#4d37c4] via-[#3b2aa0] to-[#281b70] p-2.5 text-white shadow-[0_8px_20px_-12px_rgba(23,13,74,0.9)] transition duration-200",
        "hover:-translate-y-0.5 hover:border-white/20 hover:shadow-[0_14px_26px_-14px_rgba(23,13,74,0.95)] hover:ring-2 hover:ring-violet-300/40",
        "motion-reduce:transition-none motion-reduce:hover:translate-y-0",
        pending && "opacity-60",
        dragging && "rotate-2 shadow-2xl ring-2 ring-violet-300/70 motion-reduce:rotate-0",
      )}
    >
      {hasTopRow ? (
        <div className="flex items-center justify-between gap-2">
          {ticketCode ? (
            <span className="truncate font-mono text-[10px] font-semibold uppercase leading-[14px] tracking-[0.08em] text-white/70">
              {ticketCode}
            </span>
          ) : (
            <span aria-hidden="true" />
          )}
          {normalizedPriority ? (
            <span
              role="img"
              aria-label={`${normalizedPriority} priority`}
              title={`${normalizedPriority} priority`}
              className={cn("h-2 w-2 shrink-0 rounded-full", dotClass)}
            />
          ) : null}
        </div>
      ) : null}
      <p
        className={cn(
          "line-clamp-2 break-words text-[13px] font-medium leading-[17px] text-white",
          hasTopRow && "mt-1",
          hasBottomRow && "mb-1.5",
        )}
      >
        {title}
      </p>
      {hasBottomRow ? (
        <div className="flex items-center justify-between gap-2">
          {hasPoints ? (
            <span className="inline-flex h-[18px] items-center rounded-md bg-white/15 px-1.5 text-[10px] font-semibold leading-none text-white/90">
              {points}
              <span className="sr-only"> points</span>
            </span>
          ) : (
            <span aria-hidden="true" />
          )}
          {showAvatar ? (
            <AssigneeAvatar
              assignee={assignee}
              assigned={Boolean(codevId)}
            />
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

interface KanbanTaskCardProps {
  taskId: string;
  columnId: string;
  index: number;
  start: number;
  measureRef: (node: Element | null) => void;
  canManage: boolean;
}

const KanbanTaskCard = memo(function KanbanTaskCard({
  taskId,
  columnId,
  index,
  start,
  measureRef,
  canManage,
}: KanbanTaskCardProps) {
  const task = useKanbanStore((state) => state.tasksById[taskId]);
  const pending = useKanbanStore((state) => state.pending[taskId] ?? false);
  const onOpen = useModal((state) => state.onOpen);
  const {
    attributes,
    listeners,
    setNodeRef: setDraggableNodeRef,
    isDragging,
  } = useDraggable({
    id: taskId,
    data: { type: "task", columnId, index },
    disabled: !canManage,
  });
  const { setNodeRef: setDroppableNodeRef } = useDroppable({
    id: taskId,
    data: { type: "task", columnId, index },
    disabled: !canManage,
  });

  const handleClick = useCallback(() => {
    if (!canManage || isDragging) return;

    onOpen("taskCreateDrawer", { taskId });
  }, [canManage, isDragging, onOpen, taskId]);

  const setRefs = useCallback(
    (node: HTMLLIElement | null) => {
      setDraggableNodeRef(node);
      setDroppableNodeRef(node);
      measureRef(node);
    },
    [setDraggableNodeRef, setDroppableNodeRef, measureRef],
  );

  if (!task) {
    return null;
  }

  return (
    <li
      ref={setRefs}
      data-index={index}
      style={{
        position: "absolute",
        top: start,
        left: 0,
        right: 0,
        touchAction: "manipulation",
      }}
      className={cn(
        "list-none rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-violet-300 focus-visible:ring-offset-2 focus-visible:ring-offset-transparent",
        canManage && "cursor-pointer",
        isDragging && "opacity-40",
      )}
      {...attributes}
      {...listeners}
      onClick={handleClick}
      aria-label={`Task ${task.title}`}
    >
      <KanbanTaskCardFace
        title={task.title}
        priority={task.priority}
        ticketCode={task.ticketCode ?? null}
        points={task.points ?? null}
        assignee={task.assignee ?? null}
        codevId={task.codevId ?? null}
        pending={pending}
      />
    </li>
  );
});

export default KanbanTaskCard;
