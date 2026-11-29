# 明证 FinCourt

面向 A 股投研的观点追踪工作台。

> 我当初看好这家公司的理由，现在还成立吗？

FinCourt 把研究观点与公告原文、财务口径和计算过程关联起来。用户可以按指定时点审查观点，也可以持续跟踪最新披露。更正公告进入后，系统按更正字段定位受影响的滚动观点，并保存新的审查结果供对比。

**当前状态**　离线工作台已跑通锂电投研案卷的立案、公告重审、股权转让追问、补丁发布、同资料复跑和报告导出。真实 Nexent 已通过审查 API 完成一次基于模拟快报的 MCP 核验。锂电案卷的真实 Agent 联调仍待验收。[开发记录](DEVELOPMENT.md) · [Nexent 联调说明](integrations/nexent/README.md)

## 从哪里开始

| 用途 | 入口 |
| --- | --- |
| 跑现有金融工作台 | [本地运行](#本地运行) |
| 看签约、终止和历史回放 | [产业链重审](#产业链重审) |
| 演示补丁验证、发布及回滚 | [已验证的知识版本演示](DEMO.md#已验证的知识版本演示) |
| 开发或录制新主线 | [投研案卷验收计划](Note.md#15-投研案卷) · [录屏分镜](DEMO.md#参赛主线投研案卷) |

## 已跑通的观点审查

在「观点审查」选择滚动观点，点击证据跳转到公告原页。打开「变化影响」并导入模拟更正，查看自动重审和证据差异，再从「历史记录」查看更正前的结果。固定观点沿用原截止时点。

真实案例核验观典防务（688287）2024 年度披露的营业总收入是否超过 1 亿元。原快报第 1 页披露 11,893.72 万元，更正公告第 2 页修正为 8,998.38 万元。[业绩快报](https://static.cninfo.com.cn/finalpage/2025-02-28/1222663292.PDF) · [更正公告](https://static.cninfo.com.cn/finalpage/2025-04-12/1223072781.PDF)

![FinCourt 离线模式的审查结果和证据定位](assets/workbench.png)

## 产业链重审

启动工作台后打开「产业链」，选择模拟组合和跟踪理由，再依次导入签署和终止公告。可以从终止记录追问 787.03 万元转让对价，分别定位交割及付款约定。在页面验证、审批并发布股权转让补丁后，用原资料复跑，比较同一快照在不同知识版本下的结果。导入宁德时代说明后可回放早期结论，或下载 Markdown 复核意见。公告均为真实 PDF，组合权重为模拟数据。

补丁审批和发布需要在服务进程配置 `FINCOURT_ADMIN_TOKEN`，并在页面填写同一口令。录制或复测使用新的本地 SQLite 数据库和存储目录可以保留日常案卷。

本地开发入口会自动执行数据库迁移。也可以运行以下命令，预载三份公告及审查记录。

```powershell
.\.venv\Scripts\python.exe scripts/fincourt.py import-lithium
```

## 开发路线

| 阶段                  | 交付目标                                         | 验收要点                                                                       |
| --------------------- | ------------------------------------------------ | ------------------------------------------------------------------------------ |
| P0 基础工程与数据语义 | 搭建前后端、存储、迁移和测试入口，导入并定位公告 | 按公开时间选择有效披露和更正关系，保留原文件与引用，验证金额单位等价           |
| P1 单个观点审查       | 创建观点并生成带证据、计算和快照的审查结果       | 能在网页查看结果与历史，区分证据不足和运行失败，独立的有效替代证明仍可支撑观点 |
| P2 Nexent 集成        | 接入真实智能体、受控 MCP 工具和运行记录          | 网页触发一次真实调用，工具取证受快照约束，配置缺失时明确报错                   |
| P3 公告变化与局部重审 | 按字段更正和观点依赖计算影响范围                 | 发现没有旧依赖的新反证，为滚动观点生成新结果，固定时点和无关结果保持原记录     |
| P4 受控本体进化       | 验证、审批、发布并回滚一项有来源的概念扩展       | 用新业务材料验证表达能力，回归或版本检查失败时阻止发布，回滚后版本一致         |
| P5 评估与参赛交付     | 建立标注数据、基线对照和可复现演示               | 报告实际实验结果，验证新环境安装，核对当届官方提交要求                         |

按 P0 → P5 推进。逐项验收后更新 [任务清单](Note.md#10-分阶段-todo-与路线图) 并追加开发记录。

## 执行模式

- `fixture` 用明确标注的预设抽取候选启动离线演示，由领域服务执行时间过滤、金额换算和判断。真实公告与模拟资料分别标记。
- `live` 由实际配置的 Nexent 和模型通过 MCP 工具取证。缺少配置或调用失败时返回明确错误。真实集成以可复现的真实调用记录验收。

## 本地运行

需要 Python 3.10+、Node.js 20.19+ 和 pnpm 10。以下为 PowerShell 命令。

```powershell
python -m venv .venv
$FinCourtPython = ".\.venv\Scripts\python.exe"
& $FinCourtPython -m pip install -r backend/requirements.lock
pnpm --dir frontend install --frozen-lockfile --store-dir ../var/pnpm-store
& $FinCourtPython scripts/fincourt.py demo
```

打开 [本地工作台](http://127.0.0.1:8000)。离线演示默认使用 `var/` 下的 SQLite 和原文存储。演示导入可重复执行，历史记录保留在数据库中。可在另一终端导入真实案例或运行检查。

```powershell
.\.venv\Scripts\python.exe scripts/fincourt.py import-demo
.\.venv\Scripts\python.exe scripts/fincourt.py import-agreement
.\.venv\Scripts\python.exe scripts/fincourt.py test
.\.venv\Scripts\python.exe eval/run.py --real
```

`import-demo` 和 `import-agreement` 按来源清单下载公开 PDF、校验哈希并保存到本地。测试只读取已有缓存。运行 `eval/run.py` 时省略 `--real` 即可评估纯模拟案例。

协议案例可在「知识版本」验证。审批和本地发布需要在启动服务的进程配置 `FINCOURT_ADMIN_TOKEN`，并在页面输入同一凭据。

- [录屏分镜、现有演示与资料清单](DEMO.md)
- [小样本评测报告](eval/REPORT.md)
- [Nexent 真实联调说明](integrations/nexent/README.md)
- 根目录的 [compose.yaml](compose.yaml) 可直接导入容器面板，只启动 FinCourt 和业务 PostgreSQL。Nexent 按官方方式独立部署，FinCourt 通过北向 API 接入。密码和密钥通过面板环境变量或 `.env` 提供。[部署步骤](deploy/README.md)
- [GitHub Actions 构建](.github/workflows/build.yml) 在推送到 `main` 或提交 PR 时分别构建 AMD64 和 ARM64 镜像，用 PostgreSQL 和 MCP 验证离线流程。`main` 推送通过两种架构的检查后，将双架构镜像发布到 GHCR。
