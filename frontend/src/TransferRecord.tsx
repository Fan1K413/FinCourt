import { formatDecimal, units } from "./api";
import type { Location } from "./Library";

export interface EvidenceSpan {
  id?: string;
  document_id: string;
  parse_version: string;
  page: number;
  start: number;
  end: number;
  text: string;
}

export interface TransferProjection {
  concept: "equity_transfer";
  consideration: { amount: { value: string; unit: string }; status: "AGREED" };
  closing: { status: "UNVERIFIED"; needed: string };
  payment: { status: "UNVERIFIED"; needed: string };
  citations: EvidenceSpan[];
}

export function EvidenceLink({ span, label, open }: {
  span: EvidenceSpan; label: string; open: (target: Location) => void;
}) {
  return <button className="citation" onClick={() => open({
    document: span.document_id, version: span.parse_version, page: span.page,
    start: span.start, end: span.end,
  })}>
    <span>{label}</span><span className="citation-page">第 {span.page} 页 ↗</span>
  </button>;
}

export function TransferRecord({ record, open, paymentLabel = "到账" }: {
  record: TransferProjection; open: (target: Location) => void; paymentLabel?: string;
}) {
  const amount = record.consideration.amount;
  return <>
    <div className="agreement-facts">
      <dl className="amount-slip"><dt>约定对价</dt><dd>{formatDecimal(amount.value)} {units[amount.unit]}</dd></dl>
      <dl className="amount-slip"><dt>交割</dt><dd>待核实</dd><dd className="meta">{record.closing.needed}</dd></dl>
      <dl className="amount-slip"><dt>{paymentLabel}</dt><dd>待核实</dd><dd className="meta">{record.payment.needed}</dd></dl>
    </div>
    <ul className="details-list excerpts">{record.citations.map((span, index) => <li key={span.id ?? span.start}>
      <blockquote>{span.text}</blockquote>
      <EvidenceLink span={span} label={["对价约定", "交割约定", "付款约定"][index]} open={open} />
    </li>)}</ul>
  </>;
}
