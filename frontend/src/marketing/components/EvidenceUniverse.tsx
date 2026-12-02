import { useState } from "react";

interface GraphNode {
  id: string;
  kind: "claim" | "document" | "fact";
  label: string;
  sublabel: string;
  x: number;
  y: number;
  sourceTag: string;
  detailTitle: string;
  detailBody: string;
  meta: string;
}

const NODES: GraphNode[] = [
  {
    id: "claim",
    kind: "claim",
    label: "观点 · 2024 营收 > 1 亿元",
    sublabel: "688287 观典防务 · 滚动跟踪",
    x: 440,
    y: 78,
    sourceTag: "研究观点",
    detailTitle: "核心假设：观典防务 2024 年度营业总收入超过 1 亿元",
    detailBody: "系统将观点绑定至标的、指标口径与审查截止日，随新公告进入重算结论，并保留全部历史运行快照。",
    meta: "判断状态随截止日期变化：2025-02-28 支持 → 2025-04-12 更正后反驳",
  },
  {
    id: "doc-initial",
    kind: "document",
    label: "业绩快报 · 2025-02-28",
    sublabel: "真实公告 PDF · 第 1 页",
    x: 155,
    y: 205,
    sourceTag: "真实公告",
    detailTitle: "《2024 年度业绩快报公告》（第 1 页）",
    detailBody: "原披露营业总收入 11,893.72 万元。系统保存原始文件 SHA-256 哈希与精确字符引用范围。",
    meta: "解析版本 v1 · 披露日期 2025-02-28",
  },
  {
    id: "doc-correction",
    kind: "document",
    label: "更正公告 · 2025-04-12",
    sublabel: "真实公告 PDF · 第 2 页",
    x: 440,
    y: 205,
    sourceTag: "真实公告",
    detailTitle: "《关于 2024 年度业绩快报更正的公告》（第 2 页）",
    detailBody: "更正公告将 2024 年度营业总收入调整为 8,998.38 万元。系统识别受影响字段并触发局部重审。",
    meta: "解析版本 v1 · 披露日期 2025-04-12",
  },
  {
    id: "doc-audit",
    kind: "document",
    label: "审计与期后事项",
    sublabel: "待补采核验节点",
    x: 725,
    y: 205,
    sourceTag: "前提核验",
    detailTitle: "年报审计口径与补充确认前提",
    detailBody: "对于尚未完全满足的验证条件，系统会在“还缺什么”中明确列出，而非隐瞒或输出虚构置信度。",
    meta: "未确认前提 · 单独追踪",
  },
  {
    id: "fact-old",
    kind: "fact",
    label: "原披露 11,893.72 万元",
    sublabel: "1.19 亿元 ≥ 1 亿元",
    x: 230,
    y: 342,
    sourceTag: "指标事实",
    detailTitle: "2025-02-28 有效事实：11,893.72 万元（未经审计）",
    detailBody: "经单位换算（万元 → 亿元）后为 1.189372 亿元，在 2025-02-28 时点支持观点成立。",
    meta: "角色：SUPPORT · 历史快照保留",
  },
  {
    id: "fact-new",
    kind: "fact",
    label: "更正后 8,998.38 万元",
    sublabel: "0.90 亿元 < 1 亿元",
    x: 615,
    y: 342,
    sourceTag: "指标事实",
    detailTitle: "2025-04-12 更正事实：8,998.38 万元",
    detailBody: "更正后折合 0.899838 亿元，低于 1 亿元阈值，触发滚动观点状态变更为“被证据反驳”。",
    meta: "角色：REFUTE · 覆盖原事实依赖",
  },
];

export function EvidenceUniverse() {
  const [activeId, setActiveId] = useState<string>("claim");
  const activeNode = NODES.find(n => n.id === activeId) ?? NODES[0];

  return (
    <div className="mk-universe-card optic-glass">
      <div className="mk-universe-topbar">
        <div className="mk-universe-badges">
          <span className="mk-demo-pill">演示案例 · 观典防务 (688287) 公开公告</span>
          <span className="mk-universe-hint">点击节点查看证据链细节</span>
        </div>
        <div className="mk-universe-legend" aria-label="图例">
          <span><i className="dot violet" /> 观点</span>
          <span><i className="dot cyan" /> 公告</span>
          <span><i className="dot blue" /> 事实指标</span>
          <span><i className="line green" /> 支持</span>
          <span><i className="line red" /> 反驳</span>
          <span><i className="line orange" /> 未确认</span>
        </div>
      </div>

      <div className="mk-universe-stage">
        <svg
          viewBox="0 0 880 410"
          className="mk-universe-svg"
          role="img"
          aria-label="FinCourt 证据关系宇宙示意图：点击节点查看观点、公告与事实指标关系"
        >
          {/* Edges */}
          <path d="M440 106 C 320 135, 220 148, 155 177" className="mk-edge context" />
          <path d="M440 106 L 440 177" className="mk-edge refute" />
          <path d="M440 106 C 560 135, 660 148, 725 177" className="mk-edge unverified" />
          <path d="M155 233 C 175 280, 200 296, 230 314" className="mk-edge support" />
          <path d="M440 233 C 500 278, 560 295, 615 314" className="mk-edge refute" />
          <path d="M230 314 C 310 225, 365 148, 425 106" className="mk-edge support dashed-light" />
          <path d="M615 314 C 545 230, 495 152, 455 106" className="mk-edge refute" />

          {/* Edge Labels */}
          <text x="275" y="218" className="mk-edge-label support">支持（2月快报）</text>
          <text x="530" y="205" className="mk-edge-label refute">反驳（4月更正）</text>
          <text x="615" y="138" className="mk-edge-label unverified">待确认前提</text>

          {/* Nodes */}
          {NODES.map(node => {
            const isSelected = node.id === activeId;
            const w = node.kind === "claim" ? 236 : 204;
            const h = 56;
            return (
              <g
                key={node.id}
                className={`mk-node ${node.kind} ${isSelected ? "selected" : ""}`}
                transform={`translate(${node.x - w / 2}, ${node.y - h / 2})`}
                tabIndex={0}
                role="button"
                aria-pressed={isSelected}
                aria-label={`${node.label}，${node.sublabel}`}
                onClick={() => setActiveId(node.id)}
                onKeyDown={e => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    setActiveId(node.id);
                  }
                }}
              >
                <rect width={w} height={h} rx="14" className="mk-node-box" />
                <text x="16" y="24" className="mk-node-title">{node.label}</text>
                <text x="16" y="42" className="mk-node-sub">{node.sublabel}</text>
              </g>
            );
          })}
        </svg>
      </div>

      <div className="mk-universe-mobile" role="group" aria-label="移动端证据链节点列表">
        {NODES.map(node => {
          const isSelected = node.id === activeId;
          return (
            <button
              key={node.id}
              type="button"
              className={`mk-universe-mobile-item ${node.kind}`}
              aria-pressed={isSelected}
              onClick={() => setActiveId(node.id)}
            >
              <span className={`mk-inspector-tag ${node.kind}`}>{node.sourceTag}</span>
              <span className="mk-universe-mobile-title">{node.label}</span>
              <span className="mk-universe-mobile-sub">{node.sublabel}</span>
            </button>
          );
        })}
      </div>

      <div className="mk-universe-inspector" aria-live="polite">
        <div className="mk-inspector-header">
          <span className={`mk-inspector-tag ${activeNode.kind}`}>{activeNode.sourceTag}</span>
          <strong>{activeNode.detailTitle}</strong>
        </div>
        <p>{activeNode.detailBody}</p>
        <span className="mk-inspector-meta">{activeNode.meta}</span>
      </div>
    </div>
  );
}
