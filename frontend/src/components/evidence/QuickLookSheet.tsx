import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { disclosures, request, type Disclosure, type PageText } from "../../api";
import type { Location } from "../../workspace/library/Library";
import { SourceBadge } from "../ui/Badge";
import { ArrowUpRightIcon, ChevronLeftIcon, ChevronRightIcon, CloseIcon } from "../ui/Icons";
import { ErrorState, Skeleton } from "../ui/States";

export function QuickLookSheet({
  location,
  documents,
  onClose,
  onOpenLibrary,
}: {
  location: Location | null;
  documents: Disclosure[];
  onClose: () => void;
  onOpenLibrary: (place: Location) => void;
}) {
  const [activeLoc, setActiveLoc] = useState<Location | null>(location);
  const [pageData, setPageData] = useState<PageText | null>(null);
  const [error, setError] = useState("");
  const markRef = useRef<HTMLElement>(null);

  useEffect(() => {
    setActiveLoc(location);
  }, [location]);

  useEffect(() => {
    if (!activeLoc) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [activeLoc, onClose]);

  useEffect(() => {
    if (!activeLoc) return;
    let alive = true;
    setPageData(null);
    setError("");
    const path =
      "/api/documents/" +
      encodeURIComponent(activeLoc.document) +
      "/pages/" +
      activeLoc.page +
      "?version=" +
      encodeURIComponent(activeLoc.version);
    request<PageText>(path).then(
      res => { if (alive) setPageData(res); },
      err => { if (alive) setError(err.message); },
    );
    return () => { alive = false; };
  }, [activeLoc]);

  useEffect(() => {
    const mark = markRef.current;
    if (!mark || !pageData) return;
    const raf = requestAnimationFrame(() => {
      const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      mark.scrollIntoView({ block: "center", behavior: reduced ? "auto" : "smooth" });
    });
    return () => cancelAnimationFrame(raf);
  }, [pageData]);

  if (!activeLoc) return null;

  const doc = documents.find(item => item.id === activeLoc.document);
  const parsed = doc?.parses.find(p => p.version === activeLoc.version) ?? doc?.parses.at(-1);
  const maxPages = parsed?.page_count ?? Math.max(1, activeLoc.page);

  const hasRange = activeLoc.start !== undefined && activeLoc.end !== undefined;
  const chars = pageData && hasRange ? Array.from(pageData.text) : [];
  const validRange =
    hasRange &&
    pageData !== null &&
    activeLoc.start! >= 0 &&
    activeLoc.end! > activeLoc.start! &&
    activeLoc.end! <= chars.length;
  const locatorMismatch = Boolean(hasRange && pageData && !validRange);

  return createPortal(
    <div
      className="ql-backdrop"
      role="presentation"
      onClick={e => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <aside
        className="ql-sheet optic-glass"
        role="dialog"
        aria-modal="true"
        aria-label="原文快速预览（Quick Look）"
      >
        <header className="ql-header">
          <div className="ql-header-top">
            <span className="fc-badge">Quick Look · 原文抽屉</span>
            <button
              type="button"
              className="fc-icon-btn"
              aria-label="关闭快速预览"
              onClick={onClose}
            >
              <CloseIcon size={15} />
            </button>
          </div>

          <div className="ql-meta-row">
            {doc && <SourceBadge source={doc.source_kind} />}
            {doc && <span className="fc-badge">{doc.subject}</span>}
            {doc && <time className="fc-badge" dateTime={doc.published_date}>披露 {doc.published_date}</time>}
            {doc && <span className="fc-badge">{disclosures[doc.disclosure_type] ?? doc.disclosure_type}</span>}
          </div>

          <h2 className="ql-title">{doc?.title ?? activeLoc.document}</h2>

          <div className="ql-toolbar">
            <div className="ql-page-controls">
              <button
                type="button"
                className="fc-btn fc-btn-secondary fc-btn-sm"
                disabled={activeLoc.page <= 1}
                onClick={() => setActiveLoc({ ...activeLoc, page: activeLoc.page - 1, start: undefined, end: undefined })}
              >
                <ChevronLeftIcon size={14} />
                <span>上一页</span>
              </button>
              <span className="meta tabular-nums">
                第 {activeLoc.page} / {maxPages} 页
              </span>
              <button
                type="button"
                className="fc-btn fc-btn-secondary fc-btn-sm"
                disabled={activeLoc.page >= maxPages}
                onClick={() => setActiveLoc({ ...activeLoc, page: activeLoc.page + 1, start: undefined, end: undefined })}
              >
                <span>下一页</span>
                <ChevronRightIcon size={14} />
              </button>
            </div>

            <button
              type="button"
              className="fc-btn fc-btn-primary fc-btn-sm"
              onClick={() => onOpenLibrary(activeLoc)}
            >
              <span>在完整资料库中打开</span>
              <ArrowUpRightIcon size={13} />
            </button>
          </div>
        </header>

        <div className="ql-body">
          {locatorMismatch && (
            <p className="fc-locator-warning" style={{ margin: "0 0 0.85rem" }} role="status">
              未能精确定位此段文本，已打开对应文档第 {activeLoc.page} 页。
            </p>
          )}
          {error ? (
            <ErrorState title="读取原文页失败" message={error} />
          ) : pageData ? (
            <div className="ql-paper">
              <pre className="page-text">
                {validRange ? (
                  <>
                    {chars.slice(0, activeLoc.start).join("")}
                    <mark ref={markRef}>{chars.slice(activeLoc.start, activeLoc.end).join("")}</mark>
                    {chars.slice(activeLoc.end).join("")}
                  </>
                ) : (
                  pageData.text
                )}
              </pre>
            </div>
          ) : (
            <Skeleton lines={6} />
          )}
        </div>
      </aside>
    </div>,
    document.body,
  );
}
