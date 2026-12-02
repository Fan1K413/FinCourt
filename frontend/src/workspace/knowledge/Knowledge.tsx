import { useCallback, useEffect, useState } from "react";

import { formatDecimal, request } from "../../api";
import { EvidenceCard } from "../../components/evidence/EvidenceCard";
import { StatusBadge, type StatusKind } from "../../components/ui/Badge";
import { ConfirmDialog } from "../../components/ui/ConfirmDialog";
import { ArrowRightIcon, GitBranchIcon, LockIcon, RefreshIcon } from "../../components/ui/Icons";
import { PageHeader } from "../../components/ui/PageHeader";
import { EmptyState, ErrorState, Skeleton } from "../../components/ui/States";
import type { Location } from "../library/Library";
import { TransferRecord, type TransferProjection } from "../dossiers/TransferRecord";

interface Span {
  document_id: string;
  parse_version: string;
  page: number;
  start: number;
  end: number;
  text: string;
}
interface Agreement {
  concept: "conditional_agreement";
  amount: { value: string; currency: string };
  conditions: ("SIGN_AND_SEAL" | "FORMAL_CONTRACT")[];
  recognized_revenue: string | null;
  citations: Span[];
}
type Projection = Agreement | TransferProjection;
interface Patch {
  id: string;
  status: string;
  base_release: string;
  published_release: string | null;
  payload: { gap: string; scope: string; migration: string; operations: { id: string; definition: string }[] };
  validation: {
    passed: boolean;
    data_revision: number;
    before: { concept_present: boolean };
    after: Projection | null;
    checks: { id: string; passed: boolean }[];
    new_case_error: { message: string } | null;
    unmapped: string[];
  } | null;
}
interface KnowledgeView {
  active_release: string;
  data_revision: number;
  releases: { id: string; manifest: { ontology: string } }[];
  patches: Patch[];
  projections: { document_id: string; value: Projection }[];
  pending_documents: string[];
  history: { id: string; action: string; release_id: string; previous_release: string; applied_at: string }[];
}

const labels: Record<string, string> = {
  DRAFT: "草稿",
  READY_FOR_REVIEW: "待审批",
  VALIDATION_FAILED: "验证失败",
  APPROVED: "已批准",
  REJECTED: "已拒绝",
  PUBLISHED: "已发布",
};
const conceptLabels: Record<string, string> = {
  conditional_agreement: "附条件协议",
  equity_transfer: "股权转让",
};

function AgreementRecord({
  record,
  open,
}: {
  record: Agreement;
  open: (target: Location) => void;
}) {
  return (
    <>
      <div className="agreement-facts cols-2">
        <dl className="amount-slip">
          <dt>备忘录上限</dt>
          <dd>
            {formatDecimal(record.amount.value)}{" "}
            {record.amount.currency === "CNY" ? "元" : record.amount.currency}
          </dd>
        </dl>
        <dl className="amount-slip">
          <dt>协议状态</dt>
          <dd>尚未生效</dd>
        </dl>
        <dl className="amount-slip">
          <dt>备忘录生效条件</dt>
          <dd>{record.conditions.includes("SIGN_AND_SEAL") ? "双方签字盖章" : "未知"}</dd>
        </dl>
        <dl className="amount-slip">
          <dt>已确认收入</dt>
          <dd>{record.recognized_revenue ?? "金额未披露"}</dd>
          {record.conditions.includes("FORMAL_CONTRACT") && (
            <dd className="meta">签署正式合同后按净额法确认</dd>
          )}
        </dl>
      </div>
      <ul className="details-list excerpts">
        {record.citations.map(item => (
          <li key={item.page + ":" + item.start}>
            <EvidenceCard
              text={item.text}
              title="公告原文"
              page={item.page}
              location={{
                document: item.document_id,
                version: item.parse_version,
                page: item.page,
                start: item.start,
                end: item.end,
              }}
              onLocate={open}
            />
          </li>
        ))}
      </ul>
    </>
  );
}

function RecordDetails({
  record,
  open,
}: {
  record: Projection;
  open: (target: Location) => void;
}) {
  return record.concept === "equity_transfer"
    ? <TransferRecord record={record} open={open} />
    : <AgreementRecord record={record} open={open} />;
}

export function Knowledge({
  visible,
  openCitation,
}: {
  visible: boolean;
  openCitation: (target: Location) => void;
}) {
  const [view, setView] = useState<KnowledgeView | null>(null);
  const [selection, setSelection] = useState("");
  const [statusFilter, setStatusFilter] = useState<"ALL" | "PENDING" | "PUBLISHED">("ALL");
  const [token, setToken] = useState("");
  const [rollback, setRollback] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [pendingAction, setPendingAction] = useState<
    | { kind: "approve" | "publish"; path: string; label: string }
    | { kind: "rollback"; targetId: string; targetLabel: string }
    | null
  >(null);

  const refresh = useCallback(async () => {
    const response = await request<KnowledgeView>("/api/knowledge-releases");
    setView(response);
    setSelection(current => current || response.patches[0]?.id || "");
    setRollback(current =>
      response.releases.some(item => item.id === current && item.id !== response.active_release)
        ? current
        : "",
    );
  }, []);

  useEffect(() => {
    if (visible) refresh().catch(problem => setError(problem.message));
  }, [visible, refresh]);

  async function apply(path: string, authorized: boolean) {
    setBusy(true);
    setError("");
    try {
      await request(path, {}, authorized ? { Authorization: "Bearer " + token } : undefined);
      await refresh();
    } catch (problem) {
      setError((problem as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const patches = (view?.patches ?? []).filter(patch => {
    if (statusFilter === "PUBLISHED") return patch.status === "PUBLISHED";
    if (statusFilter === "PENDING") return patch.status !== "PUBLISHED" && patch.status !== "REJECTED";
    return true;
  });

  const item = view?.patches.find(patch => patch.id === selection);
  const patchPath = item && "/api/ontology-patches/" + item.id;
  const currentRelease = view?.releases.find(release => release.id === view.active_release);
  const canRollback = (view?.releases.length ?? 0) > 1;
  const needsToken =
    canRollback || item?.status === "READY_FOR_REVIEW" || item?.status === "APPROVED";
  const rollbackTarget = view?.releases.find(r => r.id === rollback);

  return (
    <>
      <PageHeader
        eyebrow="Knowledge Governance"
        title="知识版本"
        subtitle="程序验证候选补丁并由维护者审批发布，保持生产知识结构可审计、可对比、可回滚。"
        accent="knowledge"
        actions={
          <button
            type="button"
            className="fc-btn fc-btn-secondary"
            onClick={() => refresh().catch(problem => setError(problem.message))}
          >
            <RefreshIcon size={14} />
            <span>刷新版本状态</span>
          </button>
        }
      />

      {error && <ErrorState message={error} />}

      <div className="split">
        <section className="rail" aria-label="候选补丁列表">
          <div className="rail-heading">
            <h2>候选补丁</h2>
            <span className="meta tabular-nums">{patches.length} 项</span>
          </div>

          <div className="rail-filter-pills" role="group" aria-label="补丁状态筛选">
            <button
              type="button"
              className="rail-pill"
              aria-pressed={statusFilter === "ALL"}
              onClick={() => setStatusFilter("ALL")}
            >
              全部
            </button>
            <button
              type="button"
              className="rail-pill"
              aria-pressed={statusFilter === "PENDING"}
              onClick={() => setStatusFilter("PENDING")}
            >
              待处理
            </button>
            <button
              type="button"
              className="rail-pill"
              aria-pressed={statusFilter === "PUBLISHED"}
              onClick={() => setStatusFilter("PUBLISHED")}
            >
              已发布
            </button>
          </div>

          {view && !patches.length ? (
            <EmptyState
              icon={<GitBranchIcon size={18} />}
              title="暂无匹配补丁"
              description="当前筛选条件下没有候选或已发布补丁。"
            />
          ) : (
            <ul className="record-list">
              {patches.map(patch => (
                <li key={patch.id}>
                  <button
                    type="button"
                    className="record"
                    aria-pressed={patch.id === selection}
                    onClick={() => setSelection(patch.id)}
                  >
                    <span className="record-title">
                      {conceptLabels[patch.payload.operations[0].id] ?? patch.payload.operations[0].id}
                    </span>
                    <span className="record-meta-row">
                      <StatusBadge
                        status={(patch.status as StatusKind) || "DRAFT"}
                        label={labels[patch.status] ?? patch.status}
                      />
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="sheet" aria-busy={busy}>
          <header className="sheet-heading">
            <div className="sheet-meta">
              <StatusBadge status="PUBLISHED" label="当前生效版本" />
              {view && <span className="fc-badge tabular-nums">资料修订 #{view.data_revision}</span>}
              {view?.pending_documents.length ? (
                <span className="fc-badge" data-pending-documents={view.pending_documents.length}>
                  待处理协议 {view.pending_documents.length} 份
                </span>
              ) : null}
            </div>
            <h2 className="hash">{currentRelease?.manifest.ontology ?? "读取中…"}</h2>
          </header>

          {needsToken && (
            <div className="result-section version-actions">
              <label className="fc-field" style={{ minWidth: "15rem" }}>
                <span className="fc-field-label">
                  <LockIcon size={13} />
                  <span>维护者口令（仅用于审批/发布/回滚鉴权）</span>
                </span>
                <input
                  className="fc-input"
                  type="password"
                  autoComplete="off"
                  value={token}
                  onChange={event => setToken(event.target.value)}
                />
              </label>

              {canRollback && (
                <div className="actions">
                  <select
                    className="fc-select"
                    aria-label="回滚版本"
                    value={rollback}
                    onChange={event => setRollback(event.target.value)}
                  >
                    <option value="">选择回滚目标版本</option>
                    {view?.releases
                      .filter(release => release.id !== view.active_release)
                      .map(release => (
                        <option key={release.id} value={release.id}>
                          {release.manifest.ontology}
                        </option>
                      ))}
                  </select>
                  <button
                    type="button"
                    className="fc-btn fc-btn-danger"
                    disabled={!token || busy || !rollback}
                    onClick={() =>
                      setPendingAction({
                        kind: "rollback",
                        targetId: rollback,
                        targetLabel: rollbackTarget?.manifest.ontology ?? rollback,
                      })
                    }
                  >
                    回滚版本
                  </button>
                </div>
              )}
            </div>
          )}

          {view?.projections.map(record => (
            <div
              className="result-section"
              key={record.document_id}
              data-projection-document={record.document_id}
            >
              <div className="comparison-heading">
                <h3>当前生效映射：{conceptLabels[record.value.concept]}</h3>
                <span className="meta fc-mono">{record.document_id}</span>
              </div>
              <RecordDetails record={record.value} open={openCitation} />
            </div>
          ))}

          {item && patchPath && (
            <div className="result-section" data-patch-status={item.status}>
              <div className="comparison-heading">
                <div style={{ display: "flex", alignItems: "center", gap: "0.55rem", flexWrap: "wrap" }}>
                  <h3>候选补丁与版本差异</h3>
                  {item.published_release !== view?.active_release && (
                    <span className="fc-badge">候选提案 · 尚未生效</span>
                  )}
                </div>
                <StatusBadge
                  status={(item.status as StatusKind) || "DRAFT"}
                  label={labels[item.status] ?? item.status}
                />
              </div>

              {item.validation && (
                <>
                  <div className="amount-pair">
                    <dl className="amount-slip">
                      <dt>原版本结构</dt>
                      <dd>{item.validation.before.concept_present ? "已有此概念" : "无此类型"}</dd>
                    </dl>
                    <span className="change-arrow" aria-hidden="true">
                      <ArrowRightIcon size={16} />
                    </span>
                    <dl className="amount-slip changed">
                      <dt>候选版本映射</dt>
                      <dd>
                        {item.validation.after
                          ? conceptLabels[item.validation.after.concept]
                          : "未通过验证"}
                      </dd>
                    </dl>
                  </div>

                  {item.validation.after && item.published_release !== view?.active_release && (
                    <div style={{ marginTop: "0.85rem" }}>
                      <RecordDetails record={item.validation.after} open={openCitation} />
                    </div>
                  )}

                  {item.validation.new_case_error && (
                    <div style={{ marginTop: "0.75rem" }}>
                      <ErrorState title="新案例验证错误" message={item.validation.new_case_error.message} />
                    </div>
                  )}
                </>
              )}

              <div className="actions" style={{ marginTop: "1rem" }}>
                {!["PUBLISHED", "REJECTED"].includes(item.status) && (
                  <button
                    type="button"
                    className="fc-btn fc-btn-secondary"
                    disabled={busy}
                    onClick={() => apply(patchPath + "/validate", false)}
                  >
                    验证补丁
                  </button>
                )}
                {item.status === "READY_FOR_REVIEW" && (
                  <button
                    type="button"
                    className="fc-btn fc-btn-primary"
                    disabled={busy || !token}
                    onClick={() =>
                      setPendingAction({
                        kind: "approve",
                        path: patchPath + "/approve",
                        label: conceptLabels[item.payload.operations[0].id] ?? item.id,
                      })
                    }
                  >
                    批准补丁
                  </button>
                )}
                {item.status === "APPROVED" && (
                  <button
                    type="button"
                    className="fc-btn fc-btn-primary"
                    disabled={busy || !token}
                    onClick={() =>
                      setPendingAction({
                        kind: "publish",
                        path: patchPath + "/publish",
                        label: conceptLabels[item.payload.operations[0].id] ?? item.id,
                      })
                    }
                  >
                    发布知识版本
                  </button>
                )}
              </div>

              <details className="details inline-details">
                <summary>补丁详情与回归检查</summary>
                <p><strong>识别缺口：</strong>{item.payload.gap}</p>
                <p><strong>迁移策略：</strong>{item.payload.migration}</p>
                {item.validation && (
                  <>
                    <p className="meta" style={{ marginTop: "0.5rem" }}>
                      资料修订 #{item.validation.data_revision} · 未迁移文档 {item.validation.unmapped.length} 份
                    </p>
                    <ul style={{ marginTop: "0.45rem" }}>
                      {item.validation.checks.map(check => (
                        <li key={check.id}>
                          <span className="fc-mono">{check.id}</span> · {check.passed ? "通过" : "失败"}
                        </li>
                      ))}
                    </ul>
                  </>
                )}
              </details>
            </div>
          )}

          {view?.history.length ? (
            <div className="result-section">
              <h3>发布与回滚记录</h3>
              <ul className="details-list publication-history">
                {view.history.map(change => (
                  <li key={change.id}>
                    <StatusBadge
                      status={change.action === "PUBLISH" ? "PUBLISHED" : "READY_FOR_REVIEW"}
                      label={change.action === "PUBLISH" ? "发布" : "回滚"}
                    />
                    <time className="meta" dateTime={change.applied_at}>
                      {new Date(change.applied_at).toLocaleString("zh-CN")}
                    </time>
                    <span className="meta fc-mono">
                      {change.previous_release.slice(0, 12)} → {change.release_id.slice(0, 12)}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </section>
      </div>

      <ConfirmDialog
        open={pendingAction !== null}
        tone={pendingAction?.kind === "rollback" ? "danger" : "primary"}
        title={
          pendingAction?.kind === "rollback"
            ? "确认回滚知识版本？"
            : pendingAction?.kind === "publish"
              ? "确认发布新知识版本？"
              : "确认批准候选补丁？"
        }
        description={
          pendingAction?.kind === "rollback"
            ? "回滚会将当前生效本体恢复到所选历史版本，并记录一条不可篡改的变更记录。"
            : pendingAction?.kind === "publish"
              ? "发布后将使该候选补丁成为当前生效的知识版本，影响后续公告抽取与审查。"
              : "批准操作确认该候选补丁已通过回归测试并准备进入发布阶段。"
        }
        details={
          pendingAction?.kind === "rollback" ? (
            <>
              <div>当前版本：<span className="fc-mono">{currentRelease?.manifest.ontology ?? view?.active_release}</span></div>
              <div>目标回滚版本：<span className="fc-mono">{pendingAction.targetLabel}</span></div>
            </>
          ) : pendingAction ? (
            <>
              <div>操作对象：{pendingAction.label}</div>
              <div>当前生效版本：<span className="fc-mono">{currentRelease?.manifest.ontology ?? view?.active_release}</span></div>
            </>
          ) : null
        }
        confirmLabel={
          pendingAction?.kind === "rollback"
            ? "确认回滚"
            : pendingAction?.kind === "publish"
              ? "确认发布"
              : "确认批准"
        }
        busy={busy}
        onCancel={() => setPendingAction(null)}
        onConfirm={() => {
          const currentAction = pendingAction;
          setPendingAction(null);
          if (!currentAction) return;
          if (currentAction.kind === "rollback") {
            apply("/api/knowledge-releases/" + currentAction.targetId + "/rollback", true);
          } else {
            apply(currentAction.path, true);
          }
        }}
      />
    </>
  );
}
