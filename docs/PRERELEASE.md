# 测试版开发与更新说明

本文件说明 `alpha` 分支测试版的定位、版本命名、分发与验证约定。正式版的历史和第三方声明见 [CHANGELOG.md](CHANGELOG.md)、[THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md)，测试版历次修订见 [CHANGELOG-PRERELEASE.md](CHANGELOG-PRERELEASE.md)。

## 1. 定位与版本命名

- **两个长期分支**：`main` 只承载正式版，版本使用正式 SemVer（例如 `1.4.8`、`1.4.9`）；`alpha` 只承载测试版。
- **测试版不再与 DSH 版本号同步**：自 `v1.4.9-alpha.1` 起，`alpha` 使用插件自己的预发布 SemVer。当前测试线为 **`v1.4.9-alpha.1`**（`package.json` 版本 `1.4.9-alpha.1`），是下一正式版（默认 `v1.4.9`）的预发布起点；同一测试线后续修订依次使用 `v1.4.9-alpha.2`、`v1.4.9-alpha.3` 等。如果功能规划将下一正式版调整为其他版本，则在新的测试线起点使用对应目标版本加 `-alpha.1`。
- **历史命名**：早期测试版曾与 DSH 版本同步，例如 `v0.4.1-alpha.1`。该测试线的最终第 2 版构建已于 2027-01-01 转正为正式版 **`v1.4.8`**，不再继续使用与 DSH 同号的插件版本命名；旧测试记录仅作为历史保留。
- **只发 GitHub Pre-release**：测试版不发布到 npm，不进入 `awesome-dsh-plugin` 插件市场。每个测试版本通过 GitHub Pre-release 手动下载附件；同一测试线的小修订可更新该测试线标签下的附件与说明，或使用递增的 `-alpha.N` 标签，具体以对应 Release 为准。正式版仍按 npm + 正式 GitHub Release 发布，市场自动采集 npm 版本。
- **转正流程**：经验证、用户明确确认并授权后，在 `main` 上将测试线内容提升为正式版本（更新包版本、正式说明、验证与测试并移除仅测试版使用的声明），发布正式 GitHub Release 与 npm。发布测试版或转正均不得改动另一分支的已发布附件或版本。

## 2. 当前测试线 `v1.4.9-alpha.1`

- **起点**：与正式版 `v1.4.8` 功能一致，从该版本起步开启独立命名的测试线；尚无额外的新功能改动。
- **宿主**：仅适配 DSH `0.4.1-alpha.1`（`engines.dsh`、`dsh.compatibility.dshReleases` 与 `@deepseek-ai/dsh-session` 固定为该版本），Node.js `^24.22.3 || >=26.13.1`。DSH 支持范围与插件自身的 `1.4.9-alpha.1` 版本号相互独立；升级目标宿主时另行记录实际验证范围。
- **功能组成**：
  - 已正式移除内嵌 dsh-context，源码、宿主、构建产物与依赖中均不含 dsh-context；不再有 `experimental/` 或 `lib/context/`。
  - 独立「语言统计」会话页签，视觉为 dsh-context 仪表板风格，使用容器查询响应不同宽度；检测到独立 `dsh-context` 时位于其「上下文」页左边，否则位于内置「轨迹」页右边（`/api/dsh-cot-cn-constraint/placement` 返回 `order=19` / `11`，失败回退 `15`）。
  - 提示词注入直接采用上游 `dsh-zh-yayan@1.2.4` 源码（`src/prompt-injection/dsh-zh-yayan/`，MIT）；本地仅增加函数式热设置与默认关闭总开关。左侧由「注入控制」独占、右侧为「三层机制」与预览；界面不显示上游来源名称，来源只在 README 与第三方声明说明。
  - 提示词管理四栏并排（官方提示词中文化、子智能体工具与连接器、自动检测并翻译、操作说明）；多项开关先暂存为草稿，再「应用并重启」或「取消」；第三方说明统一由自动翻译接管。
  - 提示词数据使用内容寻址存储（`formatVersion: 3`）：共享 `data/blobs/<sha256>`，各版本保留完整逻辑清单与 catalog；旧 rc 根数据（`builtFor 0.3.0-rc.5`，99 项）与 `0.4.1-alpha.1`（96 项）共用 blob 仓库。该 `0.4.1-alpha.1` 是提示词数据来源的 DSH 宿主版本标签，不是当前插件版本号。
- **默认设置**：提示词注入 `promptInjection=off`、`trailingReminder=off`、`trailingNeutral=off`、`maxPerTurn=0`、`stableAnchorEvery=0`，全部默认关闭；旧 `correctionBudget` 自动迁移为 `maxPerTurn`，旧 `tailGuard`、`adaptiveBudget` 不再使用。

## 3. 源码、构建与维护文档

- 独立客户端源码位于 `src/client/`（入口 `index.tsx`；`cotPromptManager.ts`、`promptInjectionView.tsx`、`charStatsView.tsx`）；由 `tools/build-client.mjs` 用 Bun 打包为 `lib/client.js`，只外置 DSH 客户端模块表提供的 `react`、`react-dom`、`react/jsx-runtime`。构建示例：

```powershell
$env:BUN_EXECUTABLE = '<本机 Bun 可执行文件>'
node tools/build-client.mjs
```

- 构建产物文件头使用 `package.json` 的包名和版本（测试线为 `dsh-cot-cn-constraint v1.4.9-alpha.1`），仅表示构建来源；组件源码与功能不依赖版本字符串。
- 当前使用的上游源码、MIT 许可证与自测位于 `src/prompt-injection/dsh-zh-yayan/`；`upstream-package.json`、`client.js`、`tools/` 仅作来源核对与维护对照，不参与 DSH 运行时。
- 维护文档统一位于 `docs/`：正式历史 `CHANGELOG.md`、正式第三方声明 `THIRD-PARTY-NOTICES.md`、本测试版说明 `PRERELEASE.md`、测试版更新记录 `CHANGELOG-PRERELEASE.md`；根目录只保留 `README.md` 作为入口。测试版包的 `files` 清单包含上述 docs 文件。

## 4. 测试与隔离验证约定

- 修改后先在隔离环境验证，再交付验证包；未获得用户明确确认前不得发布测试版或正式版。正式版发布门禁与测试版独立，转正需重新核对正式版名称、版本、说明与打包内容。
- 隔离运行时位于技能约定的 DSH `0.4.1` 版本槽（由本地官方 `0.4.1-alpha.1` 桌面安装程序部署），隔离 `DSH_HOME`、用户目录、pnpm 缓存与桌面用户数据均位于该版本槽内，不写日常 profile。测试版使用独立测试 profile；如同时安装独立 `dsh-context`，`语言统计` 应位于其「上下文」页左侧，卸载后回到「轨迹」页右侧。
- 当前自动化测试包含上游 yayan 原始自测 51 项与插件自有回归；覆盖移除 dsh-context、独立客户端 bundle、placement 顺序、语言统计响应式样式、提示词注入默认关闭/热配置、内容寻址读写及文档规范。实际测试数、结果与隔离验证摘要以交付汇报和 [CHANGELOG-PRERELEASE.md](CHANGELOG-PRERELEASE.md) 为准。
- 手动测试提示词注入：侧栏「思维链管理 → 提示词注入」，默认全部关闭；需要时开启总开关并选择模式后点「保存」热生效；「放弃」恢复已保存值；「恢复默认（全部关闭）」先恢复草稿再保存。不要向日常正式版 profile 安装测试版 tgz。
- 测试时不发送真实模型请求以外的凭据或密钥；提示词注入所有设置默认关闭，开启前请阅读右侧「三层机制」与检测预览说明。

## 5. 历史版本 `v0.4.1-alpha.1`

- 该测试版最初与 DSH `0.4.1-alpha.1` 同号，历经布局并排与详情撑满、内容寻址存储、第 2 版移除 dsh-context/独立语言统计/yayan 1.2.4 等修订，最终测试构建已转正为正式版 `v1.4.8`。其历史交付与验证记录见 [CHANGELOG-PRERELEASE.md](CHANGELOG-PRERELEASE.md) 与 `v1.4.8` Release。
