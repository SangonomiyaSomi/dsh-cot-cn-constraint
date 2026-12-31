# 测试版开发与更新说明（DSH 版本同步）

本文件专门记录**测试版**的定位、版本号规则、分支约定、源码组织、第 2 版架构调整与验证方法。测试版变更日志见 [CHANGELOG-PRERELEASE.md](CHANGELOG-PRERELEASE.md)。

## 1. 定位、版本号与分发

- 测试版只用于适配 DSH 的测试/预发布构建；插件版本号与所适配的 DSH 版本**同步**。当前版本号 **`0.4.1-alpha.1`**，只支持 DSH `0.4.1-alpha.1`（Node `^24.22.3 || >=26.13.1`）。
- 测试版**只发布到 GitHub Pre-release**，由用户手动下载附件安装测试；**不发布到 npm**，不进入插件市场，不影响正式版插件（`main` 分支的 `1.4.x`）。
- 同一 DSH 版本的后续测试修订保持同一版本号，更新同一 Pre-release 的标签、附件和说明，并在 `CHANGELOG-PRERELEASE.md` 追加修订记录。当前已是该版本的**第 2 版测试构建**（2026-12-31）。
- 分支只有两条：`main` 只承载正式版，`alpha` 只承载测试版。以后新的测试版本直接在 `alpha` 上提交并打独立的 `v<DSH版本>` Pre-release 标签，不再另建 `prerelease/...` 分支。
- 正式版 `1.4.x` 的 README/文档描述与本测试版不同；本分支文档以测试版实际能力为准。
- **dsh-context 移除计划**：本测试分支已先行移除内嵌 dsh-context；按维护计划，正式版中的 dsh-context 将在下个正式版发布后正式移除，届时正式版也不再内嵌上下文洞察等上游功能，需要时请自行安装独立的官方 `dsh-context`。
- 本文件与 `CHANGELOG.md`、`CHANGELOG-PRERELEASE.md`、`THIRD-PARTY-NOTICES.md` 统一位于 `docs/`；根目录 `README.md` 保留为仓库入口。

## 2. 第 2 版测试构建：移除 dsh-context、独立客户端

### 2.1 为什么移除 dsh-context

第 1 版测试版把上游 `dsh-context` 源码、宿主与界面整体合并在本插件里，导致测试包需要维护庞大的 `experimental/dsh-context`、重复的上游界面与依赖。第 2 版的取舍：

- **从插件内彻底移除 dsh-context**：删除 `experimental/`（含 `dsh-context` 与旧的 `dsh-zh-yayan` 占位目录）、编译后的 `lib/context/` 和 `tools/build-context-experiment.mjs`；宿主不再 `import` 或调用 dsh-context；客户端不再包含上下文仪表板、编队、浏览器、上下文时间线、上下文洞察设置弹层及其它上游视图。
- 如果用户需要上下文洞察功能，请在该 profile 里**单独安装并启用官方 `dsh-context`**（如 `0.101.3`）。本插件与它可共存，互不内嵌。
- 正式版 `main` 的 dsh-context 集成不受本测试分支改动影响。

### 2.2 保留并重做的「语言统计」页

- 页面与数据仍由本插件自己的 `/api/dsh-cot-cn-constraint/lang-stats` 与 `lib/lang-stats.mjs` 提供：按步骤、按轮次显示拉丁字母、汉字、其它字符（含 Cc/Cf 控制符）的数量、占比与相邻非空记录变化；只读、不保存不返回任何正文。
- **视觉改为 dsh-context 仪表板风格**：紧凑卡片（卡片标题+小图标+细分隔线）、概览小指标、分段构成条、带颜色圆点的图例、口径说明卡片，以及带范围/视图切换 chip 与细粒度数值列的明细表。仅沿用视觉语言，不引用 dsh-context 运行时或源码。
- **自适应布局（容器查询）**：以语言统计页自身宽度为基准。可用宽度 ≤1299px 时四个概览块由一行四个切为 2×2（≤520px 单列）；≤820px 时两块顶部卡片上下排列、明细表由表格切换为每行一张带列标签的紧凑卡片，避免窄窗文字重叠、缺字和横向滚动；宽窗口使用固定表格布局，轮次列按容器宽度约 220–300px、总字符列约 84–104px，剩余空间只分给三个占比列，不再把轮次与总字符撑开。
- **放置位置由实际安装情况动态决定**：

| 检测结果 | 语言统计页签 `order` | 结果 |
|---|---:|---|
| 当前 profile 安装了独立 `dsh-context` | `19` | 位于 dsh-context「上下文」页（上游注册 order `20`）的**左边** |
| 未安装 `dsh-context` | `11` | 位于系统内置「轨迹」页（官方注册 order `10`）的**右边** |
| `/placement` 请求失败或返回异常 | 回退 `15` | 位于轨迹与 dsh-context 上下文之间 |

- 检测在宿主侧 `isExternalDshContextInstalled(profileDir)` 完成：读取当前 profile 的 `node_modules/dsh-context/package.json`，确认包名 `dsh-context` 且声明了 `dsh.bundle` 或 `dsh.client`。`GET /api/dsh-cot-cn-constraint/placement` 返回 `dshContextInstalled`、`languageStatsOrder` 与参考顺序（chat 0 / trajectory 10 / dshContext 20）。
- 客户端 `src/client/index.tsx` 先请求 `/placement`，再通过 `ctx.slots.inject('conversation.view')` 注册 id 为 `cot-lang-stats`、label 为「语言统计」的页签；不再向 dsh-context 的槽位或视图注入任何内容，也不再使用旧 `contextTab`/`languageStatsTab` 设置。
- 这不是把 dsh-context 的源码换名保留：本版所有客户端源码只有 `src/client/` 下的四个自有模块与 `src/prompt-injection/dsh-zh-yayan/` 的第三方注入引擎；构建产物 `lib/client.js` 约 98 KB，不含 dsh-context。

### 2.3 提示词注入直接采用 dsh-zh-yayan@1.2.4 源码

- 上游采用：[ArthurZhu1992/dsh-zh-yayan](https://github.com/ArthurZhu1992/dsh-zh-yayan) `1.2.4`（MIT，上游主分支提交 `2d23cc1f60eeab3706b7017731d686fc15dced39`）。这是本插件此前集成 `1.2.0` 之后的直接代码基线，不再自行维护一套 1.2.0 的改写版检测/状态机。
- **源码落点**：`src/prompt-injection/dsh-zh-yayan/`
  - `index.js`：上游 Host 引擎（固定强段、`llm/stream`、per-session tracker、detectV2/V3/V4、auto 状态机、Config schema 等）。直接随包发布并导入。
  - `client.js`：上游客户端设置面板原文，保留作对照与来源记录；本插件的实际界面在 `src/client/promptInjectionView.tsx`，复用其模式文案、CSS 结构与交互设计。
  - `LICENSE`：上游 MIT 原文；`upstream-package.json`：上游 `package.json` 快照。
  - `tools/selftest.mjs`、`tools/fixtures/`：上游 51 项自测与回归语料，可直接重新运行核对采用行为。
- **本地对 `index.js` 的最小适配（仅两处）**：
  1. 配置支持函数式读取器：`apply(ctx, config)` 可接收返回当前设置的函数，每次事件按最新热设置判断；普通配置对象调用仍保持上游语义。
  2. 新增本插件总开关：函数式读取器始终带 `promptInjection`（本插件缺省 `off`）。只有 `promptInjection === 'on'` 且上游 `enabled !== false` 时，固定强段才返回文本、`llm/stream` 才进入上游注入流程；关闭后立刻透传。上游普通对象直接调用（未提供 `promptInjection`）维持上游启用语义，故 51 项原版自测仍全部通过。
- **上游 1.2.4 行为原样保留**：
  - 固定强段 `STRONG_TEXT`（84 字，`zh-yayan:strong` order 10250，约 67 tokens/请求）明确要求含起句与收尾、禁止英文短句过渡、发现英文立即改回中文。
  - 尾部提醒改为在 `llm/stream` 克隆的 `messages` 末尾追加一条临时 `system` 消息（`id: zh-yayan-reminder-<uuid>`），不再写 `options.system`；原请求、会话日志、UI 与历史不变。短锚 `TRAILING_TEXT_SHORT` 28 字（约 18 tokens）、完整中性 `TRAILING_TEXT` 59 字（约 46 tokens）、`CORRECTION_TEXT` 56 字（约 44 tokens）。
  - `trailingNeutral` 支持 `auto`（上游默认）/`short`/`full`/`off`；`auto` 走自然语言句级 `detectV4` 与 `STABLE → WATCH → DRIFT → RECOVER` 状态机、稳定期短锚间隔 `stableAnchorEvery`、用户明确要求英文时暂停 auto；`short/full/off` 走 `detectV2`、每轮最多纠正 `maxPerTurn`、英文隔步。
  - 防重入 `Symbol.for('dsh.zh-yayan.injectSkip')` + `AsyncLocalStorage`；异常 fail-open；不启用 `traceFile`。
- **自有热设置**（`lib/experimental-settings.mjs`，状态目录 `ui-settings.json`，通过自有 `/settings` GET/POST 读写）：

| 字段 | 取值 | 默认 |
|---|---|---|
| `promptInjection` | `on` / `off` | `off` |
| `trailingReminder` | `stream` / `off` | `off` |
| `trailingNeutral` | `auto` / `short` / `full` / `off` | `off` |
| `maxPerTurn` | 0–50 整数 | `0` |
| `stableAnchorEvery` | 0–20 整数 | `0` |

  - 延续正式版 v1.4.5 起的「全部设置默认关闭，按需开启」：虽然上游默认值为 `auto`、`stream`、`maxPerTurn=3`、`stableAnchorEvery=3`，本插件默认全部关闭；用户在面板里主动打开总开关并选择模式/通道后才产生注入。
  - 旧版 state 的 `correctionBudget` 会迁移为 `maxPerTurn`；旧 `tailGuard`、`adaptiveBudget`、`contextTab`、`languageStatsTab` 不再属于本插件字段，非法/未知字段一律忽略。

### 2.4 提示词注入面板布局

- **左列只放一张「注入控制」卡片**（`data-testid="injection-control"`）：总开关 on/off、四种中性模式卡片（auto / short / full / off，含上游说明、token 估算与标签）、auto 时的稳定期短锚间隔与快捷值、尾部临时提醒通道 stream/off、每轮最多纠正次数、底部状态与「恢复默认（全部关闭）」「放弃」「保存」。全部设置由本插件 `/settings` 读取/保存，沿用上游「草稿—保存/放弃」交互，保存即热生效，无需重启。
- **右列**：第一张为「三层机制」（`data-testid="three-layer-mechanism"`），逐层说明固定强段、临时 system 提醒（附上游 1.2.4 原文案与 token 估算）、按需纠正；第二张为「检测与生效预览」，显示 auto 状态机路径、模式对应的 tokens/频率/规则、固定强段提示；没有可执行的输入控件。这样左半边由注入控制独占，「三层机制」不再压在左侧设置下方。
- 页面顶部保留「默认全部关闭，请按需开启」的醒目提示与当前状态 pills；不再出现「上下文洞察」「上游 1.2.0 改进」「尾部守卫」「24 步滚动预算」等旧实验文案。

### 2.5 源码目录与构建（根目录 experimental 已移除）

| 旧位置（已删除） | 新位置 |
|---|---|
| `experimental/dsh-context/src/client/cotPromptManager.ts` | `src/client/cotPromptManager.ts`（去掉 ContextInsights 与洞察标签，只保留提示词管理/提示词注入两标签） |
| `experimental/dsh-context/src/client/components/charStatsView.tsx` | `src/client/charStatsView.tsx`（重做为 dsh-context 风格，数据逻辑保留） |
| `experimental/dsh-context/src/client/components/promptInjectionView.tsx` | `src/client/promptInjectionView.tsx`（基于 yayan 1.2.4 client.js 重写，左右两列） |
| 新增 | `src/client/index.tsx`：独立客户端入口，侧栏面板 + `/placement` 后注册语言统计页签 |
| `experimental/dsh-context/src/client/index.ts` 等 dsh-context 全部源码 | **不保留**（功能移除） |
| `experimental/dsh-zh-yayan/LICENSE` 占位 | `src/prompt-injection/dsh-zh-yayan/{index.js,client.js,LICENSE,upstream-package.json,tools/...}` |
| `experimental/dsh-context` 下的 Bun/node_modules | 不再随仓库保留；`tools/build-client.mjs` 在环境变量 `BUN_EXECUTABLE` 或 PATH 中寻找 Bun |

- 客户端构建：`node tools/build-client.mjs`（可设 `BUN_EXECUTABLE`）。入口 `src/client/index.tsx` → `lib/client.js`，只把 `react`、`react-dom`、`react/jsx-runtime` 作为 DSH 模块表外部依赖；样式以内联 `<style>` 随组件注入，不需要 dsh-context 的 CSS 或插件服务。
- 宿主 `export const inject = ['connection', 'systemPrompt', 'llm']`，不再需要 dsh-context 的 `sessionProjections`；`Config` 导出随 dsh-context 移除，热设置统一走自有 `/settings`。
- 数据层未回退：`data/blobs` 内容寻址（formatVersion 3）、`data/releases/0.4.1-alpha.1` 96 项与旧 rc 根数据 99 项保持不变；`tools/build*.mjs`、`lib/storage.mjs`、自动翻译与批量应用引擎继续有效。

## 3. 与第 1 版测试构建相比的变化

| 项目 | 第 1 版测试构建 | 第 2 版测试构建（本版） |
|---|---|---|
| dsh-context | 内嵌 0.101.2 源码/UI/宿主 | 完全移除；可另行安装独立 dsh-context |
| 客户端 | 继承 dsh-context 全量界面（仪表板/编队/浏览器等） | 独立客户端：提示词管理、提示词注入、语言统计页签 |
| 语言统计 | 作为「思维链管理」内的标签，和上下文同包 | 独立 `conversation.view` 页签；未装 dsh-context 时在轨迹右侧，已装时在其上下文左侧；视觉改为 dsh-context 风格 |
| 提示词注入 | 自维护的 1.2.0 改写引擎 + 尾部守卫/滚动预算 | 直接采用 `dsh-zh-yayan@1.2.4` 源码；总开关仍在本地默认全关，热设置支持 auto/short/full/off、maxPerTurn、stableAnchorEvery |
| 提示词注入面板 | 左列含注入设置与三层机制，右列检测/成本 | 左列只放「注入控制」，右列「三层机制」+检测与预览 |
| 源码位置 | `experimental/dsh-context`、`experimental/dsh-zh-yayan/LICENSE` | `src/client/`、`src/prompt-injection/dsh-zh-yayan/`；根 `experimental` 删除 |
| 版本/分发 | v0.4.1-alpha.1 第 1 版（修订） | 仍为 v0.4.1-alpha.1，本次作为同版本第 2 版测试构建；仅 GitHub Pre-release 手动分发 |

第 1 版已交付的改进继续保留：四栏并排的提示词管理、多选暂存后应用并重启/取消、桌面版开关启用修复（handoff 路径）、内容寻址存储和 0.4.1-alpha.1 冻结数据代。

## 4. 安装与验证（待用户实机确认）

- 仅支持 DSH `0.4.1-alpha.1`，Node `^24.22.3 || >=26.13.1`；无 npm 发布、无市场条目。
- 手动安装：从 GitHub Pre-release `v0.4.1-alpha.1` 下载 `dsh-cot-cn-constraint-0.4.1-alpha.1.tgz`，在隔离桌面实例或独立 profile 中用 DSH 插件页「本地/离线 tarball」安装；不要装进正式版 `1.4.x` 的 profile。
- 本版验证记录、最终测试数与校验值见 `CHANGELOG-PRERELEASE.md` 对应日期条目；待用户实机确认后才更新 GitHub Pre-release 附件与说明，不创建正式 Release、不发布 npm。

## 5. 后续测试版（例如 DSH 0.4.1-rc.1）更新流程

1. 在 `alpha` 分支上更新 `package.json` 版本为与 DSH 一致的版本，更新 `engines.dsh`、`@deepseek-ai/dsh-session` 等宿主声明。
2. 依据官方安装包/npm 运行时的新提示词生成新的冻结数据代：使用内容寻址 `writeBlob` 只追加新的原文/译文 blob，写该版本完整逻辑清单 + catalog 并在 `lib/dataset.mjs` 登记版本路由；未变内容共享已有 blob，不为相同文件重复打包。
3. 安装/更新提示词注入上游源码快照（若 yayan 有更新），重新运行其自测与此仓库测试；保持本插件默认全关。
4. 若用户本机/目标 profile 同时有 dsh-context，确认其上下文页仍为 order 20，本插件语言统计的 `/placement` 检测与 order 19/11 仍成立；如上游页签顺序变更，同步更新检测/顺序与测试。
5. 在隔离槽位验证 → 生成唯一验证压缩包 → 用户实机确认 → 仅更新 GitHub Pre-release（同版本修订覆盖标签/附件/说明，或新 DSH 版本独立标签）。不提交 npm 或市场。
