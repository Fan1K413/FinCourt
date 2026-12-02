import { useEffect, useRef, useState } from "react";

import { decisions, formatDecimal, metrics, request, units, type Decision, type Source } from "../../api";
import { EvidenceCard } from "../../components/evidence/EvidenceCard";
import { DecisionBadge, SourceBadge, StatusBadge } from "../../components/ui/Badge";
import { ArrowRightIcon, ClockIcon, PlusIcon, RefreshIcon } from "../../components/ui/Icons";
import { PageHeader } from "../../components/ui/PageHeader";
import { EmptyState, ErrorState, Skeleton } from "../../components/ui/States";
import type { Location } from "../library/Library";

const operations: Record<string, string> = {
  eq: "=", gt: ">", ge: "≥", lt: "<", le: "≤", mul: "×", div: "÷",
  add: "+", sub: "−", and: "且", or: "或", not: "取反",
};

interface Check {
  result: boolean;
  rule: string;
  condition?: string;
  claim_id?: string;
  original?: { value: string; unit: string; currency: string; audit_status: string };
  steps: {
    op: string;
    inputs: (Quantity | boolean)[];
    result: Quantity | boolean;
  }[];
}
interface Quantity { value: string; dimension: string; currency: string | null }
interface Citation {
  fact_id: string;
  title: string;
  document_id: string;
  parse_version: string;
  page: number;
  start: number;
  end: number;
  text: string;
  role: string;
}
interface Review {
  id: string;
  mode: "fixture" | "live";
  status: string;
  purpose: string;
  created_at: string;
  snapshot_id: string;
  version_status: "CURRENT" | "SUPERSEDED" | null;
  tool_calls?: { id: string; tool: string; called_at: string; outcome: { fact_ids: string[] } }[];
  error?: { code: string; message: string };
  manifest: {
    cutoff: { date?: string; at?: string };
    knowledge_release: { id: string };
    documents: { id: string; post_collected: boolean }[];
  };
  result?: {
    decision: Decision;
    claim_text: string;
    claim_version: number;
    checks: Check[];
    evidence: Citation[];
    missing: string[];
    execution_config: string;
    change: { previous_run_id: string; previous_decision: Decision; added_facts: string[]; removed_facts: string[] } | null;
  };
}
interface Claim {
  id: string;
  subject: string;
  source_kind: Source;
  timing: "FIXED" | "ROLLING";
  definition: { text: string; fixed_cutoff?: { date?: string; at?: string } };
}
interface ClaimDetail extends Claim { reviews: Review[] }

function shown(value: Quantity | boolean): string {
  return typeof value === "boolean"
    ? (value ? "成立" : "不成立")
    : formatDecimal(value.value) + (value.currency ? " " + (value.currency === "CNY" ? "元" : value.currency) : "");
}

function cutoff(item: Review) {
  return item.manifest.cutoff.date ?? item.manifest.cutoff.at ?? "—";
}

function Result({
  run,
  open,
  quickLook,
  pick,
}: {
  run: Review;
  open: (place: Location) => void;
  quickLook?: (place: Location) => void;
  pick: (id: string) => void;
}) {
  if (!run.result) {
    if (run.error) {
      return <ErrorState title="本次审查运行失败" message={run.error.message} />;
    }
    return (
      <div className="sheet-empty" role="status">
        {run.status === "CANCELLED" ? (
          <StatusBadge status="CANCELLED" />
        ) : (
          <StatusBadge status="RUNNING" label="审查进行中…" />
        )}
      </div>
    );
  }

  const result = run.result;
  const change = result.change;

  return (
    <div className="result">
      {change && change.previous_decision !== result.decision && (
        <section className="result-section">
          <h3>前后变化</h3>
          <div className="outcome-comparison">
            <button
              type="button"
              className="link-button"
              onClick={() => pick(change.previous_run_id)}
              title="查看上一条历史审查结果"
            >
              {decisions[change.previous_decision]}
            </button>
            <span className="muted" aria-hidden="true">
              <ArrowRightIcon size={14} />
            </span>
            <DecisionBadge decision={result.decision} />
          </div>
          {(change.added_facts.length > 0 || change.removed_facts.length > 0) && (
            <p className="meta" style={{ marginTop: "0.5rem" }}>
              新增证据：{change.added_facts.join("、") || "无"} · 移出证据：{change.removed_facts.join("、") || "无"}
            </p>
          )}
        </section>
      )}

      {result.checks.length > 0 && (
        <section className="result-section">
          <h3>计算过程</h3>
          <ul className="details-list calculations">
            {result.checks.map((check, i) => (
              <li key={i}>
                {check.original && (
                  <p className="meta">
                    原披露 {formatDecimal(check.original.value)} {units[check.original.unit] ?? check.original.unit} ·{" "}
                    {check.original.audit_status === "AUDITED"
                      ? "已审计"
                      : check.original.audit_status === "UNAUDITED"
                        ? "未经审计"
                        : "审计状态未知"}
                  </p>
                )}
                {check.steps.map((step, j) => (
                  <div className="equation" key={j}>
                    <span className="formula">
                      {step.inputs.length === 1
                        ? (operations[step.op] ?? step.op) + " " + shown(step.inputs[0])
                        : step.inputs.map(shown).join(" " + (operations[step.op] ?? step.op) + " ")}
                    </span>
                    <strong>{shown(step.result)}</strong>
                  </div>
                ))}
                {check.claim_id && (
                  <p style={{ marginTop: "0.35rem", fontSize: "0.84rem" }}>
                    {check.claim_id} · {check.result ? "前提成立" : "前提未成立"}
                  </p>
                )}
                {check.condition && <p className="meta">{check.condition}</p>}
              </li>
            ))}
          </ul>
        </section>
      )}

      {result.evidence.length > 0 && (
        <section className="result-section">
          <h3>原文证据</h3>
          <ul className="details-list excerpts">
            {result.evidence.map(item => (
              <li key={item.fact_id}>
                <EvidenceCard
                  text={item.text}
                  title={item.title}
                  page={item.page}
                  role={item.role}
                  citationId={item.fact_id}
                  location={{
                    document: item.document_id,
                    version: item.parse_version,
                    page: item.page,
                    start: item.start,
                    end: item.end,
                  }}
                  onLocate={open}
                  onQuickLook={quickLook}
                />
              </li>
            ))}
          </ul>
        </section>
      )}

      {result.missing.length > 0 && (
        <section className="result-section">
          <h3>还缺什么</h3>
          <ul className="fc-missing-list">
            {result.missing.map(item => (
              <li key={item}>
                <span className="fc-missing-bullet" aria-hidden="true" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <details className="result-section details">
        <summary>审查详情与技术轨迹</summary>
        <p className="meta hash">
          运行 {run.id} · {run.mode} · {run.version_status === "CURRENT" ? "当前版本" : "历史版本"}
        </p>
        <p className="meta hash">
          快照 {run.snapshot_id} · {run.manifest.documents.length} 份资料
        </p>
        <p className="meta">
          知识版本 {run.manifest.knowledge_release.id} · {result.execution_config} · 观点 v{result.claim_version}
        </p>
        {run.manifest.documents.some(doc => doc.post_collected) && (
          <p className="meta">含事后补采资料</p>
        )}
        {change && (change.added_facts.length > 0 || change.removed_facts.length > 0) && (
          <p className="meta hash">
            新证据 {change.added_facts.join("、") || "无"} · 移出 {change.removed_facts.join("、") || "无"}
          </p>
        )}
        {run.tool_calls?.length ? (
          <ul style={{ marginTop: "0.5rem" }}>
            {run.tool_calls.map(call => (
              <li key={call.id}>
                <span className="fc-mono">{call.tool}</span> ·{" "}
                {new Date(call.called_at).toLocaleString("zh-CN")} · {call.outcome.fact_ids.length} 项证据
              </li>
            ))}
          </ul>
        ) : null}
      </details>
    </div>
  );
}

export function Reviews({
  mode,
  revision,
  target,
  openCitation,
  onQuickLook,
}: {
  mode: string;
  revision: number;
  target: { claim: string; run: string } | null;
  openCitation: (place: Location) => void;
  onQuickLook?: (place: Location) => void;
}) {
  const [claims, setClaims] = useState<Claim[]>([]);
  const [loadingClaims, setLoadingClaims] = useState(true);
  const [selected, setSelected] = useState("");
  const [detail, setDetail] = useState<ClaimDetail | null>(null);
  const [filter, setFilter] = useState<Source | "ALL">("ALL");
  const [runId, setRunId] = useState("");
  const [storedRun, setStoredRun] = useState<Review | null>(null);
  const [date, setDate] = useState("2025-04-13");
  const [create, setCreate] = useState(false);
  const [timing, setTiming] = useState("ROLLING");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const claimList = useRef<HTMLUListElement>(null);

  const active = detail?.id === selected ? detail : null;
  const history = active?.reviews ?? [];
  const compactRun = history.find(item => item.id === runId) ?? history[0];
  const savedId = compactRun?.id;
  const run = storedRun?.id === savedId ? storedRun : compactRun;
  const shownClaims = claims.filter(item => filter === "ALL" || item.source_kind === filter);

  useEffect(() => {
    const list = claimList.current;
    const item = list?.querySelector('[aria-pressed="true"]');
    if (!list || !item || list.scrollWidth <= list.clientWidth) return;
    const viewport = list.getBoundingClientRect();
    const itemBounds = item.getBoundingClientRect();
    const offset = itemBounds.left < viewport.left
      ? itemBounds.left - viewport.left
      : Math.max(0, itemBounds.right - viewport.right);
    if (offset) list.scrollLeft += offset;
  }, [selected, filter]);

  useEffect(() => {
    let alive = true;
    setLoadingClaims(true);
    request<Claim[]>("/api/claims").then(
      items => {
        if (!alive) return;
        setClaims(items);
        setSelected(current => current || items.find(item => item.id === "sample-c5")?.id || items[0]?.id || "");
        setLoadingClaims(false);
      },
      problem => {
        if (alive) {
          setError(problem.message);
          setLoadingClaims(false);
        }
      },
    );
    return () => { alive = false; };
  }, [revision]);

  useEffect(() => {
    if (!selected) return;
    let alive = true;
    request<ClaimDetail>("/api/claims/" + selected).then(
      item => { if (alive) setDetail(item); },
      problem => { if (alive) setError(problem.message); },
    );
    return () => { alive = false; };
  }, [selected, revision]);

  useEffect(() => {
    if (target) {
      setSelected(target.claim);
      setRunId(target.run);
    }
  }, [target]);

  useEffect(() => {
    if (!savedId) return;
    let alive = true;
    request<Review>("/api/reviews/" + savedId).then(
      item => { if (alive) setStoredRun(item); },
      problem => { if (alive) setError(problem.message); },
    );
    return () => { alive = false; };
  }, [savedId, revision]);

  async function execute(purpose = "REVIEW") {
    if (!active) return;
    setBusy(true);
    setError("");
    try {
      const next = await request<Review>("/api/reviews", {
        claim_id: active.id,
        execution_mode: mode === "live" ? "live" : "fixture",
        purpose,
        ...(active.timing === "ROLLING" ? { cutoff: { date } } : {}),
      });
      setRunId(next.id);
      const updated = await request<ClaimDetail>("/api/claims/" + active.id);
      setDetail(updated);
    } catch (problem) {
      setError((problem as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function addClaim(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError("");
    try {
      const added = await request<Claim>("/api/claims", {
        text: form.get("text"),
        subject: form.get("subject"),
        source_kind: form.get("source"),
        timing,
        kind: "AS_OF_METRIC",
        ...(timing === "FIXED" ? { fixed_cutoff: { date: form.get("fixed") } } : {}),
        check: {
          metric: form.get("metric"),
          scope: form.get("scope"),
          operator: form.get("operator"),
          period: { start: form.get("start"), end: form.get("end") },
          threshold: { value: form.get("value"), unit: form.get("unit"), currency: "CNY" },
        },
      });
      setClaims([...claims, added]);
      setFilter("ALL");
      setSelected(added.id);
      setRunId("");
      setCreate(false);
    } catch (problem) {
      setError((problem as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <PageHeader
        eyebrow="Claim Review · Spatial Editorial Folio"
        title="观点审查"
        subtitle="顶部胶片带快速切换观点，下方居中卷宗聚焦判断摘要、计算链路与 Quick Look 原文抽屉。"
        accent="keynote"
        actions={
          <button
            type="button"
            className={`fc-btn ${create ? "fc-btn-secondary" : "fc-btn-primary"}`}
            aria-expanded={create}
            onClick={() => setCreate(!create)}
          >
            {!create && <PlusIcon size={15} />}
            <span>{create ? "取消新建" : "新建观点"}</span>
          </button>
        }
      />

      {create && (
        <form className="sheet entry-form optic-glass" onSubmit={addClaim}>
          <div className="form-header">
            <div>
              <h2 style={{ fontSize: "1.05rem", fontWeight: 700 }}>新建可核验投资观点</h2>
              <p className="meta">明确设定标的、资料来源、财务口径与时点规则（固定截止或滚动跟踪）。</p>
            </div>
          </div>
          <label className="fc-field">
            <span>观点陈述</span>
            <textarea
              className="fc-textarea"
              name="text"
              rows={2}
              minLength={3}
              maxLength={1000}
              placeholder="例如：观典防务 2024 年度营业总收入超过 1 亿元"
              required
            />
          </label>
          <div className="form-grid">
            <label className="fc-field">
              <span>公司代码</span>
              <input className="fc-input" name="subject" placeholder="688287" required />
            </label>
            <label className="fc-field">
              <span>资料来源</span>
              <select className="fc-select" name="source">
                <option value="REAL">真实公告</option>
                <option value="SIMULATED">模拟资料</option>
              </select>
            </label>
            <label className="fc-field">
              <span>指标</span>
              <select className="fc-select" name="metric">
                {Object.entries(metrics).map(([key, label]) => (
                  <option key={key} value={key}>{label}</option>
                ))}
              </select>
            </label>
            <label className="fc-field">
              <span>合并范围</span>
              <select className="fc-select" name="scope">
                <option value="CONSOLIDATED">合并</option>
                <option value="PARENT">母公司</option>
              </select>
            </label>
            <label className="fc-field">
              <span>起始日期</span>
              <input className="fc-input" type="date" name="start" required />
            </label>
            <label className="fc-field">
              <span>结束日期</span>
              <input className="fc-input" type="date" name="end" required />
            </label>
            <label className="fc-field">
              <span>比较</span>
              <select className="fc-select" name="operator">
                {["gt", "ge", "eq", "lt", "le"].map(op => (
                  <option key={op} value={op}>{operations[op]}</option>
                ))}
              </select>
            </label>
            <label className="fc-field">
              <span>数值</span>
              <input className="fc-input" name="value" inputMode="decimal" required />
            </label>
            <label className="fc-field">
              <span>单位</span>
              <select className="fc-select" name="unit">
                {Object.entries(units).map(([key, label]) => (
                  <option key={key} value={key}>{label}</option>
                ))}
              </select>
            </label>
            <label className="fc-field">
              <span>日期方式</span>
              <select className="fc-select" value={timing} onChange={event => setTiming(event.target.value)}>
                <option value="ROLLING">滚动</option>
                <option value="FIXED">固定</option>
              </select>
            </label>
            {timing === "FIXED" && (
              <label className="fc-field">
                <span>截止日期</span>
                <input className="fc-input" type="date" name="fixed" required />
              </label>
            )}
          </div>
          <div className="actions">
            <button type="submit" className="fc-btn fc-btn-primary" disabled={busy}>
              {busy ? "保存中…" : "保存观点"}
            </button>
          </div>
        </form>
      )}

      {error && <ErrorState message={error} />}

      {/* Spatial Editorial Stage: Top Filmstrip + Centered Verdict Folio (No 2-column CRUD box) */}
      <div className="reviews-editorial-stage">
        <section className="rail claim-filmstrip" aria-label="观点筛选与横向胶片切换">
          <div className="filmstrip-bar">
            <div className="filmstrip-heading">
              <h2>研究观点流</h2>
              <span className="meta tabular-nums">{shownClaims.length} 项</span>
            </div>
            <select
              className="fc-select filmstrip-filter"
              aria-label="观点来源"
              value={filter}
              onChange={event => setFilter(event.target.value as typeof filter)}
            >
              <option value="ALL">全部来源</option>
              <option value="REAL">真实公告</option>
              <option value="SIMULATED">模拟资料</option>
            </select>
          </div>

          {loadingClaims ? (
            <Skeleton lines={2} />
          ) : !shownClaims.length ? (
            <EmptyState title="暂无符合条件的观点" description="请切换来源筛选或新建一条研究观点。" />
          ) : (
            <ul className="record-list filmstrip-list" ref={claimList}>
              {shownClaims.map(item => (
                <li key={item.id}>
                  <button
                    type="button"
                    className="record optic-glass"
                    disabled={busy}
                    aria-pressed={item.id === selected}
                    onClick={() => {
                      setSelected(item.id);
                      setRunId("");
                    }}
                  >
                    <span className="record-title">{item.definition.text}</span>
                    <span className="record-meta-row">
                      <SourceBadge source={item.source_kind} />
                      <span className="meta">{item.subject}</span>
                      <span className="meta">{item.timing === "FIXED" ? "固定时点" : "滚动跟踪"}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="sheet review-sheet editorial-folio optic-glass" aria-busy={busy}>
          {active ? (
            <div key={active.id} className="sheet-content">
              <header className="sheet-heading">
                <div className="sheet-meta">
                  <SourceBadge source={active.source_kind} />
                  {active.source_kind === "REAL" && <span className="fc-badge">{active.subject}</span>}
                  <span className="fc-badge">
                    {active.timing === "FIXED" ? "固定截止时点" : "滚动跟踪观点"}
                  </span>
                </div>
                <h2>{run?.result?.claim_text ?? active.definition.text}</h2>

                {run?.result && (
                  <div key={run.id} className="verdict">
                    <DecisionBadge decision={run.result.decision} />
                    <span className="verdict-cutoff">
                      <ClockIcon size={13} />
                      <span>审查截止</span>
                      <time>{cutoff(run)}</time>
                    </span>
                    <span className="meta">
                      {run.version_status === "CURRENT" ? "当前最新结果" : "历史快照记录"} · {run.manifest.knowledge_release.id}
                    </span>
                  </div>
                )}
              </header>

              <div className="review-controls">
                <div className="review-controls-left">
                  {active.timing === "ROLLING" ? (
                    <label>
                      <span>审查截止日期</span>
                      <input
                        className="fc-input"
                        type="date"
                        value={date}
                        onChange={event => setDate(event.target.value)}
                      />
                    </label>
                  ) : (
                    <p className="meta">
                      固定截止日期：{active.definition.fixed_cutoff?.date ?? active.definition.fixed_cutoff?.at}（不随后续披露滚动改判）
                    </p>
                  )}
                </div>
                <div className="review-controls-right">
                  <button
                    type="button"
                    className="fc-btn fc-btn-secondary fc-btn-sm"
                    onClick={() => execute()}
                    disabled={busy || !mode || (active.timing === "ROLLING" && !date)}
                  >
                    {busy ? "审查中…" : "运行审查"}
                  </button>
                  <button
                    type="button"
                    className="fc-btn fc-btn-ghost fc-btn-sm"
                    onClick={() => execute("PUBLIC_REPLAY")}
                    disabled={busy || !mode || (active.timing === "ROLLING" && !date)}
                  >
                    <RefreshIcon size={13} />
                    <span>按历史重跑</span>
                  </button>
                </div>
              </div>

              {run ? (
                <Result
                  key={run.id}
                  run={run}
                  open={openCitation}
                  quickLook={onQuickLook}
                  pick={setRunId}
                />
              ) : (
                <EmptyState
                  title="暂无审查结果"
                  description="选择截止日期并点击“运行审查”，从公告原文中生成可核验结论。"
                />
              )}

              {history.length > 0 && (
                <div className="history">
                  <h3>历史审查快照（只读回看）</h3>
                  <ul className="timeline">
                    {history.map(item => (
                      <li key={item.id}>
                        <button
                          type="button"
                          className="timeline-item"
                          data-review-id={item.id}
                          aria-pressed={run?.id === item.id}
                          onClick={() => setRunId(item.id)}
                        >
                          <span>
                            <time>{cutoff(item)}</time>{" "}
                            <span className="meta">
                              {item.purpose === "PUBLIC_REPLAY"
                                ? "· 历史重跑"
                                : item.purpose === "CHANGE_REVIEW"
                                  ? "· 更正重审"
                                  : "· 常规审查"}
                            </span>
                          </span>
                          {item.result ? (
                            <DecisionBadge decision={item.result.decision} />
                          ) : item.error ? (
                            <StatusBadge status="FAILED" />
                          ) : item.status === "CANCELLED" ? (
                            <StatusBadge status="CANCELLED" />
                          ) : (
                            <StatusBadge status="RUNNING" />
                          )}
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          ) : (
            <div className="sheet-empty">
              {selected ? (
                <Skeleton lines={5} />
              ) : (
                <EmptyState title="请选择一条研究观点" description="从上方观点流中选择一条观点以查看审查详情与历史。" />
              )}
            </div>
          )}
        </section>
      </div>
    </>
  );
}
