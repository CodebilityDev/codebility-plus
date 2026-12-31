"use client";

import { useCallback, useRef } from "react";
import type { MouseEvent, PointerEvent, TouchEvent } from "react";

const SWIPE_DISTANCE = 56;
const HORIZONTAL_DOMINANCE = 1.2;

export function useKanbanColumnSwipe({
  columnOrder,
  activeColumnId,
  onSelectColumn,
}: {
  columnOrder: string[];
  activeColumnId: string | null;
  onSelectColumn: (columnId: string) => void;
}) {
  const gestureRef = useRef<{ x: number; y: number } | null>(null);
  const swipedRef = useRef(false);

  const handleTouchStart = useCallback((event: TouchEvent<HTMLElement>) => {
    swipedRef.current = false;

    if (event.touches.length !== 1) {
      gestureRef.current = null;
      return;
    }

    const touch = event.touches[0];
    gestureRef.current = touch
      ? { x: touch.clientX, y: touch.clientY }
      : null;
  }, []);

  const handleTouchEnd = useCallback(
    (event: TouchEvent<HTMLElement>) => {
      const start = gestureRef.current;
      gestureRef.current = null;

      if (!start) return;

      const touch = event.changedTouches[0];
      if (!touch) return;

      const deltaX = touch.clientX - start.x;
      const deltaY = touch.clientY - start.y;

      if (Math.abs(deltaX) < SWIPE_DISTANCE) return;
      if (Math.abs(deltaX) <= Math.abs(deltaY) * HORIZONTAL_DOMINANCE) return;

      swipedRef.current = true;

      const currentIndex = activeColumnId
        ? columnOrder.indexOf(activeColumnId)
        : -1;
      if (currentIndex < 0) return;

      const targetColumnId =
        columnOrder[currentIndex + (deltaX < 0 ? 1 : -1)];
      if (!targetColumnId) return;

      onSelectColumn(targetColumnId);
    },
    [activeColumnId, columnOrder, onSelectColumn],
  );

  const handleTouchCancel = useCallback(() => {
    gestureRef.current = null;
  }, []);

  const handleClickCapture = useCallback((event: MouseEvent<HTMLElement>) => {
    if (!swipedRef.current) return;

    swipedRef.current = false;

    if (event.detail === 0) return;

    event.preventDefault();
    event.stopPropagation();
  }, []);

  const handlePointerDown = useCallback((event: PointerEvent<HTMLElement>) => {
    if (event.pointerType === "touch") return;

    swipedRef.current = false;
  }, []);

  return {
    onTouchStart: handleTouchStart,
    onTouchEnd: handleTouchEnd,
    onTouchCancel: handleTouchCancel,
    onClickCapture: handleClickCapture,
    onPointerDown: handlePointerDown,
  };
}
