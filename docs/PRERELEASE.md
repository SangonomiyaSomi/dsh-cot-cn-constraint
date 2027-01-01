# 测试预览开发与更新说明

本文件说明 `alpha` 分支测试预览的定位、版本命名、数据覆盖、分发与验证约定。正式版的历史和第三方声明见 [CHANGELOG.md](CHANGELOG.md)、[THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md)，测试预览历次修订见 [CHANGELOG-PRERELEASE.md](CHANGELOG-PRERELEASE.md)。

## 1. 定位与版本命名

- **两个长期分支**：`main` 只承载正式版（当前正式线为已发布的 `v1.4.7`）；`alpha` 只承载下一版本的测试预览。
- **测试版不再使用 `alpha` 后缀**：不再使用 `-alpha.1`、`-alpha.2` 等包版本号。测试预览直接使用下一次正式版的纯 SemVer，例如当前为 **`v1.4.9`**（`package.json` 版本 `1.4.9`），发布时只是在 GitHub 上创建 **Pre-release** 标记；后续新的预览构建使用下一个纯 `X.Y.Z` 版本号。分支名仍为约定的 `alpha`，它不进入包版本号。
- **只发 GitHub Pre-release**：测试预览不发布到 npm，不进入 `awesome-dsh-plugin` 插件市场。用户从 GitHub Pre-release 手动下载附件；正式版仍按 npm + 正式 GitHub Release 发布，条目由市场自动采集。
- **撤回与恢复记录**：2027-01-01 曾误将仅适配 DSH `0.4.1-alpha.1` 的测试线作为 `v1.4.8` 转正，破坏了旧正式版的兼容面；该版本的 npm 包、GitHub Release 与标签均已撤回，`main` 已恢复为 `v1.4.7` 正式内容，对应市场 PR 已关闭。`v1.4.9` 是重新设计的测试预览，不继承错误的正式发布状态，也不在验证通过前对外发布。
- **转正流程**：经验证、用户明确确认并授权后，才决定是否发布正式版。正式版必须保留现有正式版的 DSH 兼容面，不能再次直接把单一 DSH 版本的试验性构建当成正式版。

## 2. 当前测试预览 `v1.4.9`

- **宿主声明**：`engines.dsh = ">=0.3.0-alpha.1 <0.4.0-0 || 0.4.0-alpha.1 || 0.4.0-rc.1 || 0.4.0-rc.2 || 0.4.1-alpha.1"`，覆盖 `0.3.0-alpha.1`、`0.3.0-rc.1`–`0.3.0-rc.5`、`0.4.0-alpha.1`、`0.4.0-rc.1`、`0.4.0-rc.2`、`0.4.1-alpha.1`；Node.js 保持官方运行时要求的 `^24.22.3 || >=26.13.1`。范围外的 `0.4.0-alpha.2`、`0.4.0-alpha.3`、`0.4.1-alpha.2` 及未正式列出的版本不在本次声明内。
- **依赖声明**：移除固定为 `0.4.1-alpha.1` 的 `@deepseek-ai/dsh-session` 依赖（插件源码未直接导入它），避免旧宿主被单一版本依赖卡住；`dsh.compatibility.dshReleases` 同时登记旧版稳定基线与各精确 alpha/rc 支持项。
- **功能组成**：
  - 已移除内嵌 dsh-context，源码、宿主、构建产物与依赖中均不含 dsh-context；不再有 `experimental/` 或 `lib/context/`。正式版 `main`（v1.4.7）未被本次测试改动。
  - 独立「语言统计」会话页签，视觉为 dsh-context 仪表板风格，使用容器查询响应不同宽度；检测到独立 `dsh-context` 时位于其「上下文」页左边，否则位于内置「轨迹」页右边（`/api/dsh-cot-cn-constraint/placement` 返回 `order=19` / `11`，失败回退 `15`）。
  - 提示词注入直接采用上游 `dsh-zh-yayan@1.2.4` 源码（`src/prompt-injection/dsh-zh-yayan/`，MIT）；本地仅增加函数式热设置与总开关（默认开启）。左侧由「注入控制」独占、右侧为「三层机制」与预览；界面不显示上游来源名称，来源只在 README 与第三方声明说明。
  - 提示词管理四栏并排（官方提示词中文化、子智能体工具与连接器、自动检测并翻译、操作说明）；多项开关先暂存为草稿，再「应用并重启」或「取消」；第三方说明统一由自动翻译接管。
- **默认设置**：提示词注入沿用上游推荐设置 `promptInjection=on`、`trailingReminder=stream`、`trailingNeutral=auto`、`maxPerTurn=3`、`stableAnchorEvery=3`，默认开启并可逐项调低或关闭后保存；旧 `correctionBudget` 自动迁移为 `maxPerTurn`，旧 `tailGuard`、`adaptiveBudget` 不再使用。已保存的设置（包括关闭状态）不会被默认值覆盖，只有首次启动或设置文件损坏时回退推荐默认。

## 3. 官方逐版本译文与内容寻址存储

提示词数据采用 `formatVersion: 3` 内容寻址存储：`data/blobs/<sha256>` 保存按内容去重的唯一字节块，每个 DSH 版本保存自己的**完整逻辑清单** `manifest.json` 与 `catalog.json`。每条逻辑记录直接引用该版本的官方原文 SHA-256 与对应中文译文 SHA-256；不再使用 `sourceVariants`、`localizedVariants` 或 `editions.json`，也不再保留旧的 PTC 中文变体 blob。清单与 blob 读取均校验 SHA-256。

| DSH 官方版本 | 清单位置 | 条目数 | 构成与说明 |
|---|---|---:|---|
| `0.3.0-alpha.1` | `data/releases/0.3.0-alpha.1/` | 93 | 官方核心 93（初始 16、动态 27、工具 38、技能 12）；原件取自官方 npm 运行时，3 个 CUA 差异文件单独适配中文，其余复用已对应的官方原件译文 |
| `0.3.0-rc.1` | `data/releases/0.3.0-rc.1/` | 99 | 完整官方 rc.1 原件（与其余 rc 有差异的条目单独绑定其官方原件及对应译文）+ 6 官方选装 |
| `0.3.0-rc.2` | `data/releases/0.3.0-rc.2/` | 99 | 独立完整清单，绑定 rc.2 官方原件及对应译文 + 6 官方选装 |
| `0.3.0-rc.3` | `data/releases/0.3.0-rc.3/` | 99 | 独立完整清单，绑定 rc.3 官方原件及对应译文 + 6 官方选装 |
| `0.3.0-rc.4` | `data/releases/0.3.0-rc.4/` | 99 | 独立完整清单，绑定 rc.4 官方原件及对应译文 + 6 官方选装 |
| `0.3.0-rc.5` | `data/manifest.json`、`data/catalog.json` | 99 | 根清单仅保留官方 rc.5 原件与对应译文；93 核心 + 6 官方选装，已无旧版变体 |
| `0.4.0-alpha.1` | `data/releases/0.4.0-alpha.1/` | 92 | 从历史官方安装包提取的原件/译文迁移；只保留 92 项官方核心，剔除当时夹带的 5 项第三方静态精翻 |
| `0.4.0-rc.1` | `data/releases/0.4.0-rc.1/` | 98 | 92 核心 + 6 官方选装；既有官方清单保持 |
| `0.4.0-rc.2` | 路由到 `data/releases/0.4.0-rc.1/` | 98 | 官方 rc.2 的 92 核心与 6 选装逐项哈希与 rc.1 相同，共用已验证的 rc.1 完整清单 |
| `0.4.1-alpha.1` | `data/releases/0.4.1-alpha.1/` | 96 | 90 核心 + 6 官方选装；既有官方清单保持，与测试版插件自身版本号无关 |

- **统计**：9 份清单承载 10 个官方 DSH 版本的 874 条逻辑条目、1748 次原文/译文引用，共享仓库实际只存 **421 个唯一 blob（13,560,316 字节）**；跨版本的相同官方原件与相同译文只存一份。相较旧布局，新增 `0.3.0-alpha.1`、逐版本拆分 rc.1–rc.4、恢复 `0.4.0-alpha.1` 官方清单后只新增 33 个唯一 blob，并清理 1 个被误标为原件的旧中文 PTC 变体 blob。
- `data/runtime/injected.json` 为运行时字典、`data/legacy-thirdparty` 为旧第三方说明迁移素材，均不属于变体；旧的 `base.json` 仅作为根清单维护的初始条目索引保留，不参与运行时选择。
- 以后新增 DSH 版本时，为新版本建立完整逻辑清单，对每项原文/译文调用 `writeBlob`：未变化的字节按哈希自动复用，只为新内容新增 blob，再在 `lib/dataset.mjs` 登记路由；不再扩写跨版本变体表。

## 4. 源码、构建与维护文档

- 独立客户端源码位于 `src/client/`（入口 `index.tsx`；`cotPromptManager.ts`、`promptInjectionView.tsx`、`charStatsView.tsx`）；由 `tools/build-client.mjs` 用 Bun 打包为 `lib/client.js`，只外置 DSH 客户端模块表提供的 `react`、`react-dom`、`react/jsx-runtime`。构建示例：

```powershell
$env:BUN_EXECUTABLE = '<本机 Bun 可执行文件>'
node tools/build-client.mjs
```

- 构建产物文件头使用 `package.json` 的包名和纯版本（当前 `dsh-cot-cn-constraint v1.4.9`），仅表示构建来源；组件源码与功能不依赖版本字符串。
- 当前使用的上游源码、MIT 许可证与自测位于 `src/prompt-injection/dsh-zh-yayan/`；`upstream-package.json`、`client.js`、`tools/` 仅作来源核对与维护对照，不参与 DSH 运行时。
- 维护文档统一位于 `docs/`：正式历史 `CHANGELOG.md`、正式第三方声明 `THIRD-PARTY-NOTICES.md`、本测试预览说明 `PRERELEASE.md`、测试预览更新记录 `CHANGELOG-PRERELEASE.md`；根目录只保留 `README.md` 作为入口。测试预览包的 `files` 清单包含上述 docs 文件。

## 5. 测试与隔离验证约定

- 修改后先在隔离环境验证，再交付验证包；未获得用户明确确认前不得发布测试预览或正式版。测试预览的 GitHub Pre-release 与正式版 npm/Release 互相独立。
- 隔离运行时优先使用技能约定的 DSH 版本槽（本地官方安装程序部署）；隔离 `DSH_HOME`、用户目录、pnpm 缓存与桌面用户数据均位于对应版本槽内，不写日常 profile。提示词数据路由、原件与译文哈希、宿主声明由自动化测试覆盖；实际运行验证只记录在交付汇报与更新记录中，不夸大为所有历史宿主的完整实机 GUI 验证。
- 自动化测试包含上游 yayan 原始自测 51 项与插件自有回归；覆盖逐版本官方清单的哈希/完整逻辑引用/零孤立 blobs、rc.1–rc.5 原件矩阵、无变体字段、placement 顺序、语言统计响应式样式、提示词注入默认沿用推荐设置与热关闭/恢复配置、内容寻址读写及文档规范。
- 手动测试提示词注入：侧栏「思维链管理 → 提示词注入」，全新 profile 默认总开关开启、auto 自适应、stream 尾部临时提醒、每轮最多纠正 3 次、稳定期短锚间隔 3 步；可逐项调低或关闭后点「保存」热生效，「放弃」恢复已保存值，「恢复默认」把草稿恢复为推荐设置，需再保存。默认启用后未保存过自定义偏好的测试 profile 会按上游推荐参数向模型请求注入提醒。不要向日常正式版 profile 安装测试预览 tgz。
- 测试时不发送真实模型请求以外的凭据或密钥；测试提示词注入前请阅读右侧「三层机制」与检测预览说明，了解默认开启的固定强段、尾部临时提醒及 token 开销。

## 6. 历史版本命名

- 早期测试版曾与 DSH 版本号同步（如 `v0.4.1-alpha.1`），其最终第 2 版构建曾以 `v1.4.8` 名义误发并被撤回；旧记录只作历史档案。当前测试预览改用不带 `-alpha` 后缀的纯 `v1.4.9`，通过 GitHub Pre-release 标识测试属性。
