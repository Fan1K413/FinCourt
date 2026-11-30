import { useCallback, useEffect, useState } from "react";
import { decisions, request, type Decision } from "./api";
import type { Location } from "./Library";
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
const runLabels: Record<Kind, string> = { review: "公告重审", question: "股权转让追问", replay: "同资料复跑" };
const patchLabels: Record<Patch["status"], string> = {
  DRAFT: "草稿", READY_FOR_REVIEW: "待审批", APPROVED: "已批准", PUBLISHED: "已发布",
  VALIDATION_FAILED: "验证失败", REJECTED: "已拒绝",
};

export function Lithium({ visible, openCitation, onImport }: {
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
      request<CaseStatus>(sourceEndpoint), request<Dossiers>(endpoint),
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
  const canValidate = patch && !patchBaseChanged &&
    (patch.validation_stale || ["DRAFT", "VALIDATION_FAILED"].includes(patch.status));
  const canAdvancePatch = patch && !patchBaseChanged && !patch.validation_stale;
  const patchStatus = patch && (patchBaseChanged && !["PUBLISHED", "REJECTED"].includes(patch.status)
    ? "基准版本已变化" : patch.validation_stale ? "待重新验证" : patchLabels[patch.status]);
  const latestReview = [...(view?.runs ?? [])].reverse().find(item => item.kind === "review" && item.status === "SUCCEEDED");
  const original = run?.comparison_id && view?.runs.find(item => item.id === run.comparison_id);
  const stage = sources?.next_stage;
  const selectedPortfolio = portfolio ?? overview?.portfolios[0]?.id ?? "";
  const questionText = question ?? overview?.default_question ?? "";
  const cutoff = [sources?.history.at(-1)?.as_of ?? "", ...(view?.assets ?? []).map(asset => asset.published_date)].sort().at(-1) || undefined;
  const canReview = Boolean(view && cutoff);
  const canQuestion = Boolean(view && sources?.history.some(item => item.event_type === "TERMINATED"));
  const evidence = run?.snapshot.review.events.find(item => item.citation.id === run.snapshot.review.review.evidence_id);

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
      await request("/api/ontology-patches/" + patch.id + "/" + action, {},
        action === "validate" ? undefined : { Authorization: "Bearer " + token });
    } catch (problem) {
      await request<DossierView>(path).then(setView, () => {});
      throw problem;
    }
    setView(await request<DossierView>(path));
  }

  return <>
    <div className="section-title">
      <h1>产业链案卷</h1>
      {overview && <span className="meta">{overview.mode === "live" ? "Nexent" : "离线 Fixture"}</span>}
    </div>
    {error && <p className="error" role="alert">{error}</p>}
    <div className="split dossier-layout">
      <aside className="rail">
        {overview && <>
          {overview.dossiers.length > 0 && <label className="dossier-field">案卷
            <select value={view?.id ?? ""} disabled={busy} onChange={event => {
              const id = event.target.value;
              perform(async () => { setSelected(null); await refresh(id); });
            }}>{overview.dossiers.map(entry => <option key={entry.id} value={entry.id}>{entry.rationale}</option>)}</select>
          </label>}
          <h2>历史记录</h2>
          {!view?.runs.length && <p className="empty">暂无审查记录</p>}
          <ul className="record-list">{view?.runs.map(item => <li key={item.id}>
            <button className="record" aria-pressed={item.id === run?.id} disabled={busy}
              onClick={() => perform(async () => setSelected(await request<Run>(path + "/runs/" + item.id)))}>
              <span className="record-title">{runLabels[item.kind]}</span>
              <time className="meta" dateTime={item.cutoff}>{item.cutoff}</time>
              <span className="meta">{item.status === "SUCCEEDED" ? item.release_id.slice(0, 10) : "未完成"}</span>
            </button>
          </li>)}</ul>
        </>}
      </aside>
      <section className="sheet" aria-busy={busy || !sources}>
        <header className="sheet-heading">
          <p className="sheet-meta">真实公告 · 模拟持仓</p>
          <h2>{sources?.title ?? "投研案卷"}</h2>
          {view && <p>{view.rationale}</p>}
        </header>
        {overview && <details className="result-section inline-details" open={!view || undefined}>
          <summary>建立案卷</summary>
          <form className="dossier-form" onSubmit={event => {
            event.preventDefault();
            perform(async () => {
              const entry = await request<DossierEntry>(endpoint, { portfolio_id: selectedPortfolio, rationale });
              setSelected(null); setRationale(""); await refresh(entry.id);
            });
          }}>
            <label className="dossier-field">模拟组合
              <select value={selectedPortfolio} onChange={event => setPortfolio(event.target.value)}>
                {overview.portfolios.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
              </select>
            </label>
            <label className="dossier-field">我的跟踪理由
              <textarea required minLength={3} maxLength={600} value={rationale}
                onChange={event => setRationale(event.target.value)} rows={2} />
            </label>
            <button disabled={busy || !selectedPortfolio || rationale.trim().length < 3}>保存案卷</button>
          </form>
        </details>}
        {view && <div className="result-section dossier-actions">
          {stage && <button disabled={busy} onClick={() => perform(() => importStage(stage))}>
            {sources?.stage_labels?.[stage] ?? stageLabels[stage]}
          </button>}
          {canReview && <button className="secondary" disabled={busy}
            onClick={() => perform(() => start({ kind: "review", as_of: cutoff }))}>重审当前公告</button>}
          {busy && <span className="meta" role="status">处理中…</span>}
        </div>}
        {run?.result && "message" in run.result && <p className="error result-section" role="alert">{run.result.message}</p>}
        {run && result && <div className="result-section" data-run-kind={run.kind}>
          <p className="meta">截至 <time dateTime={run.cutoff}>{run.cutoff}</time> 日终 · 知识版本 {run.release_id.slice(0, 12)}</p>
          <div className="comparison-heading">
            <h3>{run.question ?? run.snapshot.review.review.thesis}</h3>
            <div className="outcome-comparison">
              {run.kind !== "question" && run.snapshot.review.review.previous_decision && <>
                <span className="decision" data-decision={run.snapshot.review.review.previous_decision}>
                  {decisions[run.snapshot.review.review.previous_decision]}</span><span aria-hidden="true">→</span>
              </>}
              <span className="decision" data-decision={result.decision}>{decisions[result.decision]}</span>
            </div>
          </div>
          <p>{result.reason}</p>
          {evidence && <EvidenceLink span={evidence.citation} label={evidence.title} open={openCitation} />}
          <div className="agreement-facts">
            <dl className="amount-slip"><dt>规划产能</dt><dd>{result.capacity.planned.value}</dd>
              {result.capacity.planned.citation && <dd><EvidenceLink span={result.capacity.planned.citation} label="规划原文" open={openCitation} /></dd>}</dl>
            <dl className="amount-slip"><dt>实际投产</dt><dd>{result.capacity.actual.status}</dd>
              {result.capacity.actual.citation && <dd><EvidenceLink span={result.capacity.actual.citation} label="生产情况" open={openCitation} /></dd>}</dl>
          </div>
          <h3>{run.snapshot.portfolio}</h3>
          <ul className="details-list">{run.snapshot.review.holdings.map(holding => <li key={holding.code} className="lithium-holding">
            <div><strong>{holding.name}</strong> <span className="meta">{holding.code}</span></div>
            <span className="meta">{holding.related ? "协议方" : "无直接关系"}</span>
            <strong>{holding.weight_percent}%</strong>
          </li>)}</ul>
          {run.snapshot.review.affected_weight_percent > 0 &&
            <p>终止事项涉及持仓权重 <strong>{run.snapshot.review.affected_weight_percent}%</strong></p>}
          {result.clarification && <div className="dossier-note">
            <h3>{result.clarification.speaker}的补充说明</h3>
            <blockquote>{result.clarification.citation.text}</blockquote>
            <EvidenceLink span={result.clarification.citation} label="说明原文" open={openCitation} />
          </div>}
          {original && <div className="dossier-note" data-snapshot-match={run.snapshot.id === original.snapshot.id}>
            <h3>同一资料复跑</h3>
            <p>资料快照 {run.snapshot.id.slice(0, 12)} · 截止 {run.cutoff}</p>
            <p>知识版本 {original.release_id.slice(0, 12)} → {run.release_id.slice(0, 12)}</p>
            <p>{result.transfer ? "增加独立的交割与到账待核实项。" : "当前结构仍只记录合作关系。"}</p>
          </div>}
          {result.transfer && <TransferRecord record={result.transfer} open={openCitation}
            paymentLabel={result.settlement ? "真实到账" : undefined} />}
          {result.settlement && <div className="dossier-note">
            <h3>{result.settlement.status === "CREDITED" ? "模拟到账已核验" : "模拟到账待补证"}</h3>
            {result.settlement.evidence.map(item => <EvidenceLink
              key={item.citation.id} span={item.citation} open={openCitation}
              label={item.modality === "ledger" ? "模拟付款流水 · 第 " + item.row + " 行" : "模拟到账扫描件 · OCR 原文"} />)}
          </div>}
          {result.execution_config && <details className="inline-details"><summary>Nexent 工具轨迹</summary>
            <p className="meta">{result.execution_config}</p>
            <ul>{run.tool_calls?.map(call => <li key={call.id}>{call.tool}</li>)}</ul>
          </details>}
          <a className="dossier-download" href={path + "/runs/" + run.id + "/report"}>下载复核意见</a>
        </div>}
        {canQuestion && <form className="result-section dossier-form" onSubmit={event => {
          event.preventDefault();
          perform(() => start({ kind: "question", as_of: cutoff, question: questionText }));
        }}>
          <label className="dossier-field">追问股权转让
            <input value={questionText} onChange={event => setQuestion(event.target.value)} required minLength={3} maxLength={400} />
          </label>
          <button disabled={busy || questionText.trim().length < 3}>核对交割和到账</button>
        </form>}
        {canQuestion && <details className="result-section inline-details" data-dossier-assets>
          <summary>补充模拟凭证</summary>
          <form className="dossier-form" onSubmit={event => {
            event.preventDefault();
            const form = event.currentTarget;
            perform(() => uploadAsset(form));
          }}>
            <label className="dossier-field">凭证类型
              <select value={assetModality} disabled={busy} onChange={event => setAssetModality(event.target.value as AssetModality)}>
                <option value="ledger">付款流水 CSV</option>
                <option value="receipt">到账扫描件 PNG</option>
              </select>
            </label>
            <label className="dossier-field">文件
              <input key={assetModality} type="file" name="file" accept={assetModality === "ledger" ? ".csv,text/csv" : ".png,image/png"} required />
            </label>
            <button disabled={busy}>导入模拟凭证</button>
          </form>
          {view?.assets.length ? <ul className="details-list">{view.assets.map(asset =>
            <li key={asset.id}>{asset.title} <time className="meta">{asset.published_date}</time></li>)}</ul> : null}
        </details>}
        {patch && <div className="result-section" data-dossier-patch={patch.status}>
          <div className="comparison-heading"><h3>股权转让知识补丁</h3><span className="decision">{patchStatus}</span></div>
          <p>约定对价 · 交割状态 · 到账状态</p>
          {patch.validation?.new_case_error && <p className="error">{patch.validation.new_case_error.message}</p>}
          {patch.validation && <details className="inline-details"><summary>回归检查</summary>
            <ul>{patch.validation.checks.map(check => <li key={check.id}>{check.id} · {check.passed ? "通过" : "失败"}</li>)}</ul>
          </details>}
          <div className="actions">
            {canValidate && <button disabled={busy} onClick={() => perform(() => changePatch("validate"))}>
              {patch.validation_stale ? "重新验证补丁" : "验证补丁"}</button>}
            {canAdvancePatch && ["READY_FOR_REVIEW", "APPROVED"].includes(patch.status) && <label className="dossier-field">维护者口令
              <input type="password" autoComplete="off" value={token} onChange={event => setToken(event.target.value)} />
            </label>}
            {canAdvancePatch && patch.status === "READY_FOR_REVIEW" && <button disabled={busy || !token}
              onClick={() => perform(() => changePatch("approve"))}>批准补丁</button>}
            {canAdvancePatch && patch.status === "APPROVED" && <button disabled={busy || !token}
              onClick={() => perform(() => changePatch("publish"))}>发布知识版本</button>}
          </div>
        </div>}
        {latestReview && view && latestReview.release_id !== view.active_release &&
          <div className="result-section"><button disabled={busy} onClick={() => perform(() =>
            start({ kind: "replay", comparison_id: latestReview.id }))}>用原资料复跑</button></div>}
      </section>
    </div>
  </>;
}
