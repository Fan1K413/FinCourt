import { formatDecimal, units } from "../../api";
import { EvidenceCard } from "../../components/evidence/EvidenceCard";
import { StatusBadge } from "../../components/ui/Badge";
import type { Location } from "../library/Library";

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

export function EvidenceLink({
  span,
  label,
  open,
}: {
  span: EvidenceSpan;
  label: string;
  open: (target: Location) => void;
}) {
  return (
    <button
      type="button"
      className="citation"
      onClick={() =>
        open({
          document: span.document_id,
          version: span.parse_version,
          page: span.page,
          start: span.start,
          end: span.end,
        })
      }
    >
      <span>{label}</span>
      <span className="citation-page">第 {span.page} 页 ↗</span>
    </button>
  );
}

export function TransferRecord({
  record,
  open,
  paymentLabel = "到账",
}: {
  record: TransferProjection;
  open: (target: Location) => void;
  paymentLabel?: string;
}) {
  const amount = record.consideration.amount;
  const labels = ["对价约定", "交割约定", "付款约定"];

  return (
    <>
      <div className="agreement-facts cols-3">
        <dl className="amount-slip">
          <dt>约定对价</dt>
          <dd>
            {formatDecimal(amount.value)} {units[amount.unit] ?? amount.unit}
          </dd>
          <dd className="meta">协议约定金额（已披露）</dd>
        </dl>

        <dl className="amount-slip">
          <dt>交割核实状态</dt>
          <dd>
            <StatusBadge status="UNVERIFIED" label="待核实" />
          </dd>
          <dd className="meta">{record.closing.needed}</dd>
        </dl>

        <dl className="amount-slip">
          <dt>{paymentLabel}核实状态</dt>
          <dd>
            <StatusBadge status="UNVERIFIED" label="待核实" />
          </dd>
          <dd className="meta">{record.payment.needed}</dd>
        </dl>
      </div>

      <ul className="details-list excerpts">
        {record.citations.map((span, index) => (
          <li key={span.id ?? span.start}>
            <EvidenceCard
              text={span.text}
              title={labels[index] ?? "原文引用"}
              page={span.page}
              location={{
                document: span.document_id,
                version: span.parse_version,
                page: span.page,
                start: span.start,
                end: span.end,
              }}
              onLocate={open}
            />
          </li>
        ))}
      </ul>
    </>
  );
}
