import type { ReactNode } from "react";
import { AlertTriangleIcon, CircleDashedIcon, RefreshIcon } from "./Icons";

export function EmptyState({
  title,
  description,
  icon,
  action,
}: {
  title: string;
  description: string;
  icon?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="fc-state-box fc-empty-state">
      <div className="fc-state-icon" aria-hidden="true">
        {icon ?? <CircleDashedIcon size={20} />}
      </div>
      <h3>{title}</h3>
      <p>{description}</p>
      {action && <div className="fc-state-action">{action}</div>}
    </div>
  );
}

export function ErrorState({
  title = "操作未能完成",
  message,
  note = "已有数据与历史记录已保留，未受本次请求影响。",
  onRetry,
}: {
  title?: string;
  message: string;
  note?: string;
  onRetry?: () => void;
}) {
  return (
    <div className="fc-error-banner error" role="alert">
      <div className="fc-error-icon" aria-hidden="true">
        <AlertTriangleIcon size={17} />
      </div>
      <div className="fc-error-body">
        <strong>{title}</strong>
        <p>{message}</p>
        {note && <p className="fc-error-note">{note}</p>}
      </div>
      {onRetry && (
        <button type="button" className="fc-btn fc-btn-secondary fc-btn-sm" onClick={onRetry}>
          <RefreshIcon size={13} />
          <span>重试</span>
        </button>
      )}
    </div>
  );
}

export function Skeleton({ lines = 3 }: { lines?: number }) {
  return (
    <div className="fc-skeleton" aria-busy="true" aria-label="正在加载">
      {Array.from({ length: lines }, (_, index) => (
        <span
          key={index}
          className="fc-skeleton-line"
          style={{ width: index === lines - 1 ? "64%" : index === 0 ? "88%" : "100%" }}
        />
      ))}
    </div>
  );
}
