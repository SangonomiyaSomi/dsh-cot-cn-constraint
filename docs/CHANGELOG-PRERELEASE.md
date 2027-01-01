# 测试预览更新记录

本文件只记录 `alpha` 分支的测试预览更新。测试版不再使用 `alpha` 后缀，直接使用下一次正式版的纯 SemVer，由 GitHub 的 Pre-release 标记区分测试属性，仍仅手动分发。正式版更新见 [CHANGELOG.md](CHANGELOG.md)；测试预览定位、数据覆盖与分支约定见 [PRERELEASE.md](PRERELEASE.md)。

> **历史辨识**：`v1.4.8` 是误将单一 DSH 版本的试验性构建转正后发布的版本，已全部撤回，`main` 恢复为 `v1.4.7`。下方旧条目中关于 `v1.4.8` 转正、正式移除 dsh-context、市场 PR 等描述只作开发档案，均不代表当前发布状态。

## v1.4.9 — 2027-01-01 纯 SemVer 测试预览：官方逐版本清单、共享 blob 与多宿主声明

本次是 `alpha` 分支的新测试预览，包版本 **`1.4.9`**（不带 `-alpha` 后缀）。尚未发布新 Pre-release，不影响 `main` 的 `v1.4.7` 正式线与 npm/市场。误发的 `v1.4.8` 已撤回：npm 版本下架、GitHub Release 与标签删除、市场 PR 关闭，`main` 以新提交恢复为原 v1.4.7 文件树。

### 提示词注入：恢复上游推荐默认设置

- 不再默认关闭提示词注入：`promptInjection=on`、`trailingReminder=stream`、`trailingNeutral=auto`、`maxPerTurn=3`、`stableAnchorEvery=3`，与直接采用的 `dsh-zh-yayan@1.2.4` 推荐配置一致。全新 profile 或设置损坏回退时默认启用三层提醒；已保存的自定义值（包括用户主动关闭）继续生效。
- 注入面板同步调整：信息条改为说明默认推荐配置；「恢复默认」把草稿恢复为上述推荐值，再点「保存」热生效。来源与许可仍只在 README、本记录和 `THIRD-PARTY-NOTICES.md` 说明，面板只称推荐设置。

### 版本命名：直接发纯 `vX.Y.Z` Pre-release

- 不再使用 `v1.4.9-alpha.1` 之类命名，也不再把测试版与 DSH 版本号绑定。当前测试包与拟用标签均为 `v1.4.9`；后续预览使用下一个纯 `X.Y.Z`，由 GitHub Pre-release 区分。
- 测试预览仍只手动分发 GitHub Pre-release 附件，不发 npm、不进入市场；`main` 继续只承载正式版。

### 提示词数据：官方逐版本完整清单，删除全部变体

- 删除旧根清单中的 `sourceVariants`、`localizedVariants` 与 `data/editions.json`；`tools/build.mjs` 不再生成变体或读取 `alternates`，旧的被误标为原件变体的中文 PTC blob 已作孤立内容删除。所有数据以对应 DSH 官方版本原件为准。
- 数据仍为 `formatVersion: 3` 内容寻址：`data/blobs/<sha256>` 只保存一份内容，每个版本有完整逻辑映射（原文 SHA-256 + 中文译文 SHA-256）与 catalog。现有 **9 份清单覆盖 10 个官方 DSH 版本、874 条条目、1748 次原文/译文引用，共 421 个唯一 blob（13,560,316 字节）**；新增 `0.3.0-alpha.1` 与恢复 `0.4.0-alpha.1`、拆分 rc.1–rc.4 后比旧布局只多 33 个唯一 blob，另清理 1 个旧中文变体 blob。

| DSH 官方版本 | 目录（相对 `data/`） | 条目 | 来源与说明 |
|---|---|---:|---|
| `0.3.0-alpha.1` | `releases/0.3.0-alpha.1/` | 93 | 官方 npm 运行时原件；核心 93（16/27/38/12）。其中 `dsh-cua/lib/guidance.js`、`dsh-cua/lib/index.js`、`dsh-cua-windows/lib/index.js` 三个差异文件以官方原件为底稿适配，其余复用官方原件相同的已译内容；该运行时无选装连接器，故无选装 6 项 |
| `0.3.0-rc.1` | `releases/0.3.0-rc.1/` | 99 | 该版本官方原件逐项匹配旧版差异译文，生成独立完整清单；含 6 选装 |
| `0.3.0-rc.2` | `releases/0.3.0-rc.2/` | 99 | 独立清单；原件与该版差异译文绑定；含选装 |
| `0.3.0-rc.3` | `releases/0.3.0-rc.3/` | 99 | 独立清单；原件与该版差异译文绑定；含选装 |
| `0.3.0-rc.4` | `releases/0.3.0-rc.4/` | 99 | 独立清单；原件与该版差异译文绑定；含选装 |
| `0.3.0-rc.5` | 根 `manifest.json`、`catalog.json` | 99 | 仅官方 rc.5 译文与原件；93 核心 + 6 官方选装，不含任何变体 |
| `0.4.0-alpha.1` | `releases/0.4.0-alpha.1/` | 92 | 从历史官方安装包提取数据迁移，校验全部原始/译文哈希；仅官方核心，移除当时夹带的 5 条第三方静态精翻 |
| `0.4.0-rc.1` | `releases/0.4.0-rc.1/` | 98 | 既有 92 核心 + 6 选装 |
| `0.4.0-rc.2` | 路由共用 `releases/0.4.0-rc.1/` | 98 | 原件与选装逐项哈希同 rc.1，共用同一清单 |
| `0.4.1-alpha.1` | `releases/0.4.1-alpha.1/` | 96 | 既有 90 核心 + 6 选装 |

- 根清单从“rc.5 base + 旧 rc 变体”改为单一代际 rc.5 的完整逻辑清单；`lib/dataset.mjs` 增加全部精确版本路由 `DATASET_VERSIONS` / `RELEASE_DATASETS`，`0.4.0-rc.2` 映射到已验证相同的 rc.1 清单。范围外的 `0.4.0-alpha.2/.3`、`0.4.1-alpha.2` 未登记。

### 宿主声明与运行时适配

- `package.json` 版本改为 `1.4.9`；`engines.dsh = ">=0.3.0-alpha.1 <0.4.0-0 || 0.4.0-alpha.1 || 0.4.0-rc.1 || 0.4.0-rc.2 || 0.4.1-alpha.1"`，覆盖范围与数据清单一致；Node.js 仍为 `^24.22.3 || >=26.13.1`（官方各版运行时声明）。
- 移除固定为单一版本的 `@deepseek-ai/dsh-session` 依赖（源码无直接导入），保留 `@deepseek-ai/schemastery` 与 `zod`；`dsh.compatibility.dshReleases` 增列 `0.3.0-alpha.1`、`0.3.0-rc.1+`、`0.4.0-alpha.1`、`0.4.0-rc.1+`、`0.4.0-rc.2+` 与 `0.4.1-alpha.1`。
- 重建 `lib/client.js` 为 100,676 字节、SHA-256 `796b29410c98734617d8e820fa768702eb5484700c09bd6106647dbc59725b0e`，头为 `dsh-cot-cn-constraint v1.4.9`，不再声明只面向 DSH `0.4.1-alpha.1`；仍只外置 React，不含 dsh-context。该产物包含恢复上游推荐默认值与新的信息条文案。

### 文档、测试与验证

- 同步重写 `README.md`、`docs/PRERELEASE.md`、`docs/THIRD-PARTY-NOTICES.md` 与本记录；测试更新为逐版本独立清单、原件矩阵、共享 blob 去重、无变体字段及新宿主声明。验证结果与最终包校验值在本预览交付时记录；未通过用户实机确认前不发布。

## v0.4.1-alpha.1 — 2026-12-31 第 2 版测试构建：移除 dsh-context、独立语言统计页签、直接采用 dsh-zh-yayan 1.2.4

本次是同一 `v0.4.1-alpha.1` 测试版的第 2 版构建，**版本号保持 `0.4.1-alpha.1`**；仍只在 GitHub Pre-release 手动分发，不发布 npm、不进插件市场、不影响正式版 `main` 的 `1.4.x`。该构建已通过用户实机确认并作为同一 `v0.4.1-alpha.1` Pre-release 的修订发布，原附件与说明已更新。

### 从插件内移除 dsh-context，只保留独立「语言统计」页签

- 删除根目录 `experimental/`（整个 `dsh-context` 实验源码与 `node_modules`、旧的 `dsh-zh-yayan/LICENSE` 占位目录）、编译后的 `lib/context/` 与 `tools/build-context-experiment.mjs`。提示词管理、提示词注入、语言统计与提示词替换/自动翻译等本插件自有功能保留。
- 移除上下文洞察仪表板、编队、上下文浏览器、上下文时间线、上下文设置弹层等所有 dsh-context 视图与宿主；不再导入/调用 dsh-context，不再注册其视图、命令、远程服务或槽位；`package.json` 依赖与 `files` 清单不再包含 `experimental`。
- 新增独立客户端入口 `src/client/index.tsx`（由 `tools/build-client.mjs` 用 Bun 打包到 `lib/client.js`，只外置 React/ReactDOM/JSX runtime，不依赖 dsh-context 的 CSS、Store、设置或语言包）。
- 侧栏「思维链管理」保留两个标签：**提示词管理**与**提示词注入**；原有四栏并排、多选暂存后一次应用并重启或取消、桌面版应用路径交接、自动检测翻译与内容寻址数据均保留。

### 语言统计页签：dsh-context 风格 + 动态顺序

- 将原「思维链管理 → 语言统计」内部标签改为会话页签 `conversation.view`（id `cot-lang-stats`，label「语言统计」），由独立客户端在启动时注册；数据仍来自本插件 `/api/dsh-cot-cn-constraint/lang-stats` 与 `lib/lang-stats.mjs`。
- 视觉按 dsh-context 仪表板重做（`src/client/charStatsView.tsx`）：紧凑卡片、小图标标题与细分隔线、四个概览小指标、三段构成条、带色点的图例、右侧「统计口径」卡片，以及带范围/聚合 chip 和数值列的细分明细表；保留按步骤/按轮次、八个维度、自动刷新 8 秒与正文不落盘边界。
- 自适应布局（2026-12-31 同日修订）：按语言统计页实际容器宽度而非整个窗口宽度响应。窄窗下概览块切为 2×2、顶部说明卡上下排列、图例与副标题自动换行不截断；容器 ≤820px 时明细表改为每行一张带列标签（总字符/拉丁字母/汉字/其它字符）的 2×2 紧凑卡片，不再依赖固定 `min-width:780px` 产生横向滚动或压缩缺字。宽窗下改用固定表格布局，轮次列固定约 220–300px、总字符列约 84–104px，其余宽度只给三个占比列，消除轮次与总字符之间的大片空白。
- 放在哪个页签旁由实际安装情况决定：宿主新增 `isExternalDshContextInstalled(profileDir)`（检查当前 profile 的 `node_modules/dsh-context/package.json`，包名 `dsh-context` 且声明 `dsh.bundle`/`dsh.client`）与 `GET /api/dsh-cot-cn-constraint/placement`。检测到独立 `dsh-context` 时语言统计 `order=19`，位于其「上下文」页（上游 order 20）左边；未检测到时 `order=11`，位于内置「轨迹」页（官方 order 10）右边；请求失败回退 `order=15`。不再依赖旧的 `contextTab`/`languageStatsTab` 开关。
- 插件本身不再需要 `sessionProjections`，宿主 `inject` 仅保留 `['connection', 'systemPrompt', 'llm']`；`Config` 随 dsh-context 移除，自有热设置仍经 `/settings`。

### 提示词注入直接采用 dsh-zh-yayan 1.2.4 源码

- 将 ArthurZhu1992/dsh-zh-yayan `1.2.4`（MIT，上游主分支提交 `2d23cc1f60eeab3706b7017731d686fc15dced39`）的源码与许可证放入 `src/prompt-injection/dsh-zh-yayan/`：`index.js` 为直接导入的 Host 引擎，`client.js` 保留上游面板源码供维护对照，`tools/selftest.mjs` 与 `fixtures/` 随源码保留；`lib/prompt-injection.mjs` 只做导出适配，不再包含自研旧引擎。
- 采用上游 1.2.4 机制：84 字固定强段（`zh-yayan:strong@10250`，约 67 tokens/请求）；`llm/stream` 在克隆的 `messages` 末尾追加临时 `system` 提醒（不再写 `options.system`、不产生 user 消息、不落盘）；`auto` 自适应（句级 detectV4 + STABLE/WATCH/DRIFT/RECOVER、首轮首步与稳定期短锚、漂移期逐步纠正、连续 2 步高置信度中文恢复、显式英文请求暂停）以及 `short/full/off` 的 detectV2 + `maxPerTurn`；防重入标记、每会话内存 tracker 与 fail-open 原样保留。
- 本地对引擎仅两处最小适配（文件头注明）：配置读取支持函数式热设置；增加本插件总开关 `promptInjection`。上游普通对象直接调用（未提供 `promptInjection`）仍维持上游语义，因此上游原版 51 项自测全部通过。本插件函数式读取器始终提供 `off` 默认值，总开关关闭时固定层返回空串、`llm/stream` 原样透传；打开后才按上游行为运行。
- 自有热设置字段改为 `promptInjection`（on/off）、`trailingReminder`（stream/off）、`trailingNeutral`（auto/short/full/off）、`maxPerTurn`（0–50）、`stableAnchorEvery`（0–20），**默认全部为 off / 0**，延续「全部设置默认关闭，请按需开启」。保存即热生效；旧 state 的 `correctionBudget` 自动迁移为 `maxPerTurn`，旧 `tailGuard`/`adaptiveBudget` 不再使用。未启用上游的 `traceFile`。
- 重写 `src/client/promptInjectionView.tsx`：直接复用上游 client.js 的模式说明、token/频率/规则文案与视觉元素，但改从自有 `/settings` 读取与草稿式保存（保存/放弃/恢复默认（全部关闭））。**左列仅一张「注入控制」卡片**（总开关、auto/short/full/off 模式卡、auto 短锚间隔与快捷值、尾部通道、每轮最多纠正次数、保存区）；**右列为「三层机制」+「检测与生效预览」**，不再把三层机制放在左列或旧 1.2.0 改进卡片里。面板内不直接显示上游项目名、版本或来源署名，来源仅在 README 与 `THIRD-PARTY-NOTICES.md` 说明。

### 文档与来源

- 重写 `README.md`、`PRERELEASE.md`、`THIRD-PARTY-NOTICES.md`，更新 `package.json` 描述/关键词/脚本/打包清单；新增 `tools/build-client.mjs` 与旧 `build-context-experiment.mjs` 的替代流程。
- 版本号仍为 `0.4.1-alpha.1`；根 `experimental` 不再生成，旧版测试文档中关于内嵌 dsh-context 的说明仅属于历史记录。上游 yayan 按 `THIRD-PARTY-NOTICES.md` 的 MIT 条款使用；本测试版不含 dsh-context 的代码或打包文件。

### 第 2 版构建验证记录（待用户实机确认）

- **自动化测试**：Node.js `v26.12.1` 与隔离运行时 Node.js `v24.22.3` 下全量 **67 / 67 通过**（包含直接运行随源码保留的上游 `tools/selftest.mjs` 的 **51 passed / 0 failed**，以及本插件自有测试）；`npm run check`（含全部运行时、注入引擎与构建/校验工具的语法检查）、`git diff --check` 通过。
- **最终客户端产物**：`tools/build-client.mjs` 重新构建 `lib/client.js` 为 100,538 字节，SHA-256 `0c32da42e63e43eef51fed850727e246db15b5be1b5cbd918fee756528880aa8`；只外置 `react`、`react-dom`、`react/jsx-runtime`，产物不含 dsh-context，也不含面向用户的 dsh-zh-yayan / ArthurZhu1992 / “上游”等来源标识。
- **官方 alpha 桌面隔离实例**（独立槽位、asar 布局，`runtimeVersion=0.4.1-alpha.1`、`desktop=true`）：没有独立 dsh-context 时 `/placement` 返回 `dshContextInstalled=false, languageStatsOrder=11`，会话页签实际顺序为「对话 → 轨迹 → 语言统计 → …」，新语言统计页为 dsh-context 风格紧凑仪表板；临时在同一隔离 profile 安装独立 `dsh-context@0.101.3` 后，`/placement` 返回 `dshContextInstalled=true, languageStatsOrder=19, referenceOrders.dshContext=20`，实际页签顺序为「轨迹 → 语言统计 → 上下文（dsh-context）→ 编队」；验证后已从该隔离 profile 移除 dsh-context，桌面再次以无 dsh-context 的最终状态打开并保持 GUI 开启。正式版 `main` 与真实日常 profile 未改动。
- **提示词注入真实 GUI**（在最终安装包的最大化桌面窗口内实际点击/输入/保存，界面不显示上游来源名称）：全新设置读回 `promptInjection=off, trailingReminder=off, trailingNeutral=off, maxPerTurn=0, stableAnchorEvery=0`；界面左列只有「注入控制」卡片（约 x=328–2260）、右列为「三层机制」（约 x=2274–3792）与「检测与生效预览」；总开关与子项默认禁用。打开总开关并选择 `short`、尾部 `stream`、每轮最多纠正 3 次后点「保存」，API 读回 `{promptInjection:'on',trailingReminder:'stream',trailingNeutral:'short',maxPerTurn:3,stableAnchorEvery:0}` 且界面提示「已保存并生效（热偏好，无需重启）」；切到 `auto` 并设稳定期短锚间隔 5 后保存，API 读回 `trailingReminder:'stream', trailingNeutral:'auto', stableAnchorEvery:5` 且「每轮最多纠正次数」自动禁用；每次最后都点「恢复默认（全部关闭）」→「保存」，API 与界面均回到全关/0。GUI 保持运行，最后停留在「提示词注入」默认全关页。
- **未在真实模型会话中发送测试消息**：热保存与源码 1.2.4 的注入行为分别由真实 GUI 状态/API 与上游原版自测覆盖；不联网翻译、不发出真实模型请求。
- **语言统计自适应实测**（官方 alpha 隔离桌面，CDP 视口宽度模拟并读取真实渲染 DOM）：1024px 窗口（内容容器 737px）下顶部两卡上下排列、四指标 2×2 无文字溢出，明细表隐藏表头并按行显示卡片：首列「轮次」占满 643px，下面「总字符/拉丁字母」与「汉字/其它字符」各 318px、带标签，根容器与文档均无横向溢出、无被裁剪的文本节点；1180px（容器 893px）概览 2×2、表头列宽 244/104/164/164/164px；1282px（容器 995px）首列轮次 244px、总字符 104px、三个占比列各 198px，无重叠、无缺字、无横向滚动；1440px 为 280/112/236×3；1680px 为 280/112/316×3；1920px（容器 1633px）为 320/124/379×3；2560px 为 320/124/592×3；3840px（容器 3553px）为 320/124/1019×3，轮次与总字符相邻紧凑，富余宽度只由三个占比列使用。所有检查宽度下根与文档均无横向溢出，四指标的文字溢出检测均为 0。

## v0.4.1-alpha.1 — 2026-12-30 修订：内容寻址存储、四栏并排、详情撑满、修复隔离桌面版无法应用开关

本次是在已发布的 `v0.4.1-alpha.1` 测试版上的后续调整，**版本号保持 `0.4.1-alpha.1`**；已作为同一 `v0.4.1-alpha.1` Pre-release 的修订重新发布并覆盖原附件，不影响正式版 `main`。

### 数据存储改为内容寻址（为以后 0.4.1-rc.1 等版本准备）

- 新增 `lib/storage.mjs`：`formatVersion: 3` 的清单带 `storage: { kind: 'content-addressed', algorithm: 'sha256', blobRoot: 'blobs'（根）/ '../../blobs'（release） }`；原文、译文与历史变体统一按内容 SHA-256 存于共享 `data/blobs/<sha256>`，读取时校验哈希、写入按哈希去重并原子落盘。
- 根 rc.1–rc.5 数据（99 项，含 19 个变体）、`0.4.0-rc.1`（98 项）与 `0.4.1-alpha.1`（96 项）全部迁入同一 blob 仓库：**605 次逻辑内容引用 → 388 个唯一 blob（11,893,952 字节）**，消除 217 个重复文件、节省 3,780,027 字节；旧 `data/source`、`data/files`、`data/source-variants`、`data/localized-variants` 及两个 release 下的 `source/`、`files/` 已删除。各清单保留完整逻辑条目，变体只保存哈希与适用版本；`editions.json` 升至 `formatVersion: 2`（去掉 `file` 路径）。`data/runtime/injected.json` 运行时字典与 `data/legacy-thirdparty` 迁移素材不属于提示词冻结数据，保留原位。
- 运行时：`lib/apply.mjs` 的写入/还原改为按清单哈希从共享 blob 读取原文、主译文、原版变体和旧 rc 专属译文，并保留旧 `formatVersion <= 2` 数据布局的兼容回落；`lib/host.js` 的 `/content` 内容详情也从共享 blob 按哈希读取中英原文/译文；状态判定、暂存批量应用、备份还原与 npm 运行时只读边界行为不变。
- 工具：`tools/verify-patch.mjs`、`tools/build.mjs`、`tools/build-rc1-release.mjs`、`tools/extract-base.mjs`、`tools/extract-new.mjs` 均改为 blob 仓库读写。以后 DSH 新版本（如 `0.4.1-rc.1`）发布后，只需为新清单的每个原文/译文调用 `writeBlob`：未变哈希直接复用，**只有新出现的内容才新增 blob**，再放完整逻辑清单与 catalog 并在 `lib/dataset.mjs` 登记映射；不再整份复制未变文件。
- 测试：新增 `test/blob-storage.test.mjs` 覆盖共享 blob 精确引用、无重复/无孤立、旧目录清理，并在临时目录模拟未来 `0.4.1-rc.1` 只新增 1 个变化译文 blob；`test/apply-engine.test.mjs` 增加 `formatVersion: 3` 仅 blob 仓库的读写与损坏拒绝断言；数据/版本测试改用 `readBlob`。系统 Node v26.12.1 与隔离 Node v24.22.3 下全量 **89 / 89 通过**，`npm run check`、`git diff --check` 通过。

### 布局调整

- 提示词管理顶部改为 `.dsfct-topgrid` 四列等高网格：**「官方提示词中文化」「子智能体工具与连接器」「自动检测并翻译」「应用说明」四个区块并排在同一行**。宽于 `1180px` 为四列并排；`≤1180px` 两列；`≤720px` 单列。
- **原文/译文详情撑满下边缘**：提示词页改为纵向弹性布局，`.dsfct-browser` 占据四栏卡片与日志按钮之间的全部剩余高度，左右两栏等高；`.dsfct-detail` 改为弹性列，新增 `.dsfct-detail-body`，完整原文/完整译文（`.dsfct-fulltext`）与中英对照两栏的 `.dsfct-pre` 均取消 520px 上限并填满详情面板，可读区域贴到窗口下边缘，列表与正文各自在内部滚动，不再在下方留出大半屏空白。
- 文案随布局调整：官方提示词与选装连接器的相对方位由“下方”改为“旁边”；npm 只读说明补充可使用官方 `0.4.1-alpha.1` 桌面安装程序或正式版桌面插件。暂存、应用并重启、取消的界面交互、自动翻译与数据代未改；另修复隔离桌面版的应用交接路径（见下）。
- 用 `node tools/build-context-experiment.mjs` 重建 `lib/client.js`（1,677,732 字节，SHA-256 `4fb3e42c0664c9a48515b322dcd50b2eb28cb51bc9d375267f9e2df7a1545196`）与 `lib/context/index.js`（264,805 字节，SHA-256 `8c096acc870f82b8394718d770c199061f36150719c676178f6ef98f19f7fc5f`），`node --check` 通过。

### 修复隔离桌面版无法启用开关（应用交接路径）

- **现象与根因**：在隔离的官方 `0.4.1-alpha.1` 桌面版中点击开关并「应用并重启」后，重启完成但官方提示词仍为 `已中文化 0/90`、自动翻译仍关闭。隔离状态目录的 `last-result.json` / `apply.log` 显示替换助手退出码 1，报错 `找不到 app.asar`（替换助手回落到了隔离用户目录下的默认安装位置）。根因是 `lib/host.js` 的 `schedule()` 只写操作计划，未把本 Host 已解析的 `resourcesDir/dataDir/profileDir/stateDir/backupRoot` 交给退出后独立运行的替换助手；`lib/apply.ps1` 调用 `apply.mjs` 时也未传 `--resources` 等参数，后者回落到默认用户级安装路径；隔离运行时把 `LOCALAPPDATA` 指向隔离用户目录，那里没有安装程序，故失败。这不是 npm 只读模式（`runtimeLayout=asar`、`desktop=true`、`readOnlyOfficial=false`），也不是「子智能体工具与连接器」因 0/6 选装、全部缺失而禁用的状态；这是测试版在非默认安装位置的交接缺陷（正式版日常默认安装路径恰好匹配，所以此前没有暴露）。
- **修复**：`schedule()` 的 handoff 增加 `resourcesDir: RUNTIME_RESOURCES`、`dataDir: DATA`、`profileDir: PROFILE`、`stateDir: STATE_DIR`、`backupRoot: join(STATE_DIR, 'backups')`；`lib/apply.ps1` 读取这些字段，为原命令追加 `--resources/--data/--profile/--state-dir/--backup-root` 后调用 `apply.mjs`（旧 handoff 缺字段时保持旧默认；`apply.ps1` 仍为纯 ASCII）。`apply.mjs` 的参数解析已支持这些开关，未改替换/还原算法。新增测试断言 handoff 字段、透传参数与 ASCII 约束。
- **真实桌面复测**：将修复包重装进隔离 desktop profile 后，在真实 alpha GUI 点击「官方提示词中文化」→暂存 90 项→「应用并重启」一次。`last-result.json`：`operation=batch`、`exitCode=0`、`changed=90`、`changedAsar=90`、`changedProfile=0`，备份位于 `...\backups\2026-12-30T05-22-00-270Z`，`relaunched=true`、`relaunchError=""`；重启后 `/status` 返回官方 `zh=90, source=0, changed=0, missing=6`，界面显示「已开启」「已中文化 90/90 · 原版 0」，内容清单第一项标为「已中文化」。随后同样通过 GUI 暂存并开启「自动检测并翻译」，界面显示「已开启」，`/status` 的 `auto.enabled=true`，`auto-state.json` 为 `phase=idle, reason=enabled, found=0`（隔离 profile 没有第三方插件说明，未联网翻译），无需重启即生效。验证后保持这两个开关在隔离实例中启用，供用户直接查看。

### 官方桌面安装程序与实机验证

- 官方已发布 DSH `0.4.1-alpha.1` 桌面安装程序（`deepseek-harness-0.4.1-alpha.1-win-x64.exe`，313,638,304 字节）。测试版已改为可在隔离的官方桌面版中加载：`ensure-isolated-env.ps1 -Version '0.4.1-alpha.1' -ResetSlot` 部署至独立的 `0.4.1` 隔离版本槽，`DeepSeek Harness.exe` 的 `FileVersion` 为 `0.4.1-alpha.1`；自带 Node v24.22.3、pnpm 11.28.5。npm 运行时 + 只读 Web 模式仍保留为备用路径。
- 隔离 `dsh-home\profiles\desktop` 无版本豁免安装新测试 tgz（`dsh-cot-cn-constraint@0.4.1-alpha.1`、`@deepseek-ai/dsh-session@0.4.1-alpha.1`）；使用独立环境变量与 `--user-data-dir` 启动真实 Electron 桌面窗口，在欢迎页通过「添加 API Key → 稍后配置」进入工作区（未输入或配置任何 API Key）。
- 真实桌面窗口打开「思维链管理」：四张卡片并排可见；DOM 实测直接子卡片数 4、同一顶线、等高且无横向溢出。窗口 1282×821 时四列各宽 228px、高 508px（`gridTemplateColumns: 227.75px ×4`）；最大化 3840×2160 时各宽 869px、高 246px（`869px ×4`）。
- **下半区高度实测（最大化 3840×2160）**：`.dsfct-page` 的 `scrollHeight = clientHeight = 2118px`（无整页纵向滚动）；未显示顶部状态通知时 `.dsfct-browser`、左右 `.dsfct-pane` 与 `.dsfct-detail` 为 top=421px → bottom=2064px、高 **1643px**，「原版/中文译文」两列 `.dsfct-pre` 为 top=606px → bottom=2048px、高 **1442px**；启用后显示顶部状态通知时，四栏 top=213px、bottom=458px，`.dsfct-browser` 与 `.dsfct-detail` 仍为 bottom=2064px、高 **1592px**，两列 `.dsfct-pre` 仍为 bottom=2048px、高 **1391px**，在各自面板内部滚动。修复前右侧详情仅 753px 高、文字区被限制在 520px 并留下约 1100px 空白，此问题已修正。
- 实际桌面运行态：`GET /api/dsh-cot-cn-constraint/status`（`ok: true`）返回 `runtimeVersion: "0.4.1-alpha.1"`、`runtimeLayout: "asar"`、`desktop: true`、`readOnlyOfficial: false`；`resources`、`profile`、`stateDir` 均位于隔离版本槽内，`dataset` 指向隔离安装副本的 `data/releases/0.4.1-alpha.1`。修复交接路径并实际启用后，最终为官方 `zh=90, source=0, changed=0, missing=6`（6 项官方选装未安装，对应选装开关禁用）、第三方动态 0、`auto.enabled=true`；官方主开关与自动翻译开关均为「已开启」且可点击，界面无错误提示。
- 实机动作：通过 CUA 在真实 alpha 窗口点击官方总开关 →「应用并重启」一次，再点击自动翻译开关 →「应用并重启」使其生效。修复后成功重写隔离槽位的 `app.asar`（90 个官方核心文件，有备份），重启后状态正确。未点击「取消」/还原；未配置模型或发送真实模型请求；隔离 profile 没有第三方插件说明，因此自动检测并翻译未进行联网翻译；逐项开关与提示词注入/语言统计的完整回归仍由自动化测试与历史 Web 冒烟覆盖。
- 自动化测试：新增四栏布局、隔离交接路径等断言后，全量 **86 / 86 通过**（隔离 Node v24.22.3 与系统 Node v26.12.1）、`npm run check`、`git diff --check` 通过。

## v0.4.1-alpha.1 — 2026-12-29

首个测试版：为 **DSH 0.4.1-alpha.1** 专门适配，插件版本号与 DSH 同步为 **`0.4.1-alpha.1`**。仅用于 GitHub Pre-release 手动安装测试；不发布 npm、不提交插件市场、不影响正式版 1.4.x。

### 上游与冻结数据

- **目标宿主**：官方 `@deepseek-ai/dsh@0.4.1-alpha.1`（npm `alpha` 标签，Node `^24.22.3 || >=26.13.1`，无桌面安装程序）。同时审计 `0.4.0-rc.2` 正式版：其只修 `write`/`apply_patch` 新文件权限与分叉按钮显示，rc.1 冻结的 92 项核心与 6 项选装原件在 rc.2 中逐项未变；本测试版不针对 rc.2 发布。
- **新增独立冻结数据代 `data/releases/0.4.1-alpha.1/`**：`formatVersion: 2`、`builtFor: 0.4.1-alpha.1`、`runtimeLayout: npm`；**96 项 = 90 项核心官方 + 6 项官方选装**（初始系统提示词 15、动态上下文 27、工具信息 36、技能说明 12；选装 `subagent-connectors` 6 项 `optional: true`、`excludeFromAll: true`、`location: profile`）。
- 与 `0.4.0-rc.1` 冻结数据比较：92 项核心中 **63 项同字节复用**、**27 项按 alpha 原件做三方合并重建**、**2 项退役移除**（`dsh-web-app/presets/cordis.patch.yml`、`dsh-sdk-preset/presets/cordis.patch.yml`，官方移除内置 Creator/`cordis` 预设）；6 项选装中 5 项同字节复用、`dsh-tool-subagent` 随 alpha 原件重建（译文与核心同包内置一致）。
- `dsh-cua/lib/index.js`：技能常量块随官方 `lib/types/skill.js` 迁移；在新位置补译三个 `COMPUTER_USE_*_DESCRIPTION`（技能/API/组合描述），保留 `rawInstructions`、`programInstructions` 与 `# CUA API 参考与平台规则` 等既有中文。其余变更条目保留原有译文及 alpha 新代码骨架（如 `dsh-schedule` 生命周期、`dsh-str-replace-editor` 写入选项等）。
- 旧 rc 根数据（99 项）与 `data/releases/0.4.0-rc.1`（98 项）保持原样；`0.4.0-alpha.1` 等旧 alpha 冻结数据仍已删除；`data/legacy-thirdparty` 5 条仅作自动翻译迁移素材，不进入活动冻结清单。未新增纳管 auto-review / session-title 等实验性提示。

### 适配实现

- **运行时识别**：`lib/dataset.mjs` 新增 `PRERELEASE_RUNTIME/PRERELEASE_RELEASE`（`0.4.1-alpha.1`）、`resolveNpmPackagesRoot`、`findNpmRuntimePackagesRoot`、`detectRuntimeLayout`（`asar` / `npm` / `null`）；`detectRuntimeVersion` 同时读取桌面 `app.asar` 与 npm 包树中的 `@deepseek-ai/dsh/package.json`；`resolveResources` 在无桌面资源时定位官方 npm 包树。`0.4.0-rc.1` 与旧 rc 根数据路由不变。
- **只读状态与写入边界**：`lib/apply.mjs` 的 `status/list/check` 可按 npm 布局把冻结条目映射到官方 npm 包并逐文件比对哈希，返回 `runtimeLayout: "npm"`、`readOnlyOfficial: true`；`set`/`set-one`/`batch`（含官方项）/`restore` 在 npm 运行时下直接拒绝并给出中文说明，不写 `node_modules`/`app.asar`。底层 `auto-apply`/`auto-restore` 引擎只操作 profile 文件，但测试版 Host 在 npm 运行时下不开放需要桌面退出／重启握手的自动翻译启用（`/auto` 启用返回 409、界面开关禁用）。`lib/host.js` 将解析后的运行时资源、数据代与隔离目录显式传给状态子进程，并只在 `asar` 布局的真实桌面 Electron 上允许 `/apply` 交接（npm 运行时返回 409、`desktop=false`）。
- **包元数据**：`version: 0.4.1-alpha.1`；`engines.dsh: "0.4.1-alpha.1"`；`engines.node: "^24.22.3 || >=26.13.1"`；`@deepseek-ai/dsh-session: "0.4.1-alpha.1"`；`dsh.compatibility.dshReleases` 仅 `{ "0.4.1-alpha.1": "compatible" }`（不再声明稳定版范围）；`files` 增加 `PRERELEASE.md` 与 `CHANGELOG-PRERELEASE.md`。
- **继承稳定版 v1.4.6**：内置 `dsh-context 0.101.2`；提示词注入全部设置默认关闭（请按需开启）、上下文洞察、语言统计与设置弹层可用；提示词管理界面的只读内容清单、统一自动翻译卡片、旧的分插件硬编码开关已移除、暂存式开关/草稿栏等规则沿用（npm 运行时下开关禁用并显示只读说明，见下）。测试版不做任何默认设置回退。
- **新增文档**：`PRERELEASE.md`（测试版定位、版本规则、数据来源、适配实现、手动安装、验证限制、维护流程）、`CHANGELOG-PRERELEASE.md`（本文件）；README 顶部增加测试版说明；稳定版 CHANGELOG 不改写。

### 测试与验证

- **自动化测试**：系统 Node v26.12.1 与隔离 Node v24.22.3 下全量 **84 / 84 通过**（原有 78 项 + 新增 `test/prerelease-alpha-0.4.1.test.mjs` 6 项；既有版本/宿主声明断言改为测试分支口径）；`npm run check`（含 `lib/dataset.mjs`、`lib/apply.mjs`、`lib/host.js`）通过，`git diff --check` 通过。新测试覆盖测试版版本/引擎/依赖、官方 npm 运行时识别、96 项数据代哈希/分类/Creator 预设退役/旧 alpha 不恢复、npm 布局逐文件只读状态（source→zh→changed→missing）与写入路径拒绝（不产生备份或临时文件）。
- **冻结数据校验**：96 项原件/译文 SHA-256 与官方 npm 原件一致；74 个 JS 译文 `node --check` 通过；12 个 YAML 解析通过；无冲突标记；rc.1 既有译文的模型可见中文新增行全部保留；未出现任何旧静态第三方条目。
- **隔离运行**：官方 `@deepseek-ai/dsh@0.4.1-alpha.1` 经 npm 装入隔离版本槽的 `runtime` 目录（Node v24.22.3）；隔离 `DSH_HOME=<隔离槽位>\dsh-home` 的 `web` profile 无豁免安装最终测试包 `dsh-cot-cn-constraint@0.4.1-alpha.1`（依赖 `@deepseek-ai/dsh-session@0.4.1-alpha.1`）。最终重装的 Web 实例经 `/api/dsh-cot-cn-constraint/status` 返回 HTTP 200：`runtimeVersion=0.4.1-alpha.1`、`runtimeLayout=npm`、`readOnlyOfficial=true`、`desktop=false`；`dataset` 指向隔离安装副本的 `data/releases/0.4.1-alpha.1`、`resources` 位于隔离版本槽的 `runtime` 目录；官方 `source=90, changed=0, missing=6`（全新 profile 未安装 6 项官方选装，均正确标为缺失），5 类共 96 项；`/catalog` 第三方 0 项；`/settings` 六项提示词注入默认全关。
- **真实浏览器冒烟**：无头 Edge（CDP 真实鼠标点击，独立临时用户目录）进入「思维链管理 → 提示词管理」，显示「当前以 DSH 0.4.1-alpha.1 的 npm 运行时启动（测试版只读模式）」等只读说明与统一自动翻译卡片，无旧第三方总开关/静态第三方开关；99 个可见开关全部禁用；依次切换「提示词注入」（注入已关闭、尾部便签关闭、默认全部关闭提醒）、「上下文洞察」（Token 消耗/统计/插件设置）并返回；控制台错误 **0**。测试后已停止隔离服务和浏览器。
- **验证包**：工作区内交付唯一的新验证压缩包 `dist\dsh-cot-cn-constraint-0.4.1-alpha.1-verify.zip`（含 tgz、`验证说明.md`、`SHA256SUMS.txt`）；最终校验值见验证说明与交付汇报。

### 已知限制

- 官方 0.4.1-alpha.1 无桌面安装程序，仅在 npm 运行时 + Node v24.22.3 的隔离 Web profile 验证；未在桌面 Electron GUI 中运行。
- npm 布局下官方提示词仅只读识别，不能切换中文化或改写 asar；完整官方提示词中文化仍需桌面正式版。
- npm 运行时下官方提示词与自动翻译开关禁用（自动翻译应用依赖桌面退出/重启握手），仅提示词注入/上下文洞察/语言统计等热设置可用。
- 未运行真实模型会话、联网自动翻译与实际计费/语言统计；内置 dsh-context 0.101.2 仅做加载与界面冒烟。
