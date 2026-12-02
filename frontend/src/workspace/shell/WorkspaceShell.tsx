import { useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { ModeBadge } from "../../components/ui/Badge";
import {
  ActivityIcon,
  ArrowLeftIcon,
  BookOpenIcon,
  BrandMark,
  CloseIcon,
  GitBranchIcon,
  InfoIcon,
  LayersIcon,
  LayoutGridIcon,
  MenuIcon,
  PanelLeftIcon,
  SparklesIcon,
} from "../../components/ui/Icons";
import type { WorkspaceTab } from "../../lib/router";

export interface NavItem {
  id: WorkspaceTab;
  panelId: string;
  label: string;
  title: string;
  icon: ReactNode;
}

export const WORKSPACE_NAV: NavItem[] = [
  {
    id: "overview",
    panelId: "overview",
    label: "总览",
    title: "研究总览",
    icon: <LayoutGridIcon size={17} />,
  },
  {
    id: "reviews",
    panelId: "reviews",
    label: "观点审查",
    title: "观点审查",
    icon: <SparklesIcon size={17} />,
  },
  {
    id: "library",
    panelId: "library",
    label: "资料库",
    title: "资料库",
    icon: <BookOpenIcon size={17} />,
  },
  {
    id: "impact",
    panelId: "impact",
    label: "变化影响",
    title: "变化影响",
    icon: <ActivityIcon size={17} />,
  },
  {
    id: "dossiers",
    panelId: "lithium",
    label: "产业链案卷",
    title: "产业链案卷",
    icon: <LayersIcon size={17} />,
  },
  {
    id: "knowledge",
    panelId: "knowledge",
    label: "知识版本",
    title: "知识版本",
    icon: <GitBranchIcon size={17} />,
  },
];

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
  const [collapsed, setCollapsed] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [aboutOpen, setAboutOpen] = useState(false);

  const currentNav = WORKSPACE_NAV.find(item => item.id === activeTab) ?? WORKSPACE_NAV[0];

  function handleSelect(tab: WorkspaceTab) {
    setDrawerOpen(false);
    onSelectTab(tab);
  }

  return (
    <div
      className="ws-shell"
      data-collapsed={collapsed}
      data-drawer-open={drawerOpen}
    >
      <div
        className="ws-drawer-backdrop"
        aria-hidden="true"
        onClick={() => setDrawerOpen(false)}
      />

      <aside className="ws-sidebar" aria-label="工作台侧边栏">
        <div className="ws-sidebar-brand">
          <button
            type="button"
            className="ws-brand-link"
            onClick={() => handleSelect("overview")}
            title="回到研究总览"
          >
            <BrandMark size={28} />
            <span className="ws-brand-text">
              <span className="ws-brand-name">明证 FinCourt</span>
              <span className="ws-brand-sub">Research Workspace</span>
            </span>
          </button>

          {drawerOpen && (
            <button
              type="button"
              className="fc-icon-btn"
              aria-label="关闭导航菜单"
              onClick={() => setDrawerOpen(false)}
            >
              <CloseIcon size={16} />
            </button>
          )}
        </div>

        <nav className="ws-nav" aria-label="工作台">
          <span className="ws-nav-section-label">投研模块</span>
          {WORKSPACE_NAV.map(item => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                className="ws-nav-item"
                aria-label={item.title}
                aria-controls={item.panelId}
                aria-current={active ? "page" : undefined}
                title={collapsed ? item.title : undefined}
                onClick={() => handleSelect(item.id)}
              >
                {item.icon}
                <span className="ws-nav-label">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="ws-sidebar-footer">
          <ModeBadge mode={mode} />

          <button
            type="button"
            className="ws-footer-action"
            onClick={() => setAboutOpen(true)}
            title="业务语义与系统说明"
          >
            <InfoIcon size={15} />
            <span className="ws-sidebar-footer-text">语义与模式说明</span>
          </button>

          <button
            type="button"
            className="ws-footer-action"
            onClick={() => {
              setDrawerOpen(false);
              onGoMarketing();
            }}
            title="返回产品官网"
          >
            <ArrowLeftIcon size={15} />
            <span className="ws-sidebar-footer-text">返回产品官网</span>
          </button>
        </div>
      </aside>

      <div className="ws-main-col">
        <header className="ws-topbar">
          <div className="ws-topbar-left">
            <button
              type="button"
              className="fc-icon-btn ws-mobile-menu-btn"
              aria-label="打开导航菜单"
              aria-expanded={drawerOpen}
              onClick={() => setDrawerOpen(true)}
            >
              <MenuIcon size={17} />
            </button>

            <button
              type="button"
              className="fc-icon-btn ws-collapse-btn"
              aria-label={collapsed ? "展开侧边栏" : "收起侧边栏"}
              aria-pressed={collapsed}
              onClick={() => setCollapsed(prev => !prev)}
            >
              <PanelLeftIcon size={16} />
            </button>

            <div className="ws-breadcrumb">
              <span className="ws-breadcrumb-root">工作台</span>
              <span className="ws-breadcrumb-sep" aria-hidden="true">/</span>
              <span className="ws-breadcrumb-current">{currentNav.title}</span>
            </div>

            {contextLabel && (
              <span className="ws-context-pill" title={contextLabel}>
                {contextLabel}
              </span>
            )}
          </div>

          <div className="ws-topbar-right">
            <ModeBadge mode={mode} />
            <a
              href="#/"
              className="fc-btn fc-btn-ghost fc-btn-sm"
              onClick={event => {
                event.preventDefault();
                onGoMarketing();
              }}
            >
              产品官网
            </a>
          </div>
        </header>

        <main className="ws-content">{children}</main>
      </div>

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
                  <p>核心研究规则始终在工作台中保持可见与可追溯。</p>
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
