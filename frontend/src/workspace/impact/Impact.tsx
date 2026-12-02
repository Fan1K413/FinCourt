import { useCallback, useEffect, useState } from "react";
import { decisions, formatDecimal, metrics, request, units, type Decision, type Disclosure } from "../../api";
import { DecisionBadge, SourceBadge, StatusBadge } from "../../components/ui/Badge";
import { ActivityIcon, ArrowRightIcon, ArrowUpRightIcon, PlusIcon, ShieldCheckIcon } from "../../components/ui/Icons";
import { PageHeader } from "../../components/ui/PageHeader";
import { EmptyState, ErrorState, Skeleton } from "../../components/ui/States";

interface EventSummary { id: string; title: string; document_id: string; created_at: string }
interface Fact { id: string; metric: string; value: string; unit: string; period_end: string }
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

function DeltaDumbbell({ beforeVal, afterVal }: { beforeVal: number; afterVal: number }) {
  const max = Math.max(Math.abs(beforeVal), Math.abs(afterVal), 1);
  const toX = (val: number) => 16 + ((Math.max(0, val) / max) * 268);
  const x1 = toX(beforeVal);
  const x2 = toX(afterVal);

  return (
    <div className="fc-delta-bar" aria-hidden="true">
      <svg viewBox="0 0 300 32" preserveAspectRatio="none">
        <line x1="16" y1="16" x2="284" y2="16" stroke="#DCE3EF" strokeWidth="3" strokeLinecap="round" />
        <line
          x1={Math.min(x1, x2)}
          y1="16"
          x2={Math.max(x1, x2)}
          y2="16"
          stroke={afterVal < beforeVal ? "#EC4899" : "#10B981"}
          strokeWidth="4"
          strokeLinecap="round"
        />
        <circle cx={x1} cy="16" r="5" fill="#64748B" />
        <circle cx={x2} cy="16" r="5.5" fill={afterVal < beforeVal ? "#BE185D" : "#15803D"} />
      </svg>
    </div>
  );
}

export function Impact({
  mode,
  revision,
  externalEventId,
  onImport,
  onReview,
}: {
  mode: string;
  revision: number;
  externalEventId?: string;
  onImport: () => void;
  onReview: (claim: string, run: string) => void;
}) {
  const [events, setEvents] = useState<EventSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState("");
  const [event, setEvent] = useState<ImpactEvent | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(async () => {
    setLoading(true);
    const items = await request<EventSummary[]>("/api/change-events");
    setEvents(items);
    setSelected(current => current || items[0]?.id || "");
    setLoading(false);
  }, []);

  useEffect(() => {
    refresh().catch(problem => {
      setError(problem.message);
      setLoading(false);
    });
  }, [refresh, revision]);

  useEffect(() => {
    if (externalEventId) setSelected(externalEventId);
  }, [externalEventId]);

  useEffect(() => {
    if (!selected) return;
    let fresh = true;
    request<ImpactEvent>("/api/change-events/" + selected + "/impact").then(
      item => { if (fresh) setEvent(item); },
      problem => { if (fresh) setError(problem.message); },
    );
    return () => { fresh = false; };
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
      <PageHeader
        eyebrow="Change & Impact"
        title="变化影响"
        subtitle="追踪更正公告的字段变化、受影响滚动观点重审状态，以及固定时点观点的历史保留。"
        accent="sunset"
        actions={
          mode === "fixture" ? (
            <button
              type="button"
              className="fc-btn fc-btn-primary"
              onClick={simulate}
              disabled={busy}
            >
              <PlusIcon size={15} />
              <span>{busy ? "重审中…" : "导入模拟更正"}</span>
            </button>
          ) : undefined
        }
      />

      {error && <ErrorState message={error} />}

      <div className="split">
        <section className="rail" aria-label="公告变化事件列表">
          <div className="rail-heading">
            <h2>公告事件</h2>
            <span className="meta tabular-nums">{events.length} 项</span>
          </div>
          {loading ? (
            <Skeleton lines={4} />
          ) : events.length === 0 ? (
            <EmptyState
              icon={<ActivityIcon size={18} />}
              title="暂无变化事件"
              description={mode === "fixture" ? "点击右上角“导入模拟更正”体验字段级依赖重审。" : "导入更正公告后，影响分析将自动列出。"}
            />
          ) : (
            <ul className="record-list">
              {events.map(item => (
                <li key={item.id}>
                  <button
                    type="button"
                    className="record"
                    aria-pressed={item.id === selected}
                    onClick={() => setSelected(item.id)}
                  >
                    <span className="record-title">{item.title}</span>
                    <span className="record-meta-row">
                      <time className="meta" dateTime={item.created_at}>
                        {new Date(item.created_at).toLocaleDateString("zh-CN")}
                      </time>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="sheet" aria-busy={busy}>
          {current ? (
            <div key={current.id} className="sheet-content">
              <header className="sheet-heading">
                <div className="sheet-meta">
                  <SourceBadge source={current.document.source_kind} />
                  <span className="fc-badge">{current.document.subject}</span>
                  <time className="fc-badge" dateTime={current.document.published_date}>
                    披露 {current.document.published_date}
                  </time>
                </div>
                <h2>{current.document.title}</h2>
              </header>

              {current.requires_confirmation && (
                <div className="result-section">
                  <div className="fc-locator-warning" style={{ margin: 0 }} role="status">
                    <strong>部分更正待确认</strong>：存在需要人工核实口径与影响范围的披露变更。
                  </div>
                </div>
              )}

              <div className="result-section">
                <h3>更正前后数值对比</h3>
                {current.changes.length ? (
                  <ul className="details-list">
                    {current.changes.map(({ before, after }) => {
                      const beforeNum = before ? Number(before.value) : NaN;
                      const afterNum = Number(after.value);
                      const showDelta = !Number.isNaN(beforeNum) && !Number.isNaN(afterNum);
                      return (
                        <li key={after.id + (before?.id ?? "")}>
                          <div className="comparison-heading">
                            <strong>{metrics[after.metric] ?? after.metric}</strong>
                            <time className="meta">报告期截止 {after.period_end}</time>
                          </div>
                          <div className="amount-pair">
                            <dl className="amount-slip">
                              <dt>原披露数值</dt>
                              <dd>
                                {before
                                  ? formatDecimal(before.value) + " " + (units[before.unit] ?? before.unit)
                                  : "—"}
                              </dd>
                            </dl>
                            <span className="change-arrow" aria-hidden="true">
                              <ArrowRightIcon size={16} />
                            </span>
                            <dl className="amount-slip changed">
                              <dt>{before ? "更正后数值" : "新增披露"}</dt>
                              <dd>
                                {formatDecimal(after.value)} {units[after.unit] ?? after.unit}
                              </dd>
                            </dl>
                          </div>
                          {showDelta && <DeltaDumbbell beforeVal={beforeNum} afterVal={afterNum} />}
                        </li>
                      );
                    })}
                  </ul>
                ) : (
                  <p className="meta">没有可比变更</p>
                )}
              </div>

              <div className="result-section">
                <h3>受影响观点与重审结果</h3>
                {current.claims.length ? (
                  <ul className="details-list affected-claims">
                    {current.claims.map(item => {
                      const review = item.review;
                      const outcome = review?.result;
                      const before = outcome?.change?.previous_decision;
                      return (
                        <li
                          key={item.claim_id}
                          style={{
                            padding: "0.85rem 1rem",
                            borderRadius: "var(--radius-sm)",
                            border: "1px solid var(--line-default)",
                            background: "#FAFBFD",
                          }}
                        >
                          {review ? (
                            <button
                              type="button"
                              className="link-button"
                              data-impact-claim={item.claim_id}
                              onClick={() => onReview(item.claim_id, review.id)}
                            >
                              <span>{outcome?.claim_text ?? item.claim_id}</span>{" "}
                              <ArrowUpRightIcon size={13} style={{ display: "inline", verticalAlign: "middle" }} />
                            </button>
                          ) : (
                            <strong>{item.claim_id}</strong>
                          )}

                          <div className="outcome-comparison">
                            {before && (
                              <>
                                <DecisionBadge decision={before} />
                                <span className="muted" aria-hidden="true">
                                  <ArrowRightIcon size={13} />
                                </span>
                              </>
                            )}
                            {outcome ? (
                              <DecisionBadge decision={outcome.decision} />
                            ) : item.status === "FAILED" ? (
                              <StatusBadge status="FAILED" />
                            ) : (
                              <StatusBadge status="PENDING_REREVIEW" />
                            )}
                          </div>

                          <p className="meta">
                            触发依据：{item.reasons.map(reason => reasons[reason]).filter(Boolean).join(" · ")}
                          </p>
                        </li>
                      );
                    })}
                  </ul>
                ) : (
                  <p className="meta">无受影响观点</p>
                )}

                {current.fixed_claims_preserved.length > 0 && (
                  <div className="fc-preserved-notice">
                    <ShieldCheckIcon size={16} />
                    <span>
                      {current.fixed_claims_preserved.length} 条固定观点已保留原截止日期，不受本次更正公告滚动覆盖。
                    </span>
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="sheet-empty">
              {selected ? <Skeleton lines={5} /> : <EmptyState title="暂无选中变化事件" description="从左侧选择一条更正公告以查看影响详情。" />}
            </div>
          )}
        </section>
      </div>
    </>
  );
}
