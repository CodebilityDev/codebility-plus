"use client";

import { cn } from "@codevs/ui";
import * as React from "react";

import { applyFocusOutline } from "./slime/focus";
import {
  clamp,
  createPeekSpring,
  glitchBurst,
  pointerGaze,
  SLIME_FRAME_INTERVAL_MS,
  smoothGaze,
  stepPeekSpring,
} from "./slime/motion";
import { DEFAULT_SLIME_SIZE, resolveExpression, SLIME_SIZE } from "./slime/palette";
import type { SlimeExpression, SlimeState } from "./slime/palette";
import { renderSlimeFrame } from "./slime/render";

export type AssistantSlimeState = SlimeState;

export type AssistantSlimeExpression = SlimeExpression;

export interface AssistantSlimeProps {
  state?: AssistantSlimeState;
  expression?: AssistantSlimeExpression;
  disconnected?: boolean;
  focused?: boolean;
  peeked?: boolean;
  size?: number;
  className?: string;
}

export function AssistantSlime({
  state = "idle",
  expression,
  disconnected = false,
  focused = false,
  peeked = false,
  size = DEFAULT_SLIME_SIZE,
  className,
}: AssistantSlimeProps) {
  const canvasRef = React.useRef<HTMLCanvasElement>(null);
  const pointerRef = React.useRef<{ x: number; y: number } | null>(null);
  const gazeRef = React.useRef({ x: 0, y: 0 });
  const elapsedRef = React.useRef(0);
  const hasAnimatedRef = React.useRef(false);
  const peekRef = React.useRef(createPeekSpring(peeked ? 1 : 0));
  const dimension = Number.isFinite(size) && size > 0 ? size : DEFAULT_SLIME_SIZE;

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
    const ratio = window.devicePixelRatio > 0 ? window.devicePixelRatio : 1;
    const backing = Math.max(1, Math.round(dimension * ratio));
    canvas.width = backing;
    canvas.height = backing;
    const framebuffer = document.createElement("canvas");
    framebuffer.width = SLIME_SIZE;
    framebuffer.height = SLIME_SIZE;
    const framebufferContext = framebuffer.getContext("2d");
    if (!framebufferContext) return;
    const image = framebufferContext.createImageData(SLIME_SIZE, SLIME_SIZE);
    const reducedQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    const peekTarget = peeked ? 1 : 0;
    const burstStart = hasAnimatedRef.current && elapsedRef.current > 0 ? elapsedRef.current : -1;
    hasAnimatedRef.current = true;
    let frame = 0;
    let previous = 0;
    let sincePaint = SLIME_FRAME_INTERVAL_MS;
    let running = false;
    let reduced = reducedQuery.matches;

    const paint = (still: boolean) => {
      const data = renderSlimeFrame({
        state,
        expression,
        disconnected,
        time: elapsedRef.current,
        gazeX: gazeRef.current.x,
        gazeY: gazeRef.current.y,
        glitch: still ? 0 : glitchBurst(elapsedRef.current, burstStart),
        still,
        peek: peekRef.current.value,
      });
      if (focused) applyFocusOutline(data, SLIME_SIZE);
      image.data.set(data);
      framebufferContext.putImageData(image, 0, 0);
      context.clearRect(0, 0, backing, backing);
      context.imageSmoothingEnabled = false;
      context.drawImage(
        framebuffer,
        0,
        0,
        SLIME_SIZE,
        SLIME_SIZE,
        0,
        0,
        backing,
        backing,
      );
    };

    const tick = (timestamp: number) => {
      if (!running) return;
      if (previous === 0) previous = timestamp;
      const delta = Math.min(0.05, Math.max(0, (timestamp - previous) / 1000));
      previous = timestamp;
      elapsedRef.current += delta;
      peekRef.current = stepPeekSpring(peekRef.current, peekTarget, delta);
      const target = pointerGaze(pointerRef.current, elapsedRef.current);
      gazeRef.current = smoothGaze(gazeRef.current, target, delta);
      sincePaint += delta * 1000;
      if (sincePaint >= SLIME_FRAME_INTERVAL_MS - 0.5) {
        sincePaint = 0;
        paint(false);
      }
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
      sincePaint = SLIME_FRAME_INTERVAL_MS;
      frame = window.requestAnimationFrame(tick);
    };

    const sync = () => {
      reduced = reducedQuery.matches;
      if (reduced) peekRef.current = createPeekSpring(peekTarget);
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
  }, [state, expression, disconnected, focused, peeked, dimension]);

  const resolved = resolveExpression(state, expression, disconnected);

  return (
    <canvas
      ref={canvasRef}
      width={SLIME_SIZE}
      height={SLIME_SIZE}
      aria-hidden="true"
      data-state={state}
      data-expression={resolved}
      data-disconnected={disconnected ? "true" : undefined}
      data-peeked={peeked ? "true" : undefined}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      className={cn("block select-none", className)}
      style={{ width: dimension, height: dimension, imageRendering: "pixelated" }}
    />
  );
}
