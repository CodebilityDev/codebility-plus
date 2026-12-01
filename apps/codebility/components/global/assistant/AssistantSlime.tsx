"use client";

import { cn } from "@codevs/ui";
import * as React from "react";

import { clamp, glitchBurst, pointerGaze, smoothGaze } from "./slime/motion";
import { SLIME_SIZE } from "./slime/palette";
import type { SlimeState } from "./slime/palette";
import { renderSlimeFrame } from "./slime/render";

export type AssistantSlimeState = SlimeState;

export interface AssistantSlimeProps {
  state?: AssistantSlimeState;
  size?: number;
  className?: string;
}

export function AssistantSlime({ state = "idle", size = SLIME_SIZE, className }: AssistantSlimeProps) {
  const canvasRef = React.useRef<HTMLCanvasElement>(null);
  const pointerRef = React.useRef<{ x: number; y: number } | null>(null);
  const gazeRef = React.useRef({ x: 0, y: 0 });
  const elapsedRef = React.useRef(0);
  const hasAnimatedRef = React.useRef(false);

  const handlePointerMove = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const bounds = event.currentTarget.getBoundingClientRect();
    if (bounds.width <= 0 || bounds.height <= 0) return;
    pointerRef.current = {
      x: clamp(((event.clientX - bounds.left) / bounds.width) * 2 - 1, -1, 1),
      y: clamp(((event.clientY - bounds.top) / bounds.height) * 2 - 1, -1, 1),
    };
  };

  const handlePointerLeave = () => {
    pointerRef.current = null;
  };

  React.useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const context = canvas.getContext("2d");
    if (!context) return;
    canvas.width = SLIME_SIZE;
    canvas.height = SLIME_SIZE;
    const image = context.createImageData(SLIME_SIZE, SLIME_SIZE);
    const reducedQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    const burstStart = hasAnimatedRef.current && elapsedRef.current > 0 ? elapsedRef.current : -1;
    hasAnimatedRef.current = true;
    let frame = 0;
    let previous = 0;
    let running = false;
    let reduced = reducedQuery.matches;

    const paint = (still: boolean) => {
      const data = renderSlimeFrame({
        state,
        time: elapsedRef.current,
        gazeX: gazeRef.current.x,
        gazeY: gazeRef.current.y,
        glitch: still ? 0 : glitchBurst(elapsedRef.current, burstStart),
        still,
      });
      image.data.set(data);
      context.putImageData(image, 0, 0);
    };

    const tick = (timestamp: number) => {
      if (!running) return;
      if (previous === 0) previous = timestamp;
      const delta = Math.min(0.05, Math.max(0, (timestamp - previous) / 1000));
      previous = timestamp;
      elapsedRef.current += delta;
      const target = pointerGaze(pointerRef.current, elapsedRef.current);
      gazeRef.current = smoothGaze(gazeRef.current, target, delta);
      paint(false);
      frame = window.requestAnimationFrame(tick);
    };

    const stop = () => {
      running = false;
      if (frame !== 0) {
        window.cancelAnimationFrame(frame);
        frame = 0;
      }
    };

    const start = () => {
      if (running || reduced || document.hidden) return;
      running = true;
      previous = 0;
      frame = window.requestAnimationFrame(tick);
    };

    const sync = () => {
      reduced = reducedQuery.matches;
      stop();
      paint(reduced);
      start();
    };

    const handleVisibility = () => {
      if (document.hidden) {
        stop();
        return;
      }
      sync();
    };

    sync();
    reducedQuery.addEventListener("change", sync);
    document.addEventListener("visibilitychange", handleVisibility);
    return () => {
      stop();
      reducedQuery.removeEventListener("change", sync);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [state]);

  const dimension = Number.isFinite(size) && size > 0 ? size : SLIME_SIZE;

  return (
    <canvas
      ref={canvasRef}
      width={SLIME_SIZE}
      height={SLIME_SIZE}
      aria-hidden="true"
      data-state={state}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      className={cn("block select-none", className)}
      style={{ width: dimension, height: dimension, imageRendering: "pixelated" }}
    />
  );
}
