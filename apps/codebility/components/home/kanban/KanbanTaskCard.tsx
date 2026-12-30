"use client";

import { memo, useCallback, useState } from "react";
import type { KeyboardEvent as ReactKeyboardEvent } from "react";
import { useDraggable, useDroppable } from "@dnd-kit/core";
import { MoreHorizontal, UserRound } from "lucide-react";

import { cn } from "@codevs/ui";

import {
  getKanbanColumnTone,
  KANBAN_COLUMN_DOT_CLASS,
} from "@/components/home/kanban/kanban-column-meta";
import { prefetchTaskPanelData } from "@/components/home/kanban/kanban-task-panel-prefetch";
import {
  getTaskCardColorBackground,
  normalizeTaskCardColor,
} from "@/constants/home/kanban/card-colors";
import { useModal } from "@/hooks/global/use-modal";
import { useKanbanStore } from "@/providers/home/kanban/KanbanStoreProvider";
import type {
  KanbanTaskAssignee,
  TaskCardColor,
} from "@/types/home/kanban/kanban";

let taskPanelAssetsPrefetch: Promise<unknown> | null = null;

function prefetchTaskPanelAssets() {
  if (taskPanelAssetsPrefetch) return;

  taskPanelAssetsPrefetch = Promise.all([
    import("@/components/home/kanban/TaskCreateDrawer"),
    import("@/components/home/kanban/KanbanMarkdownEditor"),
    import("@/components/home/kanban/TaskAssigneePicker"),
  ]).catch(() => {
    taskPanelAssetsPrefetch = null;
  });
}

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
          className="h-[22px] w-[22px] shrink-0 rounded-full object-cover"
        />
      );
    }

    return (
      <span
        role="img"
        aria-label={fullName}
        title={fullName}
        className="flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-full bg-[color:var(--cb-glass-b)] text-[10px] font-semibold uppercase leading-none text-[color:var(--cb-white)]"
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
        className="flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-full bg-[color:var(--cb-glass-b)] text-[color:var(--cb-w75)]"
      >
        <UserRound aria-hidden="true" className="h-3 w-3" />
      </span>
    );
  }

  return null;
}

interface KanbanTaskCardFaceProps {
  title: string;
  columnName: string;
  ticketCode?: string | null;
  points?: number | null;
  assignee?: KanbanTaskAssignee | null;
  codevId?: string | null;
  cardColor?: TaskCardColor | null;
  checklistTotal?: number;
  checklistDone?: number;
  pending?: boolean;
  dragging?: boolean;
  onOpenActions?: () => void;
}

export const KanbanTaskCardFace = memo(function KanbanTaskCardFace({
  title,
  columnName,
  ticketCode = null,
  points = null,
  assignee = null,
  codevId = null,
  cardColor = null,
  checklistTotal = 0,
  checklistDone = 0,
  pending = false,
  dragging = false,
  onOpenActions,
}: KanbanTaskCardFaceProps) {
  const dotClass =
    KANBAN_COLUMN_DOT_CLASS[getKanbanColumnTone(columnName)];
  const cardColorBackground = getTaskCardColorBackground(
    normalizeTaskCardColor(cardColor),
  );
  const hasPoints = points !== null;
  const showAvatar = Boolean(assignee ?? codevId);
  const hasFooter = hasPoints || showAvatar;
  const hasChecklist = checklistTotal > 0;
  const checklistPercent = hasChecklist
    ? Math.round(
        (Math.min(Math.max(checklistDone, 0), checklistTotal) / checklistTotal) *
          100,
      )
    : 0;

  return (
    <div
      style={{ background: cardColorBackground }}
      className={cn(
        "flex w-full flex-col rounded-[var(--cb-board-card-radius)] border border-[color:var(--cb-board-card-border)] px-[17px] py-[15px] text-[color:var(--cb-white)] transition-colors",
        "hover:border-[color:var(--cb-glass-b)]",
        pending && "opacity-60",
        dragging &&
          "rotate-2 shadow-2xl ring-2 ring-[color:var(--cb-focus-border)] motion-reduce:rotate-0",
      )}
    >
      <div className="flex min-h-[15px] w-full items-center justify-between gap-2">
        <span className="flex min-w-0 items-center gap-2">
          {ticketCode ? (
            <span className="truncate text-[12px] font-normal leading-[15px] tracking-[0.04em] text-[color:var(--cb-w40)]">
              {ticketCode}
            </span>
          ) : null}
          {onOpenActions ? (
            <span
              role="img"
              aria-label={`${columnName} status`}
              className={cn("h-2 w-2 shrink-0 rounded-full", dotClass)}
            />
          ) : null}
        </span>
        <span className="flex shrink-0 items-center gap-1">
          {!onOpenActions ? (
            <span
              role="img"
              aria-label={`${columnName} status`}
              className={cn("h-2 w-2 shrink-0 rounded-full", dotClass)}
            />
          ) : null}
          {onOpenActions ? (
            <button
              type="button"
              aria-label={`Task actions for ${title}`}
              className="-mr-2 -my-1.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-[color:var(--cb-w60)] transition-colors hover:bg-[color:var(--cb-glass-hover)] hover:text-[color:var(--cb-white)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--cb-focus-ring)]"
              onClick={(event) => {
                event.stopPropagation();
                onOpenActions();
              }}
              onKeyDown={(event) => event.stopPropagation()}
            >
              <MoreHorizontal
                aria-hidden="true"
                className="h-4 w-4"
                strokeWidth={1.8}
              />
            </button>
          ) : null}
        </span>
      </div>
      <div className="flex w-full flex-col pb-[10px] pt-2">
        <p className="line-clamp-2 break-words text-[15px] font-medium leading-[22px] text-[color:var(--cb-white)]">
          {title}
        </p>
      </div>
      {hasChecklist ? (
        <div className="flex w-full flex-col gap-1.5 pb-3">
          <div className="flex items-center justify-between gap-2 text-[11px] leading-[14px] text-[color:var(--cb-w60)]">
            <span>Subtasks</span>
            <span className="tabular-nums text-[color:var(--cb-w75)]">
              {checklistDone}/{checklistTotal}
            </span>
          </div>
          <div
            role="progressbar"
            aria-label="Subtask progress"
            aria-valuemin={0}
            aria-valuemax={checklistTotal}
            aria-valuenow={Math.min(Math.max(checklistDone, 0), checklistTotal)}
            aria-valuetext={`${checklistDone} of ${checklistTotal} subtasks complete`}
            className="h-1.5 w-full overflow-hidden rounded-full bg-[color:var(--cb-glass-hover)]"
          >
            <div
              className="h-full rounded-full bg-[color:var(--cb-violet)] transition-[width] duration-300"
              style={{ width: `${checklistPercent}%` }}
            />
          </div>
        </div>
      ) : null}
      {hasFooter ? (
        <div className="flex h-[22px] w-full items-center justify-between gap-2">
          {hasPoints ? (
            <span className="inline-flex h-[18px] items-center rounded-[6px] bg-[color:var(--cb-glass-hover)] px-2 text-[11px] font-semibold leading-[14px] text-[color:var(--cb-w75)]">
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
});

interface KanbanTaskCardProps {
  taskId: string;
  columnId: string;
  columnName: string;
  index: number;
  start: number;
  measureRef: (node: Element | null) => void;
  canManage: boolean;
  currentUserId: string | null;
  mobile?: boolean;
}

const KanbanTaskCard = memo(function KanbanTaskCard({
  taskId,
  columnId,
  columnName,
  index,
  start,
  measureRef,
  canManage,
  currentUserId,
  mobile = false,
}: KanbanTaskCardProps) {
  const task = useKanbanStore((state) => state.tasksById[taskId]);
  const pending = useKanbanStore((state) => state.pending[taskId] ?? false);
  const onOpen = useModal((state) => state.onOpen);
  const isAssigned = Boolean(
    currentUserId &&
      task &&
      (task.codevId === currentUserId || task.sidekickIds.includes(currentUserId)),
  );
  const canEdit = canManage || isAssigned;
  const canDrag = !mobile && canEdit;
  const {
    attributes,
    listeners,
    setNodeRef: setDraggableNodeRef,
    isDragging,
  } = useDraggable({
    id: taskId,
    data: { type: "task", columnId, index },
    disabled: !canDrag,
  });
  const { setNodeRef: setDroppableNodeRef } = useDroppable({
    id: taskId,
    data: { type: "task", columnId, index },
  });

  const handleClick = useCallback(() => {
    if (isDragging) return;

    onOpen("taskCreateDrawer", { taskId });
  }, [isDragging, onOpen, taskId]);

  const handleKeyDown = useCallback(
    (event: ReactKeyboardEvent<HTMLLIElement>) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        handleClick();
      }
    },
    [handleClick],
  );

  const handlePrefetchPanel = useCallback(() => {
    prefetchTaskPanelAssets();
    prefetchTaskPanelData(taskId, task?.updatedAt ?? null);
  }, [task?.updatedAt, taskId]);

  const handleOpenActions = useCallback(() => {
    onOpen("taskActionsDrawer", { taskId });
  }, [onOpen, taskId]);

  const dragAttributes = canDrag ? attributes : {};
  const dragListeners = canDrag ? listeners : {};
  const openOnKeyboard = canDrag
    ? {}
    : { role: "button", tabIndex: 0, onKeyDown: handleKeyDown };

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
        "list-none rounded-[var(--cb-board-card-radius)] outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--cb-focus-border)] focus-visible:ring-offset-2 focus-visible:ring-offset-transparent",
        "cursor-pointer",
        isDragging && "opacity-40",
      )}
      {...dragAttributes}
      {...dragListeners}
      {...openOnKeyboard}
      onClick={handleClick}
      onPointerEnter={handlePrefetchPanel}
      onFocus={handlePrefetchPanel}
      aria-label={`Task ${task.title}`}
    >
      <KanbanTaskCardFace
        title={task.title}
        columnName={columnName}
        ticketCode={task.ticketCode ?? null}
        points={task.points ?? null}
        assignee={task.assignee ?? null}
        codevId={task.codevId ?? null}
        cardColor={task.cardColor}
        checklistTotal={task.checklistTotal ?? 0}
        checklistDone={task.checklistDone ?? 0}
        pending={pending}
        onOpenActions={mobile && canEdit ? handleOpenActions : undefined}
      />
    </li>
  );
});

export default KanbanTaskCard;
