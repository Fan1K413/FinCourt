import { useCallback, useEffect, useState } from "react";
import { decisions, request, shortId, type Decision, type Location } from "../api";
import {
  CheckCircleIcon,
  CpuIcon,
  DownloadIcon,
  LockIcon,
  NetworkIcon,
  RefreshIcon,
} from "../components/Icons";
import { EvidenceLink, TransferRecord, type EvidenceSpan, type TransferProjection } from "../components/TransferRecord";
import { AlertBanner, CopyChip, DecisionBadge, EmptyState, PatchStepper } from "../components/UI";

type Stage = "signing" | "termination" | "clarification";
type Kind = "review" | "question" | "replay";

interface CaseStatus {
  title: string;
  stage_labels?: Partial<Record<Stage, string>>;
  next_stage: Stage | null;
  history: { as_of: string; event_type: string }[];
}

interface DossierEntry {
  id: string;
  portfolio_id: string;
  rationale: string;
}

type AssetModality = "ledger" | "receipt";

interface DossierAsset {
  id: string;
  title: string;
  published_date: string;
}

interface RunResult {
  decision: Decision;
  reason: string;
  capacity: {
    planned: { value: string; citation: EvidenceSpan | null };
    actual: { status: string; citation: EvidenceSpan | null };
  };
  transfer: TransferProjection | null;
  clarification: { speaker: string; citation: EvidenceSpan } | null;
  settlement?: {
    status: "CREDITED" | "UNVERIFIED";
    evidence: { modality: AssetModality; row: number | null; citation: EvidenceSpan }[];
  };
  execution_config?: string;
}

interface Run {
  id: string;
  kind: Kind;
  status: "RUNNING" | "SUCCEEDED" | "FAILED" | "CANCELLED";
  mode: "fixture" | "live";
  cutoff: string;
  release_id: string;
  question: string | null;
  comparison_id: string | null;
  snapshot: {
    id: string;
    portfolio: string;
    review: {
      holdings: { code: string; name: string; weight_percent: number; related: boolean }[];
      affected_weight_percent: number;
      related_weight_percent: number;
      relationship_state: "SIGNED" | "TERMINATED";
      review: { thesis: string; previous_decision: Decision | null; evidence_id: string };
      events: { title: string; citation: EvidenceSpan }[];
    };
  };
  result: RunResult | { message: string } | null;
  tool_calls?: { id: string; tool: string }[];
}

interface Patch {
  id: string;
  base_release: string;
  status:
    | "DRAFT"
    | "READY_FOR_REVIEW"
    | "APPROVED"
    | "PUBLISHED"
    | "VALIDATION_FAILED"
    | "REJECTED";
  validation_stale?: boolean;
  validation: {
    checks: { id: string; passed: boolean }[];
    new_case_error: { message: string } | null;
  } | null;
}

interface DossierView extends DossierEntry {
  runs: Run[];
  patch: Patch | null;
  active_release: string;
  assets: DossierAsset[];
}

interface Dossiers {
  portfolios: { id: string; name: string }[];
  default_question: string;
  dossiers: DossierEntry[];
  mode: "fixture" | "live";
}

const endpoint = "/api/lithium-dossiers";
const sourceEndpoint = "/api/lithium-case";

const stageLabels: Record<Stage, string> = {
  signing: "导入签署公告",
  termination: "导入终止公告并重审",
  clarification: "导入补充说明",
};

const stagePipelineOrder: { key: Stage; eventType: string; title: string }[] = [
  { key: "signing", eventType: "SIGNED", title: "1. 签署合资协议" },
  { key: "termination", eventType: "TERMINATED", title: "2. 终止公告重审" },
  { key: "clarification", eventType: "CLARIFIED", title: "3. 补充说明回放" },
];

const runLabels: Record<Kind, string> = {
  review: "公告重审",
  question: "股权转让追问",
  replay: "同资料复跑",
};

const patchLabels: Record<Patch["status"], string> = {
  DRAFT: "草稿",
  READY_FOR_REVIEW: "待审批",
  APPROVED: "已批准",
  PUBLISHED: "已发布",
  VALIDATION_FAILED: "验证失败",
  REJECTED: "已拒绝",
};

export function LithiumView({
  visible,
  openCitation,
  onImport,
}: {
  visible: boolean;
  openCitation: (target: Location) => void;
  onImport: () => void;
}) {
  const [sources, setSources] = useState<CaseStatus | null>(null);
  const [overview, setOverview] = useState<Dossiers | null>(null);
  const [view, setView] = useState<DossierView | null>(null);
  const [selected, setSelected] = useState<Run | null>(null);
  const [portfolio, setPortfolio] = useState<string | null>(null);
  const [rationale, setRationale] = useState("");
  const [question, setQuestion] = useState<string | null>(null);
  const [assetModality, setAssetModality] = useState<AssetModality>("ledger");
  const [token, setToken] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(async (id?: string) => {
    const [caseStatus, next] = await Promise.all([
      request<CaseStatus>(sourceEndpoint),
      request<Dossiers>(endpoint),
    ]);
    setSources(caseStatus);
    setOverview(next);
    const active = id ?? next.dossiers[0]?.id;
    if (active) setView(await request<DossierView>(endpoint + "/" + active));
  }, []);

  useEffect(() => {
    if (visible) refresh(view?.id).catch(problem => setError(problem.message));
  }, [visible, refresh, view?.id]);

  async function perform(action: () => Promise<void>) {
    setBusy(true);
    setError("");
    try {
      await action();
    } catch (problem) {
      setError((problem as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const path = view && endpoint + "/" + view.id;
  const run = selected ?? view?.runs.at(-1);
  const result = run?.result && "decision" in run.result ? run.result : null;
  const patch = view?.patch;
  const patchBaseChanged = Boolean(patch && view && patch.base_release !== view.active_release);
  const canValidate =
    patch &&
    !patchBaseChanged &&
    (patch.validation_stale || ["DRAFT", "VALIDATION_FAILED"].includes(patch.status));
  const canAdvancePatch = patch && !patchBaseChanged && !patch.validation_stale;
  const patchStatus =
    patch &&
    (patchBaseChanged && !["PUBLISHED", "REJECTED"].includes(patch.status)
      ? "基准版本已变化"
      : patch.validation_stale
        ? "待重新验证"
        : patchLabels[patch.status]);
  const latestReview = [...(view?.runs ?? [])]
    .reverse()
    .find(item => item.kind === "review" && item.status === "SUCCEEDED");
  const original = run?.comparison_id && view?.runs.find(item => item.id === run.comparison_id);
  const stage = sources?.next_stage;
  const selectedPortfolio = portfolio ?? overview?.portfolios[0]?.id ?? "";
  const questionText = question ?? overview?.default_question ?? "";
  const cutoff =
    [
      sources?.history.at(-1)?.as_of ?? "",
      ...(view?.assets ?? []).map(asset => asset.published_date),
    ]
      .sort()
      .at(-1) || undefined;
  const canReview = Boolean(view && cutoff);
  const canQuestion = Boolean(
    view && sources?.history.some(item => item.event_type === "TERMINATED"),
  );
  const evidence = run?.snapshot.review.events.find(
    item => item.citation.id === run.snapshot.review.review.evidence_id,
  );

  async function start(body: {
    kind: Kind;
    as_of?: string;
    question?: string;
    comparison_id?: string;
  }) {
    if (!path || !view) return;
    const latest = await request<Run>(path + "/runs", body);
    setSelected(latest);
    setView(await request<DossierView>(path));
  }

  async function importStage(next: Stage) {
    const updated = await request<CaseStatus>(sourceEndpoint + "/" + next, {});
    setSources(updated);
    onImport();
    const date = updated.history.at(-1)?.as_of;
    if (date) await start({ kind: "review", as_of: date });
  }

  async function uploadAsset(form: HTMLFormElement) {
    if (!path) return;
    await request<DossierAsset>(path + "/assets/" + assetModality, new FormData(form));
    form.reset();
    setView(await request<DossierView>(path));
    onImport();
  }

  async function changePatch(action: "validate" | "approve" | "publish") {
    if (!patch || !path) return;
    try {
      await request(
        "/api/ontology-patches/" + patch.id + "/" + action,
        {},
        action === "validate" ? undefined : { Authorization: "Bearer " + token },
      );
    } catch (problem) {
      await request<DossierView>(path).then(setView, () => {});
      throw problem;
    }
    setView(await request<DossierView>(path));
  }

  return (
    <>
      <div className="section-title">
        <div className="section-title-group">
          <span className="section-kicker">第四版 · EDITION 04 · SUPPLY CHAIN SPECIAL</span>
          <h1>产业链案卷</h1>
          <p className="section-subtitle">
            专题调查报道：追踪合资项目连载披露、组合权重风险暴露与多模态付款核验
          </p>
        </div>
        {overview && (
          <span className="pill">
            <NetworkIcon size={13} />
            <span>{overview.mode === "live" ? "Nexent 实时取证" : "离线 Fixture"}</span>
          </span>
        )}
      </div>

      {error && <AlertBanner message={error} />}

      <div className="edition-spread dossier-layout">
        <div className="spread-left">
          <div className="page-folio-head">
            <strong>左版 · PAGE A</strong>
            <span>案卷建档与连载控制</span>
          </div>

          <aside className="rail">
            <div className="rail-heading">
              <h2>专刊案卷期号</h2>
            </div>
            {overview && (
              <div className="rail-toolbar">
                {overview.dossiers.length > 0 && (
                  <label className="dossier-field">
                    选定案卷
                    <select
                      value={view?.id ?? ""}
                      disabled={busy}
                      onChange={event => {
                        const id = event.target.value;
                        perform(async () => {
                          setSelected(null);
                          await refresh(id);
                        });
                      }}
                    >
                      {overview.dossiers.map(entry => (
                        <option key={entry.id} value={entry.id}>
                          {entry.rationale}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
              </div>
            )}
            {overview && (
              <>
                {!view?.runs.length && <p className="empty">暂无审查记录</p>}
                <ul className="record-list">
                  {view?.runs.map((item, idx) => (
                    <li key={item.id}>
                      <button
                        type="button"
                        className="record"
                        aria-pressed={item.id === run?.id}
                        disabled={busy}
                        onClick={() =>
                          perform(async () =>
                            setSelected(await request<Run>(path + "/runs/" + item.id)),
                          )
                        }
                      >
                        <div className="record-index-row">
                          <span className="record-num">{String(idx + 1).padStart(2, "0")}</span>
                          <time className="meta mono-num" dateTime={item.cutoff}>
                            {item.cutoff}
                          </time>
                        </div>
                        <span className="record-title">{runLabels[item.kind]}</span>
                        <div className="record-badges">
                          <span className="pill mono">
                            {item.status === "SUCCEEDED" ? shortId(item.release_id, 12) : "未完成"}
                          </span>
                        </div>
                      </button>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </aside>

          {sources && (
            <div className="aside-box">
              <div className="aside-box-title">
                <NetworkIcon size={13} />
                <span>连载公告推演</span>
              </div>
              <div className="stage-pipeline" style={{ gridTemplateColumns: "minmax(0, 1fr)" }} aria-label="产业链连载进度">
                {stagePipelineOrder.map((step, idx) => {
                  const historyEntry = sources.history.find(
                    h => h.event_type === step.eventType,
                  );
                  const state = historyEntry
                    ? "done"
                    : stage === step.key
                      ? "next"
                      : "pending";
                  return (
                    <div key={step.key} className="stage-step" style={{ borderLeft: 0, borderTop: idx ? "1px solid var(--rule-hairline)" : 0 }} data-state={state}>
                      <span className="stage-index">
                        {historyEntry ? <CheckCircleIcon size={13} /> : idx + 1}
                      </span>
                      <div>
                        <div style={{ fontWeight: 700 }}>{step.title}</div>
                        <div className="meta">
                          {historyEntry ? historyEntry.as_of : "未导入"}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {view && (
                <div className="dossier-actions">
                  {stage && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => perform(() => importStage(stage))}
                    >
                      {sources?.stage_labels?.[stage] ?? stageLabels[stage]}
                    </button>
                  )}
                  {canReview && (
                    <button
                      type="button"
                      className="secondary"
                      disabled={busy}
                      onClick={() => perform(() => start({ kind: "review", as_of: cutoff }))}
                    >
                      <RefreshIcon size={13} />
                      <span>重审当前公告</span>
                    </button>
                  )}
                  {busy && (
                    <span className="meta" role="status">
                      处理中…
                    </span>
                  )}
                </div>
              )}
            </div>
          )}

          {overview && (
            <details className="details aside-box" open={!view || undefined}>
              <summary>建立新案卷</summary>
              <form
                className="dossier-form"
                onSubmit={event => {
                  event.preventDefault();
                  perform(async () => {
                    const entry = await request<DossierEntry>(endpoint, {
                      portfolio_id: selectedPortfolio,
                      rationale,
                    });
                    setSelected(null);
                    setRationale("");
                    await refresh(entry.id);
                  });
                }}
              >
                <label className="dossier-field">
                  模拟组合
                  <select
                    value={selectedPortfolio}
                    onChange={event => setPortfolio(event.target.value)}
                  >
                    {overview.portfolios.map(item => (
                      <option key={item.id} value={item.id}>
                        {item.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="dossier-field">
                  我的跟踪理由
                  <textarea
                    required
                    minLength={3}
                    maxLength={600}
                    placeholder="例如：双方仍按原合资协议推进项目。"
                    value={rationale}
                    onChange={event => setRationale(event.target.value)}
                    rows={2}
                  />
                </label>
                <button
                  type="submit"
                  disabled={busy || !selectedPortfolio || rationale.trim().length < 3}
                >
                  保存案卷
                </button>
              </form>
            </details>
          )}

          {canQuestion && (
            <form
              className="aside-box dossier-form"
              onSubmit={event => {
                event.preventDefault();
                perform(() =>
                  start({ kind: "question", as_of: cutoff, question: questionText }),
                );
              }}
            >
              <label className="dossier-field">
                追问股权转让
                <input
                  value={questionText}
                  onChange={event => setQuestion(event.target.value)}
                  required
                  minLength={3}
                  maxLength={400}
                />
              </label>
              <button
                type="submit"
                disabled={busy || questionText.trim().length < 3}
              >
                核对交割和到账
              </button>
            </form>
          )}

          {canQuestion && (
            <details className="details aside-box" data-dossier-assets>
              <summary>补充模拟凭证（CSV 流水 / PNG 到账回单）</summary>
              <form
                className="dossier-form"
                onSubmit={event => {
                  event.preventDefault();
                  const form = event.currentTarget;
                  perform(() => uploadAsset(form));
                }}
              >
                <label className="dossier-field">
                  凭证类型
                  <select
                    value={assetModality}
                    disabled={busy}
                    onChange={event =>
                      setAssetModality(event.target.value as AssetModality)
                    }
                  >
                    <option value="ledger">付款流水 CSV</option>
                    <option value="receipt">到账扫描件 PNG</option>
                  </select>
                </label>
                <label className="dossier-field">
                  文件
                  <input
                    key={assetModality}
                    type="file"
                    name="file"
                    accept={
                      assetModality === "ledger" ? ".csv,text/csv" : ".png,image/png"
                    }
                    required
                  />
                </label>
                <button type="submit" disabled={busy}>
                  导入模拟凭证
                </button>
              </form>
              {view?.assets.length ? (
                <ul className="details-list" style={{ marginTop: "0.75rem" }}>
                  {view.assets.map(asset => (
                    <li key={asset.id} className="pill">
                      <span>{asset.title}</span>
                      <time className="meta">{asset.published_date}</time>
                    </li>
                  ))}
                </ul>
              ) : null}
            </details>
          )}

          {patch && (
            <div className="aside-box" data-dossier-patch={patch.status}>
              <div className="comparison-heading">
                <h3 style={{ fontFamily: "var(--font-serif)", fontSize: "0.98rem" }}>股权转让知识补丁</h3>
                <span className="decision">{patchStatus}</span>
              </div>
              <p className="meta">约定对价 · 交割状态 · 到账状态</p>
              <PatchStepper
                status={patch.status}
                stale={patch.validation_stale}
                baseChanged={patchBaseChanged}
              />
              {patch.validation?.new_case_error && (
                <AlertBanner message={patch.validation.new_case_error.message} />
              )}
              {patch.validation && (
                <details className="details inline-details" style={{ marginBottom: "0.75rem" }}>
                  <summary>回归检查（{patch.validation.checks.length} 项）</summary>
                  <ul className="regression-list">
                    {patch.validation.checks.map(check => (
                      <li key={check.id}>
                        <span>{check.id}</span>
                        <span
                          className="pill"
                          style={{
                            color: check.passed ? "var(--emerald)" : "var(--crimson)",
                            background: check.passed
                              ? "var(--emerald-bg)"
                              : "var(--crimson-bg)",
                          }}
                        >
                          {check.passed ? "通过" : "失败"}
                        </span>
                      </li>
                    ))}
                  </ul>
                </details>
              )}
              <div className="actions">
                {canValidate && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => perform(() => changePatch("validate"))}
                  >
                    {patch.validation_stale ? "重新验证补丁" : "验证补丁"}
                  </button>
                )}
                {canAdvancePatch &&
                  ["READY_FOR_REVIEW", "APPROVED"].includes(patch.status) && (
                    <label className="dossier-field" style={{ maxWidth: "16rem" }}>
                      <span style={{ display: "inline-flex", alignItems: "center", gap: "0.3rem" }}>
                        <LockIcon size={12} /> 维护者口令
                      </span>
                      <input
                        type="password"
                        autoComplete="off"
                        value={token}
                        onChange={event => setToken(event.target.value)}
                      />
                    </label>
                  )}
                {canAdvancePatch && patch.status === "READY_FOR_REVIEW" && (
                  <button
                    type="button"
                    disabled={busy || !token}
                    onClick={() => perform(() => changePatch("approve"))}
                  >
                    批准补丁
                  </button>
                )}
                {canAdvancePatch && patch.status === "APPROVED" && (
                  <button
                    type="button"
                    disabled={busy || !token}
                    onClick={() => perform(() => changePatch("publish"))}
                  >
                    发布知识版本
                  </button>
                )}
              </div>
            </div>
          )}

          {latestReview && view && latestReview.release_id !== view.active_release && (
            <div className="aside-box">
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  perform(() =>
                    start({ kind: "replay", comparison_id: latestReview.id }),
                  )
                }
              >
                <RefreshIcon size={13} />
                <span>用原资料复跑</span>
              </button>
            </div>
          )}
        </div>

        <div className="spread-crease" aria-hidden="true">
          <span>明证报 · 第四版</span>
        </div>

        <div className="spread-right">
          <div className="page-folio-head">
            <strong>右版 · PAGE B</strong>
            <span>专刊调查正文与持仓暴露</span>
          </div>

          <section className="sheet" aria-busy={busy || !sources}>
            <header className="sheet-heading">
              <div className="sheet-meta">
                <span className="pill">真实公告 · 模拟持仓</span>
                {view && (
                  <span className="pill mono">当前版本 {shortId(view.active_release, 20)}</span>
                )}
              </div>
              <h2>{sources?.title ?? "投研案卷"}</h2>
              {view && <p className="meta">{view.rationale}</p>}
            </header>

            {run?.result && "message" in run.result && (
              <div className="result-section">
                <AlertBanner message={run.result.message} />
              </div>
            )}

            {run && result ? (
              <div className="result-section" style={{ borderTop: 0 }} data-run-kind={run.kind}>
                <div className="sheet-meta" style={{ marginBottom: "0.65rem" }}>
                  <span>
                    截至 <time dateTime={run.cutoff}>{run.cutoff}</time> 日终
                  </span>
                  <CopyChip label="知识版本" value={run.release_id} />
                  <CopyChip label="快照" value={run.snapshot.id} />
                </div>

                <div className="comparison-heading">
                  <h3>{run.question ?? run.snapshot.review.review.thesis}</h3>
                  <div className="outcome-comparison">
                    {run.kind !== "question" &&
                      run.snapshot.review.review.previous_decision && (
                        <>
                          <DecisionBadge
                            decision={run.snapshot.review.review.previous_decision}
                          />
                          <span aria-hidden="true">→</span>
                        </>
                      )}
                    <DecisionBadge decision={result.decision} />
                  </div>
                </div>

                <p>{result.reason}</p>
                {evidence && (
                  <div style={{ marginTop: "0.5rem" }}>
                    <EvidenceLink
                      span={evidence.citation}
                      label={evidence.title}
                      open={openCitation}
                    />
                  </div>
                )}

                <div className="agreement-facts">
                  <dl className="amount-slip">
                    <dt>规划产能</dt>
                    <dd>{result.capacity.planned.value}</dd>
                    {result.capacity.planned.citation && (
                      <dd>
                        <EvidenceLink
                          span={result.capacity.planned.citation}
                          label="规划原文"
                          open={openCitation}
                        />
                      </dd>
                    )}
                  </dl>
                  <dl className="amount-slip">
                    <dt>实际投产</dt>
                    <dd>{result.capacity.actual.status}</dd>
                    {result.capacity.actual.citation && (
                      <dd>
                        <EvidenceLink
                          span={result.capacity.actual.citation}
                          label="生产情况"
                          open={openCitation}
                        />
                      </dd>
                    )}
                  </dl>
                </div>

                <h3 style={{ marginTop: "1rem" }}>{run.snapshot.portfolio}</h3>
                <ul className="details-list">
                  {run.snapshot.review.holdings.map(holding => (
                    <li
                      key={holding.code}
                      className="lithium-holding"
                      data-related={holding.related}
                    >
                      <div>
                        <strong>{holding.name}</strong>{" "}
                        <span className="meta mono-num">{holding.code}</span>
                      </div>
                      <span
                        className="pill"
                        style={
                          holding.related
                            ? {
                                color: "var(--crimson)",
                                background: "var(--crimson-bg)",
                                borderColor: "var(--crimson-border)",
                              }
                            : undefined
                        }
                      >
                        {holding.related ? "协议方" : "无直接关系"}
                      </span>
                      <div className="weight-bar-track" aria-hidden="true">
                        <div
                          className="weight-bar-fill"
                          style={{
                            width: `${Math.min(100, Math.max(2, holding.weight_percent))}%`,
                          }}
                        />
                      </div>
                      <strong className="holding-weight">{holding.weight_percent}%</strong>
                    </li>
                  ))}
                </ul>

                {run.snapshot.review.affected_weight_percent > 0 && (
                  <div className="alert-banner warning" style={{ marginTop: "0.85rem", marginBottom: 0 }}>
                    <span>
                      终止事项涉及持仓权重合计{" "}
                      <strong>{run.snapshot.review.affected_weight_percent}%</strong>
                    </span>
                  </div>
                )}

                {result.clarification && (
                  <div className="dossier-note">
                    <h3>{result.clarification.speaker}的补充说明</h3>
                    <blockquote>{result.clarification.citation.text}</blockquote>
                    <EvidenceLink
                      span={result.clarification.citation}
                      label="说明原文"
                      open={openCitation}
                    />
                  </div>
                )}

                {original && (
                  <div
                    className="dossier-note"
                    data-snapshot-match={run.snapshot.id === original.snapshot.id}
                  >
                    <h3>同一资料复跑对照</h3>
                    <p className="meta">
                      资料快照 {shortId(run.snapshot.id, 12)} · 截止 {run.cutoff}
                    </p>
                    <p className="meta">
                      知识版本 {shortId(original.release_id, 12)} →{" "}
                      {shortId(run.release_id, 12)}
                    </p>
                    <p>
                      {result.transfer
                        ? "增加独立的交割与到账待核实项。"
                        : "当前结构仍只记录合作关系。"}
                    </p>
                  </div>
                )}

                {result.transfer && (
                  <div style={{ marginTop: "1rem" }}>
                    <TransferRecord
                      record={result.transfer}
                      open={openCitation}
                      paymentLabel={result.settlement ? "真实到账" : undefined}
                    />
                  </div>
                )}

                {result.settlement && (
                  <div className="dossier-note">
                    <h3>
                      {result.settlement.status === "CREDITED"
                        ? "模拟到账已核验"
                        : "模拟到账待补证"}
                    </h3>
                    <div className="actions">
                      {result.settlement.evidence.map(item => (
                        <EvidenceLink
                          key={item.citation.id}
                          span={item.citation}
                          open={openCitation}
                          label={
                            item.modality === "ledger"
                              ? "模拟付款流水 · 第 " + item.row + " 行"
                              : "模拟到账扫描件 · OCR 原文"
                          }
                        />
                      ))}
                    </div>
                  </div>
                )}

                {result.execution_config && (
                  <details className="details inline-details">
                    <summary>
                      <CpuIcon size={14} />
                      <span>Nexent 工具轨迹</span>
                    </summary>
                    <p className="meta">{result.execution_config}</p>
                    <ul>
                      {run.tool_calls?.map(call => (
                        <li key={call.id} className="meta">
                          {call.tool}
                        </li>
                      ))}
                    </ul>
                  </details>
                )}

                <a
                  className="dossier-download"
                  href={path + "/runs/" + run.id + "/report"}
                >
                  <DownloadIcon size={14} />
                  <span>下载 Markdown 复核意见</span>
                </a>
              </div>
            ) : (
              <div style={{ paddingTop: "1rem" }}>
                <EmptyState
                  icon={<NetworkIcon size={20} />}
                  title="暂无案卷审查正文"
                  description="在左版建立案卷并逐步导入合资签署或终止公告后，右版将呈现完整调查正文与持仓暴露。"
                />
              </div>
            )}
          </section>
        </div>
      </div>
    </>
  );
}
