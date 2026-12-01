import { useCallback, useEffect, useState } from "react";
import {
  decisions,
  formatDecimal,
  metrics,
  request,
  units,
  type Decision,
  type Disclosure,
} from "../api";
import {
  ActivityIcon,
  ArrowRightIcon,
  ArrowUpRightIcon,
  PlusIcon,
  ShieldIcon,
} from "../components/Icons";
import { AlertBanner, DecisionBadge, EmptyState, SourcePill } from "../components/UI";

interface EventSummary {
  id: string;
  title: string;
  document_id: string;
  created_at: string;
}

interface Fact {
  id: string;
  metric: string;
  value: string;
  unit: string;
  period_end: string;
}

interface ImpactEvent {
  id: string;
  document: Disclosure;
  changes: { before: Fact | null; after: Fact }[];
  fixed_claims_preserved: string[];
  requires_confirmation: boolean;
  claims: {
    claim_id: string;
    status: string;
    reasons: string[];
    review: {
      id: string;
      result: {
        claim_text: string;
        decision: Decision;
        change?: { previous_decision: Decision };
      } | null;
    } | null;
  }[];
}

const reasons: Record<string, string> = {
  CORRECTED_FACT_DEPENDENCY: "涉及更正数据",
  CORRECTED_REVIEW_EVIDENCE: "曾引用原披露",
  MATCHING_SUBJECT_METRIC_PERIOD: "同一公司、指标与报告期",
  TRANSITIVE_CLAIM_DEPENDENCY: "关联观点",
};

export function ImpactView({
  mode,
  revision,
  onImport,
  onReview,
}: {
  mode: string;
  revision: number;
  onImport: () => void;
  onReview: (claim: string, run: string) => void;
}) {
  const [events, setEvents] = useState<EventSummary[]>([]);
  const [selected, setSelected] = useState("");
  const [event, setEvent] = useState<ImpactEvent | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(async () => {
    const items = await request<EventSummary[]>("/api/change-events");
    setEvents(items);
    setSelected(current => current || items[0]?.id || "");
  }, []);

  useEffect(() => {
    refresh().catch(problem => setError(problem.message));
  }, [refresh, revision]);

  useEffect(() => {
    if (!selected) return;
    let fresh = true;
    request<ImpactEvent>("/api/change-events/" + selected + "/impact").then(
      item => {
        if (fresh) setEvent(item);
      },
      problem => {
        if (fresh) setError(problem.message);
      },
    );
    return () => {
      fresh = false;
    };
  }, [selected]);

  async function simulate() {
    setBusy(true);
    setError("");
    try {
      const item = await request<ImpactEvent>("/api/demo/correction", {});
      setSelected(item.id);
      setEvent(item);
      await refresh();
      onImport();
    } catch (problem) {
      setError((problem as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const current = event?.id === selected ? event : null;

  return (
    <>
      <div className="section-title">
        <div className="section-title-group">
          <span className="section-kicker">第三版 · EDITION 03 · ERRATA &amp; CORRECTIONS</span>
          <h1>变化影响</h1>
          <p className="section-subtitle">
            勘误更正专栏：追踪更正公告波及的滚动观点并触发局部重审，历史固定观点保留原判
          </p>
        </div>
        {mode === "fixture" && (
          <button
            type="button"
            className="section-action"
            onClick={simulate}
            disabled={busy}
          >
            <PlusIcon size={14} />
            <span>{busy ? "重审中…" : "导入模拟更正"}</span>
          </button>
        )}
      </div>

      {error && <AlertBanner message={error} />}

      <div className="edition-spread">
        <div className="spread-left">
          <div className="page-folio-head">
            <strong>左版 · PAGE A</strong>
            <span>勘误公报与数值对照</span>
          </div>

          <section className="rail">
            <div className="rail-heading">
              <h2>勘误公报 · {events.length}</h2>
            </div>
            {events.length === 0 && <p className="empty">暂无更正事件</p>}
            <ul className="record-list">
              {events.map((item, idx) => (
                <li key={item.id}>
                  <button
                    type="button"
                    className="record"
                    aria-pressed={item.id === selected}
                    onClick={() => setSelected(item.id)}
                  >
                    <div className="record-index-row">
                      <span className="record-num">{String(idx + 1).padStart(2, "0")}</span>
                      <span className="meta mono-num">{item.created_at.slice(0, 10)}</span>
                    </div>
                    <span className="record-title">{item.title}</span>
                  </button>
                </li>
              ))}
            </ul>
          </section>

          {current && (
            <>
              <div className="kpi-strip" style={{ marginTop: 0 }}>
                <div className="kpi-card">
                  <span className="kpi-label">更正指标</span>
                  <span className="kpi-value">{current.changes.length} 项</span>
                </div>
                <div className="kpi-card">
                  <span className="kpi-label">受波及观点</span>
                  <span className="kpi-value">{current.claims.length} 条</span>
                </div>
                <div className="kpi-card">
                  <span className="kpi-label">保留固定</span>
                  <span className="kpi-value">{current.fixed_claims_preserved.length} 条</span>
                </div>
              </div>

              <div className="result-section" style={{ borderTop: 0, paddingTop: "0.25rem" }}>
                <h3>勘误数值对照</h3>
                {current.changes.length ? (
                  <ul className="details-list">
                    {current.changes.map(({ before, after }) => (
                      <li key={after.id + (before?.id ?? "")}>
                        <div className="comparison-heading">
                          <strong>{metrics[after.metric] ?? after.metric}</strong>
                          <span className="pill mono">报告期 {after.period_end}</span>
                        </div>
                        <div className="amount-pair">
                          <dl className="amount-slip">
                            <dt>原刊载披露</dt>
                            <dd
                              style={{
                                textDecoration: before ? "line-through" : "none",
                                color: "var(--muted)",
                              }}
                            >
                              {before
                                ? formatDecimal(before.value) +
                                  " " +
                                  (units[before.unit] ?? before.unit)
                                : "—"}
                            </dd>
                          </dl>
                          <span className="change-arrow" aria-hidden="true">
                            <ArrowRightIcon size={18} />
                          </span>
                          <dl className="amount-slip changed">
                            <dt>{before ? "勘误更正后" : "新增披露"}</dt>
                            <dd>
                              {formatDecimal(after.value)}{" "}
                              {units[after.unit] ?? after.unit}
                            </dd>
                          </dl>
                        </div>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="meta">没有可比数值变更</p>
                )}
              </div>
            </>
          )}
        </div>

        <div className="spread-crease" aria-hidden="true">
          <span>明证报 · 第三版</span>
        </div>

        <div className="spread-right">
          <div className="page-folio-head">
            <strong>右版 · PAGE B</strong>
            <span>波及观点与重审结论</span>
          </div>

          <section className="sheet" aria-busy={busy}>
            {current ? (
              <div key={current.id} className="sheet-content">
                <header className="sheet-heading">
                  <div className="sheet-meta">
                    <SourcePill source={current.document.source_kind} />
                    {current.document.source_kind === "REAL" && (
                      <span className="pill mono">{current.document.subject}</span>
                    )}
                    <time>{current.document.published_date}</time>
                  </div>
                  <h2>{current.document.title}</h2>
                </header>

                {current.requires_confirmation && (
                  <div style={{ marginTop: "1rem" }}>
                    <AlertBanner message="部分更正字段待人工确认" tone="warning" />
                  </div>
                )}

                <div className="result-section" style={{ borderTop: 0 }}>
                  <h3>受影响观点与重审结论</h3>
                  {current.claims.length ? (
                    <ul className="details-list affected-claims">
                      {current.claims.map(item => {
                        const review = item.review;
                        const outcome = review?.result;
                        const before = outcome?.change?.previous_decision;
                        return (
                          <li key={item.claim_id} className="affected-claim-card">
                            {review ? (
                              <button
                                type="button"
                                className="link-button"
                                data-impact-claim={item.claim_id}
                                onClick={() => onReview(item.claim_id, review.id)}
                              >
                                <span>{outcome?.claim_text ?? item.claim_id}</span>
                                <ArrowUpRightIcon size={14} />
                              </button>
                            ) : (
                              <strong>{item.claim_id}</strong>
                            )}
                            <div className="outcome-comparison">
                              {before && (
                                <>
                                  <DecisionBadge decision={before} />
                                  <ArrowRightIcon size={14} className="muted" />
                                </>
                              )}
                              <DecisionBadge
                                decision={outcome?.decision}
                                label={
                                  outcome
                                    ? decisions[outcome.decision]
                                    : item.status === "FAILED"
                                      ? "运行失败"
                                      : "待重审"
                                }
                              />
                            </div>
                            {item.reasons.length > 0 && (
                              <div className="record-badges">
                                {item.reasons.map(reason => (
                                  <span key={reason} className="pill">
                                    {reasons[reason] ?? reason}
                                  </span>
                                ))}
                              </div>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  ) : (
                    <p className="meta">无受影响观点</p>
                  )}

                  {current.fixed_claims_preserved.length > 0 && (
                    <div className="alert-banner info" style={{ marginTop: "0.95rem", marginBottom: 0 }}>
                      <ShieldIcon size={15} style={{ flexShrink: 0, marginTop: "2px" }} />
                      <span>
                        {current.fixed_claims_preserved.length} 条固定时点观点保留原截止日期，未受本次勘误覆盖。
                      </span>
                    </div>
                  )}
                </div>
              </div>
            ) : selected ? (
              <p className="sheet-empty">读取中…</p>
            ) : (
              <EmptyState
                icon={<ActivityIcon size={20} />}
                title="暂无勘误记录"
                description={
                  mode === "fixture"
                    ? "点击右上角「导入模拟更正」演示更正公告自动触发观点重审。"
                    : "当有新的更正或进展公告导入时，系统将在此追踪受影响观点。"
                }
              />
            )}
          </section>
        </div>
      </div>
    </>
  );
}
