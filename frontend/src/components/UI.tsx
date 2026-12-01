import { useState, type ReactNode } from "react";
import { decisions, shortId, sourceLabels, type Decision, type Source } from "../api";
import {
  AlertTriangleIcon,
  CheckCircleIcon,
  CheckIcon,
  CopyIcon,
  HelpCircleIcon,
  XCircleIcon,
} from "./Icons";

function DecisionIcon({ decision }: { decision?: Decision }) {
  if (decision === "SUPPORTED") return <CheckCircleIcon size={13} />;
  if (decision === "REFUTED") return <XCircleIcon size={13} />;
  if (decision === "DISPUTED") return <AlertTriangleIcon size={13} />;
  return <HelpCircleIcon size={13} />;
}

export function DecisionBadge({
  decision,
  strong = false,
  label,
}: {
  decision?: Decision;
  strong?: boolean;
  label?: string;
}) {
  const text = label ?? (decision ? decisions[decision] : "未知");
  if (strong) {
    return (
      <strong className="decision" data-decision={decision}>
        <DecisionIcon decision={decision} />
        <span>{text}</span>
      </strong>
    );
  }
  return (
    <span className="decision" data-decision={decision}>
      <DecisionIcon decision={decision} />
      <span>{text}</span>
    </span>
  );
}

export function SourcePill({ source }: { source: Source }) {
  return (
    <span className="pill source-pill" data-source={source}>
      {sourceLabels[source]}
    </span>
  );
}

const patchSteps = [
  { key: "DRAFT", label: "初稿" },
  { key: "READY_FOR_REVIEW", label: "待审批" },
  { key: "APPROVED", label: "已批准" },
  { key: "PUBLISHED", label: "已付印" },
] as const;

export function PatchStepper({
  status,
  stale = false,
  baseChanged = false,
}: {
  status: string;
  stale?: boolean;
  baseChanged?: boolean;
}) {
  const failed = status === "VALIDATION_FAILED" || status === "REJECTED";
  const order = ["DRAFT", "READY_FOR_REVIEW", "APPROVED", "PUBLISHED"];
  const effectiveIndex = failed
    ? 1
    : stale || baseChanged
      ? 0
      : Math.max(0, order.indexOf(status));

  return (
    <div className="patch-stepper" aria-label="补丁治理阶段">
      {patchSteps.map((step, index) => {
        let state: "pending" | "active" | "done" | "failed" = "pending";
        if (status === "PUBLISHED") {
          state = "done";
        } else if (failed && index === effectiveIndex) {
          state = "failed";
        } else if (index < effectiveIndex) {
          state = "done";
        } else if (index === effectiveIndex) {
          state = "active";
        }
        return (
          <div key={step.key} className="patch-step" data-state={state}>
            <span>0{index + 1}</span>
            <span>{step.label}</span>
          </div>
        );
      })}
    </div>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon: ReactNode;
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="empty-state">
      <div className="empty-state-icon">{icon}</div>
      <div className="empty-state-title">{title}</div>
      {description && <p className="empty-state-desc">{description}</p>}
      {action}
    </div>
  );
}

export function AlertBanner({
  message,
  tone = "danger",
}: {
  message: string;
  tone?: "danger" | "warning" | "info";
}) {
  const role = tone === "danger" ? "alert" : "status";
  return (
    <div className={tone === "danger" ? "error" : `alert-banner ${tone}`} role={role}>
      <AlertTriangleIcon size={15} style={{ flexShrink: 0, marginTop: "2px" }} />
      <span>{message}</span>
    </div>
  );
}

export function CopyChip({ label, value }: { label: string; value: string }) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      // Ignore clipboard failures in restricted environments.
    }
  }

  return (
    <button type="button" className="copy-chip" title={value} onClick={copy}>
      <span>{label}</span>
      <span>{copied ? "已复制" : shortId(value, 14)}</span>
      {copied ? <CheckIcon size={12} /> : <CopyIcon size={12} />}
    </button>
  );
}
