import { useCallback, useEffect, useState } from "react";
import { formatDateTime, formatDecimal, request, shortId, type Location } from "../api";
import {
  ArrowRightIcon,
  ArrowUpRightIcon,
  FileTextIcon,
  LayersIcon,
  LockIcon,
  RefreshIcon,
  RotateCcwIcon,
  ShieldIcon,
} from "../components/Icons";
import { TransferRecord, type TransferProjection } from "../components/TransferRecord";
import { AlertBanner, CopyChip, EmptyState, PatchStepper } from "../components/UI";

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
  payload: {
    gap: string;
    scope: string;
    migration: string;
    operations: { id: string; definition: string }[];
  };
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

interface KnowledgeViewData {
  active_release: string;
  data_revision: number;
  releases: { id: string; manifest: { ontology: string } }[];
  patches: Patch[];
  projections: { document_id: string; value: Projection }[];
  pending_documents: string[];
  history: {
    id: string;
    action: string;
    release_id: string;
    previous_release: string;
    applied_at: string;
  }[];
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
      <div className="agreement-facts">
        <dl className="amount-slip changed">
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
            <blockquote>{item.text}</blockquote>
            <button
              type="button"
              className="citation"
              onClick={() =>
                open({
                  document: item.document_id,
                  version: item.parse_version,
                  page: item.page,
                  start: item.start,
                  end: item.end,
                })
              }
            >
              <FileTextIcon size={14} />
              <span>公告原文</span>
              <span className="citation-page">
                第 {item.page} 页 <ArrowUpRightIcon size={13} />
              </span>
            </button>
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
  return record.concept === "equity_transfer" ? (
    <TransferRecord record={record} open={open} />
  ) : (
    <AgreementRecord record={record} open={open} />
  );
}

export function KnowledgeView({
  visible,
  openCitation,
}: {
  visible: boolean;
  openCitation: (target: Location) => void;
}) {
  const [view, setView] = useState<KnowledgeViewData | null>(null);
  const [selection, setSelection] = useState("");
  const [token, setToken] = useState("");
  const [rollback, setRollback] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(async () => {
    const response = await request<KnowledgeViewData>("/api/knowledge-releases");
    setView(response);
    setSelection(current => current || response.patches[0]?.id || "");
    setRollback(current =>
      response.releases.some(
        item => item.id === current && item.id !== response.active_release,
      )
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
      await request(
        path,
        {},
        authorized ? { Authorization: "Bearer " + token } : undefined,
      );
      await refresh();
    } catch (problem) {
      setError((problem as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const item = view?.patches.find(patch => patch.id === selection);
  const patchPath = item && "/api/ontology-patches/" + item.id;
  const currentRelease = view?.releases.find(
    release => release.id === view.active_release,
  );
  const canRollback = (view?.releases.length ?? 0) > 1;
  const needsToken =
    canRollback ||
    item?.status === "READY_FOR_REVIEW" ||
    item?.status === "APPROVED";

  return (
    <>
      <div className="section-title">
        <div className="section-title-group">
          <span className="section-kicker">第五版 · EDITION 05 · ONTOLOGY BULLETIN</span>
          <h1>知识版本</h1>
          <p className="section-subtitle">
            编审公报：本体补丁沙盒验证、回归检查、口令审批付印及历史版本回滚
          </p>
        </div>
        <button
          type="button"
          className="secondary section-action"
          onClick={() => refresh().catch(problem => setError(problem.message))}
        >
          <RefreshIcon size={13} />
          <span>刷新</span>
        </button>
      </div>

      {error && <AlertBanner message={error} />}

      <div className="edition-spread">
        <div className="spread-left">
          <div className="page-folio-head">
            <strong>左版 · PAGE A</strong>
            <span>版本公报与维护控制台</span>
          </div>

          <div className="aside-box">
            <div className="aside-box-title">
              <ShieldIcon size={13} />
              <span>现行刊行版本</span>
            </div>
            <div className="sheet-meta" style={{ marginBottom: "0.45rem" }}>
              {view && (
                <span className="pill mono">资料修订 {view.data_revision}</span>
              )}
              {view?.pending_documents.length ? (
                <span
                  className="pill"
                  style={{
                    color: "var(--ochre)",
                    background: "var(--ochre-bg)",
                    borderColor: "var(--ochre-border)",
                  }}
                  data-pending-documents={view.pending_documents.length}
                >
                  待处理协议 {view.pending_documents.length} 份
                </span>
              ) : null}
            </div>
            <h2
              className="hash"
              style={{
                fontFamily: "var(--font-serif)",
                fontSize: "1.08rem",
                fontWeight: 800,
                marginBottom: "0.55rem",
                color: "var(--ink)",
              }}
            >
              {currentRelease?.manifest.ontology ?? "读取中…"}
            </h2>
            {view && <CopyChip label="Release" value={view.active_release} />}
          </div>

          {needsToken && (
            <div className="aside-box version-actions">
              <label style={{ minWidth: "13rem", flex: "1 1 13rem" }}>
                <span style={{ display: "inline-flex", alignItems: "center", gap: "0.3rem" }}>
                  <LockIcon size={12} /> 维护者口令
                </span>
                <input
                  type="password"
                  autoComplete="off"
                  placeholder="输入 FINCOURT_ADMIN_TOKEN"
                  value={token}
                  onChange={event => setToken(event.target.value)}
                />
              </label>
              {canRollback && (
                <div className="actions">
                  <select
                    aria-label="回滚版本"
                    value={rollback}
                    onChange={event => setRollback(event.target.value)}
                  >
                    <option value="">选择目标历史版本</option>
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
                    className="secondary"
                    disabled={!token || busy || !rollback}
                    onClick={() =>
                      apply("/api/knowledge-releases/" + rollback + "/rollback", true)
                    }
                  >
                    <RotateCcwIcon size={13} />
                    <span>回滚</span>
                  </button>
                </div>
              )}
            </div>
          )}

          <section className="rail">
            <div className="rail-heading">
              <h2>候选补丁 · {view?.patches.length ?? 0}</h2>
            </div>
            {view && !view.patches.length && <p className="empty">暂无补丁</p>}
            <ul className="record-list">
              {view?.patches.map((patch, idx) => (
                <li key={patch.id}>
                  <button
                    type="button"
                    className="record"
                    aria-pressed={patch.id === selection}
                    onClick={() => setSelection(patch.id)}
                  >
                    <div className="record-index-row">
                      <span className="record-num">{String(idx + 1).padStart(2, "0")}</span>
                      <span className="pill">{labels[patch.status] ?? patch.status}</span>
                    </div>
                    <span className="record-title">
                      {conceptLabels[patch.payload.operations[0]?.id] ??
                        patch.payload.operations[0]?.id ??
                        patch.id}
                    </span>
                    <span className="meta mono-num">{shortId(patch.id, 12)}</span>
                  </button>
                </li>
              ))}
            </ul>
          </section>

          {view?.history.length ? (
            <div className="result-section" style={{ borderTop: 0, paddingTop: 0 }}>
              <h3>刊印发布与回滚记录</h3>
              <ul className="details-list publication-history">
                {view.history.map(change => (
                  <li key={change.id}>
                    <span className="pill">
                      {change.action === "PUBLISH" ? "发布" : "回滚"}
                    </span>
                    <time className="meta" dateTime={change.applied_at}>
                      {formatDateTime(change.applied_at)}
                    </time>
                    <span className="meta hash">
                      {shortId(change.previous_release, 12)} →{" "}
                      {shortId(change.release_id, 12)}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>

        <div className="spread-crease" aria-hidden="true">
          <span>明证报 · 第五版</span>
        </div>

        <div className="spread-right">
          <div className="page-folio-head">
            <strong>右版 · PAGE B</strong>
            <span>补丁样张与结构投影</span>
          </div>

          <section className="sheet" aria-busy={busy}>
            {view?.projections.map(record => (
              <div
                className="result-section"
                style={{ borderTop: 0 }}
                key={record.document_id}
                data-projection-document={record.document_id}
              >
                <h3>
                  <LayersIcon size={15} />
                  <span>已发布结构投影 · {conceptLabels[record.value.concept] ?? record.value.concept}</span>
                </h3>
                <RecordDetails record={record.value} open={openCitation} />
              </div>
            ))}

            {item && patchPath ? (
              <div
                className="result-section"
                style={!view?.projections.length ? { borderTop: 0 } : undefined}
                data-patch-status={item.status}
              >
                <div className="comparison-heading">
                  <h3>补丁审校样张</h3>
                  <span className="decision">{labels[item.status] ?? item.status}</span>
                </div>

                <PatchStepper status={item.status} />

                {item.validation && (
                  <>
                    <div className="amount-pair">
                      <dl className="amount-slip">
                        <dt>原版本能力</dt>
                        <dd>
                          {item.validation.before.concept_present
                            ? "已有此概念"
                            : "无此概念"}
                        </dd>
                      </dl>
                      <span className="change-arrow" aria-hidden="true">
                        <ArrowRightIcon size={18} />
                      </span>
                      <dl className="amount-slip changed">
                        <dt>候选版本投影</dt>
                        <dd>
                          {item.validation.after
                            ? conceptLabels[item.validation.after.concept] ??
                              item.validation.after.concept
                            : "未通过验证"}
                        </dd>
                      </dl>
                    </div>

                    {item.validation.after &&
                      item.published_release !== view?.active_release && (
                        <RecordDetails
                          record={item.validation.after}
                          open={openCitation}
                        />
                      )}

                    {item.validation.new_case_error && (
                      <div style={{ marginTop: "0.75rem" }}>
                        <AlertBanner message={item.validation.new_case_error.message} />
                      </div>
                    )}
                  </>
                )}

                <div className="actions">
                  {!["PUBLISHED", "REJECTED"].includes(item.status) && (
                    <button
                      type="button"
                      className="secondary"
                      disabled={busy}
                      onClick={() => apply(patchPath + "/validate", false)}
                    >
                      验证补丁
                    </button>
                  )}
                  {item.status === "READY_FOR_REVIEW" && (
                    <button
                      type="button"
                      disabled={busy || !token}
                      onClick={() => apply(patchPath + "/approve", true)}
                    >
                      批准补丁
                    </button>
                  )}
                  {item.status === "APPROVED" && (
                    <button
                      type="button"
                      disabled={busy || !token}
                      onClick={() => apply(patchPath + "/publish", true)}
                    >
                      发布知识版本
                    </button>
                  )}
                </div>

                <details className="details inline-details">
                  <summary>补丁说明与回归清单</summary>
                  <p>{item.payload.gap}</p>
                  <p className="meta" style={{ marginTop: "0.4rem" }}>
                    {item.payload.migration}
                  </p>
                  {item.validation && (
                    <div style={{ marginTop: "0.65rem" }}>
                      <p className="meta" style={{ marginBottom: "0.45rem" }}>
                        资料修订 {item.validation.data_revision} · 未迁移{" "}
                        {item.validation.unmapped.length} 份
                      </p>
                      <ul className="regression-list">
                        {item.validation.checks.map(check => (
                          <li key={check.id}>
                            <span>{check.id}</span>
                            <span
                              className="pill"
                              style={{
                                color: check.passed ? "var(--emerald)" : "var(--crimson)",
                                background: check.passed
                                  ? "var(--emerald-bg)"
                                  : "var(--crimson-bg)",
                              }}
                            >
                              {check.passed ? "通过" : "失败"}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </details>
              </div>
            ) : (
              view &&
              !view.projections.length && (
                <EmptyState
                  icon={<LayersIcon size={20} />}
                  title="暂无补丁详情"
                  description="从左侧选择本体补丁查看验证预览与发布记录。"
                />
              )
            )}
          </section>
        </div>
      </div>
    </>
  );
}
