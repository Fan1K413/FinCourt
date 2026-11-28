import { useEffect, useState } from "react";
import { decisions, request, type Decision } from "./api";
import type { Location } from "./Library";

type EventType = "SIGNED" | "TERMINATED" | "CLARIFICATION";
type Stage = "signing" | "termination" | "clarification";
interface RelationEvent {
  event_type: EventType;
  published_date: string;
  title: string;
  citation: { id: string; document_id: string; parse_version: string; page: number; start: number; end: number; text: string };
}
interface CaseResult {
  id: string;
  as_of: string;
  events: RelationEvent[];
  relationship_state: "SIGNED" | "TERMINATED" | null;
  holdings: { code: string; name: string; weight_percent: number; related: boolean }[];
  related_weight_percent: number;
  affected_weight_percent: number;
  review: { thesis: string; decision: Decision; previous_decision: Decision | null; evidence_id: string | null };
}
interface CaseView {
  title: string;
  next_stage: Stage | null;
  history: { id: string; as_of: string; decision: Decision; event_type: EventType }[];
  result: CaseResult | null;
}

const eventLabels: Record<EventType, string> = {
  SIGNED: "签署合资协议", TERMINATED: "签署终止协议", CLARIFICATION: "说明影响范围",
};
const stageLabels: Record<Stage, string> = {
  signing: "导入签署公告", termination: "导入终止公告并重审", clarification: "导入宁德时代说明",
};
const endpoint = "/api/lithium-case";

export function Lithium({ visible, openCitation, onImport }: {
  visible: boolean;
  openCitation: (target: Location) => void;
  onImport: () => void;
}) {
  const [view, setView] = useState<CaseView | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!visible) return;
    let active = true;
    (async () => {
      try {
        const next = await request<CaseView>(endpoint);
        if (active) setView(current => current ?? next);
      } catch (problem) {
        if (active) setError((problem as Error).message);
      }
    })();
    return () => { active = false; };
  }, [visible]);

  async function load(path: string, stage?: Stage) {
    setBusy(true);
    setError("");
    try {
      const next = await request<CaseView>(path, stage ? {} : undefined);
      setView(next);
      if (stage) onImport();
    } catch (problem) {
      setError((problem as Error).message);
    } finally {
      setBusy(false);
    }
  }

  function cite({ citation }: RelationEvent) {
    openCitation({
      document: citation.document_id, version: citation.parse_version, page: citation.page,
      start: citation.start, end: citation.end,
    });
  }

  const stage = view?.next_stage;
  const result = view?.result;
  const latest = view?.history.at(-1);
  const historical = Boolean(result && latest && latest.as_of !== result.as_of);
  const evidence = result?.events.find(event => event.citation.id === result.review.evidence_id);

  return <>
    <div className="section-title">
      <h1>产业链重审</h1>
      {stage && <button className="section-action" disabled={busy}
        onClick={() => load(endpoint + "/" + stage, stage)}>{busy ? "处理中…" : stageLabels[stage]}</button>}
      {error && !view && <button className="secondary" disabled={busy} onClick={() => load(endpoint)}>重试</button>}
    </div>
    {error && <p className="error" role="alert">{error}</p>}
    <div className="split">
      <section className="rail">
        <div className="rail-heading"><h2>历史回放</h2></div>
        {!view?.history.length && <p className="empty">暂无审查记录</p>}
        <ul className="record-list">{view?.history.map(item => <li key={item.id}>
          <button className="record" aria-pressed={item.as_of === result?.as_of} disabled={busy}
            onClick={() => load(endpoint + "?as_of=" + item.as_of)}>
            <span className="record-title">{eventLabels[item.event_type]}</span>
            <time className="meta" dateTime={item.as_of}>{item.as_of}</time>
          </button>
        </li>)}</ul>
      </section>
      <section className="sheet" aria-busy={busy || (!view && !error)}>
        <header className="sheet-heading">
          <p className="sheet-meta">真实公告 · 模拟持仓</p>
          <h2>{view?.title ?? "锂电合资案例"}</h2>
          {result && <p className="meta">
            {historical ? "历史回放" : "最新记录"} · 截至 <time dateTime={result.as_of}>{result.as_of}</time> 日终
          </p>}
        </header>
        {!result && <p className="sheet-empty">{view ? "导入签署公告，保存第一份审查记录。" : error || "读取中…"}</p>}
        {result && <>
          <div className="result-section">
            <div className="comparison-heading">
              <h3>投资观点</h3>
              <div className="outcome-comparison">
                {result.review.previous_decision && <>
                  <span className="decision" data-decision={result.review.previous_decision}>{decisions[result.review.previous_decision]}</span>
                  <span className="muted" aria-hidden="true">→</span>
                </>}
                <span className="decision" data-decision={result.review.decision}>{decisions[result.review.decision]}</span>
              </div>
            </div>
            <p>{result.review.thesis}</p>
            {evidence && <button className="link-button" onClick={() => cite(evidence)}>查看判断依据 ↗</button>}
          </div>
          <div className="result-section">
            <h3>模拟组合影响</h3>
            <div className="agreement-facts">
              <dl className="amount-slip"><dt>合资相关持仓权重</dt><dd>{result.related_weight_percent}%</dd></dl>
              <dl className="amount-slip"><dt>终止事项涉及的持仓权重</dt><dd>{result.affected_weight_percent}%</dd></dl>
            </div>
            <ul className="details-list">{result.holdings.map(holding => <li key={holding.code} className="lithium-holding">
              <div><strong>{holding.name}</strong> <span className="meta">{holding.code}</span></div>
              <span className="meta">{holding.related ? "协议方" : "未命中此关系"}</span>
              <strong>{holding.weight_percent}%</strong>
            </li>)}</ul>
          </div>
          <div className="result-section">
            <h3>关系与公告证据</h3>
            <p className="meta">{result.relationship_state ? eventLabels[result.relationship_state] : "当前时点无已披露的关系"}</p>
            <ul className="details-list excerpts">{result.events.map(event => <li key={event.citation.id}>
              <p className="meta"><time dateTime={event.published_date}>{event.published_date}</time> · {eventLabels[event.event_type]}</p>
              <blockquote>{event.citation.text}</blockquote>
              <button className="citation" onClick={() => cite(event)}>
                <span>{event.title}</span>
                <span className="citation-page">第 {event.citation.page} 页 ↗</span>
              </button>
            </li>)}</ul>
          </div>
        </>}
      </section>
    </div>
  </>;
}
