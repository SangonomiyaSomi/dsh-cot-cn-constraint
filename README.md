# dsh-cot-cn-constraint

面向 DeepSeek Harness 的中文提示词约束、翻译与语言统计插件。当前检出于 `alpha` 分支，是 **v1.4.9 测试预览**（包版本 `1.4.9`，尚未发布新的 Pre-release）；仅通过 GitHub Pre-release 手动分发，不发布 npm、不进入插件市场。测试版**不再使用 `alpha` 包版本后缀**：直接采用下一次正式版的纯 SemVer，并以 GitHub Pre-release 标记测试属性。本次宿主声明覆盖 **DSH `0.3.0-alpha.1` 至 `0.4.0-alpha.1` 的全部官方发行，以及 `0.4.0-rc.1`、`0.4.0-rc.2`、`0.4.1-alpha.1`**（Node `^24.22.3 || >=26.13.1`）。

> **dsh-context 计划在下一个正式版发布后正式移除，尚未进入正式版**：`main` 当前的正式线已恢复为 `v1.4.7`，仍包含原有 dsh-context 能力；本次 `v1.4.9` 只是测试预览，已先行移除内嵌 dsh-context 的源码、构建产物、依赖、上下文洞察/编队/浏览器等界面与 `experimental/`，只保留本插件自己的提示词管理、提示词注入与独立「语言统计」会话页签。此实现尚未转正，不影响 `main`。
>
> 如需跨会话上下文洞察、时间线、编队等功能，请在对应 profile 单独安装官方 `dsh-context`；本插件检测到它会自动把「语言统计」放在其「上下文」页左边。完整历史、测试版规则、第三方来源与升级记录见 [`docs/`](docs/)：[更新日志](docs/CHANGELOG.md)、[测试版开发与更新说明](docs/PRERELEASE.md)、[测试版更新记录](docs/CHANGELOG-PRERELEASE.md)、[第三方说明](docs/THIRD-PARTY-NOTICES.md)。

## 功能总览

| 模块 | 位置 | 说明 |
|---|---|---|
| 提示词管理 | 侧栏「思维链管理 → 提示词管理」 | 官方提示词中文化、官方选装、「自动检测并翻译」统一接管所有第三方说明；开关先暂存多项，再「应用并重启」或「取消」。 |
| 提示词注入 | 侧栏「思维链管理 → 提示词注入」 | 引擎直接取自 `dsh-zh-yayan@1.2.4` 源码并默认采用推荐设置（开启、auto、stream、每轮最多纠正 3 次、稳定期短锚间隔 3 步），可调低或关闭；左列由「注入控制」独占，右列为「三层机制」与检测/生效预览。 |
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
  2. 增加本插件「提示词注入」总开关（默认开启，沿用上游推荐默认）。首次启动或没有保存过设置时，启用固定强段、`auto` 自适应、`stream` 尾部临时 system 提醒与纠正；在界面关闭总开关并保存后，固定层返回空文本、`llm/stream` 原样放行。
- 上游 1.2.4 的行为原样保留：
  - **固定强段**：`zh-yayan:strong`，order 10250，84 字；上游估算固定层约 67 tokens/请求。
  - **尾部临时提醒**：在 `llm/stream` 中克隆主循环请求，把提醒作为一条临时 `system` 消息追加到克隆 `messages` 末尾；原请求、会话日志、UI 和历史不变。中性模式支持 `auto`（自适应，上游默认）/`short`/`full`/`off`；`auto` 使用句级 `detectV4` 与 STABLE → WATCH → DRIFT → RECOVER 状态机，漂移期每步纠正，连续 2 步高置信度中文后回退；用户明确要求英文时暂停 `auto`。
  - **按需纠正**：`short/full/off` 保留 detector v2 与 `maxPerTurn` 每轮上限；`auto` 使用 `stableAnchorEvery` 控制稳定期短锚间隔。任何异常 fail-open，不阻断主模型流。
- 设置项与默认值（`ui-settings.json`，与宿主 profile 隔离）：

| 字段 | 取值 | 本插件默认（推荐设置） |
|---|---|---|
| `promptInjection` | `on` / `off` | `on` |
| `trailingReminder` | `stream` / `off` | `stream` |
| `trailingNeutral` | `auto` / `short` / `full` / `off` | `auto` |
| `maxPerTurn` | 0–50 整数 | `3` |
| `stableAnchorEvery` | 0–20 整数 | `3` |

- 面板读取与保存都走本插件自有 `/api/dsh-cot-cn-constraint/settings`：修改后点「保存」热生效；「放弃」恢复上次保存值；「恢复默认」只会把草稿恢复为推荐设置（开启、auto、stream、3、3），需再点保存。旧版 state 的 `correctionBudget` 会迁移为 `maxPerTurn`；旧 `tailGuard`、`adaptiveBudget` 不再使用。
- 提示词注入只作用于发给模型的推理输入语境，不改采样、不拦截、不改写输出；检测仅保留内存计数与最近状态，不保存 reasoning 正文，也没有启用上游开发者用的 `traceFile`。
- 提示词注入与提示词管理中文化、第三方说明自动翻译互不替代；固定强段可提高中文续写概率，但不能保证模型全程不转英文，代码、术语密集或超长会话仍可能漂移。上游原始自测 **51 passed / 0 failed**，可用 `node src/prompt-injection/dsh-zh-yayan/tools/selftest.mjs` 重新运行。

## 提示词管理

- 顶部四栏并排：官方提示词中文化、子智能体工具与连接器、自动检测并翻译、操作说明。
- 修改任意多个官方提示词或自动翻译开关后，底部出现草稿栏；点「应用并重启」一次提交，或点「取消」撤销所有未应用修改。应用时退出 DSH，助手在退出后一次校验/替换（替换前备份）并重启一次。
- 第三方插件说明统一由可选的「自动检测并翻译」接管，不再有旧的分插件硬编码开关或第三方总开关；旧精翻只作为迁移素材（`data/legacy-thirdparty`）。
- 数据采用内容寻址存储（`formatVersion: 3`）：共享 `data/blobs/<sha256>`，每个 DSH 版本保存自己的完整逻辑清单和 catalog。现有 **9 份清单承载 10 个官方 DSH 版本、874 条逻辑条目、1748 次原文/译文引用，共享仓库只有 421 个唯一 blob（13,560,316 字节）**；旧 `sourceVariants`、`localizedVariants` 与 `editions.json` 已全部删除，所有条目均绑定对应版本的官方原件和中文译文：

| DSH 官方版本 | 清单位置 | 条目 |
|---|---|---:|
| `0.3.0-alpha.1` | `releases/0.3.0-alpha.1/` | 93 核心 |
| `0.3.0-rc.1` | `releases/0.3.0-rc.1/` | 99（93 核心 + 6 官方选装） |
| `0.3.0-rc.2` | `releases/0.3.0-rc.2/` | 99 |
| `0.3.0-rc.3` | `releases/0.3.0-rc.3/` | 99 |
| `0.3.0-rc.4` | `releases/0.3.0-rc.4/` | 99 |
| `0.3.0-rc.5` | 根 `manifest.json` / `catalog.json` | 99 |
| `0.4.0-alpha.1` | `releases/0.4.0-alpha.1/` | 92 官方核心 |
| `0.4.0-rc.1` | `releases/0.4.0-rc.1/` | 98（92 核心 + 6 官方选装） |
| `0.4.0-rc.2` | 共用 `releases/0.4.0-rc.1/` | 98（官方原件与 rc.1 逐项相同） |
| `0.4.1-alpha.1` | `releases/0.4.1-alpha.1/` | 96（90 核心 + 6 官方选装） |

- `0.3.0-alpha.1` 原件取自官方 npm 运行时，其中 3 个 CUA 差异文件有专门中文译文，其余复用官方原件相同的已译内容；`0.4.0-alpha.1` 从历史官方安装包数据迁移，只保留 92 项官方条目。更细微的覆盖表和增量追加约定见 [`docs/PRERELEASE.md`](docs/PRERELEASE.md)。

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
  experimental-settings.mjs   自有注入热设置（默认沿用上游推荐值）
  lang-stats.mjs              纯函数字符统计
  apply.mjs / apply.ps1       退出后校验/替换/还原官方提示词与自动译文
  dataset.mjs / storage.mjs   运行时版本识别、逐版本完整清单路由、共享 blob 存储
data/
  blobs/ releases/                共享内容寻址存储与各官方 DSH 版本的完整清单
  legacy-thirdparty/ runtime/     旧第三方说明迁移素材与运行时字典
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

## 安装与测试（`alpha` 分支预览）

- **仅手动安装 GitHub Pre-release 附件**：测试预览不发布 npm，不进入插件市场。当前预览为 `v1.4.9`，尚未创建新的 Pre-release；正式版仍为 `v1.4.7`，需要稳定使用时请勿安装测试包到日常 profile。误发的 `v1.4.8` 已撤回，不属于正式版。
- **纯 SemVer 命名**：测试预览不再使用 `-alpha.N` 后缀或与 DSH 版本号同步；当前包版本与计划发布的 GitHub 标签均为 `v1.4.9`，是否属于测试版由 GitHub Pre-release 标记。后续新的预览构建使用下一个纯 `X.Y.Z` 版本号；是否以及何时转正由验证结果与用户授权决定。
- 安装测试包时，在独立测试 profile 中安装对应 Pre-release 的 `.tgz`，例如 `dsh plugin --profile <测试profile> add <下载目录>\dsh-cot-cn-constraint-1.4.9.tgz`；不要从 npm 寻找 `1.4.9`。附件校验值与安装说明见 [`docs/PRERELEASE.md`](docs/PRERELEASE.md)。
- **支持宿主**：`0.3.0-alpha.1`、`0.3.0-rc.1`–`0.3.0-rc.5`、`0.4.0-alpha.1`、`0.4.0-rc.1`、`0.4.0-rc.2`、`0.4.1-alpha.1`；Node.js `^24.22.3 || >=26.13.1`。`0.4.0-alpha.2`、`0.4.0-alpha.3`、`0.4.1-alpha.2` 不在本次范围内。桌面安装版布局下提示词管理可写入 `app.asar`（替换前备份并自动重启）；官方 npm 运行时为只读校验模式，提示词注入热设置与语言统计仍可使用，具体以实际检测到的 runtimeLayout 为准。
- 安装或更新后按提示重启 DSH；涉及提示词文件切换后新建会话，使新系统提示进入模型上下文。

## v1.4.9 测试预览的主要变化

- **移除内嵌 dsh-context（仅测试预览）**：本预览不再提供上下文洞察、仪表板、编队或上游快捷键，也不再携带其源码与产物；原有提示词管理与语言统计独立保留。需要上下文洞察等请在该 profile 另行安装官方 `dsh-context`。「语言统计」在独立 dsh-context 存在时自动排在其「上下文」页左边，否则排在内置「轨迹」右边。正式版 `main`（v1.4.7）尚未移除。
- **提示词注入直接采用上游 `dsh-zh-yayan@1.2.4`**：弃用早期基于 `1.2.0` 的改写引擎与 `tailGuard`/`adaptiveBudget` 字段，接入上游 `auto`、`detectV4`、句级 hard/soft 状态机与用户明确要求英文时的暂停。当前界面左侧只有「注入控制」，右侧为「三层机制」与预览；默认与上游推荐一致：总开关开启、`auto`、`stream`、每轮最多纠正 3 次、稳定期短锚间隔 3 步。可逐项调低或关闭，保存后热生效。旧 `correctionBudget` 自动迁移为 `maxPerTurn`，其余不再使用的旧字段忽略。
- **提示词管理与逐版本官方数据**：四栏并排、草稿式多选后「应用并重启」或「取消」、第三方说明由自动翻译统一接管；提示词数据共享 `data/blobs/<sha256>` 内容寻址，同时为每个受支持 DSH 版本保存自己的完整官方逻辑清单。新增 `0.3.0-alpha.1` 与恢复 `0.4.0-alpha.1` 的官方数据、把 rc.1–rc.4 拆为各自完整清单，并删除全部旧变体与 `editions.json`；删除被误放进旧来源变体的中文 PTC blob。共享存储去重后全套仅 421 个唯一 blob，不因版本覆盖范围扩大而整份复制相同内容。
- **版本命名约定**：`main` 承载正式版，使用纯正式 SemVer；`alpha` 承载测试预览，同样使用纯 SemVer（当前 `v1.4.9`），不再追加 `-alpha.N`。测试预览仅通过 GitHub Pre-release 手动分发，不发布 npm、不进入插件市场。误发的 `v1.4.8` 已撤回，`main` 已恢复 v1.4.7。
- **宿主声明**：`engines.dsh` 扩为 `>=0.3.0-alpha.1 <0.4.0-0 || 0.4.0-alpha.1 || 0.4.0-rc.1 || 0.4.0-rc.2 || 0.4.1-alpha.1`，兼容元数据同步；移除固定到单一版本的 `@deepseek-ai/dsh-session` 运行时依赖，保留实际使用的 `@deepseek-ai/schemastery` 与 `zod`。
- **已知限制**：提示词注入是启发式输入侧引导；上游 `auto` 的 V4 检测、句级证据和状态机仍可能误判或漏判；临时提醒不写入会话日志，重放/重建请求不包含它们，也可能影响尾部提示缓存。提示词管理写官方 `app.asar` 的「应用并重启」仅在桌面安装版布局可用；npm 运行时只读。应用前请确认运行布局与备份目录。

## 许可证与致谢

- 本插件原有代码以 MIT 许可证发布，原项目版权见 [`LICENSE`](LICENSE)。
- 提示词注入引擎直接使用 [ArthurZhu1992/dsh-zh-yayan](https://github.com/ArthurZhu1992/dsh-zh-yayan) `1.2.4`（MIT，© 2026 ArthurZhu1992），源代码随 [`src/prompt-injection/dsh-zh-yayan/`](src/prompt-injection/dsh-zh-yayan/) 提供并保留原始 `LICENSE`；本地只做函数式热设置读取器与总开关适配，默认沿用上游推荐设置，详细修改声明见 [第三方说明](docs/THIRD-PARTY-NOTICES.md)。
- 感谢 bowenliang123/dsh-context 在 v1.4.0–v1.4.7 期间为插件提供的上下文洞察基础实现；当前版本已不再包含其代码或构建产物。历史来源、许可与版本记录保留在 [第三方说明](docs/THIRD-PARTY-NOTICES.md)。
- 仓库更新日志见 [`docs/CHANGELOG.md`](docs/CHANGELOG.md)，测试版规则与记录见 [`docs/PRERELEASE.md`](docs/PRERELEASE.md)、[`docs/CHANGELOG-PRERELEASE.md`](docs/CHANGELOG-PRERELEASE.md)；问题反馈请附 DSH 版本、插件版本、模型名称与复现步骤，不要公开敏感会话日志。
