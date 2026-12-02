import type { ReactNode } from "react";

export function PageHeader({
  title,
  subtitle,
  eyebrow,
  accent,
  actions,
}: {
  title: string;
  subtitle: string;
  eyebrow?: string;
  accent?: "keynote" | "ocean" | "sunset" | "knowledge";
  actions?: ReactNode;
}) {
  return (
    <header className="fc-page-header" data-accent={accent ?? "keynote"}>
      <div className="fc-page-header-main">
        {eyebrow && <p className="fc-page-eyebrow">{eyebrow}</p>}
        <div className="fc-page-title-row">
          <h1>{title}</h1>
        </div>
        <p className="fc-page-subtitle">{subtitle}</p>
      </div>
      {actions && <div className="fc-page-actions">{actions}</div>}
    </header>
  );
}
