import { decisions, sourceLabels, type Decision, type Source } from "../../api";
import {
  AlertTriangleIcon,
  CheckCircleIcon,
  CircleDashedIcon,
  ClockIcon,
  FileTextIcon,
  FlaskIcon,
  LoaderIcon,
  XCircleIcon,
} from "./Icons";

export function DecisionBadge({
  decision,
  className = "",
}: {
  decision: Decision;
  className?: string;
}) {
  const icon =
    decision === "SUPPORTED" ? (
      <CheckCircleIcon size={13} />
    ) : decision === "REFUTED" ? (
      <XCircleIcon size={13} />
    ) : decision === "DISPUTED" ? (
      <AlertTriangleIcon size={13} />
    ) : (
      <CircleDashedIcon size={13} />
    );

  return (
    <strong
      className={`fc-badge fc-decision decision ${className}`.trim()}
      data-decision={decision}
    >
      {icon}
      <span>{decisions[decision]}</span>
    </strong>
  );
}

export function SourceBadge({
  source,
  className = "",
}: {
  source: Source;
  className?: string;
}) {
  return (
    <span
      className={`fc-badge fc-source ${className}`.trim()}
      data-source={source}
    >
      {source === "REAL" ? <FileTextIcon size={12} /> : <FlaskIcon size={12} />}
      <span>{sourceLabels[source]}</span>
    </span>
  );
}

export function ModeBadge({ mode }: { mode: string }) {
  if (!mode) return null;
  const isLive = mode === "live";
  return (
    <span
      className="fc-mode-badge mode"
      data-mode={mode}
      title={isLive ? "实时模式：接入真实智能体与受控 MCP 工具" : "离线演示模式：使用预设抽取与领域引擎"}
    >
      <span className="fc-mode-dot" aria-hidden="true" />
      <span>{isLive ? "实时模式 · live" : "离线演示 · fixture"}</span>
    </span>
  );
}

export type StatusKind =
  | "RUNNING"
  | "FAILED"
  | "CANCELLED"
  | "PENDING_REREVIEW"
  | "UNVERIFIED"
  | "CREDITED"
  | "DRAFT"
  | "READY_FOR_REVIEW"
  | "APPROVED"
  | "PUBLISHED"
  | "VALIDATION_FAILED"
  | "REJECTED"
  | "STALE"
  | "BASE_CHANGED";

const STATUS_LABELS: Record<StatusKind, string> = {
  RUNNING: "运行中",
  FAILED: "运行失败",
  CANCELLED: "已取消",
  PENDING_REREVIEW: "待重审",
  UNVERIFIED: "待核实",
  CREDITED: "已核验",
  DRAFT: "草稿",
  READY_FOR_REVIEW: "待审批",
  APPROVED: "已批准",
  PUBLISHED: "已发布",
  VALIDATION_FAILED: "验证失败",
  REJECTED: "已拒绝",
  STALE: "待重新验证",
  BASE_CHANGED: "基准版本已变化",
};

export function StatusBadge({
  status,
  label,
  className = "",
}: {
  status: StatusKind;
  label?: string;
  className?: string;
}) {
  const icon =
    status === "RUNNING" ? (
      <LoaderIcon size={12} />
    ) : status === "FAILED" || status === "VALIDATION_FAILED" || status === "REJECTED" ? (
      <XCircleIcon size={12} />
    ) : status === "PUBLISHED" || status === "CREDITED" || status === "APPROVED" ? (
      <CheckCircleIcon size={12} />
    ) : status === "CANCELLED" || status === "DRAFT" ? (
      <CircleDashedIcon size={12} />
    ) : (
      <ClockIcon size={12} />
    );

  return (
    <span
      className={`fc-badge fc-status ${className}`.trim()}
      data-status={status}
    >
      {icon}
      <span>{label ?? STATUS_LABELS[status]}</span>
    </span>
  );
}
