import { useCallback, useEffect, useState } from "react";
import { request, type Decision } from "../../api";
import { DecisionBadge, SourceBadge, StatusBadge, type StatusKind } from "../../components/ui/Badge";
import { ConfirmDialog } from "../../components/ui/ConfirmDialog";
import { ArrowRightIcon, DownloadIcon, LayersIcon, LockIcon } from "../../components/ui/Icons";
import { PageHeader } from "../../components/ui/PageHeader";
import { EmptyState, ErrorState, Skeleton } from "../../components/ui/States";
import type { Location } from "../library/Library";
import { EvidenceLink, TransferRecord, type EvidenceSpan, type TransferProjection } from "./TransferRecord";

type Stage = "signing" | "termination" | "clarification";
type Kind = "review" | "question" | "replay";

interface CaseStatus {
  title: string;
  stage_labels?: Partial<Record<Stage, string>>;
  next_stage: Stage | null;
  history: { as_of: string; event_type: string }[];
}
interface DossierEntry { id: string; portfolio_id: string; rationale: string }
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
  status: "DRAFT" | "READY_FOR_REVIEW" | "APPROVED" | "PUBLISHED" | "VALIDATION_FAILED" | "REJECTED";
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

const STAGE_ORDER: { key: Stage; eventType: string; title: string }[] = [
  { key: "signing", eventType: "SIGNED", title: "1. 签署协议公告" },
  { key: "termination", eventType: "TERMINATED", title: "2. 终止与转让公告" },
  { key: "clarification", eventType: "CLARIFIED", title: "3. 补充说明澄清" },
];

export function Dossiers({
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
  const [confirmPatchAction, setConfirmPatchAction] = useState<"approve" | "publish" | null>(null);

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
  const patchStatusKind: StatusKind | undefined = patch
    ? patchBaseChanged && !["PUBLISHED", "REJECTED"].includes(patch.status)
      ? "BASE_CHANGED"
      : patch.validation_stale
        ? "STALE"
        : patch.status
    : undefined;
  const patchStatusLabel = patch
    ? patchBaseChanged && !["PUBLISHED", "REJECTED"].includes(patch.status)
      ? "基准版本已变化"
      : patch.validation_stale
        ? "待重新验证"
        : patchLabels[patch.status]
    : undefined;
  const latestReview = [...(view?.runs ?? [])]
    .reverse()
    .find(item => item.kind === "review" && item.status === "SUCCEEDED");
  const original = run?.comparison_id && view?.runs.find(item => item.id === run.comparison_id);
  const stage = sources?.next_stage;
  const selectedPortfolio = portfolio ?? overview?.portfolios[0]?.id ?? "";
  const questionText = question ?? overview?.default_question ?? "";
  const cutoff =
    [sources?.history.at(-1)?.as_of ?? "", ...(view?.assets ?? []).map(asset => asset.published_date)]
      .sort()
      .at(-1) || undefined;
  const canReview = Boolean(view && cutoff);
  const canQuestion = Boolean(view && sources?.history.some(item => item.event_type === "TERMINATED"));
  const evidence = run?.snapshot.review.events.find(
    item => item.citation.id === run.snapshot.review.review.evidence_id,
  );

  async function start(body: { kind: Kind; as_of?: string; question?: string; comparison_id?: string }) {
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
      <PageHeader
        eyebrow="Industry Dossiers"
        title="产业链案卷"
        subtitle="围绕产业链合作事件追踪持仓暴露、对价/交割/到账核验、追问轨迹与受控知识升级。"
        accent="keynote"
        actions={
          overview ? (
            <StatusBadge
              status={overview.mode === "live" ? "RUNNING" : "DRAFT"}
              label={overview.mode === "live" ? "Nexent 实时" : "离线 Fixture"}
            />
          ) : undefined
        }
      />

      {error && <ErrorState message={error} />}

      <div className="split dossier-layout">
        <aside className="rail" aria-label="案卷与历史记录">
          {overview ? (
            <>
              {overview.dossiers.length > 0 && (
                <label className="dossier-field">
                  <span>选择案卷</span>
                  <select
                    className="fc-select"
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

              <div className="rail-heading">
                <h2>历史运行记录</h2>
                <span className="meta tabular-nums">{view?.runs.length ?? 0} 条</span>
              </div>

              {!view?.runs.length ? (
                <EmptyState
                  icon={<LayersIcon size={18} />}
                  title="暂无审查记录"
                  description="导入阶段公告或运行重审后，历史记录会保存在此。"
                />
              ) : (
                <ul className="record-list">
                  {view.runs.map(item => (
                    <li key={item.id}>
                      <button
                        type="button"
                        className="record"
                        aria-pressed={item.id === run?.id}
                        disabled={busy}
                        onClick={() =>
                          perform(async () => setSelected(await request<Run>(path + "/runs/" + item.id)))
                        }
                      >
                        <span className="record-title">{runLabels[item.kind]}</span>
                        <span className="record-meta-row">
                          <time className="meta" dateTime={item.cutoff}>{item.cutoff}</time>
                          <span className="meta fc-mono">
                            {item.status === "SUCCEEDED" ? item.release_id.slice(0, 10) : "未完成"}
                          </span>
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </>
          ) : (
            <Skeleton lines={4} />
          )}
        </aside>

        <section className="sheet" aria-busy={busy || !sources}>
          <header className="sheet-heading">
            <div className="sheet-meta">
              <SourceBadge source="REAL" />
              <SourceBadge source="SIMULATED" />
              <span className="meta">真实公告 · 模拟组合持仓</span>
            </div>
            <h2>{sources?.title ?? "投研案卷"}</h2>
            {view && <p style={{ marginTop: "0.45rem", color: "var(--ink-secondary)" }}>{view.rationale}</p>}
          </header>

          {sources && (
            <div className="result-section">
              <h3>案卷公告阶段时间线</h3>
              <div className="fc-stage-track">
                {STAGE_ORDER.map(item => {
                  const hit = sources.history.find(h => h.event_type === item.eventType);
                  const isNext = stage === item.key;
                  return (
                    <div key={item.key} className="fc-stage-node" data-done={Boolean(hit)}>
                      <span className="fc-stage-node-title">{item.title}</span>
                      <span className="meta">
                        {hit ? (
                          <>已入库 · <time dateTime={hit.as_of}>{hit.as_of}</time></>
                        ) : isNext ? (
                          "待导入下一步"
                        ) : (
                          "尚未发生"
                        )}
                      </span>
                    </div>
                  );
                })}
              </div>

              {view && (
                <div className="dossier-actions">
                  {stage && (
                    <button
                      type="button"
                      className="fc-btn fc-btn-primary"
                      disabled={busy}
                      onClick={() => perform(() => importStage(stage))}
                    >
                      {sources?.stage_labels?.[stage] ?? stageLabels[stage]}
                    </button>
                  )}
                  {canReview && (
                    <button
                      type="button"
                      className="fc-btn fc-btn-secondary"
                      disabled={busy}
                      onClick={() => perform(() => start({ kind: "review", as_of: cutoff }))}
                    >
                      重审当前公告
                    </button>
                  )}
                  {busy && <span className="meta" role="status">处理中…</span>}
                </div>
              )}
            </div>
          )}

          {overview && (
            <details className="result-section inline-details" open={!view || undefined}>
              <summary>建立新案卷（选择组合与跟踪理由）</summary>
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
                  <span>模拟组合</span>
                  <select
                    className="fc-select"
                    value={selectedPortfolio}
                    onChange={event => setPortfolio(event.target.value)}
                  >
                    {overview.portfolios.map(item => (
                      <option key={item.id} value={item.id}>{item.name}</option>
                    ))}
                  </select>
                </label>
                <label className="dossier-field">
                  <span>我的跟踪理由</span>
                  <textarea
                    className="fc-textarea"
                    required
                    minLength={3}
                    maxLength={600}
                    value={rationale}
                    onChange={event => setRationale(event.target.value)}
                    rows={2}
                  />
                </label>
                <button
                  type="submit"
                  className="fc-btn fc-btn-primary"
                  disabled={busy || !selectedPortfolio || rationale.trim().length < 3}
                >
                  保存案卷
                </button>
              </form>
            </details>
          )}

          {run?.result && "message" in run.result && (
            <div className="result-section">
              <ErrorState title="案卷执行失败" message={run.result.message} />
            </div>
          )}

          {run && result && (
            <div className="result-section" data-run-kind={run.kind}>
              <p className="meta" style={{ marginBottom: "0.65rem" }}>
                截至 <time dateTime={run.cutoff}>{run.cutoff}</time> 日终 · 知识版本{" "}
                <span className="fc-mono">{run.release_id.slice(0, 12)}</span>
              </p>

              <div className="comparison-heading">
                <h3>{run.question ?? run.snapshot.review.review.thesis}</h3>
                <div className="outcome-comparison">
                  {run.kind !== "question" && run.snapshot.review.review.previous_decision && (
                    <>
                      <DecisionBadge decision={run.snapshot.review.review.previous_decision} />
                      <span aria-hidden="true">
                        <ArrowRightIcon size={14} />
                      </span>
                    </>
                  )}
                  <DecisionBadge decision={result.decision} />
                </div>
              </div>

              <p style={{ marginBottom: "0.6rem" }}>{result.reason}</p>
              {evidence && <EvidenceLink span={evidence.citation} label={evidence.title} open={openCitation} />}

              <div className="agreement-facts">
                <dl className="amount-slip">
                  <dt>规划产能</dt>
                  <dd>{result.capacity.planned.value}</dd>
                  {result.capacity.planned.citation && (
                    <dd className="meta">
                      <EvidenceLink span={result.capacity.planned.citation} label="查看规划原文" open={openCitation} />
                    </dd>
                  )}
                </dl>
                <dl className="amount-slip">
                  <dt>实际投产</dt>
                  <dd>{result.capacity.actual.status}</dd>
                  {result.capacity.actual.citation && (
                    <dd className="meta">
                      <EvidenceLink span={result.capacity.actual.citation} label="查看生产情况" open={openCitation} />
                    </dd>
                  )}
                </dl>
              </div>

              <h3 style={{ marginTop: "1.1rem" }}>{run.snapshot.portfolio}（模拟持仓明细）</h3>
              <ul className="details-list">
                {run.snapshot.review.holdings.map(holding => (
                  <li key={holding.code} className="lithium-holding">
                    <div>
                      <strong>{holding.name}</strong> <span className="meta fc-mono">{holding.code}</span>
                    </div>
                    <span className="fc-badge">{holding.related ? "协议相关方" : "无直接关系"}</span>
                    <div className="fc-weight-bar-wrap">
                      <span className="fc-weight-bar" aria-hidden="true">
                        <span style={{ width: `${Math.min(100, Math.max(4, holding.weight_percent))}%` }} />
                      </span>
                      <strong>{holding.weight_percent}%</strong>
                    </div>
                  </li>
                ))}
              </ul>

              {run.snapshot.review.affected_weight_percent > 0 && (
                <p style={{ marginTop: "0.75rem", fontSize: "0.875rem" }}>
                  终止事项涉及持仓权重：<strong>{run.snapshot.review.affected_weight_percent}%</strong>
                </p>
              )}

              {result.clarification && (
                <div className="dossier-note">
                  <h3>{result.clarification.speaker}的补充说明</h3>
                  <blockquote style={{ margin: "0.45rem 0", lineHeight: 1.7 }}>
                    {result.clarification.citation.text}
                  </blockquote>
                  <EvidenceLink span={result.clarification.citation} label="定位说明原文" open={openCitation} />
                </div>
              )}

              {original && (
                <div className="dossier-note" data-snapshot-match={run.snapshot.id === original.snapshot.id}>
                  <h3>同一资料快照复跑对比</h3>
                  <p className="meta">
                    资料快照 <span className="fc-mono">{run.snapshot.id.slice(0, 12)}</span> · 截止 {run.cutoff}
                  </p>
                  <p className="meta">
                    知识版本 <span className="fc-mono">{original.release_id.slice(0, 12)}</span> →{" "}
                    <span className="fc-mono">{run.release_id.slice(0, 12)}</span>
                  </p>
                  <p style={{ marginTop: "0.4rem" }}>
                    {result.transfer ? "新知识版本已提取独立的交割与到账待核实项。" : "当前结构仍只记录合作关系。"}
                  </p>
                </div>
              )}

              {result.transfer && (
                <div style={{ marginTop: "1rem" }}>
                  <h3>股权转让结构化拆解</h3>
                  <TransferRecord
                    record={result.transfer}
                    open={openCitation}
                    paymentLabel={result.settlement ? "真实到账" : undefined}
                  />
                </div>
              )}

              {result.settlement && (
                <div className="dossier-note">
                  <div className="comparison-heading">
                    <h3>{result.settlement.status === "CREDITED" ? "模拟到账已核验" : "模拟到账待补证"}</h3>
                    <SourceBadge source="SIMULATED" />
                  </div>
                  <div style={{ display: "grid", gap: "0.45rem" }}>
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
                <details className="inline-details">
                  <summary>Nexent 候选工具调用轨迹</summary>
                  <p className="meta">{result.execution_config}</p>
                  <ul>
                    {run.tool_calls?.map(call => (
                      <li key={call.id} className="fc-mono">
                        {call.tool}
                      </li>
                    ))}
                  </ul>
                </details>
              )}

              <a
                className="fc-btn fc-btn-secondary fc-btn-sm dossier-download"
                href={path + "/runs/" + run.id + "/report"}
              >
                <DownloadIcon size={14} />
                <span>下载 Markdown 复核意见</span>
              </a>
            </div>
          )}

          {canQuestion && (
            <form
              className="result-section dossier-form"
              onSubmit={event => {
                event.preventDefault();
                perform(() => start({ kind: "question", as_of: cutoff, question: questionText }));
              }}
            >
              <label className="dossier-field">
                <span>追问股权转让交割与到账</span>
                <input
                  className="fc-input"
                  value={questionText}
                  onChange={event => setQuestion(event.target.value)}
                  required
                  minLength={3}
                  maxLength={400}
                />
              </label>
              <button
                type="submit"
                className="fc-btn fc-btn-primary"
                disabled={busy || questionText.trim().length < 3}
              >
                核对交割和到账
              </button>
            </form>
          )}

          {canQuestion && (
            <details className="result-section inline-details" data-dossier-assets>
              <summary>补充模拟凭证（测试流水 / 扫描件）</summary>
              <div style={{ marginBottom: "0.75rem" }}>
                <SourceBadge source="SIMULATED" />
              </div>
              <form
                className="dossier-form"
                onSubmit={event => {
                  event.preventDefault();
                  const form = event.currentTarget;
                  perform(() => uploadAsset(form));
                }}
              >
                <label className="dossier-field">
                  <span>凭证类型</span>
                  <select
                    className="fc-select"
                    value={assetModality}
                    disabled={busy}
                    onChange={event => setAssetModality(event.target.value as AssetModality)}
                  >
                    <option value="ledger">付款流水 CSV</option>
                    <option value="receipt">到账扫描件 PNG</option>
                  </select>
                </label>
                <label className="dossier-field">
                  <span>选择模拟凭证文件</span>
                  <input
                    className="fc-file-input"
                    key={assetModality}
                    type="file"
                    name="file"
                    accept={assetModality === "ledger" ? ".csv,text/csv" : ".png,image/png"}
                    required
                  />
                </label>
                <button type="submit" className="fc-btn fc-btn-secondary" disabled={busy}>
                  导入模拟凭证
                </button>
              </form>
              {view?.assets.length ? (
                <ul className="details-list" style={{ marginTop: "0.85rem" }}>
                  {view.assets.map(asset => (
                    <li key={asset.id}>
                      <SourceBadge source="SIMULATED" /> {asset.title}{" "}
                      <time className="meta">{asset.published_date}</time>
                    </li>
                  ))}
                </ul>
              ) : null}
            </details>
          )}

          {patch && (
            <div className="result-section" data-dossier-patch={patch.status}>
              <div className="comparison-heading">
                <h3>股权转让知识补丁</h3>
                {patchStatusKind && <StatusBadge status={patchStatusKind} label={patchStatusLabel} />}
              </div>
              <p className="meta">扩展结构：约定对价 · 交割状态 · 到账状态</p>
              {patch.validation?.new_case_error && (
                <div style={{ marginTop: "0.75rem" }}>
                  <ErrorState title="补丁验证报错" message={patch.validation.new_case_error.message} />
                </div>
              )}
              {patch.validation && (
                <details className="inline-details">
                  <summary>查看回归检查结果</summary>
                  <ul>
                    {patch.validation.checks.map(check => (
                      <li key={check.id}>
                        <span className="fc-mono">{check.id}</span> · {check.passed ? "通过" : "失败"}
                      </li>
                    ))}
                  </ul>
                </details>
              )}
              <div className="actions" style={{ marginTop: "0.9rem" }}>
                {canValidate && (
                  <button
                    type="button"
                    className="fc-btn fc-btn-secondary"
                    disabled={busy}
                    onClick={() => perform(() => changePatch("validate"))}
                  >
                    {patch.validation_stale ? "重新验证补丁" : "验证补丁"}
                  </button>
                )}
                {canAdvancePatch && ["READY_FOR_REVIEW", "APPROVED"].includes(patch.status) && (
                  <label className="fc-field" style={{ minWidth: "14rem" }}>
                    <span className="fc-field-label">
                      <LockIcon size={13} />
                      <span>维护者口令</span>
                    </span>
                    <input
                      className="fc-input"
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
                    className="fc-btn fc-btn-primary"
                    disabled={busy || !token}
                    onClick={() => setConfirmPatchAction("approve")}
                  >
                    批准补丁
                  </button>
                )}
                {canAdvancePatch && patch.status === "APPROVED" && (
                  <button
                    type="button"
                    className="fc-btn fc-btn-primary"
                    disabled={busy || !token}
                    onClick={() => setConfirmPatchAction("publish")}
                  >
                    发布知识版本
                  </button>
                )}
              </div>
            </div>
          )}

          {latestReview && view && latestReview.release_id !== view.active_release && (
            <div className="result-section">
              <button
                type="button"
                className="fc-btn fc-btn-primary"
                disabled={busy}
                onClick={() => perform(() => start({ kind: "replay", comparison_id: latestReview.id }))}
              >
                用原资料快照复跑（对比新知识版本）
              </button>
            </div>
          )}
        </section>
      </div>

      <ConfirmDialog
        open={confirmPatchAction !== null}
        title={confirmPatchAction === "publish" ? "确认发布知识版本？" : "确认批准知识补丁？"}
        description={
          confirmPatchAction === "publish"
            ? "发布后将激活新的本体版本用于后续审查与同一资料快照复跑。"
            : "批准后表示维护者已确认候选补丁的验证与回归检查结果。"
        }
        details={
          patch && (
            <>
              <div>补丁 ID：<span className="fc-mono">{patch.id}</span></div>
              <div>基准版本：<span className="fc-mono">{patch.base_release}</span></div>
            </>
          )
        }
        confirmLabel={confirmPatchAction === "publish" ? "确认发布" : "确认批准"}
        busy={busy}
        onCancel={() => setConfirmPatchAction(null)}
        onConfirm={() => {
          const action = confirmPatchAction;
          setConfirmPatchAction(null);
          if (action) perform(() => changePatch(action));
        }}
      />
    </>
  );
}
