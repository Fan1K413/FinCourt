import { useEffect, useState } from "react";
import { DecisionBadge, SourceBadge, StatusBadge } from "../components/ui/Badge";
import {
  ArrowRightIcon,
  ArrowUpRightIcon,
  BrandMark,
  CloseIcon,
  MenuIcon,
  ShieldCheckIcon,
  SparklesIcon,
} from "../components/ui/Icons";
import { useProximityGlow } from "../lib/liquidGlass";
import type { WorkspaceTab } from "../lib/router";
import { AuroraBackdrop } from "./components/AuroraBackdrop";
import { EvidenceUniverse } from "./components/EvidenceUniverse";

const STORY_STEPS = [
  {
    id: "initial",
    step: "01 初始观点成立",
    cutoff: "2025-02-28",
    decision: "SUPPORTED" as const,
    docTitle: "2024 年度业绩快报公告（第 1 页）",
    excerpt: "报告期内，公司实现营业总收入 11,893.72 万元，较上年同期……",
    summary: "按 2 月 28 日截止时点，系统换算 11,893.72 万元 = 1.189372 亿元，高于 1 亿元门槛，观点判定为「有证据支持」。",
  },
  {
    id: "correction",
    step: "02 更正公告进入",
    cutoff: "2025-04-12",
    decision: "DISPUTED" as const,
    docTitle: "关于 2024 年度业绩快报更正的公告（第 2 页）",
    excerpt: "更正后，2024 年度营业总收入由 11,893.72 万元调整为 8,998.38 万元。",
    summary: "更正公告入库后，变化影响引擎识别营业总收入字段发生修正，自动定位到依赖该指标的滚动跟踪观点。",
  },
  {
    id: "rereview",
    step: "03 重审与历史并存",
    cutoff: "2025-04-13",
    decision: "REFUTED" as const,
    docTitle: "重审结论对比与历史快照",
    excerpt: "更正后营收折合 0.899838 亿元 < 1 亿元，当前滚动观点变更为「被证据反驳」。",
    summary: "新审查不覆盖 2 月 28 日的旧快照；若观点设定为固定截止日，则仍完整保留原截止日的审查结果。",
  },
];

const PREVIEW_MODULES: {
  tab: WorkspaceTab;
  name: string;
  headline: string;
  desc: string;
  highlights: string[];
  badge: string;
}[] = [
  {
    tab: "reviews",
    name: "观点审查",
    headline: "结论、公式计算、原文引用与历史快照同屏对照",
    desc: "清晰区分「支持 / 反驳 / 争议 / 证据不足」，每个数字均可展开单位换算步骤与公告原文页码。",
    highlights: ["固定与滚动时点严格分离", "只读回看历史快照不重跑模型", "缺失前提清单不伪装成错误"],
    badge: "Keynote Spectrum",
  },
  {
    tab: "library",
    name: "资料库",
    headline: "精准到页码与字符范围的原文证据阅读器",
    desc: "支持真实公告与模拟资料分源管理、多版本解析切换与 SHA-256 文件完整性检验。",
    highlights: ["点击引用直达目标页与高亮范围", "定位越界时明确告警而不静默跳页", "披露日期与采集时间分开展示"],
    badge: "Ocean Reader",
  },
  {
    tab: "impact",
    name: "变化影响",
    headline: "字段级更正对比与受影响观点局部重审",
    desc: "自动对比原披露与更正后数值，保留固定观点截止时点，仅对受影响滚动观点发起重审。",
    highlights: ["原披露 → 更正后双列数值与幅度条", "触发原因可追溯至具体依赖字段", "固定时点观点受保护提示"],
    badge: "Sunset Impact",
  },
  {
    tab: "dossiers",
    name: "产业链案卷",
    headline: "围绕合作签署、终止、转让与到账的案卷追踪",
    desc: "结合真实公告与模拟组合持仓权重，独立拆解约定对价、交割待核实与到账待核实状态。",
    highlights: ["阶段式时间线驱动案卷重审", "同一资料快照在不同知识版本下复跑对比", "导出 Markdown 复核意见"],
    badge: "Industry Dossier",
  },
  {
    tab: "knowledge",
    name: "知识版本",
    headline: "候选知识补丁的回归验证、审批发布与回滚",
    desc: "候选结构变化必须经过回归检查并由维护者口令确认后生效，杜绝无监督改写研究规则。",
    highlights: ["原版本 → 候选版本结构对照", "维护者口令独立鉴权确认弹窗", "支持安全回滚至任意已发布版本"],
    badge: "Knowledge Governance",
  },
];

export function MarketingPage({
  onEnterWorkspace,
}: {
  onEnterWorkspace: (tab?: WorkspaceTab) => void;
}) {
  useProximityGlow(true);
  const [scrolled, setScrolled] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [storyIdx, setStoryIdx] = useState(0);
  const [readerTab, setReaderTab] = useState<"initial" | "correction">("correction");
  const [previewTab, setPreviewTab] = useState<WorkspaceTab>("reviews");

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  function scrollToSection(id: string) {
    setMobileMenuOpen(false);
    const el = document.getElementById(id);
    if (!el) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "start" });
  }

  const activeStory = STORY_STEPS[storyIdx];
  const activePreview = PREVIEW_MODULES.find(m => m.tab === previewTab) ?? PREVIEW_MODULES[0];

  return (
    <div className="mk-page">
      <header className="mk-nav" data-scrolled={scrolled}>
        <div className="mk-container mk-nav-inner">
          <button
            type="button"
            className="mk-brand"
            onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
          >
            <BrandMark size={28} />
            <span>明证 FinCourt</span>
          </button>

          <nav className="mk-nav-links" aria-label="官网导航">
            <button type="button" className="mk-nav-link" onClick={() => scrollToSection("mk-story")}>
              核心产品
            </button>
            <button type="button" className="mk-nav-link" onClick={() => scrollToSection("mk-evidence")}>
              证据定位
            </button>
            <button type="button" className="mk-nav-link" onClick={() => scrollToSection("mk-impact")}>
              变化与演进
            </button>
            <button type="button" className="mk-nav-link" onClick={() => scrollToSection("mk-preview")}>
              工作台预览
            </button>
          </nav>

          <div className="mk-nav-cta">
            <button
              type="button"
              className="fc-btn fc-btn-primary fc-btn-sm"
              onClick={() => onEnterWorkspace("overview")}
            >
              <span>进入工作台</span>
              <ArrowRightIcon size={14} />
            </button>
            <button
              type="button"
              className="mk-mobile-toggle"
              aria-label={mobileMenuOpen ? "关闭导航菜单" : "打开导航菜单"}
              aria-expanded={mobileMenuOpen}
              onClick={() => setMobileMenuOpen(prev => !prev)}
            >
              {mobileMenuOpen ? <CloseIcon size={17} /> : <MenuIcon size={17} />}
            </button>
          </div>
        </div>
      </header>

      {mobileMenuOpen && (
        <div className="mk-mobile-menu" role="navigation" aria-label="移动端官网导航">
          <button type="button" className="mk-nav-link" onClick={() => scrollToSection("mk-story")}>
            核心产品
          </button>
          <button type="button" className="mk-nav-link" onClick={() => scrollToSection("mk-evidence")}>
            证据定位
          </button>
          <button type="button" className="mk-nav-link" onClick={() => scrollToSection("mk-impact")}>
            变化与演进
          </button>
          <button type="button" className="mk-nav-link" onClick={() => scrollToSection("mk-preview")}>
            工作台预览
          </button>
          <button
            type="button"
            className="fc-btn fc-btn-primary"
            style={{ marginTop: "0.4rem" }}
            onClick={() => {
              setMobileMenuOpen(false);
              onEnterWorkspace("overview");
            }}
          >
            进入研究工作台
          </button>
        </div>
      )}

      {/* 1. The Stage */}
      <section className="mk-hero">
        <AuroraBackdrop />
        <div className="mk-container mk-hero-inner">
          <div className="mk-hero-copy">
            <span className="mk-eyebrow">
              <SparklesIcon size={14} />
              <span>Evidence Intelligence for Investment Research</span>
            </span>
            <h1 className="mk-hero-title">
              让每一个投资判断，
              <br />
              都有据可查。
            </h1>
            <p className="mk-hero-sub">
              面向 A 股投研的证据追踪工作台。从公告原文出发，记录观点如何被证据支持或推翻，保留每个历史截止时点的完整可追溯链路。
            </p>
            <div className="mk-hero-actions">
              <button
                type="button"
                className="fc-btn fc-btn-primary"
                onClick={() => onEnterWorkspace("overview")}
              >
                <span>进入研究工作台</span>
                <ArrowRightIcon size={15} />
              </button>
              <button
                type="button"
                className="fc-btn mk-btn-stage-ghost"
                onClick={() => scrollToSection("mk-story")}
              >
                <span>了解研究流程</span>
              </button>
            </div>
          </div>

          <EvidenceUniverse />
        </div>
      </section>

      {/* 2. Thesis Continuity Story */}
      <section id="mk-story" className="mk-section mk-section-dark">
        <div className="mk-container">
          <div className="mk-section-head">
            <span className="mk-demo-pill">演示案例 · 时点追踪流程</span>
            <h2 className="mk-section-title">你当初看好的理由，现在还成立吗？</h2>
            <p className="mk-section-desc">
              投资研究不是一次性问答，而是伴随公告披露不断演进的验证过程。点击下方阶段切换时间点，查看 FinCourt 如何记录观点状态演进。
            </p>
          </div>

          <div className="mk-story-steps" role="group" aria-label="研究时间线演示步骤">
            {STORY_STEPS.map((item, idx) => (
              <button
                key={item.id}
                type="button"
                className="mk-story-step-btn"
                aria-pressed={storyIdx === idx}
                onClick={() => setStoryIdx(idx)}
              >
                <span>{item.step}</span>
                <time dateTime={item.cutoff}>{item.cutoff}</time>
              </button>
            ))}
          </div>

          <div className="mk-story-grid">
            <article className="mk-stage-card">
              <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", flexWrap: "wrap" }}>
                <SourceBadge source="REAL" />
                <span className="mk-demo-pill">演示案例</span>
              </div>
              <h3>观典防务（688287）2024 年度营业总收入是否超过 1 亿元</h3>
              <p>
                追踪策略：<strong>滚动跟踪（ROLLING）</strong>。每当新公告进入资料库并涉及同一公司、指标与报告期，系统会按新截止日重算表达式，同时永久封存历史运行快照。
              </p>
              <div style={{ display: "flex", alignItems: "center", gap: "0.75rem", flexWrap: "wrap", paddingTop: "0.5rem" }}>
                <span style={{ fontSize: "0.82rem", color: "var(--stage-muted)" }}>当前演示截止日：</span>
                <strong className="tabular-nums">{activeStory.cutoff}</strong>
              </div>
            </article>

            <article className="mk-stage-card" key={activeStory.id}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "0.75rem", flexWrap: "wrap" }}>
                <span style={{ fontSize: "0.85rem", fontWeight: 650, color: "#93C5FD" }}>
                  {activeStory.docTitle}
                </span>
                <DecisionBadge decision={activeStory.decision} />
              </div>
              <blockquote
                style={{
                  margin: 0,
                  padding: "0.9rem 1rem",
                  borderRadius: "var(--radius-sm)",
                  background: "rgba(255,255,255,0.04)",
                  borderLeft: "3px solid var(--brand-cyan)",
                  color: "#E2E8F0",
                  lineHeight: 1.7,
                }}
              >
                {activeStory.excerpt}
              </blockquote>
              <p>{activeStory.summary}</p>
            </article>
          </div>
        </div>
      </section>

      {/* 3. Evidence Instead of Guessing (Light Contrast Section) */}
      <section id="mk-evidence" className="mk-section mk-section-light">
        <div className="mk-container">
          <div className="mk-section-head">
            <span className="fc-badge fc-source" data-source="REAL">原文溯源阅读器</span>
            <h2 className="mk-section-title">证据，而不是猜测。</h2>
            <p className="mk-section-desc">
              FinCourt 不会把模型生成的解释伪装成原始证据。每一条引用都锚定到原文件、解析版本、页码与精确字符范围，点击即可跳转定位。
            </p>
          </div>

          <div className="mk-reader-showcase">
            <div className="mk-reader-showcase-bar">
              <div className="mk-reader-tabs" role="group" aria-label="切换演示公告页面">
                <button
                  type="button"
                  className="mk-reader-tab"
                  aria-pressed={readerTab === "initial"}
                  onClick={() => setReaderTab("initial")}
                >
                  2025-02-28 业绩快报 · 第 1 页
                </button>
                <button
                  type="button"
                  className="mk-reader-tab"
                  aria-pressed={readerTab === "correction"}
                  onClick={() => setReaderTab("correction")}
                >
                  2025-04-12 更正公告 · 第 2 页
                </button>
              </div>
              <span className="fc-badge">公开披露演示样例 · 解析版本 v1</span>
            </div>

            <div className="mk-reader-showcase-body">
              <div className="mk-reader-sheet">
                <p className="mk-reader-muted-line">
                  {readerTab === "initial"
                    ? "证券代码：688287　证券简称：观典防务　公告编号：2025-004"
                    : "证券代码：688287　证券简称：观典防务　关于 2024 年度业绩快报更正的公告"}
                </p>
                <div className="mk-reader-highlight">
                  {readerTab === "initial"
                    ? "一、2024 年度主要财务数据和指标：营业总收入 11,893.72 万元（未经审计），归属于母公司所有者的净利润……"
                    : "更正后主要财务数据：2024 年度营业总收入由原披露的 11,893.72 万元更正为 8,998.38 万元……"}
                </div>
                <p className="mk-reader-muted-line">
                  {readerTab === "initial"
                    ? "注：本公告所载 2024 年度主要财务数据为初步核算数据，未经会计师事务所审计，最终数据以公司 2024 年年度报告为准。"
                    : "上述数据调整系对部分业务收入确认口径复核所致。点击工作台引用卡片可直接滚动定位至本段落。"}
                </p>
              </div>

              <aside className="mk-reader-meta-col">
                <div className="mk-meta-kv">
                  <span>资料来源分类</span>
                  <div><SourceBadge source="REAL" /></div>
                </div>
                <div className="mk-meta-kv">
                  <span>公告文件与页码</span>
                  <strong>{readerTab === "initial" ? "2024年度业绩快报.pdf · 第 1 页" : "业绩快报更正公告.pdf · 第 2 页"}</strong>
                </div>
                <div className="mk-meta-kv">
                  <span>披露日期与时间精度</span>
                  <strong className="tabular-nums">{readerTab === "initial" ? "2025-02-28（DATE_ONLY）" : "2025-04-12（DATE_ONLY）"}</strong>
                </div>
                <div className="mk-meta-kv">
                  <span>提取数值与审计状态</span>
                  <strong className="tabular-nums">{readerTab === "initial" ? "11,893.72 万元 · 未经审计" : "8,998.38 万元 · 更正披露"}</strong>
                </div>
                <button
                  type="button"
                  className="fc-btn fc-btn-secondary fc-btn-sm"
                  onClick={() => onEnterWorkspace("library")}
                >
                  <span>在资料库中体验阅读器</span>
                  <ArrowUpRightIcon size={14} />
                </button>
              </aside>
            </div>
          </div>
        </div>
      </section>

      {/* 4. Sunset Impact & Knowledge Evolution */}
      <section id="mk-impact" className="mk-section mk-sunset-band">
        <div className="mk-sunset-glow" aria-hidden="true" />
        <div className="mk-container" style={{ position: "relative" }}>
          <div className="mk-section-head">
            <span className="mk-demo-pill" style={{ background: "rgba(249, 115, 22, 0.2)", borderColor: "rgba(251, 146, 60, 0.45)", color: "#FED7AA" }}>
              变化影响引擎
            </span>
            <h2 className="mk-section-title">变化会影响哪些判断？</h2>
            <p className="mk-section-desc">
              公告更正只影响明确对应的字段与滚动观点；固定时点观点严守原始截止窗口，绝不被后续信息静默覆盖。
            </p>
          </div>

          <div className="mk-timeline-4">
            <div className="mk-timeline-card">
              <time>2025-02-28</time>
              <h3>1. 原始快报入库</h3>
              <p>提取营业总收入 11,893.72 万元，支持相关滚动观点。</p>
            </div>
            <div className="mk-timeline-card">
              <time>2025-04-12</time>
              <h3>2. 更正公告触发</h3>
              <p>识别同公司、同指标、同报告期字段变更，生成变更事件。</p>
            </div>
            <div className="mk-timeline-card">
              <time>2025-04-13</time>
              <h3>3. 受影响观点局部重审</h3>
              <p>仅对滚动观点重新取证并保存新版本运行结果。</p>
            </div>
            <div className="mk-timeline-card">
              <time>时点隔离</time>
              <h3>4. 固定观点完整保留</h3>
              <p>明确列出保留原截止日期的固定时点观点数量。</p>
            </div>
          </div>

          <div className="mk-impact-compare">
            <div className="mk-num-box">
              <span style={{ fontSize: "0.8rem", color: "var(--stage-muted)" }}>原披露 · 2024 年度营业总收入</span>
              <strong>11,893.72 万元</strong>
              <span style={{ fontSize: "0.78rem", color: "#94A3B8" }}>业绩快报（未经审计）</span>
            </div>
            <div style={{ display: "grid", justifyItems: "center", gap: "0.3rem", color: "#FDBA74" }}>
              <ArrowRightIcon size={22} />
              <span style={{ fontSize: "0.75rem", fontWeight: 700 }}>更正修正</span>
            </div>
            <div className="mk-num-box after">
              <span style={{ fontSize: "0.8rem", color: "#FBCFE8" }}>更正后 · 2024 年度营业总收入</span>
              <strong style={{ color: "#FDA4AF" }}>8,998.38 万元</strong>
              <span style={{ fontSize: "0.78rem", color: "#FBCFE8" }}>触发受影响滚动观点由“支持”转为“反驳”</span>
            </div>
          </div>

          <div style={{ marginTop: "4.5rem" }}>
            <div className="mk-section-head">
              <span className="mk-demo-pill" style={{ background: "rgba(20, 184, 166, 0.2)", borderColor: "rgba(45, 212, 191, 0.45)", color: "#99F6E4" }}>
                受控知识进化
              </span>
              <h2 className="mk-section-title">知识版本持续演进，每一步都可审计。</h2>
              <p className="mk-section-desc">
                遇到协议条款或股权转让等新披露结构时，系统区分“候选建议”与“程序验证 / 维护者审批”，确保规则进化不突破历史可复现边界。
              </p>
            </div>

            <div className="mk-pipeline-4">
              <article className="mk-pipeline-step">
                <span className="mk-step-num">STEP 01</span>
                <h3>识别概念缺口</h3>
                <p style={{ color: "var(--stage-muted)", fontSize: "0.875rem" }}>
                  待处理协议自动标注本体缺口，形成结构化候选补丁提案。
                </p>
              </article>
              <article className="mk-pipeline-step">
                <span className="mk-step-num">STEP 02</span>
                <h3>程序回归验证</h3>
                <p style={{ color: "var(--stage-muted)", fontSize: "0.875rem" }}>
                  在隔离资料修订上跑通回归检查集，失败立即阻断流转。
                </p>
              </article>
              <article className="mk-pipeline-step">
                <span className="mk-step-num">STEP 03</span>
                <h3>维护者鉴权审批</h3>
                <p style={{ color: "var(--stage-muted)", fontSize: "0.875rem" }}>
                  对照原版本与候选结构差异，经维护者凭据二次确认批准。
                </p>
              </article>
              <article className="mk-pipeline-step">
                <span className="mk-step-num">STEP 04</span>
                <h3>发布与安全回滚</h3>
                <p style={{ color: "var(--stage-muted)", fontSize: "0.875rem" }}>
                  支持同一快照在不同知识版本下复跑对照，并随时回滚历史版本。
                </p>
              </article>
            </div>
          </div>
        </div>
      </section>

      {/* 5. Real Workspace Preview */}
      <section id="mk-preview" className="mk-section mk-section-light">
        <div className="mk-container">
          <div className="mk-section-head center">
            <span className="fc-badge">Workspace Preview</span>
            <h2 className="mk-section-title">高密度、低干扰的专业研究工作台。</h2>
            <p className="mk-section-desc">
              进入工作台后呈献液态玻璃界面与左上角 1/4 轮盘导航，支持晨光 / 深空玻璃切换，专注阅读公告、比对财务口径与版本演进。
            </p>
          </div>

          <div className="mk-preview-frame">
            <div className="mk-preview-chrome">
              <div className="mk-preview-dots" aria-hidden="true">
                <span /><span /><span />
              </div>
              <div className="mk-preview-tabs" role="group" aria-label="切换工作台模块预览">
                {PREVIEW_MODULES.map(mod => (
                  <button
                    key={mod.tab}
                    type="button"
                    className="mk-reader-tab"
                    aria-pressed={previewTab === mod.tab}
                    onClick={() => setPreviewTab(mod.tab)}
                  >
                    {mod.name}
                  </button>
                ))}
              </div>
            </div>

            <div className="mk-preview-body">
              <div style={{ display: "grid", gap: "1rem" }}>
                <span className="fc-badge">{activePreview.badge}</span>
                <h3 style={{ fontSize: "clamp(1.3rem, 2.2vw, 1.7rem)", fontWeight: 750, letterSpacing: "-0.02em" }}>
                  {activePreview.headline}
                </h3>
                <p style={{ color: "var(--ink-secondary)" }}>{activePreview.desc}</p>
                <ul style={{ margin: 0, paddingLeft: "1.2rem", display: "grid", gap: "0.45rem", color: "var(--ink-primary)", fontSize: "0.9rem" }}>
                  {activePreview.highlights.map(item => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
                <div style={{ paddingTop: "0.4rem" }}>
                  <button
                    type="button"
                    className="fc-btn fc-btn-primary"
                    onClick={() => onEnterWorkspace(activePreview.tab)}
                  >
                    <span>打开「{activePreview.name}」模块</span>
                    <ArrowRightIcon size={15} />
                  </button>
                </div>
              </div>

              <div
                style={{
                  padding: "1.25rem",
                  borderRadius: "var(--radius-md)",
                  background: "rgba(255, 255, 255, 0.58)",
                  border: "1px solid rgba(255, 255, 255, 0.86)",
                  boxShadow: "inset 0 1px 0 rgba(255, 255, 255, 0.9)",
                  display: "grid",
                  gap: "0.75rem",
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "0.5rem", flexWrap: "wrap" }}>
                  <strong style={{ fontSize: "0.875rem" }}>工作台语义保障</strong>
                  <StatusBadge status="PUBLISHED" label="即时可用" />
                </div>
                <div style={{ display: "flex", gap: "0.45rem", flexWrap: "wrap" }}>
                  <DecisionBadge decision="SUPPORTED" />
                  <DecisionBadge decision="REFUTED" />
                  <DecisionBadge decision="DISPUTED" />
                  <DecisionBadge decision="INSUFFICIENT" />
                </div>
                <div style={{ display: "flex", gap: "0.45rem", flexWrap: "wrap" }}>
                  <SourceBadge source="REAL" />
                  <SourceBadge source="SIMULATED" />
                  <StatusBadge status="UNVERIFIED" />
                </div>
                <p style={{ fontSize: "0.8rem", color: "var(--ink-secondary)" }}>
                  所有结论与来源标签均为工作台实际语义组件，真实后端数据与离线演示模式清晰分离。
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 6. Final CTA & Footer */}
      <section className="mk-final-cta">
        <div className="mk-container" style={{ display: "grid", gap: "1.25rem", justifyItems: "center" }}>
          <ShieldCheckIcon size={32} style={{ color: "var(--brand-cyan)" }} />
          <h2 className="mk-section-title">从观点出发，以证据为准。</h2>
          <p className="mk-section-desc" style={{ maxWidth: "36rem" }}>
            立即进入明证 FinCourt 研究工作台，检查示例观点、导入 PDF 公告或追踪产业链案卷。
          </p>
          <button
            type="button"
            className="fc-btn fc-btn-primary"
            onClick={() => onEnterWorkspace("overview")}
          >
            <span>进入研究工作台</span>
            <ArrowRightIcon size={16} />
          </button>
        </div>
      </section>

      <footer className="mk-footer">
        <div className="mk-container mk-footer-inner">
          <div style={{ display: "flex", alignItems: "center", gap: "0.6rem" }}>
            <BrandMark size={22} />
            <span>明证 FinCourt · Evidence Intelligence for Investment Research</span>
          </div>
          <div className="mk-footer-links">
            <button type="button" onClick={() => onEnterWorkspace("overview")}>研究总览</button>
            <button type="button" onClick={() => onEnterWorkspace("reviews")}>观点审查</button>
            <button type="button" onClick={() => onEnterWorkspace("library")}>资料库</button>
            <button type="button" onClick={() => onEnterWorkspace("impact")}>变化影响</button>
            <button type="button" onClick={() => onEnterWorkspace("dossiers")}>产业链案卷</button>
            <button type="button" onClick={() => onEnterWorkspace("knowledge")}>知识版本</button>
            <a href="https://github.com/Fan1K413/FinCourt" target="_blank" rel="noreferrer">
              GitHub 仓库
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
