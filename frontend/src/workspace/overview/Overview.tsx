import { useEffect, useState } from "react";
import { disclosures, request, type Disclosure, type Source } from "../../api";
import { SourceBadge, StatusBadge } from "../../components/ui/Badge";
import {
  ActivityIcon,
  ArrowRightIcon,
  BookOpenIcon,
  GitBranchIcon,
  LayersIcon,
} from "../../components/ui/Icons";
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
  const pendingPatchCount =
    knowledge?.patches.filter(
      item => item.status === "READY_FOR_REVIEW" || item.status === "APPROVED",
    ).length ?? 0;

  return (
    <div className="ws-overview">
      {/* Monumental Editorial Typography directly on the Optical Canvas */}
      <header className="editorial-hero">
        <div className="editorial-hero-copy">
          <span className="fc-page-eyebrow">FINCOURT SPATIAL WORKBENCH · EVIDENCE TELEMETRY</span>
          <h1>研究，从证据开始。</h1>
          <p>
            每一项投资结论均锚定至原始公告页码、截止时点与可复现计算链路；从左上角 1/4 光学轮盘呼出全部模块，或直接轻甩切换。
          </p>
        </div>
        <div className="actions">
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
            <span>浏览资料库</span>
          </button>
        </div>
      </header>

      {/* Hairline Optical Telemetry Strip (No repetitive KPI card boxes) */}
      <section className="telemetry-strip optic-glass" aria-label="研究空间实时遥测口径">
        <div className="ws-pulse-item">
          <strong className="ws-pulse-value tabular-nums">{loading ? "—" : claims.length}</strong>
          <span className="ws-pulse-label">追踪观点</span>
          <span className="ws-pulse-scope">/api/claims 返回总量</span>
        </div>
        <div className="ws-pulse-item">
          <strong className="ws-pulse-value tabular-nums">{documents.length}</strong>
          <span className="ws-pulse-label">入库公告</span>
          <span className="ws-pulse-scope">真实 {realDocsCount} · 模拟 {simDocsCount}</span>
        </div>
        <div className="ws-pulse-item">
          <strong className="ws-pulse-value tabular-nums">{loading ? "—" : events.length}</strong>
          <span className="ws-pulse-label">变化事件</span>
          <span className="ws-pulse-scope">已识别字段级变更</span>
        </div>
        <div className="ws-pulse-item">
          <strong className="ws-pulse-value is-text fc-mono">
            {knowledge ? activeRelease?.manifest.ontology ?? "v1" : "—"}
          </strong>
          <span className="ws-pulse-label">生效本体版本</span>
          <span className="ws-pulse-scope">案卷 {dossiers?.dossiers.length ?? 0} · 待审 {pendingPatchCount}</span>
        </div>
      </section>

      {loadError && <ErrorState title="部分总览数据读取受限" message={loadError} />}

      {/* Asymmetric Glass Panes with Cursor Proximity Specular Rim */}
      <div className="ws-bento-asym">
        <section className="ws-card optic-glass">
          <div className="ws-card-header">
            <h3>最近追踪观点</h3>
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

        <div className="ws-bento-right-col">
          <section className="ws-card optic-glass">
            <div className="ws-card-header">
              <h3>资料库最新公告</h3>
              <button
                type="button"
                className="fc-btn fc-btn-ghost fc-btn-sm"
                onClick={() => onNavigate("library")}
              >
                <span>资料库</span>
                <ArrowRightIcon size={13} />
              </button>
            </div>
            <div className="ws-card-body">
              {documents.length === 0 ? (
                <EmptyState
                  title="暂无入库资料"
                  description="在资料库导入 PDF 公告并明确标注真实或模拟来源。"
                />
              ) : (
                <ul className="ws-overview-list">
                  {documents.slice(0, 3).map(doc => (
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

          <section className="ws-card optic-glass">
            <div className="ws-card-header">
              <h3>变化影响与知识演进</h3>
              <button
                type="button"
                className="fc-btn fc-btn-ghost fc-btn-sm"
                onClick={() => onNavigate("impact")}
              >
                <span>变化影响</span>
                <ArrowRightIcon size={13} />
              </button>
            </div>
            <div className="ws-card-body">
              {loading ? (
                <Skeleton lines={3} />
              ) : (
                <>
                  {events.length > 0 ? (
                    <ul className="ws-overview-list">
                      {events.slice(0, 2).map(item => (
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
                  ) : (
                    <EmptyState
                      icon={<ActivityIcon size={18} />}
                      title="暂无公告变化事件"
                      description="导入更正公告后，受影响滚动观点将在此提示。"
                    />
                  )}

                  {knowledge && (
                    <div className="ws-overview-row" style={{ cursor: "default" }}>
                      <div className="ws-overview-row-main">
                        <span className="ws-overview-row-title">
                          本体：{activeRelease?.manifest.ontology ?? knowledge.active_release}
                        </span>
                        <span className="ws-overview-row-meta">
                          <span>修订 #{knowledge.data_revision}</span>
                          <span>待处理协议 {knowledge.pending_documents.length} 份</span>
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
                  )}

                  {dossiers && dossiers.dossiers.length > 0 && (
                    <ul className="ws-overview-list">
                      {dossiers.dossiers.slice(0, 2).map(entry => (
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
                  )}
                </>
              )}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
