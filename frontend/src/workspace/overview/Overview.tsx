import { useEffect, useState } from "react";
import { disclosures, request, type Disclosure, type Source } from "../../api";
import { ModeBadge, SourceBadge, StatusBadge } from "../../components/ui/Badge";
import {
  ActivityIcon,
  ArrowRightIcon,
  BookOpenIcon,
  GitBranchIcon,
  LayersIcon,
  SparklesIcon,
} from "../../components/ui/Icons";
import { PageHeader } from "../../components/ui/PageHeader";
import { EmptyState, ErrorState, Skeleton } from "../../components/ui/States";
import type { WorkspaceTab } from "../../lib/router";

interface ClaimSummary {
  id: string;
  subject: string;
  source_kind: Source;
  timing: "FIXED" | "ROLLING";
  definition: { text: string; fixed_cutoff?: { date?: string; at?: string } };
}

interface ChangeEventSummary {
  id: string;
  title: string;
  document_id: string;
  created_at: string;
}

interface KnowledgeSummary {
  active_release: string;
  data_revision: number;
  releases: { id: string; manifest: { ontology: string } }[];
  patches: { id: string; status: string }[];
  pending_documents: string[];
}

interface DossierOverviewSummary {
  dossiers: { id: string; portfolio_id: string; rationale: string }[];
  mode: "fixture" | "live";
}

export function Overview({
  mode,
  documents,
  revision,
  onNavigate,
  onOpenClaim,
  onOpenDocument,
  onOpenEvent,
}: {
  mode: string;
  documents: Disclosure[];
  revision: number;
  onNavigate: (tab: WorkspaceTab) => void;
  onOpenClaim: (claimId: string) => void;
  onOpenDocument: (doc: Disclosure) => void;
  onOpenEvent: (eventId: string) => void;
}) {
  const [claims, setClaims] = useState<ClaimSummary[]>([]);
  const [events, setEvents] = useState<ChangeEventSummary[]>([]);
  const [knowledge, setKnowledge] = useState<KnowledgeSummary | null>(null);
  const [dossiers, setDossiers] = useState<DossierOverviewSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setLoadError("");

    Promise.allSettled([
      request<ClaimSummary[]>("/api/claims"),
      request<ChangeEventSummary[]>("/api/change-events"),
      request<KnowledgeSummary>("/api/knowledge-releases"),
      request<DossierOverviewSummary>("/api/lithium-dossiers"),
    ]).then(results => {
      if (!alive) return;
      const errors: string[] = [];

      if (results[0].status === "fulfilled") setClaims(results[0].value);
      else errors.push("观点列表读取失败");

      if (results[1].status === "fulfilled") setEvents(results[1].value);
      else errors.push("变化事件读取失败");

      if (results[2].status === "fulfilled") setKnowledge(results[2].value);
      else errors.push("知识版本读取失败");

      if (results[3].status === "fulfilled") setDossiers(results[3].value);
      else errors.push("产业链案卷读取失败");

      if (errors.length === 4) {
        setLoadError("无法连接后端研究服务，请检查服务进程是否启动。");
      } else if (errors.length > 0) {
        setLoadError(errors.join("；"));
      }
      setLoading(false);
    });

    return () => {
      alive = false;
    };
  }, [revision]);

  const activeRelease = knowledge?.releases.find(item => item.id === knowledge.active_release);
  const realDocsCount = documents.filter(item => item.source_kind === "REAL").length;
  const simDocsCount = documents.filter(item => item.source_kind === "SIMULATED").length;
  const pendingPatchCount = knowledge?.patches.filter(
    item => item.status === "READY_FOR_REVIEW" || item.status === "APPROVED",
  ).length ?? 0;

  return (
    <div className="ws-overview">
      <PageHeader
        eyebrow="Research Overview"
        title="研究总览"
        subtitle="集中查看当前追踪观点、入库公告、更正事件与知识版本状态。全部数据直接来自后端真实接口。"
        actions={<ModeBadge mode={mode} />}
      />

      <section className="ws-overview-hero" aria-label="研究空间导览">
        <div className="ws-overview-hero-inner">
          <div>
            <span className="ws-overview-eyebrow">
              <SparklesIcon size={13} />
              <span>Evidence-First Research</span>
            </span>
            <h2>研究，从证据开始。</h2>
            <p>
              每一个判断都绑定到截止时点、原文页码与可重算公式；公告更正进入时，系统按字段依赖定位受影响观点并保存历史对比。
            </p>
          </div>
          <div className="ws-overview-actions">
            <button
              type="button"
              className="fc-btn fc-btn-primary"
              onClick={() => onNavigate("reviews")}
            >
              <span>进入观点审查</span>
              <ArrowRightIcon size={15} />
            </button>
            <button
              type="button"
              className="fc-btn fc-btn-secondary"
              onClick={() => onNavigate("library")}
            >
              <BookOpenIcon size={15} />
              <span>打开资料库</span>
            </button>
          </div>
        </div>
      </section>

      {loadError && <ErrorState title="部分总览数据读取受限" message={loadError} />}

      <section className="ws-metrics-grid" aria-label="研究空间统计口径">
        <article className="ws-metric-card">
          <span className="ws-metric-label">当前追踪观点</span>
          <strong className="ws-metric-value tabular-nums">{loading ? "—" : claims.length}</strong>
          <span className="ws-metric-scope">
            口径：/api/claims 返回总量（含固定与滚动时点）
          </span>
        </article>

        <article className="ws-metric-card">
          <span className="ws-metric-label">资料库公告数</span>
          <strong className="ws-metric-value tabular-nums">{documents.length}</strong>
          <span className="ws-metric-scope">
            口径：真实公告 {realDocsCount} 份 · 模拟资料 {simDocsCount} 份
          </span>
        </article>

        <article className="ws-metric-card">
          <span className="ws-metric-label">公告变化事件</span>
          <strong className="ws-metric-value tabular-nums">{loading ? "—" : events.length}</strong>
          <span className="ws-metric-scope">
            口径：已识别更正或新增披露事件数
          </span>
        </article>

        <article className="ws-metric-card">
          <span className="ws-metric-label">知识版本与案卷</span>
          <strong className="ws-metric-value is-text fc-mono">
            {knowledge ? activeRelease?.manifest.ontology ?? "v1" : "—"}
          </strong>
          <span className="ws-metric-scope">
            口径：当前生效本体 · 案卷 {dossiers?.dossiers.length ?? 0} 个 · 待审补丁 {pendingPatchCount} 项
          </span>
        </article>
      </section>

      <div className="ws-overview-grid">
        <section className="ws-card">
          <div className="ws-card-header">
            <h3>最近研究观点</h3>
            <button
              type="button"
              className="fc-btn fc-btn-ghost fc-btn-sm"
              onClick={() => onNavigate("reviews")}
            >
              <span>全部观点</span>
              <ArrowRightIcon size={13} />
            </button>
          </div>
          <div className="ws-card-body">
            {loading ? (
              <Skeleton lines={4} />
            ) : claims.length === 0 ? (
              <EmptyState
                title="暂无研究观点"
                description="进入观点审查模块可创建新的可核验投资观点。"
                action={
                  <button
                    type="button"
                    className="fc-btn fc-btn-secondary fc-btn-sm"
                    onClick={() => onNavigate("reviews")}
                  >
                    去创建观点
                  </button>
                }
              />
            ) : (
              <ul className="ws-overview-list">
                {claims.slice(0, 5).map(claim => (
                  <li key={claim.id}>
                    <button
                      type="button"
                      className="ws-overview-row"
                      onClick={() => onOpenClaim(claim.id)}
                    >
                      <div className="ws-overview-row-main">
                        <span className="ws-overview-row-title">{claim.definition.text}</span>
                        <span className="ws-overview-row-meta">
                          <SourceBadge source={claim.source_kind} />
                          <span>{claim.subject}</span>
                          <span>{claim.timing === "FIXED" ? "固定时点" : "滚动跟踪"}</span>
                        </span>
                      </div>
                      <ArrowRightIcon size={14} />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>

        <section className="ws-card">
          <div className="ws-card-header">
            <h3>资料库最近公告</h3>
            <button
              type="button"
              className="fc-btn fc-btn-ghost fc-btn-sm"
              onClick={() => onNavigate("library")}
            >
              <span>浏览资料库</span>
              <ArrowRightIcon size={13} />
            </button>
          </div>
          <div className="ws-card-body">
            {documents.length === 0 ? (
              <EmptyState
                title="暂无入库资料"
                description="在资料库导入 PDF 公告并明确标注真实或模拟来源。"
                action={
                  <button
                    type="button"
                    className="fc-btn fc-btn-secondary fc-btn-sm"
                    onClick={() => onNavigate("library")}
                  >
                    前往资料库
                  </button>
                }
              />
            ) : (
              <ul className="ws-overview-list">
                {documents.slice(0, 5).map(doc => (
                  <li key={doc.id}>
                    <button
                      type="button"
                      className="ws-overview-row"
                      onClick={() => onOpenDocument(doc)}
                    >
                      <div className="ws-overview-row-main">
                        <span className="ws-overview-row-title">{doc.title}</span>
                        <span className="ws-overview-row-meta">
                          <SourceBadge source={doc.source_kind} />
                          <time dateTime={doc.published_date}>{doc.published_date}</time>
                          <span>{disclosures[doc.disclosure_type] ?? doc.disclosure_type}</span>
                        </span>
                      </div>
                      <ArrowRightIcon size={14} />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>

        <section className="ws-card">
          <div className="ws-card-header">
            <h3>公告变化与重审影响</h3>
            <button
              type="button"
              className="fc-btn fc-btn-ghost fc-btn-sm"
              onClick={() => onNavigate("impact")}
            >
              <span>查看影响</span>
              <ArrowRightIcon size={13} />
            </button>
          </div>
          <div className="ws-card-body">
            {loading ? (
              <Skeleton lines={3} />
            ) : events.length === 0 ? (
              <EmptyState
                icon={<ActivityIcon size={18} />}
                title="暂无公告变化事件"
                description="当更正公告进入或导入模拟更正后，受影响的滚动观点会在此列出。"
              />
            ) : (
              <ul className="ws-overview-list">
                {events.slice(0, 5).map(item => (
                  <li key={item.id}>
                    <button
                      type="button"
                      className="ws-overview-row"
                      onClick={() => onOpenEvent(item.id)}
                    >
                      <div className="ws-overview-row-main">
                        <span className="ws-overview-row-title">{item.title}</span>
                        <span className="ws-overview-row-meta">
                          <time dateTime={item.created_at}>
                            {new Date(item.created_at).toLocaleDateString("zh-CN")}
                          </time>
                          <span className="fc-mono">{item.document_id}</span>
                        </span>
                      </div>
                      <ArrowRightIcon size={14} />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>

        <section className="ws-card">
          <div className="ws-card-header">
            <h3>产业链案卷与知识演进</h3>
            <button
              type="button"
              className="fc-btn fc-btn-ghost fc-btn-sm"
              onClick={() => onNavigate("knowledge")}
            >
              <span>知识版本</span>
              <ArrowRightIcon size={13} />
            </button>
          </div>
          <div className="ws-card-body">
            {loading ? (
              <Skeleton lines={3} />
            ) : (
              <>
                {knowledge && (
                  <div className="fc-missing-list">
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: "0.75rem",
                        padding: "0.7rem 0.85rem",
                        borderRadius: "var(--radius-sm)",
                        background: "var(--surface-subtle)",
                        border: "1px solid var(--line-default)",
                      }}
                    >
                      <div style={{ display: "grid", gap: "0.15rem" }}>
                        <strong style={{ fontSize: "0.84rem" }}>
                          当前本体：{activeRelease?.manifest.ontology ?? knowledge.active_release}
                        </strong>
                        <span className="meta">
                          资料修订 #{knowledge.data_revision} · 待处理协议 {knowledge.pending_documents.length} 份
                        </span>
                      </div>
                      <button
                        type="button"
                        className="fc-btn fc-btn-secondary fc-btn-sm"
                        onClick={() => onNavigate("knowledge")}
                      >
                        <GitBranchIcon size={13} />
                        <span>管理</span>
                      </button>
                    </div>
                  </div>
                )}

                {dossiers && dossiers.dossiers.length > 0 ? (
                  <ul className="ws-overview-list">
                    {dossiers.dossiers.slice(0, 3).map(entry => (
                      <li key={entry.id}>
                        <button
                          type="button"
                          className="ws-overview-row"
                          onClick={() => onNavigate("dossiers")}
                        >
                          <div className="ws-overview-row-main">
                            <span className="ws-overview-row-title">{entry.rationale}</span>
                            <span className="ws-overview-row-meta">
                              <LayersIcon size={12} />
                              <span>案卷 {entry.id.slice(0, 10)}</span>
                              <StatusBadge
                                status={dossiers.mode === "live" ? "RUNNING" : "DRAFT"}
                                label={dossiers.mode === "live" ? "Nexent 实时" : "离线 Fixture"}
                              />
                            </span>
                          </div>
                          <ArrowRightIcon size={14} />
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <EmptyState
                    icon={<LayersIcon size={18} />}
                    title="尚未建立产业链案卷"
                    description="进入产业链案卷模块，选择模拟组合与跟踪理由后可逐步导入签署与终止公告。"
                    action={
                      <button
                        type="button"
                        className="fc-btn fc-btn-secondary fc-btn-sm"
                        onClick={() => onNavigate("dossiers")}
                      >
                        打开产业链案卷
                      </button>
                    }
                  />
                )}
              </>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
