# 测试版开发与更新说明（DSH 0.4.1-alpha.1）

本文件专门记录 **与 DSH 版本号同步的测试版**：定位、版本规则、开发分支、数据来源、适配实现、手动安装、验证范围与维护流程。测试版自身的逐次变更记录见 [CHANGELOG-PRERELEASE.md](CHANGELOG-PRERELEASE.md)；稳定版（1.4.x）的历史与更新仍记录在 [CHANGELOG.md](CHANGELOG.md)。

## 1. 测试版定位与版本规则

- **版本号与 DSH 同步**：测试版插件的版本直接采用所适配的 DSH 版本号，例如适配 DSH `0.4.1-alpha.1` 的测试版为 **`0.4.1-alpha.1`**。稳定版插件仍使用独立的 `1.4.x` 版本线，两者版本号不混用。
- **只用于指定 DSH 版本的验证**：本次测试版只面向 DSH `0.4.1-alpha.1`，`engines.dsh` 精确为 `0.4.1-alpha.1`，`engines.node` 对齐官方要求 `^24.22.3 || >=26.13.1`，运行时依赖 `@deepseek-ai/dsh-session` 为 `0.4.1-alpha.1`。不宣称兼容其它 DSH 版本，也不作为日常推荐版本。
- **不另开仓库**：测试版与稳定版在同一个仓库 `SangonomiyaSomi/dsh-cot-cn-constraint` 中，用独立分支开发。
- **只发布 GitHub Pre-release**：测试版最终只在 GitHub 创建 **Pre-release**（草稿为否、预发布为是），供用户手动下载附件安装测试。**不发布 npm、不提交插件市场、不创建稳定版 Release，不改 npm `latest`**。
- **不影响正式版**：稳定版 `main` / `v1.4.6` 保持独立。测试版发布前必须由用户明确实机验证通过并授权；用户只要求开发时，停在验证包阶段。
- **未来新测试版**：每个 DSH 测试版本建立独立分支与独立 tag（例如 `prerelease/dsh-0.4.1-alpha.1` → tag `v0.4.1-alpha.1`），数据代目录按精确 DSH 版本命名（`data/releases/<版本>/`），在 [CHANGELOG-PRERELEASE.md](CHANGELOG-PRERELEASE.md) 顶部追加记录。

当前测试版对应关系：

| 项目 | 值 |
| --- | --- |
| 插件测试版版本 | `0.4.1-alpha.1` |
| 目标 DSH 版本 | `0.4.1-alpha.1`（官方仅 npm 分发，无桌面安装程序） |
| Git 分支 | `prerelease/dsh-0.4.1-alpha.1`（基于稳定线 `8ffb5ad`，不修改 `main`） |
| Git tag / 发布形式 | `v0.4.1-alpha.1` / GitHub Pre-release（仅此渠道） |
| 安装包文件名 | `dsh-cot-cn-constraint-0.4.1-alpha.1.tgz` |
| 冻结数据代 | `data/releases/0.4.1-alpha.1/`（`builtFor: 0.4.1-alpha.1`，`runtimeLayout: npm`） |
| 稳定版基线 | `v1.4.6`（内置 `dsh-context@0.101.2`、提示词注入默认全部关闭、统一自动翻译、暂存式批量开关） |

## 2. 背景与上游来源

DSH 官方接连发布：

- `0.4.0-rc.2`：正式版，只修两个小问题（POSIX 上 `write` / `apply_patch` 新文件默认权限为 `0644`；某些轮次不显示分叉按钮），已提供安装程序；与 `0.4.0-rc.1` 相比，92 项核心提示词原件逐项字节一致，6 项官方选装也一致。
- `0.4.1-alpha.1`：测试版，更新较多，**没有安装程序**，只在 npm 上以 `alpha` 标签分发（`@deepseek-ai/dsh@0.4.1-alpha.1`，Node 要求 `^24.22.3 || >=26.13.1`）。

本测试版只针对 `0.4.1-alpha.1`。官方运行时与选装包均取自 npm registry 的同版本官方包（逐包校验 integrity）：

- 运行时：`@deepseek-ai/dsh@0.4.1-alpha.1` 及其 390 余个 `@deepseek-ai/*` 传递依赖，安装在隔离槽位 `VENV\0.4.1\runtime` 用于验证。
- 官方选装包（`dsh-tool-subagent`、`dsh-linear`、`dsh-notion`、`dsh-tencent-docs`、`dsh-feishu`）：同版本官方 npm 包。
- 解包与比对工作目录：`D:\DeepSeek Harness\Temp\dsh-cot-v041-alpha\`（不作为发布物）。

## 3. 上游变化审计与适配结论

已阅读 `@deepseek-ai/dsh@0.4.1-alpha.1` 随包的 `docs/upgrade-guide/v0.4.1-alpha.1/`（17 组指南）与 `v0.4.0-rc.2/` 指南，并逐项核对本地自有 Host 代码与内置 `dsh-context@0.101.2`：

- Cordis：`ctx.plugin` → `ctx.use`、fiber 新增 `id`/`isLive`/`isReady`/`isDisposed`、`FiberError` 取代 `CordisError`、事件 `bail/serial` 返回 `false` 的终止语义、`isBailed` 移除等改变未在自有 Host 与内置上下文组件中命中；`ctx.on` 均两参数调用；`ctx.inject`、`ctx.effect`、`connection.fetch.register` 保持可用。
- Agent：`agentPresets.recompose → select`、会话模式简化（Web/Desktop/sdk-preset/headless 默认 `ptc`；内置 Creator/`cordis` preset 移除；`standard` 变传统 legacy、`minimal` 隐藏）、CUA 改由 `tool-cua` 注册行启用等未使用被移除接口。内置 `dsh-context` 仅使用仍保留的 `agentPresets.serviceFor/acquireScope` 与 `deepseekAccount.getBalance`。
- 账户：`deepseekAccount` 移除了 `resolveRequestCredential`、`openChatHistoryExport` 与部分通知方法，保留的 `getBalance` 未受影响。
- 文件/输入：`writeText` / `writeBytes` 需要 `FsWriteOptions`、`inbox` admitting Input 投影重构等未在自有代码中直接使用。
- 编辑器/呈现：`ChatFlowOwnerProps` 新增必填 `admittingInput`、sidebar 文本预览改 code viewer、browser binary 结果 Blob 等为上游客户端内部变化；本插件客户端仍按 `dsh.client.inject` 声明的公开 slots/remotes 加载，未直接引用被移除字段。

## 4. 冻结数据代（0.4.1-alpha.1）

`data/releases/0.4.1-alpha.1/` 共 **96 项**：

| 分类 | 数量 | 说明 |
| --- | ---: | --- |
| `initial-system` | 15 | 三套预设（standard/PTC/创作）等；已剔除官方移除的 Creator `cordis` 预设 |
| `dynamic-context` | 27 | 动态注入上下文与运行时提示 |
| `tool-info` | 36 | 工具信息与 PTC SDK 说明 |
| `skill-guide` | 12 | 技能说明（含 `dsh-upgrade-plugin`、`dsh-doc`、`inspector-trace` 等） |
| `subagent-connectors`（官方选装） | 6 | `optional: true`、`excludeFromAll: true`、`location: profile` |
| **合计** | **96** | 90 项核心官方 + 6 项官方选装；不含任何旧静态第三方模板 |

数据生成方式（不手工拼字符串）：

- 以 rc.1 冻结原件与译文为基线，对 `0.4.1-alpha.1` 官方 npm 源码逐文件做 SHA-256 对比：92 项核心中 **63 项同字节**直接复用，**27 项变更**按“rc.1 原件 → rc.1 译文”的三方合并重建，**2 项退役**（`dsh-web-app/presets/cordis.patch.yml`、`dsh-sdk-preset/presets/cordis.patch.yml`，官方已移除 Creator/`cordis` 预设）。
- 6 项选装中 5 项与 rc.1 原件同字节，直接复用；`dsh-tool-subagent/lib/index.js` 原件随 alpha 更新，按新原件重建（译文与 alpha 运行时内置的核心同文件译文一致）。
- 重点重建项：`dsh-cua/lib/index.js`（技能常量块随 `lib/types/skill.js` 位置迁移；新位置三个 `COMPUTER_USE_*_DESCRIPTION` 补为中文，既有的中文系统提示与 `rawInstructions` / `programInstructions` 等保留）、`dsh-schedule`（生命周期 / `FiberError` 迁移）、`dsh-str-replace-editor`（`replacementOptions` / `FsWriteOptions`）等；其余变更多为版本号、注释与代码结构，模型可见的既有提示文案未改。
- 所有 96 项逐项绑定官方原件 SHA-256 与完整译文 SHA-256；74 个 JS 译文 `node --check` 通过，12 个 YAML 译文解析通过，无冲突标记；rc.1 译文新增的模型可见中文行在新数据代中全部保留（自动化校验通过）。
- 清单 `manifest.json`：`formatVersion: 2`、`builtFor: "0.4.1-alpha.1"`、`runtimeLayout: "npm"`、`groups.official`；`source/` 与 `files/` 路径沿用 `asar/dsh/node_modules/...`（核心）与 `profile/node_modules/...`（选装），由 `apply.mjs` 的只读映射定位到实际 npm 包树。
- 旧 rc 根数据（99 项）与 `data/releases/0.4.0-rc.1`（98 项）在测试分支原样保留用于历史与稳定线数据校验，但测试版运行时只路由到 `0.4.1-alpha.1`；`0.4.0-alpha.1` 等旧 alpha 冻结数据仍不存在。`data/legacy-thirdparty` 的 5 条旧精翻只是自动翻译迁移素材，不属于活动冻结数据。
- 既有未纳管的实验性提示（如 auto-review、session-title 等）维持 v1.4.6 的覆盖边界，本次不新增。

## 5. 运行时代码适配

测试版主要改动集中在运行时识别与只读边界：

- `lib/dataset.mjs`
  - 新增 `PRERELEASE_RUNTIME` / `PRERELEASE_RELEASE`（`0.4.1-alpha.1`），并纳入 `RELEASE_DATASETS`。
  - 新增 `resolveNpmPackagesRoot`、`findNpmRuntimePackagesRoot` 与 `detectRuntimeLayout`：桌面版仍从 `resources/app.asar` 读取 `@deepseek-ai/dsh/package.json`（`asar` 布局）；当不存在桌面 `app.asar` 时，从 `process.argv[1]` / `DSH_INSTALL_DIR` 向上定位官方 npm 包树 `node_modules/@deepseek-ai/dsh/package.json`（`npm` 布局），并读取其中的真实版本号。
  - `detectRuntimeVersion` 同时支持 asar 与 npm 包树自报版本；`resolveResources` 在无 Electron 桌面资源时返回 npm 包树的 `node_modules` 根。
- `lib/apply.mjs`
  - `status` / `list` / `check` 支持 npm 布局：按 `dsh/node_modules/@deepseek-ai/...` → `<node_modules>/@deepseek-ai/...` 映射，逐文件校验当前官方 npm 包内容与冻结原件/译文的 SHA-256，返回 `runtimeLayout: "npm"`、`readOnlyOfficial: true`。
  - `status` 对 npm 运行时的官方提示词计数可用（`source` / `zh` / `changed` / `missing`）；写入路径（`set`、`set-one`、`batch` 含官方项、`restore`、`writeStates`）在 npm 布局下直接拒绝并给出清晰中文错误，**不尝试改写 `node_modules` 或 `app.asar`**。底层 `auto-apply` / `auto-restore` 引擎只操作 profile 文件；但本测试版 Host 在 npm 运行时下不开放需要桌面退出／重启握手的自动翻译启用：`/auto` 启用会返回 409，界面中官方提示词与自动翻译开关禁用并显示只读说明。
  - `host.js` 将解析后的 `--resources`、`--data`、`--profile`、`--state-dir`、`--backup-root` 显式传给状态子进程，避免 npm 子进程丢失 `DSH_INSTALL_DIR` 后回退到 `LOCALAPPDATA`。
- `lib/host.js`
  - 运行时资源检测使用新的布局函数；`desktopTarget()` 仅当布局为 `asar` 且进程是真实桌面 Electron 时才返回目标，npm 运行时下所有 `/apply` 交接返回 409（桌面版专用），不会尝试退出/重启或改写 npm 运行时。状态接口返回 `desktop=false`、`runtimeLayout="npm"`、`readOnlyOfficial=true`。
  - `/api/dsh-cot-cn-constraint/status`、`/catalog`、`/content`、`/settings` 等只读接口与自动翻译迁移/设置逻辑沿用稳定线；提示词注入默认全部关闭、旧静态第三方开关已移除、开关暂存后一次「应用并重启」或「取消」等 v1.4.6 行为保持一致。
- `package.json`：版本 `0.4.1-alpha.1`，`engines.dsh` 精确为 `0.4.1-alpha.1`，`engines.node` 为 `^24.22.3 || >=26.13.1`，`@deepseek-ai/dsh-session` 为 `0.4.1-alpha.1`，`dsh.compatibility.dshReleases` 仅登记 `0.4.1-alpha.1`；`files` 包含本文件与 `CHANGELOG-PRERELEASE.md`。
- 内置 `dsh-context` 继续为 `0.101.2`（未升级，也无需重新构建）；测试版默认关闭的提示词注入、语言统计、统一自动翻译等稳定线功能保留。

## 6. 手动安装测试（仅供 DSH 0.4.1-alpha.1）

> 测试版不发布到 npm。请从 GitHub **Pre-release** 页面手动下载附件，不要安装 npm 上的同版本包（不存在）。建议使用独立的 `DSH_HOME`、profile 与用户目录，以免影响你日常的 DSH 0.4.0-rc.1 桌面版与正式插件。

1. 准备 Node.js **v24.22.3**（或符合 `^24.22.3 || >=26.13.1` 的版本）。DSH 0.4.1-alpha.1 官方要求 Node `^24.22.3 || >=26.13.1`；本测试版验证使用 Node **v24.22.3**。
2. 从 npm 获取官方 DSH alpha（它没有安装程序）到独立目录，例如：

   ```powershell
   New-Item -ItemType Directory -Force -Path D:\DSH-alpha | Out-Null
   Set-Location D:\DSH-alpha
   npm init -y
   npm install --ignore-scripts --no-audit --no-fund @deepseek-ai/dsh@0.4.1-alpha.1
   ```

   安装后官方 CLI 位于 `D:\DSH-alpha\node_modules\@deepseek-ai\dsh\lib\bin.js`（npm 也会生成 `.bin\dsh.cmd`）。官方会给出 EBADENGINE 提示如果调用 npm 的 Node 不是要求版本；请用符合要求的 Node 运行 DSH。
3. 从本仓库的 GitHub **Pre-release `v0.4.1-alpha.1`** 下载并解压附件，得到 `dsh-cot-cn-constraint-0.4.1-alpha.1.tgz`。
4. 为测试设定隔离的用户目录与 DSH 主目录（Windows  PowerShell 示例；请按你本机路径调整）：

   ```powershell
   $env:DSH_HOME = 'D:\DSH-alpha\home'
   $env:DSH_PROFILE_DIR = 'D:\DSH-alpha\home\profiles\web'
   $env:USERPROFILE = 'D:\DSH-alpha\user'
   $env:HOME = $env:USERPROFILE
   $env:APPDATA = "$env:USERPROFILE\AppData\Roaming"
   $env:LOCALAPPDATA = "$env:USERPROFILE\AppData\Local"
   ```

5. 用官方 alpha CLI 把测试版 tgz 安装到测试 profile。`dsh plugin` 需要 `pnpm` 在 PATH 中；若系统没有 pnpm，可先安装 pnpm，或像验证环境那样把 DSH Desktop 自带的 pnpm（11.28.5）做成指向 `pnpm.cjs` 的 `pnpm.cmd` shim：

   ```powershell
   node D:\DSH-alpha\node_modules\@deepseek-ai\dsh\lib\bin.js plugin --profile web add D:\DSH-alpha\dsh-cot-cn-constraint-0.4.1-alpha.1.tgz
   node D:\DSH-alpha\node_modules\@deepseek-ai\dsh\lib\bin.js plugin --profile web list dsh-cot-cn-constraint
   ```

   验证环境输出：`dsh-cot-cn-constraint 0.4.1-alpha.1`（安装时无版本豁免，依赖 `@deepseek-ai/dsh-session@0.4.1-alpha.1`）。
6. 启动官方 alpha Web（示例）：`node D:\DSH-alpha\node_modules\@deepseek-ai\dsh\lib\bin.js web --no-open --port 3913`，终端会打印带一次性 token 的 `http://127.0.0.1:3913/?token=...`，在浏览器打开，进入左侧「思维链管理」。
7. 测试完毕：`node D:\DSH-alpha\node_modules\@deepseek-ai\dsh\lib\bin.js plugin --profile web remove dsh-cot-cn-constraint`，并删除自建的测试目录即可；不要对稳定版 `1.4.x` 的 profile 安装测试版 tgz。

## 7. 测试与验证记录

### 7.1 自动化测试

- `npm run check`（包含 `lib/dataset.mjs`、`lib/apply.mjs`、`lib/host.js` 等）通过。
- 全量测试共 **84 项**，在系统 Node v26.12.1 与隔离 Node v24.22.3 下均 **84 / 84 通过**（新增 6 项预发布测试 + 既有 78 项更新版本断言后全部通过）。
- 新增 `test/prerelease-alpha-0.4.1.test.mjs`（6 项）：覆盖测试版版本/引擎/依赖、96 项数据代哈希与分类、Creator 退役、npm 布局识别与版本读取、npm 布局状态逐文件只读（source→zh→changed→missing）与拒绝写入、测试版文档。
- alpha 冻结数据校验独立脚本（`validate-alpha-stage.mjs`）：`checked entries=96 jsSyntax=74 yaml=12 errors=0`；哈希、无冲突标记与 rc.1 既有译文新增行保留均通过。

### 7.2 隔离运行验证

- 隔离环境：`VENV\0.4.1\runtime` 为通过 npm 安装的官方 `@deepseek-ai/dsh@0.4.1-alpha.1`（安装时 `npm install --ignore-scripts --no-audit --no-fund @deepseek-ai/dsh@0.4.1-alpha.1` 成功，394 个 `@deepseek-ai` 包）；运行时用 Node **v24.22.3**，并设置 `DSH_HOME=VENV\0.4.1\dsh-home`、`DSH_PROFILE_DIR=VENV\0.4.1\dsh-home\profiles\web`、`USERPROFILE/HOME/APPDATA/LOCALAPPDATA=VENV\0.4.1\dsh-user` 指向隔离目录，端口 `3913`，不触碰日常 `~/.dsh`。
- 官方 alpha CLI 的 `plugin --profile web add` 把本地测试 tgz 装入隔离 web profile（使用 DSH Desktop 自带 pnpm 11.28.5 的 shim；无版本豁免），最终安装 `dsh-cot-cn-constraint@0.4.1-alpha.1` 与 `@deepseek-ai/dsh-session@0.4.1-alpha.1`；`plugin --profile web list dsh-cot-cn-constraint` 显示 `dsh-cot-cn-constraint 0.4.1-alpha.1`。
- 最终重装后的 Web `/api/dsh-cot-cn-constraint/status` 返回 HTTP 200：`runtimeVersion="0.4.1-alpha.1"`、`runtimeLayout="npm"`、`readOnlyOfficial=true`、`desktop=false`；`resources="...\VENV\0.4.1\runtime\node_modules"`；`dataset="...\VENV\0.4.1\dsh-home\profiles\web\node_modules\dsh-cot-cn-constraint\data\releases\0.4.1-alpha.1"`；`profile`、`stateDir`、`backupRoot` 均在 `VENV\0.4.1` 内。官方计数：`zh=0, source=90, previous=0, changed=0, missing=6`；分类 `initial-system 15/0、dynamic-context 27/0、tool-info 36/0、skill-guide 12/0、subagent-connectors 0/missing 6`（全新隔离 profile 未安装任何官方选装包）。`/catalog` 为 5 个分类共 96 项，`third-party` 为空；`/settings` 返回提示词注入六项默认全关（`promptInjection=off`、`trailingReminder=off`、`trailingNeutral=off`、`correctionBudget="0"`、`tailGuard=off`、`adaptiveBudget=off`）。
- 无头 Edge（CDP 真实鼠标事件，独立临时用户目录）打开隔离实例：侧栏「思维链管理」可进入，三标签「提示词管理」「提示词注入」「上下文洞察」切换正常；提示词管理显示测试版只读说明（npm 运行时启动、官方提示词仅只读、官方开关与自动翻译暂不可用），保留统一自动翻译卡片与旧硬编码开关已移除说明；可见 99 个开关全部禁用（官方主开关、自动翻译与逐项开关；无第三方总开关或静态第三方开关）。「提示词注入」显示「注入已关闭」「尾部便签 关闭」「默认全部关闭，请按需开启」；「上下文洞察」可见 `Token 消耗`、`Token 统计`、`插件设置` 等区块；控制台错误 **0**。测试后已停止自己启动的隔离服务和浏览器进程。
- 验证截图与报告位于 `D:\DeepSeek Harness\Temp\dsh-cot-v041-alpha\`（`ui-v041-*.png`、`ui-smoke-alpha-v041-report.json`、`alpha-status.json` 等，不随包发布）。

### 7.3 已知限制与未覆盖范围（截至 v0.4.1-alpha.1 构建时）

- 官方 `0.4.1-alpha.1` **没有桌面安装程序**，未在桌面 Electron GUI 中运行测试版；验证使用官方 npm 包 + Node v24.22.3 + 隔离 Web profile。
- npm 运行时中**官方提示词只能只读识别，不能切换中文化**；没有 asar 写入与自动重启。实际中文化官方提示词需要在正式版桌面安装包上使用正式版插件（或等待官方提供带桌面安装程序的版本后另做适配）。
- **自动翻译的启用/应用未在测试版开放**：v1.4.6 的自动应用依赖桌面退出／重启握手；测试版在 npm 运行时中把官方提示词与自动翻译开关禁用并展示只读说明。提示词管理仍可浏览 96 项官方中英原文/译文清单。提示词注入（默认全关）与上下文洞察、语言统计等热设置功能仍可使用。
- 未执行真实模型会话：提示词注入（默认全关）的实际效果、字符语言统计对真实会话的读取、联网自动翻译与费用估算未在 alpha.1 上做端到端验证。
- 旧 rc 根数据与 `0.4.0-rc.1` 数据代保留在测试分支中用于历史/校验，但未在 alpha.1 重测旧版本运行；测试版不支持旧 alpha 数据。
- 内置 `dsh-context@0.101.2` 未升级到任何新版本；它在 alpha.1 下只做了加载、路由、界面与无头浏览器冒烟，未做完整的上下文洞察数据写入/读取回归。

## 8. 维护流程（下次测试版）

1. 从稳定 `main`（或上一测试分支的已确认改动）新建分支 `prerelease/dsh-<DSH版本>`，保持 `main` 不变。
2. 获取官方该版本运行时（首选官方安装程序；无安装程序时从 npm 官方包解包），核对版本与来源哈希。
3. 新建/更新该版本的冻结数据代 `data/releases/<DSH版本>/`：逐项比对官方原件，复用未变译文，对变更项做三方合并并补译新模型可见文案；检查工具提示与新增官方包是否纳管。
4. 更新 `lib/dataset.mjs` 的版本映射与运行时布局识别（必要时适配）、`lib/apply.mjs` 只读/写入边界、`package.json` 版本/engines/依赖、README 测试版说明。
5. 在 [CHANGELOG-PRERELEASE.md](CHANGELOG-PRERELEASE.md) 顶部追加该版本的日期、上游变化、数据覆盖、适配实现、验证结果与限制；不把测试版条目写入稳定版 CHANGELOG（除非稳定线也发布对应内容）。
6. 在 `VENV\<主.次.修订>` 隔离槽位验证：测试包无豁免安装、`get status` 的 `runtimeVersion` / `dataset` / 计数与默认 `/settings`、只读写入拒绝、无头浏览器界面与控制台无错误；产出并交付一个验证压缩包。
7. 用户明确实机验证通过并授权后，只在 GitHub 创建 **Pre-release** + 附件，推送测试分支与 `v<DSH版本>` tag；**不**执行 `npm publish`、**不**创建正式 Release、**不**更新插件市场条目。稳定版发布仍走 `1.4.x` 流程。
