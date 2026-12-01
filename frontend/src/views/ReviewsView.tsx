import { useEffect, useRef, useState } from "react";
import {
  auditStatusLabels,
  decisions,
  formatDateTime,
  formatDecimal,
  metrics,
  request,
  scopes,
  shortId,
  units,
  type Decision,
  type Location,
  type Source,
} from "../api";
import {
  ArrowRightIcon,
  ArrowUpRightIcon,
  CalendarIcon,
  ClockIcon,
  CpuIcon,
  FileTextIcon,
  PlusIcon,
  ScaleIcon,
  SearchIcon,
} from "../components/Icons";
import { AlertBanner, CopyChip, DecisionBadge, EmptyState, SourcePill } from "../components/UI";

const roles: Record<string, string> = {
  SUPPORT: "支持证据",
  REFUTE: "反驳证据",
  CONTEXT: "背景披露",
  BOTH: "正反双证",
};

const operations: Record<string, string> = {
  eq: "=",
  gt: ">",
  ge: "≥",
  lt: "<",
  le: "≤",
  mul: "×",
  div: "÷",
  add: "+",
  sub: "−",
  and: "且",
  or: "或",
  not: "取反",
};

interface Quantity {
  value: string;
  dimension: string;
  currency: string | null;
}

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
    change: {
      previous_run_id: string;
      previous_decision: Decision;
      added_facts: string[];
      removed_facts: string[];
    } | null;
  };
}

interface Claim {
  id: string;
  subject: string;
  source_kind: Source;
  timing: "FIXED" | "ROLLING";
  definition: { text: string; fixed_cutoff?: { date?: string; at?: string } };
}

interface ClaimDetail extends Claim {
  reviews: Review[];
}

function shown(value: Quantity | boolean): string {
  return typeof value === "boolean"
    ? value
      ? "成立"
      : "不成立"
    : formatDecimal(value.value) +
        (value.currency ? " " + (value.currency === "CNY" ? "元" : value.currency) : "");
}

function cutoff(item: Review) {
  return item.manifest.cutoff.date ?? item.manifest.cutoff.at ?? "—";
}

function Result({
  run,
  open,
  pick,
}: {
  run: Review;
  open: (place: Location) => void;
  pick: (id: string) => void;
}) {
  if (!run.result) {
    return run.error ? (
      <div className="result-section">
        <AlertBanner message={run.error.message} />
      </div>
    ) : (
      <p className="sheet-empty" role="status">
        {run.status === "CANCELLED" ? "已取消" : "审查中…"}
      </p>
    );
  }

  const result = run.result;
  const change = result.change;

  return (
    <div className="result">
      {change && change.previous_decision !== result.decision && (
        <section className="result-section">
          <h3>前后裁决变化</h3>
          <div className="outcome-comparison">
            <button
              type="button"
              className="link-button"
              onClick={() => pick(change.previous_run_id)}
            >
              {decisions[change.previous_decision]}
            </button>
            <ArrowRightIcon size={14} className="muted" />
            <DecisionBadge decision={result.decision} />
          </div>
        </section>
      )}

      {result.checks.length > 0 && (
        <div className="result-section">
          <h3>核验台账</h3>
          <div className="calculations">
            {result.checks.map((check, i) => (
              <div key={i} className="calc-card">
                <div className="calc-card-header">
                  <span>
                    {check.original ? (
                      <>
                        原刊载披露 {formatDecimal(check.original.value)}{" "}
                        {units[check.original.unit] ?? check.original.unit} ·{" "}
                        {auditStatusLabels[check.original.audit_status] ?? "审计状态未知"}
                      </>
                    ) : (
                      check.rule
                    )}
                  </span>
                  <span
                    className="pill"
                    style={{
                      color: check.result ? "var(--emerald)" : "var(--crimson)",
                      borderColor: check.result ? "var(--emerald-border)" : "var(--crimson-border)",
                      background: check.result ? "var(--emerald-bg)" : "var(--crimson-bg)",
                    }}
                  >
                    {check.result ? "校验通过" : "校验未通过"}
                  </span>
                </div>
                <div className="calc-card-body">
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
                    <p className="meta">
                      前置观点 {check.claim_id} · {check.result ? "前提成立" : "前提未成立"}
                    </p>
                  )}
                  {check.condition && <p className="meta">{check.condition}</p>}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {result.evidence.length > 0 && (
        <div className="result-section">
          <h3>公告原文引证</h3>
          <ul className="details-list excerpts">
            {result.evidence.map(item => (
              <li key={item.fact_id} data-role={item.role}>
                <blockquote>{item.text}</blockquote>
                <button
                  type="button"
                  className="citation"
                  data-citation-id={item.fact_id}
                  onClick={() =>
                    open({
                      document: item.document_id,
                      version: item.parse_version,
                      page: item.page,
                      start: item.start,
                      end: item.end,
                    })
                  }
                >
                  <FileTextIcon size={14} />
                  <span>{item.title}</span>
                  <span className="citation-page">
                    {roles[item.role] ?? item.role} · 第 {item.page} 页{" "}
                    <ArrowUpRightIcon size={13} />
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {result.missing.length > 0 && (
        <div className="result-section">
          <h3>待补证材料</h3>
          <ul>
            {result.missing.map(item => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </div>
      )}

      <details className="result-section details">
        <summary>卷宗存证详情与运行轨迹</summary>
        <div className="inline-details">
          <div className="actions" style={{ marginBottom: "0.65rem" }}>
            <CopyChip label="运行" value={run.id} />
            <CopyChip label="快照" value={run.snapshot_id} />
            <span className="pill">{run.mode}</span>
            <span className="pill">
              {run.version_status === "CURRENT" ? "现行版本" : "历史快照"}
            </span>
          </div>
          <div className="meta-grid">
            <p className="meta">
              资料数量：{run.manifest.documents.length} 份
              {run.manifest.documents.some(doc => doc.post_collected) ? "（含事后补采）" : ""}
            </p>
            <p className="meta">
              知识版本：{run.manifest.knowledge_release.id} · 观点 v{result.claim_version}
            </p>
            <p className="meta">执行配置：{result.execution_config}</p>
            {change && (change.added_facts.length > 0 || change.removed_facts.length > 0) && (
              <p className="meta hash">
                新增证据 {change.added_facts.join("、") || "无"} · 移出{" "}
                {change.removed_facts.join("、") || "无"}
              </p>
            )}
          </div>
          {run.tool_calls?.length ? (
            <div style={{ marginTop: "0.75rem" }}>
              <p className="meta" style={{ fontWeight: 700, marginBottom: "0.35rem" }}>
                <CpuIcon size={13} style={{ verticalAlign: "-2px", marginRight: "0.3rem" }} />
                MCP / 智能体工具调用记录
              </p>
              <ul>
                {run.tool_calls.map(call => (
                  <li key={call.id} className="meta">
                    {call.tool} · {formatDateTime(call.called_at)} · {call.outcome.fact_ids.length} 项证据
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      </details>
    </div>
  );
}

export function ReviewsView({
  mode,
  revision,
  target,
  openCitation,
}: {
  mode: string;
  revision: number;
  target: { claim: string; run: string } | null;
  openCitation: (place: Location) => void;
}) {
  const [claims, setClaims] = useState<Claim[]>([]);
  const [selected, setSelected] = useState("");
  const [detail, setDetail] = useState<ClaimDetail | null>(null);
  const [filter, setFilter] = useState<Source | "ALL">("ALL");
  const [search, setSearch] = useState("");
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

  const query = search.trim().toLowerCase();
  const shownClaims = claims.filter(item => {
    const matchesSource = filter === "ALL" || item.source_kind === filter;
    const matchesSearch =
      !query ||
      item.definition.text.toLowerCase().includes(query) ||
      item.subject.toLowerCase().includes(query);
    return matchesSource && matchesSearch;
  });

  useEffect(() => {
    const list = claimList.current;
    const item = list?.querySelector('[aria-pressed="true"]');
    if (!list || !item || list.scrollWidth <= list.clientWidth) return;
    const viewport = list.getBoundingClientRect();
    const itemBounds = item.getBoundingClientRect();
    const offset =
      itemBounds.left < viewport.left
        ? itemBounds.left - viewport.left
        : Math.max(0, itemBounds.right - viewport.right);
    if (offset) list.scrollLeft += offset;
  }, [selected, filter, search, claims.length]);

  useEffect(() => {
    let alive = true;
    request<Claim[]>("/api/claims").then(
      items => {
        if (!alive) return;
        setClaims(items);
        setSelected(
          current => current || items.find(item => item.id === "sample-c5")?.id || items[0]?.id || "",
        );
      },
      problem => {
        if (alive) setError(problem.message);
      },
    );
    return () => {
      alive = false;
    };
  }, [revision]);

  useEffect(() => {
    if (!selected) return;
    let alive = true;
    request<ClaimDetail>("/api/claims/" + selected).then(
      item => {
        if (alive) setDetail(item);
      },
      problem => {
        if (alive) setError(problem.message);
      },
    );
    return () => {
      alive = false;
    };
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
      item => {
        if (alive) setStoredRun(item);
      },
      problem => {
        if (alive) setError(problem.message);
      },
    );
    return () => {
      alive = false;
    };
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
      setSearch("");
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
      <div className="section-title">
        <div className="section-title-group">
          <span className="section-kicker">第一版 · EDITION 01 · THESIS AUDIT</span>
          <h1>观点审查</h1>
          <p className="section-subtitle">
            头版专题：按指定截止日核验公司公告披露、财务口径换算与历史快照存证
          </p>
        </div>
        <button
          type="button"
          className={create ? "secondary section-action" : "section-action"}
          aria-expanded={create}
          onClick={() => setCreate(!create)}
        >
          {!create && <PlusIcon size={14} />}
          <span>{create ? "取消" : "新建观点"}</span>
        </button>
      </div>

      {create && (
        <form className="entry-form" onSubmit={addClaim}>
          <div className="form-header">
            <div>
              <h2 style={{ fontFamily: "var(--font-serif)", fontSize: "1.08rem", fontWeight: 800 }}>
                刊登新研究观点
              </h2>
              <p className="meta">绑定标的证券代码、财务口径阈值与追踪时点方式</p>
            </div>
          </div>
          <label>
            观点陈述
            <textarea
              name="text"
              rows={2}
              minLength={3}
              maxLength={1000}
              placeholder="例如：跟踪观典防务 2024 年度最新披露的营业总收入是否超过 1 亿元。"
              required
            />
          </label>
          <div className="form-grid">
            <label>
              公司代码
              <input name="subject" placeholder="688287" required />
            </label>
            <label>
              资料来源
              <select name="source">
                <option value="REAL">真实公告</option>
                <option value="SIMULATED">模拟资料</option>
              </select>
            </label>
            <label>
              财务指标
              <select name="metric">
                {Object.entries(metrics).map(([key, label]) => (
                  <option key={key} value={key}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <label>
              合并范围
              <select name="scope">
                {Object.entries(scopes).map(([key, label]) => (
                  <option key={key} value={key}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <label>
              起始日期
              <input type="date" name="start" required />
            </label>
            <label>
              结束日期
              <input type="date" name="end" required />
            </label>
            <label>
              比较条件
              <select name="operator">
                {["gt", "ge", "eq", "lt", "le"].map(op => (
                  <option key={op} value={op}>
                    {operations[op]}
                  </option>
                ))}
              </select>
            </label>
            <label>
              阈值数值
              <input name="value" inputMode="decimal" placeholder="1.00" required />
            </label>
            <label>
              单位
              <select name="unit">
                {Object.entries(units).map(([key, label]) => (
                  <option key={key} value={key}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <label>
              日期方式
              <select value={timing} onChange={event => setTiming(event.target.value)}>
                <option value="ROLLING">滚动跟踪</option>
                <option value="FIXED">固定时点</option>
              </select>
            </label>
            {timing === "FIXED" && (
              <label>
                固定截止日期
                <input type="date" name="fixed" required />
              </label>
            )}
          </div>
          <div className="actions">
            <button type="submit" disabled={busy}>
              保存观点
            </button>
          </div>
        </form>
      )}

      {error && <AlertBanner message={error} />}

      <div className="edition-spread">
        <div className="spread-left">
          <div className="page-folio-head">
            <strong>左版 · PAGE A</strong>
            <span>观点索引与审验台</span>
          </div>

          <section className="rail">
            <div className="rail-heading">
              <h2>头版索引 · {shownClaims.length}</h2>
              <select
                aria-label="观点来源"
                value={filter}
                onChange={event => setFilter(event.target.value as typeof filter)}
              >
                <option value="ALL">全部来源</option>
                <option value="REAL">真实公告</option>
                <option value="SIMULATED">模拟资料</option>
              </select>
            </div>
            <div className="rail-toolbar">
              <div className="search-box">
                <SearchIcon size={13} />
                <input
                  type="search"
                  aria-label="筛选观点"
                  placeholder="检索题录或代码…"
                  value={search}
                  onChange={event => setSearch(event.target.value)}
                />
              </div>
            </div>
            {!shownClaims.length && <p className="empty">暂无观点</p>}
            <ul className="record-list" ref={claimList}>
              {shownClaims.map((item, idx) => (
                <li key={item.id}>
                  <button
                    type="button"
                    className="record"
                    disabled={busy}
                    aria-pressed={item.id === selected}
                    onClick={() => {
                      setSelected(item.id);
                      setRunId("");
                    }}
                  >
                    <div className="record-index-row">
                      <span className="record-num">{String(idx + 1).padStart(2, "0")}</span>
                      <div className="record-badges">
                        <SourcePill source={item.source_kind} />
                        <span className="pill">
                          {item.timing === "FIXED" ? "固定" : "滚动"}
                        </span>
                      </div>
                    </div>
                    <span className="record-title">{item.definition.text}</span>
                  </button>
                </li>
              ))}
            </ul>
          </section>

          {active && (
            <div className="aside-box">
              <div className="aside-box-title">
                <ScaleIcon size={13} />
                <span>审验操作台</span>
              </div>
              <div className="review-controls">
                {active.timing === "ROLLING" ? (
                  <label>
                    截止日期
                    <input
                      type="date"
                      value={date}
                      onChange={event => setDate(event.target.value)}
                    />
                  </label>
                ) : (
                  <div className="pill" style={{ width: "fit-content" }}>
                    <ClockIcon size={13} />
                    <span>
                      固定日期 {active.definition.fixed_cutoff?.date ?? active.definition.fixed_cutoff?.at}
                    </span>
                  </div>
                )}
                <div className="actions">
                  <button
                    type="button"
                    disabled={busy || !mode || (active.timing === "ROLLING" && !date)}
                    onClick={() => execute()}
                  >
                    {busy ? "审查中…" : "运行审查"}
                  </button>
                  <button
                    type="button"
                    className="secondary"
                    disabled={busy || !mode || (active.timing === "ROLLING" && !date)}
                    onClick={() => execute("PUBLIC_REPLAY")}
                  >
                    按历史重跑
                  </button>
                </div>
              </div>
            </div>
          )}

          {history.length > 0 && (
            <div className="history" style={{ borderTop: 0, paddingTop: 0 }}>
              <h3>往期追踪时间轴 ({history.length})</h3>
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
                            ? "历史重跑"
                            : item.purpose === "CHANGE_REVIEW"
                              ? "更正重审"
                              : "常规审查"}
                        </span>
                      </span>
                      <DecisionBadge
                        decision={item.result?.decision}
                        label={
                          item.result
                            ? decisions[item.result.decision]
                            : item.error
                              ? "运行失败"
                              : item.status === "CANCELLED"
                                ? "已取消"
                                : "审查中"
                        }
                      />
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>

        <div className="spread-crease" aria-hidden="true">
          <span>明证报 · 第一版</span>
        </div>

        <div className="spread-right">
          <div className="page-folio-head">
            <strong>右版 · PAGE B</strong>
            <span>头版裁决与举证正文</span>
          </div>

          <section className="sheet review-sheet" aria-busy={busy}>
            {active ? (
              <div key={active.id} className="sheet-content">
                <header className="sheet-heading">
                  <div className="sheet-meta">
                    <SourcePill source={active.source_kind} />
                    {active.source_kind === "REAL" && (
                      <span className="pill mono">{active.subject}</span>
                    )}
                    <span className="pill">
                      {active.timing === "FIXED" ? "固定时点观点" : "滚动跟踪观点"}
                    </span>
                  </div>
                  <h2>{run?.result?.claim_text ?? active.definition.text}</h2>
                  {run?.result && (
                    <div key={run.id} className="verdict">
                      <DecisionBadge strong decision={run.result.decision} />
                      <span
                        className="meta"
                        style={{ display: "inline-flex", alignItems: "center", gap: "0.3rem" }}
                      >
                        <CalendarIcon size={13} />
                        截至 <time>{cutoff(run)}</time>
                      </span>
                      <span className="pill mono">
                        {shortId(run.manifest.knowledge_release.id, 26)}
                      </span>
                    </div>
                  )}
                </header>

                {run ? (
                  <Result key={run.id} run={run} open={openCitation} pick={setRunId} />
                ) : (
                  <div style={{ paddingTop: "1rem" }}>
                    <EmptyState
                      icon={<ScaleIcon size={20} />}
                      title="暂无审查结果"
                      description="在左侧审验操作台选定截止日期并运行审查，系统将抽取公告原文并生成核验台账。"
                    />
                  </div>
                )}
              </div>
            ) : selected ? (
              <p className="sheet-empty">读取中…</p>
            ) : (
              <EmptyState
                icon={<ScaleIcon size={20} />}
                title="暂无观点"
                description="点击右上角「新建观点」刊登首条可回溯的财务研究观点。"
              />
            )}
          </section>
        </div>
      </div>
    </>
  );
}
