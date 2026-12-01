import { useEffect, useRef, useState } from "react";
import {
  disclosures,
  formatDateTime,
  request,
  type Disclosure,
  type Location,
  type PageText,
  type Source,
} from "../api";
import {
  ArchiveIcon,
  ArrowUpRightIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  FileTextIcon,
  SearchIcon,
  UploadIcon,
} from "../components/Icons";
import { AlertBanner, CopyChip, EmptyState, SourcePill } from "../components/UI";

export type { Location };

export function LibraryView({
  documents,
  location,
  visible,
  onImport,
}: {
  documents: Disclosure[];
  location: Location | null;
  visible: boolean;
  onImport: () => void;
}) {
  const [source, setSource] = useState<Source | "ALL">("ALL");
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<Location | null>(location);
  const [loadedPage, setText] = useState<PageText | null>(null);
  const [error, setError] = useState("");
  const [upload, setUpload] = useState(false);
  const [advanced, setAdvanced] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadState, setUploadState] = useState("");
  const [readerSans, setReaderSans] = useState(false);
  const highlightRef = useRef<HTMLElement>(null);
  const lastCitation = useRef<Location | null>(null);

  const file = documents.find(item => item.id === selected?.document);
  const parsed = file?.parses.find(item => item.version === selected?.version);

  const query = search.trim().toLowerCase();
  const items = documents.filter(item => {
    const matchesSource = source === "ALL" || item.source_kind === source;
    const matchesSearch =
      !query ||
      item.title.toLowerCase().includes(query) ||
      item.subject.toLowerCase().includes(query) ||
      item.id.toLowerCase().includes(query);
    return matchesSource && matchesSearch;
  });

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
      setSearch("");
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
      page => {
        if (active) setText(page);
      },
      problem => {
        if (active) setError(problem.message);
      },
    );
    return () => {
      active = false;
    };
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
    setUploadState("正在导入…");
    try {
      const response = await fetch("/api/documents", { method: "POST", body });
      const item = await response.json();
      if (!response.ok) throw new Error(item.detail?.message ?? "导入失败");
      setUploadState("已导入 " + item.title);
      setSource("ALL");
      setSearch("");
      setSelected({ document: item.id, version: item.parses[0].version, page: 1 });
      onImport();
    } catch (problem) {
      setUploadState((problem as Error).message);
    } finally {
      setUploading(false);
    }
  }

  function choose(item: Disclosure) {
    setSelected({ document: item.id, version: item.parses.at(-1)!.version, page: 1 });
  }

  const highlight = selected?.start !== undefined && selected.end !== undefined;
  const chars = text && highlight ? Array.from(text.text) : [];
  const pageCount = parsed?.page_count ?? 1;

  return (
    <>
      <div className="section-title">
        <div className="section-title-group">
          <span className="section-kicker">第二版 · EDITION 02 · ARCHIVAL CLIPPINGS</span>
          <h1>资料库</h1>
          <p className="section-subtitle">
            公告剪报档案馆：按 SHA-256 哈希保存原文件、分页文本与引文坐标荧光定位
          </p>
        </div>
        <button
          type="button"
          className={upload ? "secondary section-action" : "section-action"}
          aria-expanded={upload}
          onClick={() => setUpload(!upload)}
        >
          {!upload && <UploadIcon size={14} />}
          <span>{upload ? "取消" : "导入 PDF"}</span>
        </button>
      </div>

      {upload && (
        <form className="entry-form" onSubmit={submit}>
          <div className="form-header">
            <div className="file-drop" style={{ flex: "1 1 20rem" }}>
              <label>
                选择公告 PDF 文件
                <input type="file" name="file" accept="application/pdf,.pdf" required />
              </label>
            </div>
            <button
              type="button"
              className="quiet"
              onClick={() => setAdvanced(value => !value)}
            >
              {advanced ? "切换到表单" : "使用 JSON"}
            </button>
          </div>
          <fieldset className="form-grid" hidden={advanced} disabled={advanced}>
            <label>
              公告名称
              <input name="title" maxLength={240} required />
            </label>
            <label>
              资料编号
              <input
                name="id"
                maxLength={96}
                pattern="[A-Za-z0-9][A-Za-z0-9_.\-]*"
                required
              />
            </label>
            <label>
              公司代码
              <input
                name="subject"
                maxLength={96}
                pattern="[A-Za-z0-9][A-Za-z0-9_.\-]*"
                required
              />
            </label>
            <label>
              披露日期
              <input name="date" type="date" required />
            </label>
            <label>
              资料来源
              <select name="source">
                <option value="REAL">真实公告</option>
                <option value="SIMULATED">模拟资料</option>
              </select>
            </label>
            <label>
              公告类型
              <select name="type">
                {Object.entries(disclosures).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <label>
              来源链接
              <input name="url" type="url" placeholder="https://..." />
            </label>
          </fieldset>
          <fieldset hidden={!advanced} disabled={!advanced}>
            <label>
              资料 JSON
              <textarea
                name="metadata"
                rows={6}
                required
                placeholder={
                  '{"id":"doc-1","title":"公告名称","subject":"688287","source_kind":"REAL","disclosure_type":"RESULTS","published_date":"2025-02-28"}'
                }
              />
            </label>
          </fieldset>
          <div className="actions">
            <button type="submit" disabled={uploading}>
              导入
            </button>
            <span className="meta" role="status">
              {uploadState}
            </span>
          </div>
        </form>
      )}

      <div className="edition-spread">
        <div className="spread-left">
          <div className="page-folio-head">
            <strong>左版 · PAGE A</strong>
            <span>剪报目录与存证档案</span>
          </div>

          <section className="rail">
            <div className="rail-heading">
              <h2>剪报目录 · {items.length}</h2>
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
            <div className="rail-toolbar">
              <div className="search-box">
                <SearchIcon size={13} />
                <input
                  type="search"
                  aria-label="搜索资料"
                  placeholder="检索公告标题、代码或编号…"
                  value={search}
                  onChange={event => setSearch(event.target.value)}
                />
              </div>
            </div>
            {items.length === 0 && <p className="empty">暂无资料</p>}
            <ul className="record-list">
              {items.map((item, idx) => (
                <li key={item.id}>
                  <button
                    type="button"
                    className="record"
                    aria-pressed={selected?.document === item.id}
                    onClick={() => choose(item)}
                  >
                    <div className="record-index-row">
                      <span className="record-num">{String(idx + 1).padStart(2, "0")}</span>
                      <span className="meta mono-num">{item.published_date}</span>
                    </div>
                    <span className="record-title">{item.title}</span>
                    <div className="record-badges">
                      <SourcePill source={item.source_kind} />
                      <span className="pill">
                        {disclosures[item.disclosure_type] ?? item.disclosure_type}
                      </span>
                    </div>
                  </button>
                </li>
              ))}
            </ul>
          </section>

          {file && selected && parsed && (
            <div className="aside-box">
              <div className="aside-box-title">
                <FileTextIcon size={13} />
                <span>原件存证档案</span>
              </div>
              <div className="actions" style={{ marginBottom: "0.65rem" }}>
                <a
                  className="btn secondary btn-sm"
                  href={
                    "/api/documents/" +
                    encodeURIComponent(file.id) +
                    "/file" +
                    (file.media_type === "application/pdf" ? "#page=" + selected.page : "")
                  }
                  target="_blank"
                  rel="noreferrer"
                >
                  <FileTextIcon size={13} />
                  <span>打开原文件</span>
                  <ArrowUpRightIcon size={12} />
                </a>
                {file.source_url && (
                  <a
                    className="btn secondary btn-sm"
                    href={file.source_url}
                    target="_blank"
                    rel="noreferrer"
                  >
                    <span>官方来源</span>
                    <ArrowUpRightIcon size={12} />
                  </a>
                )}
              </div>
              <div className="actions" style={{ marginBottom: "0.55rem" }}>
                <CopyChip label="SHA-256" value={file.sha256} />
                <CopyChip label="资料 ID" value={file.id} />
              </div>
              <div style={{ display: "grid", gap: "0.25rem" }}>
                <p className="meta">公司代码：{file.subject}</p>
                <p className="meta">
                  披露时间：{file.published_at ?? file.published_date}{" "}
                  {file.time_precision === "DATE_ONLY" ? "（仅日期）" : "（UTC）"}
                </p>
                <p className="meta">采集时间：{formatDateTime(file.ingested_at)}</p>
                <p className="meta">解析版本：{parsed.version}</p>
              </div>
            </div>
          )}
        </div>

        <div className="spread-crease" aria-hidden="true">
          <span>明证报 · 第二版</span>
        </div>

        <div className="spread-right">
          <div className="page-folio-head">
            <strong>右版 · PAGE B</strong>
            <span>原版公告正文阅览</span>
          </div>

          <section className="sheet library-sheet">
            {file && selected && parsed ? (
              <div key={file.id} className="sheet-content">
                <header className="sheet-heading">
                  <div className="sheet-meta">
                    <SourcePill source={file.source_kind} />
                    {file.source_kind === "REAL" && (
                      <span className="pill mono">{file.subject}</span>
                    )}
                    <span className="pill">
                      {disclosures[file.disclosure_type] ?? file.disclosure_type}
                    </span>
                    <time dateTime={file.published_date}>{file.published_date}</time>
                    <button
                      type="button"
                      className="quiet btn-sm"
                      style={{ marginLeft: "auto" }}
                      onClick={() => setReaderSans(v => !v)}
                    >
                      {readerSans ? "切换宋体排版" : "切换黑体排版"}
                    </button>
                  </div>
                  <h2>{file.title}</h2>
                </header>

                {highlight && (
                  <div
                    className="alert-banner info"
                    style={{ marginTop: "0.9rem", marginBottom: 0 }}
                    role="status"
                  >
                    <span>
                      已定位至引文荧光标注区间 · 第 {selected.page} 页（字符 {selected.start}–{selected.end}）
                    </span>
                  </div>
                )}

                {file.media_type === "image/png" && (
                  <img
                    className="source-scan"
                    src={"/api/documents/" + encodeURIComponent(file.id) + "/file"}
                    alt={file.title}
                  />
                )}

                <div className="reader-toolbar">
                  <div className="page-bar">
                    <button
                      type="button"
                      className="secondary btn-sm"
                      disabled={selected.page <= 1}
                      onClick={() =>
                        setSelected({
                          document: file.id,
                          version: parsed.version,
                          page: selected.page - 1,
                        })
                      }
                    >
                      <ChevronLeftIcon size={13} />
                      <span>上一页</span>
                    </button>
                    <div className="page-bar-center">
                      <span>
                        第 {selected.page} / {pageCount} 页
                      </span>
                      {pageCount > 1 && (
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
                          {Array.from({ length: pageCount }, (_, i) => i + 1).map(num => (
                            <option key={num} value={num}>
                              第 {num} 页
                            </option>
                          ))}
                        </select>
                      )}
                    </div>
                    <button
                      type="button"
                      className="secondary btn-sm"
                      disabled={selected.page >= pageCount}
                      onClick={() =>
                        setSelected({
                          document: file.id,
                          version: parsed.version,
                          page: selected.page + 1,
                        })
                      }
                    >
                      <span>下一页</span>
                      <ChevronRightIcon size={13} />
                    </button>
                  </div>
                </div>

                {error ? (
                  <div className="result-section">
                    <AlertBanner message={error} />
                  </div>
                ) : text ? (
                  <pre
                    key={text.number}
                    className={readerSans ? "page-text reader-sans" : "page-text"}
                  >
                    {highlight ? (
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
                  <p className="sheet-empty" role="status">
                    读取中…
                  </p>
                )}
              </div>
            ) : (
              <EmptyState
                icon={<ArchiveIcon size={20} />}
                title="暂无原文"
                description="从左侧剪报目录选择公告，或点击右上角「导入 PDF」归档新文件。"
              />
            )}
          </section>
        </div>
      </div>
    </>
  );
}
