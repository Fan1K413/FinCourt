import { useEffect, useRef, useState, type ReactNode } from "react";
import { BrandMark } from "../../components/ui/Icons";
import type { WorkspaceTab } from "../../lib/router";

export interface WheelNavItem {
  id: WorkspaceTab;
  panelId: string;
  label: string;
  shortLabel: string;
  title: string;
  description: string;
  icon: ReactNode;
}

const R_IN = 116;
const R_OUT = 388;
const LABEL_R = 274;
const START_DEG = 2.0;
const STEP_DEG = 14.5;
const SLICE_SPAN = 13.1;

function polar(r: number, deg: number): [number, number] {
  const rad = (deg * Math.PI) / 180;
  return [Number((r * Math.cos(rad)).toFixed(2)), Number((r * Math.sin(rad)).toFixed(2))];
}

function sectorPath(rIn: number, rOut: number, a1: number, a2: number): string {
  const [x1, y1] = polar(rIn, a1);
  const [x2, y2] = polar(rOut, a1);
  const [x3, y3] = polar(rOut, a2);
  const [x4, y4] = polar(rIn, a2);
  return `M ${x1} ${y1} L ${x2} ${y2} A ${rOut} ${rOut} 0 0 1 ${x3} ${y3} L ${x4} ${y4} A ${rIn} ${rIn} 0 0 0 ${x1} ${y1} Z`;
}

function arcPath(r: number, a1: number, a2: number): string {
  const [x1, y1] = polar(r, a1);
  const [x2, y2] = polar(r, a2);
  return `M ${x1} ${y1} A ${r} ${r} 0 0 1 ${x2} ${y2}`;
}

function angleToSliceIndex(clientX: number, clientY: number, count: number): number {
  const deg = (Math.atan2(Math.max(0, clientY), Math.max(0, clientX)) * 180) / Math.PI;
  const idx = Math.floor((deg - 1.5) / STEP_DEG);
  return Math.max(0, Math.min(count - 1, idx));
}

export function CornerPizzaWheel({
  items,
  activeTab,
  pinned,
  onPinnedChange,
  onOpenChange,
  onSelectTab,
}: {
  items: WheelNavItem[];
  activeTab: WorkspaceTab;
  pinned: boolean;
  onPinnedChange: (next: boolean) => void;
  onOpenChange?: (unpinnedOpen: boolean) => void;
  onSelectTab: (tab: WorkspaceTab) => void;
}) {
  const activeIdx = Math.max(
    0,
    items.findIndex(item => item.id === activeTab),
  );
  const [open, setOpen] = useState(false);
  const [peek, setPeek] = useState(false);
  const [focusIdx, setFocusIdx] = useState(activeIdx);
  const [flicking, setFlicking] = useState(false);
  const dockRef = useRef<HTMLDivElement>(null);
  const dragStart = useRef<{ x: number; y: number } | null>(null);
  const flickOpened = useRef(false);

  const isWheelOpen = open || pinned;

  useEffect(() => {
    setFocusIdx(activeIdx);
  }, [activeIdx]);

  useEffect(() => {
    onOpenChange?.(open && !pinned);
  }, [open, pinned, onOpenChange]);

  // Magnetic Proximity Peek & Ray-Menu Infinite Angular Tracking
  useEffect(() => {
    const fine = window.matchMedia("(pointer: fine)");
    if (!fine.matches) return;

    let rafId = 0;
    let px = -9999;
    let py = -9999;

    const process = () => {
      rafId = 0;
      const dist = Math.hypot(px, py);

      if (!isWheelOpen) {
        if (dist <= 200) {
          setPeek(true);
        } else if (dist > 225) {
          setPeek(false);
        }
      } else {
        setPeek(false);
        // Ray-Menu infinite radius angular lock while wheel is open (and pointer is in quadrant)
        if (px >= 0 && py >= 0 && dist > 105 && (flicking || dist <= 520)) {
          setFocusIdx(angleToSliceIndex(px, py, items.length));
        }
      }
    };

    const onMove = (e: PointerEvent) => {
      px = e.clientX;
      py = e.clientY;
      if (!rafId) rafId = window.requestAnimationFrame(process);
    };

    window.addEventListener("pointermove", onMove, { passive: true });
    return () => {
      window.removeEventListener("pointermove", onMove);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [isWheelOpen, flicking, items.length]);

  // Kando Flick-to-Select drag gesture from corner hub
  useEffect(() => {
    if (!flicking) return;

    const onMove = (e: PointerEvent) => {
      const dist = Math.hypot(e.clientX, e.clientY);
      if (dist > 95) {
        setFocusIdx(angleToSliceIndex(e.clientX, e.clientY, items.length));
      }
    };

    const onUp = (e: PointerEvent) => {
      const dist = Math.hypot(e.clientX, e.clientY);
      setFlicking(false);
      dragStart.current = null;
      if (dist > 135) {
        const picked = items[angleToSliceIndex(e.clientX, e.clientY, items.length)];
        if (picked) {
          onSelectTab(picked.id);
          if (!pinned) {
            window.setTimeout(() => setOpen(false), 140);
          }
        }
      }
    };

    window.addEventListener("pointermove", onMove, { passive: true });
    window.addEventListener("pointerup", onUp, { once: true });
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
  }, [flicking, items, pinned, onSelectTab]);

  // Keyboard Navigation
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!isWheelOpen) return;
      if (event.key === "Escape" && !pinned) {
        setOpen(false);
      } else if (event.key === "ArrowDown" || event.key === "ArrowRight") {
        event.preventDefault();
        setFocusIdx(prev => Math.min(items.length - 1, prev + 1));
      } else if (event.key === "ArrowUp" || event.key === "ArrowLeft") {
        event.preventDefault();
        setFocusIdx(prev => Math.max(0, prev - 1));
      } else if (event.key === "Enter" && dockRef.current?.contains(document.activeElement)) {
        const focused = items[focusIdx];
        if (focused) handlePick(focused.id);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  function handlePick(tab: WorkspaceTab) {
    onSelectTab(tab);
    if (!pinned) {
      window.setTimeout(() => setOpen(false), 160);
    }
  }

  function handleWheelStep(event: React.WheelEvent<HTMLDivElement>) {
    if (!isWheelOpen) return;
    event.preventDefault();
    const dir = event.deltaY > 0 ? 1 : -1;
    setFocusIdx(prev => Math.max(0, Math.min(items.length - 1, prev + dir)));
  }

  function onHubPointerDown(event: React.PointerEvent<HTMLButtonElement>) {
    if (isWheelOpen || pinned) return;
    dragStart.current = { x: event.clientX, y: event.clientY };
    flickOpened.current = false;

    const onMoveInit = (ev: PointerEvent) => {
      if (!dragStart.current) return;
      const dx = ev.clientX - dragStart.current.x;
      const dy = ev.clientY - dragStart.current.y;
      if (Math.hypot(dx, dy) > 22 && dx + dy > 16) {
        flickOpened.current = true;
        setOpen(true);
        setFlicking(true);
        window.removeEventListener("pointermove", onMoveInit);
      }
    };
    const onUpInit = () => {
      dragStart.current = null;
      window.removeEventListener("pointermove", onMoveInit);
    };
    window.addEventListener("pointermove", onMoveInit, { passive: true });
    window.addEventListener("pointerup", onUpInit, { once: true });
  }

  const currentItem = items[activeIdx] ?? items[0];
  const readoutItem = items[focusIdx] ?? currentItem;
  const focusA1 = START_DEG + focusIdx * STEP_DEG;
  const focusA2 = focusA1 + SLICE_SPAN;

  return (
    <>
      <div
        className="wheel-scrim"
        data-active={open && !pinned}
        aria-hidden="true"
        onClick={() => {
          if (!pinned) setOpen(false);
        }}
      />

      <div
        ref={dockRef}
        className="pizza-wheel-dock"
        data-open={isWheelOpen}
        data-peek={peek}
        data-flicking={flicking}
        onWheel={handleWheelStep}
      >
        <div className="pizza-plate" aria-hidden="true" />

        <nav className="pizza-slices" aria-label="工作台">
          {/* Precision Watch-Bezel Ticks + Kando Luminous Tracking Beam */}
          <svg className="pizza-bevel-svg" viewBox="0 0 404 404" aria-hidden="true">
            <defs>
              <linearGradient id="kandoBeamGrad" x1="0" y1="0" x2="388" y2="388" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="rgba(56, 189, 248, 0.34)" />
                <stop offset="55%" stopColor="rgba(99, 102, 241, 0.26)" />
                <stop offset="100%" stopColor="rgba(168, 85, 247, 0.34)" />
              </linearGradient>
              <linearGradient id="wheelRimGrad" x1="392" y1="0" x2="0" y2="392" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#38BDF8" />
                <stop offset="52%" stopColor="#6366F1" />
                <stop offset="100%" stopColor="#A855F7" />
              </linearGradient>
              <filter id="wheelArcGlow" x="-20%" y="-20%" width="140%" height="140%">
                <feGaussianBlur stdDeviation="3.2" result="blur" />
                <feMerge>
                  <feMergeNode in="blur" />
                  <feMergeNode in="SourceGraphic" />
                </feMerge>
              </filter>
            </defs>

            {/* Focused slice luminous radial beam & prism outer arc highlight */}
            <path d={sectorPath(R_IN - 6, R_OUT + 4, focusA1, focusA2)} fill="url(#kandoBeamGrad)" />
            <path
              d={arcPath(R_OUT + 2, focusA1, focusA2)}
              fill="none"
              stroke="url(#wheelRimGrad)"
              strokeWidth="3.2"
              strokeLinecap="round"
              filter="url(#wheelArcGlow)"
            />

            {/* Full chromatic outer crystal bezel */}
            <path
              d="M 392 2 A 392 392 0 0 1 2 392"
              fill="none"
              stroke="url(#wheelRimGrad)"
              strokeOpacity="0.34"
              strokeWidth="1.35"
            />
            {items.slice(0, -1).map((item, idx) => {
              const sepDeg = START_DEG + idx * STEP_DEG + (SLICE_SPAN + STEP_DEG) / 2;
              const [sx1, sy1] = polar(R_IN + 2, sepDeg);
              const [sx2, sy2] = polar(R_OUT - 2, sepDeg);
              return (
                <line
                  key={`sep-${item.id}`}
                  x1={sx1}
                  y1={sy1}
                  x2={sx2}
                  y2={sy2}
                  stroke="currentColor"
                  strokeOpacity="0.14"
                  strokeWidth="0.9"
                />
              );
            })}
            {Array.from({ length: 31 }, (_, t) => {
              const deg = 2 + t * 2.86;
              const major = t % 5 === 0;
              const [x1, y1] = polar(major ? 391 : 393, deg);
              const [x2, y2] = polar(398, deg);
              return (
                <line
                  key={t}
                  x1={x1}
                  y1={y1}
                  x2={x2}
                  y2={y2}
                  stroke="currentColor"
                  strokeOpacity={major ? 0.42 : 0.16}
                  strokeWidth={major ? 1.3 : 0.85}
                />
              );
            })}
          </svg>

          {items.map((item, idx) => {
            const a1 = START_DEG + idx * STEP_DEG;
            const a2 = a1 + SLICE_SPAN;
            const mid = (a1 + a2) / 2;
            const [lx, ly] = polar(LABEL_R, mid);
            const [popX, popY] = polar(14, mid);
            const [actX, actY] = polar(9, mid);
            const isActive = item.id === activeTab;
            const isFocused = idx === focusIdx;

            return (
              <button
                key={item.id}
                type="button"
                className="pizza-slice"
                aria-label={item.title}
                aria-controls={item.panelId}
                aria-current={isActive ? "page" : undefined}
                data-focused={isFocused}
                data-module={item.id}
                style={
                  {
                    clipPath: `path("${sectorPath(R_IN, R_OUT, a1, a2)}")`,
                    "--pop-x": `${popX}px`,
                    "--pop-y": `${popY}px`,
                    "--active-x": `${actX}px`,
                    "--active-y": `${actY}px`,
                  } as React.CSSProperties
                }
                onMouseEnter={() => setFocusIdx(idx)}
                onFocus={() => setFocusIdx(idx)}
                onClick={() => handlePick(item.id)}
              >
                <span className="slice-label-wrap" style={{ left: `${lx}px`, top: `${ly}px` }}>
                  <span className="slice-icon-pill" aria-hidden="true">
                    {item.icon}
                  </span>
                  <span className="slice-text">{item.shortLabel}</span>
                </span>
              </button>
            );
          })}
        </nav>

        {/* Resting / Magnetic Peek Top-Left 1/4 Optical Dial */}
        <button
          type="button"
          className="corner-hub"
          aria-expanded={isWheelOpen}
          aria-label={isWheelOpen ? "收起左上角 1/4 轮盘导航" : "展开或拉出左上角 1/4 轮盘导航（6个工作台模块）"}
          onPointerDown={onHubPointerDown}
          onClick={() => {
            if (flickOpened.current) {
              flickOpened.current = false;
              return;
            }
            if (pinned) {
              onPinnedChange(false);
              setOpen(false);
            } else {
              setOpen(prev => !prev);
            }
          }}
        >
          <svg className="hub-dial-svg" viewBox="0 0 154 154" aria-hidden="true">
            <defs>
              <linearGradient id="dialActiveGrad" x1="0" y1="0" x2="154" y2="154" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#38BDF8" />
                <stop offset="100%" stopColor="#6366F1" />
              </linearGradient>
              <linearGradient id="dialRimGrad" x1="152" y1="0" x2="0" y2="152" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#38BDF8" />
                <stop offset="52%" stopColor="#6366F1" />
                <stop offset="100%" stopColor="#A855F7" />
              </linearGradient>
              <filter id="dialGlow" x="-20%" y="-20%" width="140%" height="140%">
                <feDropShadow dx="0" dy="0" stdDeviation="2.4" floodColor="#38BDF8" floodOpacity="0.55" />
              </filter>
            </defs>

            <path
              d={arcPath(89, 2, 88)}
              fill="none"
              stroke="currentColor"
              strokeOpacity="0.18"
              strokeWidth="0.9"
            />
            <path
              d={arcPath(151, 1.5, 88.5)}
              fill="none"
              stroke="url(#dialRimGrad)"
              strokeOpacity="0.72"
              strokeWidth="2"
              strokeLinecap="round"
            />

            {items.map((item, idx) => {
              const a1 = 4 + idx * 14.0;
              const a2 = a1 + 11.4;
              const isAct = idx === activeIdx;
              return (
                <path
                  key={item.id}
                  d={sectorPath(98, 134, a1, a2)}
                  className={isAct ? "hub-mini-slice active" : "hub-mini-slice"}
                  fill={isAct ? "url(#dialActiveGrad)" : undefined}
                  filter={isAct ? "url(#dialGlow)" : undefined}
                />
              );
            })}

            {Array.from({ length: 19 }, (_, t) => {
              const deg = 4 + t * 4.55;
              const [x1, y1] = polar(137, deg);
              const [x2, y2] = polar(t % 3 === 0 ? 145 : 142, deg);
              return <line key={t} x1={x1} y1={y1} x2={x2} y2={y2} className="hub-dial-tick" />;
            })}
          </svg>

          <span className="corner-hub-core">
            <span className="corner-hub-logo">
              <BrandMark size={22} />
              <span className="corner-hub-title">FinCourt</span>
            </span>
            <span className="corner-hub-sub">{currentItem.shortLabel}</span>
            <span className="corner-hub-cue">
              <span>{isWheelOpen ? "收起 ↖" : peek ? "甩出切换 ↘" : "轮盘 ↘"}</span>
            </span>
          </span>
        </button>

        <button
          type="button"
          className="wheel-pin-btn"
          aria-pressed={pinned}
          aria-label={pinned ? "取消钉住轮盘" : "钉住轮盘保持展开"}
          title={pinned ? "取消钉住轮盘" : "钉住轮盘保持展开"}
          onClick={() => {
            const next = !pinned;
            onPinnedChange(next);
            setOpen(next);
          }}
        >
          <svg
            width="13"
            height="13"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M12 17v5" />
            <path d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z" />
          </svg>
        </button>
      </div>

      <div className="wheel-readout optic-glass" data-visible={isWheelOpen} aria-live="polite">
        <span className="ws-island-dot" aria-hidden="true" />
        <span>
          {flicking ? `松手切换至「${readoutItem.title}」` : readoutItem.description}
        </span>
      </div>
    </>
  );
}
