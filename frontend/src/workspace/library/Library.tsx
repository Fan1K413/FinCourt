import { useEffect, useRef, useState } from "react";

import { disclosures, request, type Disclosure, type PageText, type Source } from "../../api";
import { SourceBadge } from "../../components/ui/Badge";
import {
  ArrowLeftIcon,
  ArrowUpRightIcon,
  BookOpenIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  PlusIcon,
} from "../../components/ui/Icons";
import { PageHeader } from "../../components/ui/PageHeader";
import { EmptyState, ErrorState, Skeleton } from "../../components/ui/States";

export interface Location {
  document: string;
  version: string;
  page: number;
  start?: number;
  end?: number;
}

export function Library({
  documents,
  location,
  visible,
  originLabel,
  onReturnOrigin,
  onImport,
}: {
  documents: Disclosure[];
  location: Location | null;
  visible: boolean;
  originLabel?: string;
  onReturnOrigin?: () => void;
  onImport: () => void;
}) {
  const [source, setSource] = useState<Source | "ALL">("ALL");
  const [selected, setSelected] = useState<Location | null>(location);
  const [loadedPage, setText] = useState<PageText | null>(null);
  const [error, setError] = useState("");
  const [upload, setUpload] = useState(false);
  const [advanced, setAdvanced] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadState, setUploadState] = useState("");
  const [uploadError, setUploadError] = useState(false);
  const highlightRef = useRef<HTMLElement>(null);
  const lastCitation = useRef<Location | null>(null);

  const file = documents.find(item => item.id === selected?.document);
  const parsed = file?.parses.find(item => item.version === selected?.version) ?? file?.parses.at(-1);
  const items = documents.filter(item => source === "ALL" || item.source_kind === source);
  const first = items[0];
  const text =
    loadedPage &&
    selected &&
    loadedPage.document_id === selected.document &&
    loadedPage.parse_version === selected.version &&
    loadedPage.number === selected.page
      ? loadedPage
      : null;

  useEffect(() => {
    if (location && lastCitation.current !== location) {
      lastCitation.current = location;
      setSelected(location);
      setSource("ALL");
    } else if (visible && !selected && first) {
      choose(first);
    }
  }, [location, visible, selected, first]);

  useEffect(() => {
    if (!visible || !selected) return;
    let active = true;
    const path =
      "/api/documents/" +
      encodeURIComponent(selected.document) +
      "/pages/" +
      selected.page +
      "?version=" +
      encodeURIComponent(selected.version);
    setText(null);
    setError("");
    request<PageText>(path).then(
      page => { if (active) setText(page); },
      problem => { if (active) setError(problem.message); },
    );
    return () => { active = false; };
  }, [selected, visible]);

  useEffect(() => {
    const mark = highlightRef.current;
    if (!visible || !mark || !text) return;
    const frame = requestAnimationFrame(() => {
      const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      mark.scrollIntoView({ block: "nearest", behavior: reduced ? "auto" : "smooth" });
    });
    return () => cancelAnimationFrame(frame);
  }, [text, visible]);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (uploading) return;
    const form = new FormData(event.currentTarget);
    const body = new FormData();
    body.set("file", form.get("file")!);
    body.set(
      "metadata",
      advanced
        ? String(form.get("metadata"))
        : JSON.stringify({
            id: form.get("id"),
            title: form.get("title"),
            subject: form.get("subject"),
            source_kind: form.get("source"),
            disclosure_type: form.get("type"),
            published_date: form.get("date"),
            source_url: form.get("url") || null,
          }),
    );
    setUploading(true);
    setUploadError(false);
    setUploadState("正在导入并解析公告…");
    try {
      const response = await fetch("/api/documents", { method: "POST", body });
      const item = await response.json();
      if (!response.ok) throw new Error(item.detail?.message ?? "导入失败，请核对字段后重试");
      setUploadState("已导入 " + item.title);
      setUploadError(false);
      setSource("ALL");
      setSelected({ document: item.id, version: item.parses[0].version, page: 1 });
      onImport();
    } catch (problem) {
      setUploadError(true);
      setUploadState((problem as Error).message);
    } finally {
      setUploading(false);
    }
  }

  function choose(item: Disclosure) {
    setSelected({ document: item.id, version: item.parses.at(-1)!.version, page: 1 });
  }

  const hasRange = selected?.start !== undefined && selected.end !== undefined;
  const chars = text && hasRange ? Array.from(text.text) : [];
  const validRange =
    hasRange &&
    text !== null &&
    selected!.start! >= 0 &&
    selected!.end! > selected!.start! &&
    selected!.end! <= chars.length;
  const locatorMismatch = Boolean(hasRange && text && !validRange);

  return (
    <>
      <PageHeader
        eyebrow="Disclosure Library"
        title="资料库"
        subtitle="管理真实公告与模拟资料，保留解析版本与原文文本范围高亮定位。"
        accent="ocean"
        actions={
          <button
            type="button"
            className={`fc-btn ${upload ? "fc-btn-secondary" : "fc-btn-primary"}`}
            onClick={() => setUpload(!upload)}
            aria-expanded={upload}
          >
            {!upload && <PlusIcon size={15} />}
            <span>{upload ? "取消导入" : "导入 PDF 公告"}</span>
          </button>
        }
      />

      {originLabel && onReturnOrigin && location && (
        <div className="fc-return-banner">
          <div style={{ display: "flex", alignItems: "center", gap: "0.65rem", flexWrap: "wrap" }}>
            <button
              type="button"
              className="fc-btn fc-btn-secondary fc-btn-sm"
              onClick={onReturnOrigin}
            >
              <ArrowLeftIcon size={14} />
              <span>返回「{originLabel}」</span>
            </button>
            <span className="meta">
              正在定位引用：第 {location.page} 页
              {location.start !== undefined && location.end !== undefined
                ? ` · 字符范围 ${location.start}–${location.end}`
                : ""}
            </span>
          </div>
          <span className="fc-badge">版本 {location.version}</span>
        </div>
      )}

      {upload && (
        <form className="sheet entry-form" onSubmit={submit}>
          <div className="form-header">
            <div>
              <h2 style={{ fontSize: "1.05rem", fontWeight: 700 }}>导入公告 PDF</h2>
              <p className="meta">请明确区分真实公告与模拟资料；上传失败时会保留当前填写内容。</p>
            </div>
            <button
              type="button"
              className="fc-btn fc-btn-ghost fc-btn-sm"
              onClick={() => setAdvanced(value => !value)}
            >
              {advanced ? "切换到标准表单" : "高级导入（使用 JSON）"}
            </button>
          </div>

          <label className="fc-field">
            <span>PDF 原文文件</span>
            <input
              className="fc-file-input"
              type="file"
              name="file"
              accept="application/pdf,.pdf"
              required
            />
          </label>

          <fieldset className="form-grid" hidden={advanced} disabled={advanced}>
            <label className="fc-field">
              <span>公告名称</span>
              <input className="fc-input" name="title" maxLength={240} required />
            </label>
            <label className="fc-field">
              <span>资料编号</span>
              <input
                className="fc-input"
                name="id"
                maxLength={96}
                pattern="[A-Za-z0-9][A-Za-z0-9_.\-]*"
                required
              />
            </label>
            <label className="fc-field">
              <span>公司代码</span>
              <input
                className="fc-input"
                name="subject"
                maxLength={96}
                pattern="[A-Za-z0-9][A-Za-z0-9_.\-]*"
                required
              />
            </label>
            <label className="fc-field">
              <span>披露日期</span>
              <input className="fc-input" name="date" type="date" required />
            </label>
            <label className="fc-field">
              <span>资料来源（必选区分）</span>
              <select className="fc-select" name="source">
                <option value="REAL">真实公告</option>
                <option value="SIMULATED">模拟资料</option>
              </select>
            </label>
            <label className="fc-field">
              <span>公告类型</span>
              <select className="fc-select" name="type">
                {Object.entries(disclosures).map(([value, label]) => (
                  <option key={value} value={value}>{label}</option>
                ))}
              </select>
            </label>
            <label className="fc-field">
              <span>来源链接（可选）</span>
              <input className="fc-input" name="url" type="url" placeholder="https://..." />
            </label>
          </fieldset>

          <fieldset hidden={!advanced} disabled={!advanced}>
            <label className="fc-field">
              <span>高级资料元数据 JSON</span>
              <textarea
                className="fc-textarea fc-mono"
                name="metadata"
                rows={6}
                required
                placeholder='{"id":"doc-1","title":"公告名称","subject":"688287","source_kind":"REAL","disclosure_type":"RESULTS","published_date":"2025-02-28"}'
              />
            </label>
          </fieldset>

          <div className="actions">
            <button type="submit" className="fc-btn fc-btn-primary" disabled={uploading}>
              {uploading ? "导入中…" : "确认导入"}
            </button>
            <span
              className="meta"
              role="status"
              style={uploadError ? { color: "var(--semantic-failed-ink)", fontWeight: 600 } : undefined}
            >
              {uploadState}
            </span>
          </div>
        </form>
      )}

      <div className="split">
        <section className="rail" aria-label="资料目录">
          <div className="rail-heading">
            <h2>公告目录</h2>
            <select
              aria-label="资料来源"
              value={source}
              onChange={e => {
                const next = e.target.value as typeof source;
                setSource(next);
                if (next !== "ALL" && file?.source_kind !== next) setSelected(null);
              }}
            >
              <option value="ALL">全部来源</option>
              <option value="REAL">真实公告</option>
              <option value="SIMULATED">模拟资料</option>
            </select>
          </div>

          {items.length === 0 ? (
            <EmptyState title="暂无资料" description="点击右上角“导入 PDF 公告”上传研究资料。" />
          ) : (
            <ul className="record-list">
              {items.map(item => (
                <li key={item.id}>
                  <button
                    type="button"
                    className="record"
                    aria-pressed={selected?.document === item.id}
                    onClick={() => choose(item)}
                  >
                    <span className="record-title">{item.title}</span>
                    <span className="record-meta-row">
                      <SourceBadge source={item.source_kind} />
                      <time className="meta" dateTime={item.published_date}>{item.published_date}</time>
                      <span className="meta">{disclosures[item.disclosure_type] ?? item.disclosure_type}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="sheet library-sheet">
          {file && selected && parsed ? (
            <div key={file.id} className="sheet-content">
              <header className="sheet-heading">
                <div className="sheet-meta">
                  <SourceBadge source={file.source_kind} />
                  {file.source_kind === "REAL" && <span className="fc-badge">{file.subject}</span>}
                  <time className="fc-badge" dateTime={file.published_date}>
                    披露 {file.published_date}
                  </time>
                  <span className="fc-badge">{disclosures[file.disclosure_type] ?? file.disclosure_type}</span>
                </div>
                <h2>{file.title}</h2>
                <div className="actions">
                  <a
                    href={
                      "/api/documents/" +
                      encodeURIComponent(file.id) +
                      "/file" +
                      (file.media_type === "application/pdf" ? "#page=" + selected.page : "")
                    }
                    target="_blank"
                    rel="noreferrer"
                  >
                    <span>打开原文件</span>
                    <ArrowUpRightIcon size={13} />
                  </a>
                  {file.source_url && (
                    <a href={file.source_url} target="_blank" rel="noreferrer">
                      <span>原始披露来源</span>
                      <ArrowUpRightIcon size={13} />
                    </a>
                  )}
                </div>
              </header>

              {file.media_type === "image/png" && (
                <div style={{ padding: "0 1.5rem" }}>
                  <img
                    className="source-scan"
                    src={"/api/documents/" + encodeURIComponent(file.id) + "/file"}
                    alt={file.title}
                  />
                </div>
              )}

              <div className="fc-reader-shell">
                <div className="fc-reader-paper">
                  <div className="page-bar">
                    <div className="page-bar-nav">
                      <button
                        type="button"
                        className="fc-btn fc-btn-secondary fc-btn-sm"
                        disabled={selected.page <= 1}
                        onClick={() =>
                          setSelected({ document: file.id, version: parsed.version, page: selected.page - 1 })
                        }
                      >
                        <ChevronLeftIcon size={14} />
                        <span>上一页</span>
                      </button>

                      <span className="tabular-nums">
                        第 {selected.page} / {parsed.page_count} 页
                      </span>

                      <button
                        type="button"
                        className="fc-btn fc-btn-secondary fc-btn-sm"
                        disabled={selected.page >= parsed.page_count}
                        onClick={() =>
                          setSelected({ document: file.id, version: parsed.version, page: selected.page + 1 })
                        }
                      >
                        <span>下一页</span>
                        <ChevronRightIcon size={14} />
                      </button>
                    </div>

                    <div className="page-bar-nav">
                      {parsed.page_count > 1 && (
                        <select
                          aria-label="跳转页码"
                          className="page-jump-select"
                          value={selected.page}
                          onChange={e =>
                            setSelected({
                              document: file.id,
                              version: parsed.version,
                              page: Number(e.target.value),
                            })
                          }
                        >
                          {Array.from({ length: parsed.page_count }, (_, idx) => idx + 1).map(num => (
                            <option key={num} value={num}>
                              第 {num} 页
                            </option>
                          ))}
                        </select>
                      )}
                      {file.parses.length > 1 && (
                        <select
                          aria-label="解析版本"
                          className="page-jump-select"
                          value={parsed.version}
                          onChange={e =>
                            setSelected({
                              document: file.id,
                              version: e.target.value,
                              page: 1,
                            })
                          }
                        >
                          {file.parses.map(p => (
                            <option key={p.version} value={p.version}>
                              解析 {p.version}
                            </option>
                          ))}
                        </select>
                      )}
                    </div>
                  </div>

                  {locatorMismatch && (
                    <p className="fc-locator-warning" role="status">
                      未能精确定位此段文本，已打开对应文档第 {selected.page} 页供人工核阅。
                    </p>
                  )}

                  {error ? (
                    <div style={{ padding: "1.25rem" }}>
                      <ErrorState title="读取原文页失败" message={error} />
                    </div>
                  ) : text ? (
                    <pre key={text.number} className="page-text">
                      {validRange ? (
                        <>
                          {chars.slice(0, selected.start).join("")}
                          <mark ref={highlightRef}>
                            {chars.slice(selected.start, selected.end).join("")}
                          </mark>
                          {chars.slice(selected.end).join("")}
                        </>
                      ) : (
                        text.text
                      )}
                    </pre>
                  ) : (
                    <Skeleton lines={6} />
                  )}
                </div>
              </div>

              <details className="result-section details">
                <summary>资料元信息与哈希校验</summary>
                <p className="meta">公司代码：{file.subject}</p>
                <p className="meta">
                  披露时间：{file.published_at ?? file.published_date}{" "}
                  {file.time_precision === "DATE_ONLY" ? "（仅日期精度）" : "（精确到 UTC 时间）"}
                </p>
                <p className="meta">
                  采集时间：{new Date(file.ingested_at).toLocaleString("zh-CN")}
                </p>
                <p className="meta">当前解析版本：{parsed.version}</p>
                <p className="meta hash">SHA-256：{file.sha256}</p>
              </details>
            </div>
          ) : (
            <EmptyState
              icon={<BookOpenIcon size={20} />}
              title="暂无选中原文"
              description="从左侧目录选择一份公告以浏览分页原文及证据高亮定位。"
            />
          )}
        </section>
      </div>
    </>
  );
}
