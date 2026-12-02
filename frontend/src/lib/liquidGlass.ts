import { useEffect } from "react";

function clamp(v: number, min: number, max: number) {
  return Math.max(min, Math.min(max, v));
}

function smoothStep(edge0: number, edge1: number, x: number) {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

/**
 * Generates a Canvas2D Signed-Distance-Field (SDF) normal displacement map
 * inspired by shuding/liquid-glass. Neutral gray (128,128) keeps central text crisp,
 * while the glass bezel bends light smoothly along surface normals.
 */
export function createRoundedLensMap(width: number, height: number, radius: number, bezel = 18): string {
  if (typeof document === "undefined") return "";
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return "";

  const img = ctx.createImageData(width, height);
  const data = img.data;
  const halfW = width / 2;
  const halfH = height / 2;
  const r = Math.min(radius, halfW, halfH);

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const px = x + 0.5 - halfW;
      const py = y + 0.5 - halfH;
      const qx = Math.abs(px) - (halfW - r);
      const qy = Math.abs(py) - (halfH - r);

      const outX = Math.max(qx, 0);
      const outY = Math.max(qy, 0);
      const outside = Math.hypot(outX, outY);
      const inside = Math.min(Math.max(qx, qy), 0);
      const sdf = outside + inside - r; // negative inside shape

      let nx = 0;
      let ny = 0;
      if (sdf <= 0 && sdf >= -bezel) {
        const edgeStrength = smoothStep(-bezel, 0, sdf);
        // Approximate gradient toward nearest boundary
        if (qx > 0 && qy > 0) {
          const len = Math.max(1e-4, Math.hypot(qx, qy));
          nx = (Math.sign(px) * qx) / len;
          ny = (Math.sign(py) * qy) / len;
        } else if (qx > qy) {
          nx = Math.sign(px);
        } else {
          ny = Math.sign(py);
        }
        nx *= edgeStrength;
        ny *= edgeStrength;
      }

      const idx = (y * width + x) * 4;
      data[idx] = Math.round(128 + nx * 115);
      data[idx + 1] = Math.round(128 + ny * 115);
      data[idx + 2] = 128;
      data[idx + 3] = 255;
    }
  }

  ctx.putImageData(img, 0, 0);
  return canvas.toDataURL("image/png");
}

/**
 * Generates a quarter-circle optical lens displacement map anchored at (0, 0).
 */
export function createQuarterLensMap(size: number, bezel = 26): string {
  if (typeof document === "undefined") return "";
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return "";

  const img = ctx.createImageData(size, size);
  const data = img.data;
  const outer = size - 2;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dist = Math.hypot(x + 0.5, y + 0.5);
      let nx = 0;
      let ny = 0;

      if (dist <= outer && dist >= outer - bezel) {
        const t = smoothStep(outer - bezel, outer, dist);
        const inv = 1 / Math.max(1, dist);
        nx = x * inv * t;
        ny = y * inv * t;
      }

      const idx = (y * size + x) * 4;
      data[idx] = Math.round(128 + nx * 118);
      data[idx + 1] = Math.round(128 + ny * 118);
      data[idx + 2] = 128;
      data[idx + 3] = 255;
    }
  }

  ctx.putImageData(img, 0, 0);
  return canvas.toDataURL("image/png");
}

/**
 * Tracks cursor proximity across `.optic-glass` panels (inspired by aetherspace-spatialui-showcase)
 * to cast directional specular rim light only near the pointer.
 */
export function useProximityGlow(enabled = true) {
  useEffect(() => {
    if (!enabled || typeof window === "undefined") return;
    const finePointer = window.matchMedia("(pointer: fine)");
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (!finePointer.matches || reducedMotion.matches) return;

    let rafId = 0;
    let lastX = -9999;
    let lastY = -9999;

    const update = () => {
      rafId = 0;
      const targets = document.querySelectorAll<HTMLElement>(".optic-glass");
      for (const el of targets) {
        const rect = el.getBoundingClientRect();
        if (rect.width === 0 || rect.height === 0) continue;
        const near =
          lastX >= rect.left - 220 &&
          lastX <= rect.right + 220 &&
          lastY >= rect.top - 220 &&
          lastY <= rect.bottom + 220;
        if (near) {
          el.style.setProperty("--px", `${Math.round(lastX - rect.left)}px`);
          el.style.setProperty("--py", `${Math.round(lastY - rect.top)}px`);
          el.style.setProperty("--p-active", "1");
        } else if (el.style.getPropertyValue("--p-active") === "1") {
          el.style.setProperty("--p-active", "0");
        }
      }
    };

    const onMove = (e: PointerEvent) => {
      lastX = e.clientX;
      lastY = e.clientY;
      if (!rafId) rafId = window.requestAnimationFrame(update);
    };

    window.addEventListener("pointermove", onMove, { passive: true });
    return () => {
      window.removeEventListener("pointermove", onMove);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [enabled]);
}
