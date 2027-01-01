# dsh-cot-cn-constraint

面向 DeepSeek Harness 的中文提示词约束、翻译与语言统计插件。当前检出为 `alpha` 分支测试线起点 **v1.4.9-alpha.1**（包版本 `1.4.9-alpha.1`，开发中，尚未发布新的 Pre-release）；仅通过 GitHub Pre-release 手动分发，不发布 npm、不进入插件市场。测试线从正式版 `v1.4.8` 起步，使用插件自己的预发布 SemVer，**不再与 DSH 版本号同步**；适配 **DSH `0.4.1-alpha.1`**（Node `^24.22.3 || >=26.13.1`）。

> **dsh-context 已在 v1.4.8 正式移除**：本测试线继承该架构，不再附带上下文洞察仪表板、编队、上下文浏览器等上游界面与宿主，也不再携带 `experimental/` 源码目录或 `lib/context/` 构建产物。插件只保留自己的提示词管理、提示词注入与独立的「语言统计」会话页签。
>
> 如需跨会话上下文洞察、时间线、编队等功能，请在对应 profile 单独安装官方 `dsh-context`；本插件检测到它会自动把「语言统计」放在其「上下文」页左边。完整历史、测试版规则、第三方来源与升级记录见 [`docs/`](docs/)：[更新日志](docs/CHANGELOG.md)、[测试版开发与更新说明](docs/PRERELEASE.md)、[测试版更新记录](docs/CHANGELOG-PRERELEASE.md)、[第三方说明](docs/THIRD-PARTY-NOTICES.md)。

## 功能总览

| 模块 | 位置 | 说明 |
|---|---|---|
| 提示词管理 | 侧栏「思维链管理 → 提示词管理」 | 官方提示词中文化、官方选装、「自动检测并翻译」统一接管所有第三方说明；开关先暂存多项，再「应用并重启」或「取消」。 |
| 提示词注入 | 侧栏「思维链管理 → 提示词注入」 | 引擎直接取自 `dsh-zh-yayan@1.2.4` 源码；全部设置默认关闭、按需开启；左列由「注入控制」独占，右列为「三层机制」与检测/生效预览。 |
| 语言统计 | 会话页签「语言统计」 | 只读统计逐步骤/逐轮生成的拉丁字母、汉字、其它字符（含控制符）；视觉沿用 dsh-context 仪表板风格。 |

## 语言统计的放置规则

- 插件启动后由宿主检测当前 profile 的实际安装情况（`GET /api/dsh-cot-cn-constraint/placement`）：
  - **检测到已安装独立的 `dsh-context`**：语言统计页签 `order = 19`，位于 dsh-context「上下文」页（`order = 20`）的左边。
  - **未检测到 dsh-context**：`order = 11`，位于系统内置「轨迹」页（`order = 10`）的右边。
  - 检测失败时回退 `order = 15`，仍处于内置轨迹与 dsh-context 上下文之间。
- 页签通过 DSH 的 `conversation.view` 槽位注册，随宿主自动出现；插件不再注册 dsh-context 的上下文、编队或侧栏视图。
- 页面风格：紧凑卡片、分段统计条、图例、口径说明卡片与细粒度表格，沿用 dsh-context 深色仪表板的视觉语言；这只是本插件独立的界面实现，不依赖 dsh-context 运行。
- **自适应布局**：按语言统计页实际可用宽度（CSS 容器查询）而不是整个窗口宽度切换。窄窗口下顶部概览改为 2×2 指标块、两块说明卡上下排列，图例/口径文字自动换行不截断；明细表在更窄时不再横向滚动，而是每行一张紧凑卡片（轮次/步骤与时间在上，「总字符、拉丁字母、汉字、其它字符」带标签的数值块在下）。宽窗口下「轮次」列保持约 220–300px、总字符列约 84–104px 的固定紧凑宽度，其余宽度只分配给三个占比列，不再在轮次与总字符之间留出大片空白。

## 提示词注入（直接采用 dsh-zh-yayan@1.2.4 源码）

- 上游源码（MIT）位于 [`src/prompt-injection/dsh-zh-yayan/`](src/prompt-injection/dsh-zh-yayan/)：`index.js`（Host 引擎）、`client.js`（上游设置面板，供维护对照）、`LICENSE`、`upstream-package.json`（上游元数据快照）、`tools/selftest.mjs` 与原版回归语料。上游版本 `1.2.4`，上游提交 `2d23cc1f60eeab3706b7017731d686fc15dced39`。
- 来源、版本、作者与许可证只在本文与 [THIRD-PARTY-NOTICES.md](docs/THIRD-PARTY-NOTICES.md) 说明；「提示词注入」面板本身只展示注入控制、三层机制、检测与生效预览，不显示第三方项目名或来源署名。
- 本地适配仅两处：
  1. 配置读取支持函数式热设置，每次事件读取最新值；
  2. 增加本插件「提示词注入」总开关（默认关闭）。总开关关闭时固定层返回空文本、`llm/stream` 原样放行；开启后才启用上游的固定强段、尾部临时 system 提醒、检测与纠正。
- 上游 1.2.4 的行为原样保留：
  - **固定强段**：`zh-yayan:strong`，order 10250，84 字；上游估算固定层约 67 tokens/请求。
  - **尾部临时提醒**：在 `llm/stream` 中克隆主循环请求，把提醒作为一条临时 `system` 消息追加到克隆 `messages` 末尾；原请求、会话日志、UI 和历史不变。中性模式支持 `auto`（自适应，上游默认）/`short`/`full`/`off`；`auto` 使用句级 `detectV4` 与 STABLE → WATCH → DRIFT → RECOVER 状态机，漂移期每步纠正，连续 2 步高置信度中文后回退；用户明确要求英文时暂停 `auto`。
  - **按需纠正**：`short/full/off` 保留 detector v2 与 `maxPerTurn` 每轮上限；`auto` 使用 `stableAnchorEvery` 控制稳定期短锚间隔。任何异常 fail-open，不阻断主模型流。
- 设置项与默认值（`ui-settings.json`，与宿主 profile 隔离）：

| 字段 | 取值 | 本插件默认（全部关闭） |
|---|---|---|
| `promptInjection` | `on` / `off` | `off` |
| `trailingReminder` | `stream` / `off` | `off` |
| `trailingNeutral` | `auto` / `short` / `full` / `off` | `off` |
| `maxPerTurn` | 0–50 整数 | `0` |
| `stableAnchorEvery` | 0–20 整数 | `0` |

- 面板读取与保存都走本插件自有 `/api/dsh-cot-cn-constraint/settings`：修改后点「保存」热生效；「放弃」恢复上次保存值；「恢复默认（全部关闭）」只会把草稿恢复为全关，需再点保存。旧版 state 的 `correctionBudget` 会迁移为 `maxPerTurn`；旧 `tailGuard`、`adaptiveBudget` 不再使用。
- 提示词注入只作用于发给模型的推理输入语境，不改采样、不拦截、不改写输出；检测仅保留内存计数与最近状态，不保存 reasoning 正文，也没有启用上游开发者用的 `traceFile`。
- 提示词注入与提示词管理中文化、第三方说明自动翻译互不替代；固定强段可提高中文续写概率，但不能保证模型全程不转英文，代码、术语密集或超长会话仍可能漂移。上游原始自测 **51 passed / 0 failed**，可用 `node src/prompt-injection/dsh-zh-yayan/tools/selftest.mjs` 重新运行。

## 提示词管理

- 顶部四栏并排：官方提示词中文化、子智能体工具与连接器、自动检测并翻译、操作说明。
- 修改任意多个官方提示词或自动翻译开关后，底部出现草稿栏；点「应用并重启」一次提交，或点「取消」撤销所有未应用修改。应用时退出 DSH，助手在退出后一次校验/替换（替换前备份）并重启一次。
- 第三方插件说明统一由可选的「自动检测并翻译」接管，不再有旧的分插件硬编码开关或第三方总开关；旧精翻只作为迁移素材（`data/legacy-thirdparty`）。
- 数据采用内容寻址存储（`formatVersion: 3`）：共享 `data/blobs/<sha256>`，每版本保存完整逻辑清单和 catalog；当前冻结的数据为旧 rc 根数据（覆盖 `0.3.0-rc.1`–`0.3.0-rc.5`，99 项：93 核心 + 6 官方选装）与独立 `0.4.1-alpha.1`（96 项：90 核心 + 6 官方选装）。除当前 `0.4.1-alpha.1` 外，不再携带任何旧的 alpha 测试版冻结数据。

## 目录结构

```
src/
  client/                     独立客户端 TypeScript/TSX 源码（入口 index.tsx）
    cotPromptManager.ts       提示词管理面板
    promptInjectionView.tsx   提示词注入面板（改写自 yayan 1.2.4 客户端模式/文案）
    charStatsView.tsx         语言统计页（dsh-context 风格，独立实现）
  prompt-injection/
    dsh-zh-yayan/             直接采用的 dsh-zh-yayan@1.2.4 源码、许可证、自测与语料
lib/
  client.js                   独立客户端构建产物（tools/build-client.mjs）
  host.js                     宿主插件：提示词/自动翻译/语言统计/placement 路由
  prompt-injection.mjs        仅导出上游引擎与版本元数据的适配层
  experimental-settings.mjs   自有注入热设置（默认全关）
  lang-stats.mjs              纯函数字符统计
  apply.mjs / apply.ps1       退出后校验/替换/还原官方提示词与自动译文
  dataset.mjs / storage.mjs   运行时版本识别、冻结数据代路由、blob 存储
data/
  blobs/ releases/ legacy-thirdparty/ runtime/   内容寻址数据与迁移素材
tools/
  build-client.mjs            用 Bun 打包 src/client → lib/client.js
  build.mjs / build-rc1-release.mjs / verify-patch.mjs   数据与校验工具
```

- 本版已**没有** `experimental/`、`lib/context/` 或 `tools/build-context-experiment.mjs`；客户端构建需要 Bun（`BUN_EXECUTABLE` 指向 Bun 可执行文件，或 PATH 中可找到 `bun`/`bun.exe`）：

```powershell
$env:BUN_EXECUTABLE = '<本机 Bun 可执行文件>'
node tools/build-client.mjs
```

- 构建只打包 React/ReactDOM（由 DSH 客户端模块表提供），产物中不含 dsh-context 或其它第三方 UI 库。
- 源码目录 `src/prompt-injection/dsh-zh-yayan/tools/` 保存上游原版自测与 fixtures，供核对直接使用的引擎行为；它们不参与 DSH 运行时。

## 安装与测试（alpha 测试线）

- **仅手动安装 GitHub Pre-release 附件**：测试版不发布 npm，不进入插件市场。当前分支尚未为 `v1.4.9-alpha.1` 创建新的 Pre-release；它从正式版 `v1.4.8` 起步且暂无额外功能改动，需要稳定使用时请直接安装正式版 `v1.4.8`。
- 测试版本命名规则：`alpha` 使用插件自己的预发布 SemVer，当前测试线为 `v1.4.9-alpha.1`，后续修订为 `-alpha.2`、`-alpha.3` 等；转正后在 `main` 发布下一个正式版。旧 `v0.4.1-alpha.1` 已转正为 `v1.4.8`，不再与 DSH 版本同步。
- 安装测试版时，在独立测试 profile 中安装对应 Pre-release 的 `.tgz`（例如 `dsh plugin --profile <测试profile> add <下载目录>\dsh-cot-cn-constraint-1.4.9-alpha.1.tgz`），不要安装到日常正式版 profile，也不要从 npm 寻找 `1.4.9-alpha.1`。
- 仅支持 DSH `0.4.1-alpha.1`（Node `^24.22.3 || >=26.13.1`），不适用于旧 `0.4.0-rc.*`、`0.3.x`。使用官方 `0.4.1-alpha.1` 桌面安装程序时，提示词管理可读写 `app.asar`（测试请用独立 profile）；若以仅提供 npm 的官方 alpha 运行时启动，提示词管理为只读校验模式，提示词注入热设置与语言统计仍可使用。
- 安装或更新后按提示重启 DSH；涉及提示词文件切换后新建会话，使新系统提示进入模型上下文。

## 继承自 v1.4.8 的主要变化

- **移除内嵌 dsh-context**：正式版不再提供上下文洞察、仪表板、编队或上游快捷键，也不再携带其源码与产物；原有提示词管理与语言统计独立保留。需要上下文洞察等请在该 profile 另行安装官方 `dsh-context`。「语言统计」在独立 dsh-context 存在时自动排在其「上下文」页左边，否则排在内置「轨迹」右边。
- **提示词注入直接采用上游 `dsh-zh-yayan@1.2.4`**：弃用早期基于 `1.2.0` 的改写引擎与 `tailGuard`/`adaptiveBudget` 字段，接入上游 `auto`、`detectV4`、句级 hard/soft 状态机与用户明确要求英文时的暂停。当前界面左侧只有「注入控制」，右侧为「三层机制」与预览；全部设置仍默认关闭，按需开启。旧 `correctionBudget` 自动迁移为 `maxPerTurn`，其余不再使用的旧字段忽略。
- **提示词管理与存储**：四栏并排、草稿式多选后「应用并重启」或「取消」、第三方说明由自动翻译统一接管；提示词数据和译文改为共享 `data/blobs/<sha256>` 内容寻址，每版本只保留逻辑清单。
- **版本命名约定**：`main` 承载正式版，使用 `v1.4.x` 等正式 SemVer；`alpha` 承载测试版，当前测试线为 `v1.4.9-alpha.1`，同样使用插件自己的预发布 SemVer，不再与 DSH 版本号同步。测试版本仅通过 GitHub Pre-release 手动分发，不发布 npm、不进入插件市场。
- **已知限制**：提示词注入是启发式输入侧引导；上游 `auto` 的 V4 检测、句级证据和状态机仍可能误判或漏判；临时提醒不写入会话日志，重放/重建请求不包含它们，也可能影响尾部提示缓存。提示词管理写官方 `app.asar` 的「应用并重启」仅在桌面安装版布局可用；npm 运行时只读。应用前请确认运行布局与备份目录。

## 许可证与致谢

- 本插件原有代码以 MIT 许可证发布，原项目版权见 [`LICENSE`](LICENSE)。
- 提示词注入引擎直接使用 [ArthurZhu1992/dsh-zh-yayan](https://github.com/ArthurZhu1992/dsh-zh-yayan) `1.2.4`（MIT，© 2026 ArthurZhu1992），源代码随 [`src/prompt-injection/dsh-zh-yayan/`](src/prompt-injection/dsh-zh-yayan/) 提供并保留原始 `LICENSE`；本地只做热设置读取器和默认关闭总开关的适配，详细修改声明见 [第三方说明](docs/THIRD-PARTY-NOTICES.md)。
- 感谢 bowenliang123/dsh-context 在 v1.4.0–v1.4.7 期间为插件提供的上下文洞察基础实现；当前版本已不再包含其代码或构建产物。历史来源、许可与版本记录保留在 [第三方说明](docs/THIRD-PARTY-NOTICES.md)。
- 仓库更新日志见 [`docs/CHANGELOG.md`](docs/CHANGELOG.md)，测试版规则与记录见 [`docs/PRERELEASE.md`](docs/PRERELEASE.md)、[`docs/CHANGELOG-PRERELEASE.md`](docs/CHANGELOG-PRERELEASE.md)；问题反馈请附 DSH 版本、插件版本、模型名称与复现步骤，不要公开敏感会话日志。
