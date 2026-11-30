# Nexent 联调

Nexent 由官方安装脚本独立部署。FinCourt 的双容器编排和双向连接配置见 [部署 FinCourt](../../deploy/README.md#接入独立-nexent)。

已实测 Nexent v2.8.5 与 FinCourt `2786317` 的 ARM64 同机部署。FinCourt 通过北向 SSE 接收真实模型输出，Nexent 通过 MCP 读取绑定到审查快照的证据。

- [Nexent 发布页](https://github.com/ModelEngine-Group/nexent/releases/tag/v2.8.5)
- [Northbound 对话](https://modelengine-group.github.io/nexent/en/integration/integration-out/northbound-api.html)
- [MCP 接入](https://modelengine-group.github.io/nexent/en/integration/integration-in/mcp.html)

## 接入配置

- 业务 API 与工具进程连接同一个 FinCourt 数据库。将 FINCOURT_MCP_SECRET 设为至少 32 字节的随机密钥，双方使用同一个值。使用 scripts/fincourt.py mcp 启动本地工具入口 http://127.0.0.1:8766/mcp。
- Nexent 需能从它的运行环境访问工具入口。核对容器网络和传输配置，在专用 Agent 中启用 query_evidence、check_claim 并载入本目录的审查 Skill。验证 Agent 和子 Agent 的联网搜索、共享缓存、长期记忆、知识库与任意代码工具均已关闭。
- 将 `FINCOURT_MODE`、`FINCOURT_NEXENT_BASE_URL`、`FINCOURT_NEXENT_API_TOKEN`、`FINCOURT_NEXENT_AGENT_NAME`、`FINCOURT_NEXENT_RELEASE` 设在 FinCourt 进程环境。Nexent v2.8.5 北向服务直接使用 `/nb/v1/chat/run`，反向代理增加前缀时才把该前缀加到 `BASE_URL`。使用 `scripts/fincourt.py serve` 开启本地开发网页。
- 本次实测在 Nexent 发布 `FinCourtReview`，启用聊天元数据，仅绑定 `query_evidence` 和 `check_claim`。Agent 使用同一份 `fincourt_context` 调用两个工具，并从 `check_claim` 返回判断和事实 ID。适配器为每次审查创建新对话，短时签名上下文绑定资料快照。
- 同机部署时，Nginx 在 Docker 私网桥代理北向 HTTPS 和 MCP。FinCourt 通过只读挂载的 CA 文件验证北向证书，该文件由 `FINCOURT_NEXENT_CA_FILE` 指定。Compose 内的变量映射及启动方式见 [部署说明](../../deploy/README.md#接入独立-nexent)。

## 投研案卷

在 Nexent 的案卷 Agent 中启用聊天元数据和 `query_dossier_evidence`、`submit_transfer_candidate`，并加载 [案卷审查 Skill](dossier-review/SKILL.md)。前者返回本次运行锁定的公告引文和适用的模拟凭证，后者接受三项条款证据键和候选金额。两者共用短时签名的 `fincourt_context`。管理端负责补丁的验证、批准和发布.

以 `FINCOURT_MODE=live` 启动工作台，将进程环境中的 `FINCOURT_NEXENT_DOSSIER_AGENT_NAME` 设为案卷 Agent 名称。使用根目录 Compose 部署时，在编排环境中设置 `FINCOURT_STACK_NEXENT_DOSSIER_AGENT`。留空时沿用普通审查 Agent。进入「产业链」导入终止公告并追问转让款，可在完成的记录中查看工具轨迹。配置缺失、工具缺失或引用校验失败会显示错误。

案卷工具及北向 SSE 请求均有本地测试。真实 Nexent 的网页验收记录见[投研案卷真实运行](#投研案卷真实运行)。

## 实测记录

2026 年 11 月 26 日 19:43:22（UTC+08:00），通过 `POST /api/reviews` 发起一次审查。输入为虚构的星桥样例公司 2024 年快报，截止 2025 年 3 月 1 日日终。模型为 `gpt-6.2-sol`。

```json
{
  "claim_id": "sample-c5",
  "execution_mode": "live",
  "cutoff": {
    "mode": "PUBLIC_END_OF_DAY",
    "date": "2025-03-01",
    "timezone": "Asia/Shanghai"
  }
}
```

运行 `run-3889d1715bf94c71bb2a2452cf899190` 返回 `SUCCEEDED` 和 `SUPPORTED`，最终引用为 `sample-revenue-original`。通过 `GET /api/reviews/{run_id}` 读回原结果及以下工具记录。

| 时间（UTC+08:00） | 工具 | 参数摘要 | 结果摘要 |
| --- | --- | --- | --- |
| 19:43:49 | `query_evidence` | 同一审查上下文，未指定指标 | `sample-assets-original`、`sample-revenue-original` |
| 19:43:53 | `check_claim` | 同一审查上下文 | `SUPPORTED`，引用 `sample-revenue-original` |

这次通过审查 API 发起。网页操作的运行记录见下文。

### 投研案卷真实运行

2026 年 11 月 30 日使用 FinCourt `31864f0` 隔离构建、Nexent v2.8.5 和绑定 `gpt-6.2-sol` 的专用案卷 Agent，从网页操作「产业链」案卷。输入为三份真实披露，审查截止 2022 年 9 月 7 日日终。

| 操作 | 运行 ID | FinCourt 保存的 Nexent 工具记录 | 结果 |
| --- | --- | --- | --- |
| 重审当前公告 | `ea086c9a6a9149f99a7771f210b11751` | `query_dossier_evidence` | `REFUTED`，终止公告明确终止原合资协议 |
| 核对交割和到账 | `84f3a25264d44fcba3b184c8f6d23475` | `query_dossier_evidence`、`submit_transfer_candidate` | `INSUFFICIENT`，787.03 万元约定对价有公告引文，交割及到账待补凭证 |
| 用原资料复跑 | `c4799880aa27484bbf64d815078683b0` | `query_dossier_evidence` | `REFUTED`，结果新增独立的交割和到账待核实项 |

补丁验证的四项回归检查全部通过。维护者批准并发布后，复跑沿用原始快照 `16d47de0d97f…` 和原截止日，知识版本由 `fincourt-disclosures-v1` 更新为 `81dde71e49cc…`。复核意见导出成功，保留引文页码和字符位置。
