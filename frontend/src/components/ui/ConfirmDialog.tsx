import { useEffect, useId, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { AlertTriangleIcon, CloseIcon, ShieldCheckIcon } from "./Icons";

export function ConfirmDialog({
  open,
  title,
  description,
  details,
  confirmLabel,
  cancelLabel = "取消",
  tone = "primary",
  busy = false,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  description: string;
  details?: ReactNode;
  confirmLabel: string;
  cancelLabel?: string;
  tone?: "primary" | "danger";
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const titleId = useId();
  const descId = useId();
  const cancelRef = useRef<HTMLButtonElement>(null);
  const previousFocus = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!open) return;
    previousFocus.current = document.activeElement as HTMLElement | null;
    cancelRef.current?.focus();

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !busy) {
        onCancel();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      previousFocus.current?.focus?.();
    };
  }, [open, busy, onCancel]);

  if (!open) return null;

  return createPortal(
    <div
      className="fc-dialog-backdrop"
      role="presentation"
      onClick={event => {
        if (event.target === event.currentTarget && !busy) onCancel();
      }}
    >
      <div
        className="fc-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descId}
      >
        <div className="fc-dialog-header">
          <div className={`fc-dialog-icon ${tone === "danger" ? "danger" : "primary"}`} aria-hidden="true">
            {tone === "danger" ? <AlertTriangleIcon size={18} /> : <ShieldCheckIcon size={18} />}
          </div>
          <div className="fc-dialog-title-wrap">
            <h2 id={titleId}>{title}</h2>
            <p id={descId}>{description}</p>
          </div>
          <button
            type="button"
            className="fc-icon-btn"
            aria-label="关闭确认对话框"
            disabled={busy}
            onClick={onCancel}
          >
            <CloseIcon size={16} />
          </button>
        </div>

        {details && <div className="fc-dialog-body">{details}</div>}

        <div className="fc-dialog-actions">
          <button
            ref={cancelRef}
            type="button"
            className="fc-btn fc-btn-secondary"
            disabled={busy}
            onClick={onCancel}
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            className={`fc-btn ${tone === "danger" ? "fc-btn-danger" : "fc-btn-primary"}`}
            disabled={busy}
            onClick={onConfirm}
          >
            {busy ? "执行中…" : confirmLabel}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
