import { useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { ModeBadge } from "../../components/ui/Badge";
import {
  ActivityIcon,
  ArrowLeftIcon,
  BookOpenIcon,
  CloseIcon,
  GitBranchIcon,
  InfoIcon,
  LayersIcon,
  LayoutGridIcon,
  SparklesIcon,
} from "../../components/ui/Icons";
import { LiquidGlassFilters } from "../../components/ui/LiquidGlassFilters";
import { useProximityGlow } from "../../lib/liquidGlass";
import type { WorkspaceTab } from "../../lib/router";
import { CornerPizzaWheel, type WheelNavItem } from "./CornerPizzaWheel";

export const WORKSPACE_NAV: WheelNavItem[] = [
  {
    id: "overview",
    panelId: "overview",
    label: "研究总览",
    shortLabel: "总览",
    title: "研究总览",
    description: "研究总览 · 非对称液态 Bento 舞台",
    icon: <LayoutGridIcon size={15} />,
  },
  {
    id: "reviews",
    panelId: "reviews",
    label: "观点审查",
    shortLabel: "观点审查",
    title: "观点审查",
    description: "观点审查 · 判断依据、公式链与历史快照",
    icon: <SparklesIcon size={15} />,
  },
  {
    id: "library",
    panelId: "library",
    label: "资料库",
    shortLabel: "资料库",
    title: "资料库",
    description: "资料库 · 悬浮纸张阅读与原文高亮定位",
    icon: <BookOpenIcon size={15} />,
  },
  {
    id: "impact",
    panelId: "impact",
    label: "变化影响",
    shortLabel: "变化影响",
    title: "变化影响",
    description: "变化影响 · 字段更正对比与固定观点保护",
    icon: <ActivityIcon size={15} />,
  },
  {
    id: "dossiers",
    panelId: "lithium",
    label: "产业链案卷",
    shortLabel: "产业链",
    title: "产业链案卷",
    description: "产业链案卷 · 阶段时间线与对价交割核验",
    icon: <LayersIcon size={15} />,
  },
  {
    id: "knowledge",
    panelId: "knowledge",
    label: "知识版本",
    shortLabel: "知识版本",
    title: "知识版本",
    description: "知识版本 · 候选补丁差异审批与安全回滚",
    icon: <GitBranchIcon size={15} />,
  },
];

type GlassTheme = "light" | "dark";

export function WorkspaceShell({
  activeTab,
  mode,
  contextLabel,
  onSelectTab,
  onGoMarketing,
  children,
}: {
  activeTab: WorkspaceTab;
  mode: string;
  contextLabel?: string;
  onSelectTab: (tab: WorkspaceTab) => void;
  onGoMarketing: () => void;
  children: ReactNode;
}) {
  const [glassTheme, setGlassTheme] = useState<GlassTheme>(() => {
    try {
      return window.localStorage.getItem("fincourt-glass-theme-v2") === "light" ? "light" : "dark";
    } catch {
      return "dark";
    }
  });
  const [wheelPinned, setWheelPinned] = useState(false);
  const [wheelOpen, setWheelOpen] = useState(false);
  const [aboutOpen, setAboutOpen] = useState(false);

  useProximityGlow(true);

  const currentNav = WORKSPACE_NAV.find(item => item.id === activeTab) ?? WORKSPACE_NAV[0];

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", glassTheme);
    document.documentElement.setAttribute("data-module", activeTab);
    try {
      window.localStorage.setItem("fincourt-glass-theme-v2", glassTheme);
    } catch {
      // Ignore storage failures
    }
    return () => {
      document.documentElement.removeAttribute("data-theme");
      document.documentElement.removeAttribute("data-module");
    };
  }, [glassTheme, activeTab]);

  return (
    <div
      className="ws-shell"
      data-theme={glassTheme}
      data-module={activeTab}
      data-wheel-pinned={wheelPinned}
      data-wheel-open={wheelOpen}
    >
      <LiquidGlassFilters />

      {/* Liquid Glass Multi-Orb + Living Caustic & Optical Coordinate Stage */}
      <div className="liquid-stage" aria-hidden="true">
        <div className="liquid-orb orb-a" />
        <div className="liquid-orb orb-b" />
        <div className="liquid-orb orb-c" />
        <div className="liquid-orb orb-d" />
        <div className="liquid-ribbon ribbon-1" />
        <div className="liquid-ribbon ribbon-2" />
        <div className="liquid-grid" />
        <div className="liquid-sheen" />
        <div className="liquid-grain" />
      </div>

      {/* Top-Left 1/4 Corner Pizza Wheel */}
      <CornerPizzaWheel
        items={WORKSPACE_NAV}
        activeTab={activeTab}
        pinned={wheelPinned}
        onPinnedChange={setWheelPinned}
        onOpenChange={setWheelOpen}
        onSelectTab={onSelectTab}
      />

      {/* Top-Right Dynamic Island Glass Capsule */}
      <aside className="ws-island optic-glass" aria-label="系统控制胶囊">
        <div className="ws-island-status">
          <span className="ws-island-dot" aria-hidden="true" />
          <span className="ws-island-module">{currentNav.title}</span>
          {contextLabel && (
            <span className="ws-context-pill" title={contextLabel}>
              {contextLabel}
            </span>
          )}
        </div>

        <span className="ws-island-sep" aria-hidden="true" />
        <ModeBadge mode={mode} />
        <span className="ws-island-sep" aria-hidden="true" />

        <div className="ws-island-actions">
          <button
            type="button"
            className="ws-island-btn"
            aria-label={glassTheme === "dark" ? "切换琉璃晨光玻璃" : "切换深空极光玻璃"}
            onClick={() => setGlassTheme(prev => (prev === "dark" ? "light" : "dark"))}
          >
            {glassTheme === "dark" ? "琉璃晨光" : "深空极光"}
          </button>

          <button
            type="button"
            className="ws-island-icon-btn"
            aria-label="业务语义与运行说明"
            title="业务语义与运行说明"
            onClick={() => setAboutOpen(true)}
          >
            <InfoIcon size={14} />
          </button>

          <a
            href="#/"
            className="ws-island-btn"
            onClick={event => {
              event.preventDefault();
              onGoMarketing();
            }}
          >
            <ArrowLeftIcon size={13} />
            <span>官网</span>
          </a>
        </div>
      </aside>

      <main className="ws-content">{children}</main>

      {aboutOpen &&
        createPortal(
          <div
            className="fc-dialog-backdrop"
            role="presentation"
            onClick={event => {
              if (event.target === event.currentTarget) setAboutOpen(false);
            }}
          >
            <div className="fc-dialog" role="dialog" aria-modal="true" aria-labelledby="ws-about-title">
              <div className="fc-dialog-header">
                <div className="fc-dialog-icon primary" aria-hidden="true">
                  <InfoIcon size={18} />
                </div>
                <div className="fc-dialog-title-wrap">
                  <h2 id="ws-about-title">FinCourt 业务语义与运行说明</h2>
                  <p>核心研究规则始终在液态工作台中保持清晰可追溯。</p>
                </div>
                <button
                  type="button"
                  className="fc-icon-btn"
                  aria-label="关闭说明"
                  onClick={() => setAboutOpen(false)}
                >
                  <CloseIcon size={16} />
                </button>
              </div>
              <div className="fc-dialog-body">
                <p><strong>真实公告 vs 模拟资料</strong>：原始公开披露与模拟测试/凭证资料始终分开标示。</p>
                <p><strong>审查截止时点</strong>：历史重跑仅读取截止时点前可见资料，固定时点观点不会被后续公告覆盖。</p>
                <p><strong>判断状态 vs 运行状态</strong>：「有证据支持 / 被证据反驳 / 存在争议 / 证据不足」仅代表证据逻辑结论，独立于运行中/失败等任务状态。</p>
                <p><strong>执行模式</strong>：fixture 模式使用预设抽取演示；live 模式调用 Nexent 与受控 MCP 工具真实取证。</p>
              </div>
              <div className="fc-dialog-actions">
                <button
                  type="button"
                  className="fc-btn fc-btn-primary"
                  onClick={() => setAboutOpen(false)}
                >
                  我知道了
                </button>
              </div>
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}
