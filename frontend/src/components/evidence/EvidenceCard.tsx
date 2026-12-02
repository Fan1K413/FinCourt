import type { Source } from "../../api";
import type { Location } from "../../workspace/library/Library";
import { SourceBadge } from "../ui/Badge";
import { ArrowUpRightIcon } from "../ui/Icons";

const ROLE_LABELS: Record<string, string> = {
  SUPPORT: "支持",
  REFUTE: "反证",
  CONTEXT: "背景",
  BOTH: "支持与反证",
};

export function EvidenceCard({
  text,
  title,
  page,
  role,
  sourceKind,
  publishedDate,
  citationId,
  location,
  onLocate,
}: {
  text: string;
  title: string;
  page: number;
  role?: string;
  sourceKind?: Source;
  publishedDate?: string;
  citationId?: string;
  location: Location;
  onLocate: (place: Location) => void;
}) {
  return (
    <article className="fc-evidence-card" data-role={role ?? "CONTEXT"}>
      <blockquote className="fc-evidence-quote">{text}</blockquote>
      <div className="fc-evidence-footer">
        <div className="fc-evidence-tags">
          {role && (
            <span className="fc-role-tag" data-role={role}>
              {ROLE_LABELS[role] ?? role}
            </span>
          )}
          {sourceKind && <SourceBadge source={sourceKind} />}
          {publishedDate && <time className="fc-meta-inline" dateTime={publishedDate}>{publishedDate}</time>}
        </div>
        <button
          type="button"
          className="citation fc-citation-btn"
          data-citation-id={citationId}
          onClick={() => onLocate(location)}
        >
          <span className="fc-citation-title">{title}</span>
          <span className="citation-page fc-citation-page">
            第 {page} 页 <ArrowUpRightIcon size={13} />
          </span>
        </button>
      </div>
    </article>
  );
}
