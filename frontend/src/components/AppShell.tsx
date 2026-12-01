import type { ReactNode } from "react";
import { ArrowLeftIcon, MoonIcon, SunIcon } from "./Icons";

export interface NavTab {
  id: string;
  edition: string;
  label: string;
  title: string;
  subtitle: string;
  icon: ReactNode;
  count?: number;
}

export function AppShell({
  tabs,
  activeTab,
  onNavigate,
  returnTab,
  onReturn,
  mode,
  theme,
  onToggleTheme,
  docCount,
  children,
}: {
  tabs: readonly NavTab[];
  activeTab: string;
  onNavigate: (id: string) => void;
  returnTab: string | null;
  onReturn: () => void;
  mode: string;
  theme: "light" | "dark";
  onToggleTheme: () => void;
  docCount: number;
  children: ReactNode;
}) {
  const modeLabel = mode === "live" ? "实时模式" : mode === "fixture" ? "离线模式" : "";
  const todayLabel = new Date().toLocaleDateString("zh-CN", {
    year: "numeric",
    month: "long",
    day: "numeric",
    weekday: "long",
  });
  const returnMeta = returnTab ? tabs.find(item => item.id === returnTab) : null;

  return (
    <div className="broadsheet-page">
      <div className="folio-bar">
        <div className="folio-meta">
          <span>A 股投研取证工作台</span>
          <span className="folio-sep" aria-hidden="true">|</span>
          <span>{todayLabel}</span>
          <span className="folio-sep" aria-hidden="true">|</span>
          <span>已归档公告 {docCount} 份</span>
        </div>
        <div className="folio-mobile-controls">
          {mode && (
            <span className="mode" data-mode={mode} title={modeLabel}>
              {mode}
            </span>
          )}
          <button
            type="button"
            className="theme-toggle"
            aria-label={theme === "light" ? "切换夜读墨版" : "切换晨报白版"}
            onClick={onToggleTheme}
          >
            {theme === "light" ? <MoonIcon size={13} /> : <SunIcon size={13} />}
            <span>{theme === "light" ? "夜读" : "晨报"}</span>
          </button>
        </div>
      </div>

      <header className="masthead">
        <div className="ear-box">
          <span className="ear-label">卷首问询 · INQUIRY</span>
          <p>我当初看好这家公司的理由，现在还成立吗？</p>
        </div>

        <button
          type="button"
          className="brand"
          onClick={() => onNavigate("reviews")}
        >
          <span className="brand-headline">
            <span className="brand-mark" aria-hidden="true">明</span>
            <span className="brand-name">明证报</span>
          </span>
          <span className="brand-sub">THE FINCOURT GAZETTE</span>
        </button>

        <div className="ear-box ear-box-right">
          <span className="ear-label">刊行状态 · EDITION</span>
          {mode && (
            <span className="mode" data-mode={mode} title={modeLabel}>
              {mode} · {modeLabel}
            </span>
          )}
          <button
            type="button"
            className="theme-toggle"
            onClick={onToggleTheme}
          >
            <span>{theme === "light" ? "夜读墨版" : "晨报白版"}</span>
            {theme === "light" ? <MoonIcon size={13} /> : <SunIcon size={13} />}
          </button>
        </div>
      </header>

      <div className="edition-nav">
        <div className="edition-nav-inner">
          <nav className="navigation" aria-label="工作台">
            {tabs.map(item => (
              <button
                key={item.id}
                type="button"
                aria-label={item.title}
                aria-controls={item.id}
                aria-current={activeTab === item.id ? "page" : undefined}
                onClick={() => onNavigate(item.id)}
              >
                <span className="nav-edition">{item.edition}</span>
                <span>{item.label}</span>
                {item.count !== undefined && item.count > 0 && (
                  <span className="nav-count">{item.count}</span>
                )}
              </button>
            ))}
          </nav>
        </div>
      </div>

      <main className="broadsheet-main">
        {returnMeta && (
          <div className="return-banner">
            <button type="button" className="secondary btn-sm" onClick={onReturn}>
              <ArrowLeftIcon size={13} />
              <span>
                返回第 {returnMeta.edition} 版 · {returnMeta.title}
              </span>
            </button>
          </div>
        )}
        {children}
      </main>

      <footer className="broadsheet-footer">
        <span>明证报 · THE FINCOURT GAZETTE</span>
        <span>横屏双版对开 · 竖屏单版阅读 · 所有结论严格锚定公告原文与计算快照</span>
      </footer>
    </div>
  );
}
