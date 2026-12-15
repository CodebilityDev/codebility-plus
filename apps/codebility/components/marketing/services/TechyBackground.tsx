"use client";

import { useCallback } from "react";

export const TechyBackground = () => {
  const attachCanvas = useCallback((canvas: HTMLCanvasElement | null) => {
    if (!canvas) return;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let time = 0;
    let animationId = 0;

    const resizeCanvas = () => {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
    };
    resizeCanvas();
    window.addEventListener("resize", resizeCanvas);

    const drawGradientWaves = (
      context: CanvasRenderingContext2D,
      width: number,
      height: number,
    ) => {
      for (let i = 0; i < 3; i++) {
        context.save();

        const gradient = context.createLinearGradient(0, 0, width, height);
        const opacity = 0.02 + i * 0.01;

        gradient.addColorStop(0, `rgba(88, 61, 255, 0)`);
        gradient.addColorStop(0.3, `rgba(88, 61, 255, ${opacity})`);
        gradient.addColorStop(0.7, `rgba(64, 73, 147, ${opacity})`);
        gradient.addColorStop(1, `rgba(64, 73, 147, 0)`);

        context.fillStyle = gradient;
        context.beginPath();

        const waveHeight = height * (0.3 + i * 0.1);
        const frequency = 0.002 + i * 0.001;
        const amplitude = 50 + i * 20;
        const phase = time * (0.5 + i * 0.3);

        context.moveTo(0, height);

        for (let x = 0; x <= width; x += 5) {
          const y =
            waveHeight +
            Math.sin(x * frequency + phase) * amplitude +
            Math.sin(x * frequency * 2 + phase * 1.5) * (amplitude * 0.3);

          if (x === 0) {
            context.moveTo(x, y);
          } else {
            context.lineTo(x, y);
          }
        }

        context.lineTo(width, height);
        context.lineTo(0, height);
        context.closePath();
        context.fill();
        context.restore();
      }

      for (let i = 0; i < 4; i++) {
        const x =
          width * 0.2 +
          width * 0.6 * (i / 3) +
          Math.sin(time * 0.8 + i * 2) * 30;
        const y = height * 0.3 + Math.sin(time * 0.6 + i * 1.5) * 50;
        const size = 2 + Math.sin(time + i) * 1;
        const opacity = 0.1 + Math.sin(time * 1.2 + i * 0.8) * 0.05;

        const gradient = context.createRadialGradient(x, y, 0, x, y, size * 6);
        gradient.addColorStop(0, `rgba(88, 61, 255, ${opacity})`);
        gradient.addColorStop(1, "rgba(88, 61, 255, 0)");

        context.fillStyle = gradient;
        context.beginPath();
        context.arc(x, y, size * 6, 0, Math.PI * 2);
        context.fill();

        context.fillStyle = `rgba(244, 244, 244, ${opacity * 2})`;
        context.beginPath();
        context.arc(x, y, size * 0.3, 0, Math.PI * 2);
        context.fill();
      }
    };

    const animate = () => {
      time += 0.005;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      drawGradientWaves(ctx, canvas.width, canvas.height);
      animationId = requestAnimationFrame(animate);
    };

    animate();

    return () => {
      window.removeEventListener("resize", resizeCanvas);
      cancelAnimationFrame(animationId);
    };
  }, []);

  return (
    <canvas
      ref={attachCanvas}
      className="pointer-events-none fixed inset-0 z-0 h-full w-full"
      style={{ background: "transparent" }}
    />
  );
};
