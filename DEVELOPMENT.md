# 开发记录

## 2026-11-30 · 修复公告单位、案卷追问和补丁重验

- 公告导入核对引文数值及行内、表头单位。案卷分别核验约定对价、交割与到账，拒绝超出范围的追问及与公告不符的金额。补丁验证过期后可在案卷内重新验证并审批。
- Compose 补齐案卷专用 Nexent Agent 的环境变量映射，CI 校验映射结果。31 项后端测试、Ruff、前端生产构建和三份真实公告的浏览器流程通过。案卷 Agent 的选择与工具轨迹用模拟北向 SSE 验证，真实 Nexent 端到端调用仍待验收。

## 2026-11-29 · ARM64 镜像构建

- GitHub Actions 分别在 AMD64 和 ARM64 运行器上构建应用镜像，各自运行 PostgreSQL、网页和 MCP 冒烟测试。两种镜像通过后，打包成 GHCR 的 `main` 和提交 SHA 双架构标签，沿用原部署命令。
- 本地 29 项后端测试、Ruff 检查和工作流结构校验通过。AMD64 和 ARM64 构建、冒烟测试与 GHCR 发布均通过。已验证 `main` 和提交 SHA 标签可匿名读取，两种架构均对应同一提交。[Actions 运行记录](https://github.com/Fan1K413/FinCourt/actions/runs/46255323909)

## 2026-11-29 · 将锂电演示资料移到案例清单

- 公告引文、模拟组合、默认追问和案例专用按钮文字由案例清单提供。产能和转让金额从已校验的引文读取，补充说明主体从案卷快照读取。
- 使用替换后的组合、公司名、产能与金额增加回归测试。29 项后端测试、前端构建、Edge 完整案卷流程和独立公告复用均通过。用此前验收数据库的副本验证历史结果可读、原资料快照可复跑。

## 2026-11-29 · 锂电投研案卷与录屏验收

- 在正常工作台串联立案、分批导入真实公告、受影响观点重审、股权转让追问、补丁审批发布、同资料复跑和复核意见导出。把规划产能和实际生产状态分开，交割与到账分别保存待补凭证。迁移 `0007` 添加案卷、冻结的审查快照和工具记录。
- 28 项后端测试通过。Ruff 检查和前端生产构建通过。Edge 使用隔离 SQLite 跑过案卷全流程并检查 390 像素布局。原工作台引文、更正、版本发布与回滚冒烟通过。单独验证 `0006` 升级 `0007` 保留原产业链审查记录。
- `eval/transfer_reuse.py` 用另一份真实的经纬股份股权转让披露验证已发布的结构，保留 819.52 万元约定对价、交割条款及付款条款的独立引用。
- 仓库外录屏脚本跑完全部键鼠步骤，导出 Markdown 和约 4 分 05 秒的 1440 × 900 AVI。检查了视频帧、索引和同资料复跑、转让款两个关键画面。
- 本地仍用 `scripts/fincourt.py demo` 启动。案卷 live 分支通过本地 MCP 与模拟北向 SSE 验证，真实案卷 Agent 工具绑定和真实调用留待联调。

## 2026-11-28 · 录屏使用正常工作台

- 移除录屏专用页面、接口和启动入口。协议复核改用现有的 `import-agreement` 和「知识版本」页面。录屏自动化待主流程验收后在仓库外实现。
- 26 项后端测试和前端生产构建通过。工作台仍以 `scripts/fincourt.py demo` 启动。

## 2026-11-28 · 梳理金融主线与开发入口

- README 索引现有工作台、产业链和知识版本演示。将锂电投研案卷列为参赛主线，在 `Note.md` 增加网页 Nexent 追问、终止重审、知识补丁复用及复核意见导出的验收条目。`DEMO.md` 记录拟录分镜，采购付款资料作为独立探索材料保留。
- 按 GitHub Actions 的 Ruff 配置整理现有迁移、API 和测试文件格式。实际运行 27 项 pytest、Ruff 检查、Ruff 格式检查、前端 TypeScript 检查及 CI 网页冒烟脚本语法检查，全部通过。
- 使用 `scripts/fincourt.py demo` 启动已验证的本地工作台。下一步先接通终止公告后的网页重审和 787.03 万元到账追问，再验证补丁发布与同资料复跑。主案验收后另行交付仓库外的键鼠录屏工具。[案卷验收计划](Note.md#15-投研案卷) · [录屏分镜](DEMO.md#参赛主线投研案卷)

## 2026-11-26 · 采购付款模拟材料与录屏分镜

- 在 `examples/payment-review` 准备了主流程、独立规则复用和旧规则回归三组虚构材料。含 3 份文字合同 PDF、3 份发票明细 CSV、4 份纯图片验收单 PDF，以及独立的输入和预期结果。
- 原件 SHA-256、发票明细金额和 11 个样例均通过验算，覆盖重复验收、跨合同附件、历史截止日、已付扣减和发票缺失。逐页渲染检查 7 份 PDF，验证验收单确实没有文字层。
- 增加三分钟录屏操作流程，分镜随本地样例保存。持有这套资料时，可运行 `python examples/payment-review/verify.py` 复算数据。采购付款页面与 Nexent 自动提案待实现。

## 2026-11-26 · 初赛录屏演示

- 增加 `contest-demo` 本地入口，用独立 SQLite 和本次演示口令串联魅视科技公告原件、初始版本、补丁验证、审批发布及回滚。演示明确标注真实公告与预置候选。
- Chrome 桌面跑通 PDF 导入、金额引文高亮、审批和发布。切换到 390 像素宽度后验证页面无横向溢出、回滚可查原件、重新载入仍有两条版本记录。27 项 pytest、Ruff、TypeScript 检查和前端生产构建通过。
- 该原型后来从工作台移出。当前录屏流程使用正常的「知识版本」页面。Nexent 自动发现知识缺口与提出补丁待接入。[录屏流程](DEMO.md)

## 2026-11-26 · 锂电产业链重审

- 从巨潮资讯导入永兴材料的签署、终止公告和宁德时代的说明，校验原件 SHA-256 及引文页码。每次导入保存关系事件与日终审查记录，可按披露时点回放。
- 首版按经核验的候选和确定性规则执行。终止前观点获支持，终止后被反驳，两家协议方占模拟组合的 55%。宁德时代的后续说明提供范围背景，合资关系状态维持终止。
- 验证了 390 像素和桌面浏览器中的导入、重审、回放和原文高亮，以及既有财务观点更正流程。

## 2026-11-26 · 产业链功能部署到 kr

- 从本机部署包构建 ARM64 镜像 `fincourt-local:lithium-a8bb03a48740`。在隔离的 PostgreSQL 上从 `0005` 升级到 `0006`，导入三份已校验 SHA-256 的真实公告。签约日观点获支持，终止与说明披露后均为反驳，涉及模拟持仓 55%。旧应用的迁移兼容镜像通过 `0006` 启动迁移验证。
- 校验生产 PostgreSQL 备份后切换 `fincourt-app`。公网首页、新前端资源、`/health` 和 `/api/lithium-case` 均返回 HTTP 200。生产库达到 `0006`，FinCourt 使用 `live` 模式。三份公告已放入服务器来源目录，工作台「产业链」从签署公告开始等待导入。[FinCourt 工作台](https://ict.cyming.top/)

## 2026-11-26 · P0 数据链路

- 仓库原有内容为 README 和本地规格，无应用代码或依赖锁文件可复用。已建立 FastAPI、SQLAlchemy、Alembic、React 和 TypeScript 工程。
- 真公告和模拟资料使用同一套入库数据模型。原始文件按哈希归档，证据绑定解析版本和页内区间。两份观典防务公告的收入分别位于原快报第 1 页和更正公告第 2 页。源文件在本地保存。
- 通过 7 项 pytest 检查，覆盖真实 PDF 页码和原始字节、截止日期、同字段更正、不同金额单位、重复导入和引用校验。`pnpm build` 通过。
- Python 依赖用完整 pip 锁文件复现。使用本机 Python 3.10.6 验证。离线演示以 SQLite 启动，PostgreSQL Compose 已配置，当前主机缺少 Docker 和 PostgreSQL，P0-02 待实库验证。
- 启动入口为 `scripts/fincourt.py demo`。下一步完成 P1 观点核验和历史结果页面。

## 2026-11-26 · P1 观点审查

- 完成观点创建、受限 Decimal 计算、四类判断、证明的前提组合和循环校验。审查保存资料快照、引用、计算和缺失项。
- 通过 12 项 pytest 检查。真实 C1 和 C2 得到支持，C3 被适用证据反驳，C4 缺最终审计证据，C5 初始运行得到支持。核验金额为 118,937,200.00 元和 89,983,800.00 元。
- `pnpm build` 通过。实际启动演示后，用 Edge 无头测试核验网页引文高亮、选择更正后日期运行及读取原历史。
- `scripts/fincourt.py demo` 启动离线工作台，`scripts/fincourt.py import-demo` 导入真实案例。

## 2026-11-26 · P2 离线协议验证

- 接好官方 Northbound SSE 合约与 MCP SDK，使用运行专用签名上下文绑定资料快照。保留工具调用时间、事实 ID 和核验结果。
- 通过本地 MCP 会话与模拟 HTTP 传输测试，覆盖签名篡改、引用超范围、审查结果结构与缺少实际工具记录的错误。缺少配置时 `live` 明确返回错误。
- Nexent v2.8.5 为待联调版本。本机没有已配置的 Nexent 和模型，真实运行、角色配置、成本、取消与脱敏集成日志仍待验收。适配器配置见 [Nexent 联调](integrations/nexent/README.md)。

## 2026-11-26 · P3 更正与局部重审

- 字段级更正生成持久化事件，由事实变化、相同业务口径及观点依赖确定影响，再按推导顺序执行 fixture 重审。固定观点保留截止日，原件、快照和历史结果保留。
- 17 项 pytest 检查和前端构建通过。独立数据库的 Edge 无头测试验证了从网页导入更正、自动打开受影响结果及读取原历史。
- `scripts/fincourt.py demo` 启动。进入「变化影响」并选择「导入模拟更正」。真实模式在界面保留待重审标记，Nexent 调度待联调。

## 2026-11-26 · P4 本地知识版本

- 使用魅视科技公开协议，新增条件协议结构。投影区分备忘录上限、协议阶段、正式合同条件及净额法口径。仅实现本案例所需的声明式类型扩展。
- 20 项 pytest 检查和前端构建通过。真实 PDF 验证使用第 3 页金额与第 1 页条件。审批、回归失败、资料修订冲突、基准版本冲突、发布和保留原始材料的回滚均已实测。Edge 无头测试通过验证、审批、发布和回滚。
- `scripts/fincourt.py import-agreement` 生成来源可查的草稿。启动服务时配置本地维护者凭据，再到「知识版本」操作。数据写入与发布在 SQLite 验证，PostgreSQL 实库并发验证与 P0-02 一起保留。

## 2026-11-26 · P5 初步评测和复现

- 使用新的 Python 虚拟环境安装锁定依赖，在干净前端目录完成冻结锁安装和构建，并以新的 SQLite 实例复现浏览器流程。
- `eval/run.py --real` 实测 10 条构造观点，有时点核验 10/10，无时点基线 8/10。5 次局部重审和全量重跑对照分别运行 1 条和 9 条，对受影响观点给出相同结果。[评测报告](eval/REPORT.md)
- [五分钟演示](DEMO.md) 包含流程、系统架构、来源和已复核的公开赛题材料。约定规模的数据集、独立双人标注、公司级最终测试集、模型对照和账号内赛题细则仍待完成。
- 最终 22 项 pytest 检查通过，包括变更和补丁的 MCP 调用、Nexent 模拟传输超时和有限重试。Starlette 和 MCP SDK 各有一条上游警告。Ruff、前端构建和仓库差异检查通过。

## 2026-11-26 · 前端阅读布局

- 调整观点、资料、更正与知识版本页面。采用暖纸色、衬线标题和统一的阅读版式。计算、原文、历史和更正前后直接呈现，技术字段可展开。
- 增加轻动效、原文高亮定位和窄屏横向观点列表。系统设为减少动态效果时停用视觉动画。
- 22 项后端测试与前端构建通过。Edge 验证桌面、390 px 和 320 px 下的引文定位、自动重审、历史记录与减少动态效果。桌面另验 PDF 表单导入及知识版本发布和回滚。已更新 README 截图。

## 2026-11-26 · 统一部署编排

- 统一编排引入固定的 Nexent v2.8.5 官方配置，加上 FinCourt API、MCP、业务数据库和初始化任务。同一部署通过私网互通，Northbound 网关使用内部 HTTPS。
- 成功准备上游文件及本地配置。复跑保持已有配置，Compose 规范与服务引用静态检查通过，内部 HTTPS 握手、MCP Host 校验及 24 项 pytest 检查通过。镜像仓库确认了主要 Nexent 和 FinCourt 构建所用镜像标签。
- 本机缺少 Docker CLI，整套容器启动、Nexent 登录初始化与真实模型调用待在部署环境验证。[统一部署](deploy/README.md)

## 2026-11-26 · 默认编排与 GitHub Actions

- 将完整编排移至根目录 `compose.yaml`，原单库配置保留为 `compose.dev.yaml`。
- 构建工作流在 `main` 推送和 PR 时运行。它会检查 Python、校验完整编排、构建镜像，并在 PostgreSQL 上验证离线更正重审和 MCP 初始化。
- 本地 24 项测试通过。已校验 Compose 结构、引用路径、Actions 工作流及其 Bash 语法，并核对 Linux AMD64 与 Python 3.12 的锁定依赖轮子。Docker 构建及容器冒烟测试待首次 Actions 运行确认。

## 2026-11-26 · 部署镜像与容器精简

- `main` 的 CI 通过测试后使用同一份冒烟镜像发布 `main` 和提交 SHA 标签。根编排拉取 GHCR 镜像，CI 通过独立覆盖文件构建。
- FinCourt 合并 TLS 和数据库初始化。Nexent 文档处理改为按需启动。完整部署默认 16 个常驻服务和 3 个一次性任务。仅运行 fixture 时为 3 个常驻服务和 1 个一次性任务，继续使用同一份根编排。
- 本地 24 项 pytest、Ruff、Compose 规范及依赖检查通过。11 段 Actions 脚本通过 Bash 语法检查，模拟验证了当前提交发布 `main` 标签和旧提交仅发布 SHA 标签。
- 首轮 Actions 在 `0df1309` 上完成 Python 检查、镜像构建、PostgreSQL fixture 更正重审和 MCP 冒烟测试。GHCR 上的 `main` 与提交 SHA 标签指向同一镜像摘要。完整 Nexent 部署和真实模型调用仍待验证。[Actions 运行记录](https://github.com/Fan1K413/FinCourt/actions/runs/45770282976) · [部署命令](deploy/README.md)

## 2026-11-26 · 单文件部署

- `deploy/standalone.py` 生成面板可导入的单份 Compose，内嵌凭据、Nexent 配置和 SQL，使用已发布的 GHCR 应用镜像。服务数据落在 Docker 命名卷上。
- 本地通过 Compose 结构检查，确认没有外部 Compose 引用、`.env` 或项目目录挂载。实际执行了内嵌解包命令并逐文件比对 22 个 SQL 文件，重跑拒绝覆盖原有凭据。24 项 pytest 和 Ruff 通过。本机缺少 Docker CLI，面板实际启动仍待验证。已增加 CI 的 Compose 校验步骤。[面板导入步骤](deploy/README.md#从容器面板导入)

## 2026-11-26 · 合并 FinCourt 应用容器

- FinCourt 应用容器内运行 API、MCP 和 Nginx。Nginx 在回环地址提供到 Nexent 的 HTTPS，应用启动时执行数据库迁移。同一编排的完整部署为 14 个常驻容器，fixture 为 2 个。Nexent 的两个一次性任务仍由 Compose 调度。
- 单文件可沿用上一版部署凭据和端口。在 Linux 独立挂载命名空间实测旧证据对 MCP 可读，两个写入路径均被拒绝。Compose 规范、内嵌 SQL 文件比对、24 项 pytest 和 Ruff 均通过。CI 已加入 Nginx TLS、MCP 请求和只读挂载测试。实际镜像构建、TLS 运行和 GHCR 发布待本版本首次 Actions 验证。[部署说明](deploy/README.md)
- 容器显示名按 `fincourt-*`、`nexent-*` 和 `nexent-supabase-*` 统一。已核对单文件的 17 个容器名均唯一，服务名、连接别名、端口和凭据与改名前一致。

## 2026-11-26 · 服务名称和数据目录

- Compose 服务名统一与容器名一致，例如 `fincourt-app`、`fincourt-postgresql` 和 `nexent-redis`。保留 Nexent 依赖的内部地址。持久化数据改用编排目录下的 `./data`，MCP 只读挂载证据目录，Nexent 沙箱通过 Docker 使用相同的宿主机目录。
- 仓库编排和单文件的 Compose 结构、服务依赖及网络别名检查通过。单文件沿用相对路径、端口和原凭据。26 项 pytest 和 Ruff 通过。WSL 验证 Supabase 初始化会补齐镜像原始配置，保留已有加密密钥，两次运行结果一致。容器实际部署和真实沙箱调用待 Docker 环境验收。[数据目录说明](deploy/README.md#数据目录)

## 2026-11-26 · 统一根目录编排

- 根目录 `compose.yaml` 是面板、命令行和 CI 共用的部署文件。它内嵌 Nexent 配置和 SQL，凭据由面板环境变量或 `.env` 提供。本地开发数据库用同一文件的 `dev-db` 配置档。
- 验证了 18 个必填变量与凭据生成器一致、Git 跟踪的 YAML 无部署凭据、已有数据库密码和 Supabase JWT 保持一致。Compose 结构、26 项 pytest 与 Ruff 通过。整套容器和 GHCR 发布待本版本首次 Actions 验证。[面板部署](deploy/README.md#面板部署)

## 2026-11-26 · 精简 Compose 文件

- 将 Nexent 的 221 项公共环境配置合并，将 22 个 SQL 文件放入 FinCourt 镜像。管理员初始化只接收所需变量。根目录仍是一份部署编排，由 5,448 行降至 2,546 行。
- Compose 结构、展开后的服务配置与固定版本的 SQL 比对通过。Linux 实测应用启动可解包所有 SQL。26 项 pytest 与 Ruff 通过。完整部署默认 14 个常驻容器，新镜像构建和完整启动待 Actions 验证。[部署说明](deploy/README.md)

## 2026-11-26 · 按需启用 Nexent

- 默认只运行 fixture 的 FinCourt 和业务 PostgreSQL。通过 `nexent`、`nexent-headless` 在同一编排选择带设置页面的 Nexent 或已配置 Agent 的调用链。Nexent 明确使用 `full` 登录和租户模式。
- 移除独立开发数据库和 Nexent 文档处理。FinCourt 和 Nexent 业务库共用 PostgreSQL 17 实例，各使用独立的普通账号及数据库。旧版集群设有保护检查，沿用旧数据需要逻辑备份和还原。
- 配置检查确认 fixture、完整 Nexent、无 Web 调用三种启动方式分别为 2、13、12 个常驻容器。WSL 临时目录验证了 PostgreSQL 入口会保留并拒绝打开旧集群。26 项 pytest 通过。

## 2026-11-26 · FinCourt 双容器部署

- 根目录编排只运行 `fincourt-app` 和 `fincourt-postgresql`。Nexent 使用官方脚本独立安装。FinCourt 通过 HTTPS 调用其北向 API，并通过面板反向代理向 Nexent 提供 MCP。移除应用镜像中的 Nginx、Nexent SQL 和初始化脚本。沿用 FinCourt 的绑定目录和凭据。
- 通过 Compose 规范、两服务结构、端口绑定和 12 段 Actions 脚本的语法检查。24 项 pytest、Ruff 和前端生产构建通过。随内嵌 Nexent 工作目录适配器移除了 2 个对应测试。实测凭据生成可重复运行并保留旧文件，MCP 初始化返回 HTTP 200，未知 Host 返回 HTTP 421。
- 在编排目录设置环境变量后运行 `docker compose up -d`。本机缺少 Docker，镜像构建和双容器冒烟测试待 Actions 执行。还需通过独立 Nexent 与真实模型完成网页审查，核对 MCP 调用记录。[部署与联调步骤](deploy/README.md)

## 2026-11-26 · 双容器实机部署

- 在 Linux 服务器从 `2786317` 构建应用镜像。网络下载失败后，使用 49 个按 PyPI 官方 SHA-256 校验的锁定 wheel 离线构建。Compose 启动了两个健康容器，网页和 MCP 绑定回环地址。
- 实测网页和 PostgreSQL 健康检查正常，Alembic 版本为 `0005`。MCP 初始化和拒绝错误 Host 的检查通过，MCP 进程可读证据，写入与访问可写挂载均被拒绝。
- 首次 Actions 的镜像构建、PostgreSQL 启动和 fixture 更正重审通过。MCP 检查曾因复用 HTTP 请求而失败，本地已让两次检查各自创建请求，并在服务器验证通过。修复待推送，GHCR 新版和真实 Nexent 联调待完成。[首次 Actions 运行](https://github.com/Fan1K413/FinCourt/actions/runs/45792388036)

## 2026-11-26 · ARM64 同机接入 Nexent

- FinCourt 双容器和独立 Nexent v2.8.5 在 ARM64 主机运行。Nginx 在 Docker 私网桥上代理北向 HTTPS 和证据 MCP。FinCourt 仅在自身容器内信任该连接使用的 CA。
- 实测北向 API Key 认证返回 HTTP 200，Nexent 能列出 FinCourt 的证据工具。模型通过独立的工具调用测试。租户内的私有审查 Agent 已绑定 `query_evidence` 和 `check_claim`。
- FinCourt 健康检查显示 `live`。经用户确认，使用虚构公司快报和 2025 年 3 月 1 日截止范围执行了一次真实审查。运行 `run-3889d1715bf94c71bb2a2452cf899190` 返回 `SUCCEEDED` 和 `SUPPORTED`。已通过查询接口读回两条 MCP 工具记录及引用 `sample-revenue-original`。本次从审查 API 发起。网页交互验收待完成。[脱敏联调记录](integrations/nexent/README.md#实测记录)

## 2026-11-26 · Nexent 网页子路径部署

- 本机按 `/nexent` 编译 Nexent v2.8.5 前端。在 ARM64 服务器校验产物 SHA-256 后，用官方 Web 镜像组装 `nexent-web-local:v2.8.5-nexent`。回环端口试跑通过后，更新 Nexent 的 `NEXENT_WEB_IMAGE` 并重建 `nexent-web`。
- 宝塔 Nginx 将 `/nexent` 原路径转发到 `127.0.0.1:3000`。公网 HTTPS 实测 `/nexent` 和 `/nexent/` 跳至 `/nexent/zh`，网页、JS、CSS、前端配置 API 及 FinCourt 首页均返回 HTTP 200。[Nexent 入口](https://ict.cyming.top/nexent)
- 升级 Nexent 后需为对应版本构建 `/nexent` 前端镜像并重新选用。网页登录后的交互验收待完成。
