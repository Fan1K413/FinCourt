import { useEffect, useRef } from "react";

interface Orb {
  bx: number;
  by: number;
  r: number;
  speed: number;
  phase: number;
  color: string;
}

const ORBS: Orb[] = [
  { bx: 0.22, by: 0.26, r: 0.48, speed: 0.00028, phase: 0.0, color: "rgba(124, 58, 237, 0.38)" },
  { bx: 0.78, by: 0.22, r: 0.44, speed: 0.00022, phase: 1.9, color: "rgba(6, 182, 212, 0.30)" },
  { bx: 0.50, by: 0.68, r: 0.46, speed: 0.00025, phase: 3.4, color: "rgba(37, 99, 235, 0.32)" },
  { bx: 0.84, by: 0.72, r: 0.34, speed: 0.00031, phase: 4.8, color: "rgba(236, 72, 153, 0.22)" },
];

export function AuroraBackdrop() {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;

    const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (motionQuery.matches) return;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let width = 0;
    let height = 0;
    let rafId = 0;
    let isVisible = true;
    let reducedMotion: boolean = motionQuery.matches;

    const resize = () => {
      const rect = container.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      width = Math.max(1, Math.floor(rect.width));
      height = Math.max(1, Math.floor(rect.height));
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    const draw = (time: number) => {
      if (!isVisible || reducedMotion) {
        rafId = 0;
        return;
      }

      ctx.clearRect(0, 0, width, height);
      ctx.globalCompositeOperation = "screen";

      for (const orb of ORBS) {
        const cx = (orb.bx + Math.sin(time * orb.speed + orb.phase) * 0.08) * width;
        const cy = (orb.by + Math.cos(time * orb.speed * 0.85 + orb.phase) * 0.07) * height;
        const radius = orb.r * Math.max(width, height);

        const gradient = ctx.createRadialGradient(cx, cy, 0, cx, cy, radius);
        gradient.addColorStop(0, orb.color);
        gradient.addColorStop(0.55, orb.color.replace(/[\d.]+\)$/, "0.08)"));
        gradient.addColorStop(1, "rgba(7, 9, 20, 0)");

        ctx.fillStyle = gradient;
        ctx.fillRect(0, 0, width, height);
      }

      ctx.globalCompositeOperation = "source-over";
      rafId = requestAnimationFrame(draw);
    };

    resize();

    const observer = new IntersectionObserver(
      entries => {
        isVisible = entries[0]?.isIntersecting ?? true;
        if (isVisible && !reducedMotion && !rafId) {
          rafId = requestAnimationFrame(draw);
        } else if (!isVisible && rafId) {
          cancelAnimationFrame(rafId);
          rafId = 0;
        }
      },
      { threshold: 0.02 },
    );
    observer.observe(container);

    const onMotionChange = () => {
      reducedMotion = motionQuery.matches;
      if (reducedMotion && rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
        ctx.clearRect(0, 0, width, height);
      } else if (!reducedMotion && isVisible && !rafId) {
        rafId = requestAnimationFrame(draw);
      }
    };

    window.addEventListener("resize", resize);
    motionQuery.addEventListener("change", onMotionChange);
    rafId = requestAnimationFrame(draw);

    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      observer.disconnect();
      window.removeEventListener("resize", resize);
      motionQuery.removeEventListener("change", onMotionChange);
    };
  }, []);

  return (
    <div ref={containerRef} className="mk-aurora-layer" aria-hidden="true">
      <div className="mk-aurora-fallback" />
      <canvas ref={canvasRef} className="mk-aurora-canvas" />
      <div className="mk-aurora-scrim" />
    </div>
  );
}
