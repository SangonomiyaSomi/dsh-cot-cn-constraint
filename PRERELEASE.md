# 测试版开发与更新说明（DSH 0.4.1-alpha.1）

本文件专门记录 **与 DSH 版本号同步的测试版**：定位、版本规则、开发分支、数据来源、适配实现、手动安装、验证范围与维护流程。测试版自身的逐次变更记录见 [CHANGELOG-PRERELEASE.md](CHANGELOG-PRERELEASE.md)；稳定版（1.4.x）的历史与更新仍记录在 [CHANGELOG.md](CHANGELOG.md)。

## 1. 测试版定位与版本规则

- **版本号与 DSH 同步**：测试版插件的版本直接采用所适配的 DSH 版本号，例如适配 DSH `0.4.1-alpha.1` 的测试版为 **`0.4.1-alpha.1`**。稳定版插件仍使用独立的 `1.4.x` 版本线，两者版本号不混用。
- **只用于指定 DSH 版本的验证**：本次测试版只面向 DSH `0.4.1-alpha.1`，`engines.dsh` 精确为 `0.4.1-alpha.1`，`engines.node` 对齐官方要求 `^24.22.3 || >=26.13.1`，运行时依赖 `@deepseek-ai/dsh-session` 为 `0.4.1-alpha.1`。不宣称兼容其它 DSH 版本，也不作为日常推荐版本。
- **不另开仓库**：测试版与稳定版在同一个仓库 `SangonomiyaSomi/dsh-cot-cn-constraint` 中，用独立分支开发。
- **只发布 GitHub Pre-release**：测试版最终只在 GitHub 创建 **Pre-release**（草稿为否、预发布为是），供用户手动下载附件安装测试。**不发布 npm、不提交插件市场、不创建稳定版 Release，不改 npm `latest`**。
- **不影响正式版**：稳定版 `main` 保持独立（本测试分支基于 `8ffb5ad`，之后稳定线已发布到 `v1.4.7`）。测试版发布前必须由用户明确实机验证通过并授权；用户只要求开发时，停在验证包阶段。
- **未来新测试版**：每个 DSH 测试版本建立独立分支与独立 tag（例如 `prerelease/dsh-0.4.1-alpha.1` → tag `v0.4.1-alpha.1`），数据代清单按精确 DSH 版本放在 `data/releases/<版本>/manifest.json`（完整逻辑清单），原文/译文字节按 SHA-256 存在共享 `data/blobs/`，在 [CHANGELOG-PRERELEASE.md](CHANGELOG-PRERELEASE.md) 顶部追加记录。

当前测试版对应关系：

| 项目 | 值 |
| --- | --- |
| 插件测试版版本 | `0.4.1-alpha.1` |
| 目标 DSH 版本 | `0.4.1-alpha.1`（官方桌面安装程序已于 2026-12-30 发布；npm 运行时仍作为只读备用路径） |
| Git 分支 | `prerelease/dsh-0.4.1-alpha.1`（基于稳定线 `8ffb5ad` 的 v1.4.6 文档修正提交，不修改 `main`） |
| Git tag / 发布形式 | `v0.4.1-alpha.1` / GitHub Pre-release（仅此渠道） |
| 安装包文件名 | `dsh-cot-cn-constraint-0.4.1-alpha.1.tgz` |
| 冻结数据代 | `data/releases/0.4.1-alpha.1/`（`builtFor: 0.4.1-alpha.1`，`runtimeLayout: npm`，`formatVersion: 3` 内容寻址逻辑清单） |
| 稳定版基线 | `v1.4.6`（内置 `dsh-context@0.101.2`、提示词注入默认全部关闭、统一自动翻译、暂存式批量开关）；稳定线之后已发布 `v1.4.7`，未合入本测试分支 |

## 2. 背景与上游来源

DSH 官方接连发布：

- `0.4.0-rc.2`：正式版，只修两个小问题（POSIX 上 `write` / `apply_patch` 新文件默认权限为 `0644`；某些轮次不显示分叉按钮），已提供安装程序；与 `0.4.0-rc.1` 相比，92 项核心提示词原件逐项字节一致，6 项官方选装也一致。
- `0.4.1-alpha.1`：测试版，更新较多。**首发时没有安装程序**，只以 npm `alpha` 标签分发（`@deepseek-ai/dsh@0.4.1-alpha.1`，Node 要求 `^24.22.3 || >=26.13.1`）；**2026-12-30 官方已发布桌面安装程序** `deepseek-harness-0.4.1-alpha.1-win-x64.exe`（本机已放入 `Installer` 库），测试版随之在隔离的官方桌面版中实际运行验证；npm 运行时仍作为只读备用路径保留。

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
- **内容寻址存储（2026-12-30 迁移）**：清单 `manifest.json` 为 `formatVersion: 3`、`builtFor: "0.4.1-alpha.1"`、`runtimeLayout: "npm"`、`groups.official`，并带 `storage: { kind: "content-addressed", algorithm: "sha256", blobRoot: "../../blobs" }`。每条记录仍是完整逻辑映射（`location/path/category/label/sourceSha256/sha256`），但原文/译文字节不再按 `source/`、`files/` 路径重复存放，而是统一按内容 SHA-256 存在共享 `data/blobs/<sha256>`；`apply.mjs` 从清单哈希读取并校验 blob，npm 布局的只读映射仍把逻辑路径映射到官方包树。
- **共享与去重**：根数据（rc.1–rc.5，99 项，含 19 个历史变体）、`0.4.0-rc.1`（98 项）与 `0.4.1-alpha.1`（96 项）共用同一个 `data/blobs/`。三个数据代共 605 次逻辑内容引用，物理上只有 **388 个唯一 blob（11,893,952 字节）**；去重减少 217 个重复文件、3,780,027 字节，且没有孤立 blob。旧 `data/source`、`data/files`、`data/source-variants`、`data/localized-variants` 与两个 release 下的 `source/`、`files/` 已移除；`data/editions.json` 升为 `formatVersion: 2`，只保留哈希与适用版本，不再保存 `file` 路径。
- 旧 rc 根数据（99 项）与 `data/releases/0.4.0-rc.1`（98 项）的逻辑条目、哈希与译文内容保持原值并迁入同一共享 blob 仓库，用于历史与稳定线数据校验；测试版运行时只路由到 `0.4.1-alpha.1`；`0.4.0-alpha.1` 等旧 alpha 冻结数据仍不存在。`data/legacy-thirdparty` 的 5 条旧精翻只是自动翻译迁移素材，`data/runtime/injected.json` 是运行时字典，均不属于提示词冻结数据，保留原位置。
- **以后新增版本（例如 0.4.1-rc.1）只追加变化内容**：清单仍是该版本完整的逻辑映射（每个官方条目一条，路径与哈希齐全）；构建时对每个原文/译文调用 `writeBlob` 写入共享仓库，已存在的哈希自动复用，只有首次出现的内容才新增 `data/blobs/<sha256>`。未变文件无需复制，也无需在旧版本上打补丁；在 `lib/dataset.mjs` 登记该版本映射、放入新的 `manifest.json`/`catalog.json`（`formatVersion: 3`、`storage.blobRoot: "../../blobs"`）即可。`tools/build-rc1-release.mjs` 已可在新布局下校验并重建 rc.1 清单与 catalog，`tools/build.mjs` 可从已有哈希增量重建根清单。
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
- **提示词管理四栏并排布局（测试版专属）**：`experimental/dsh-context/src/client/cotPromptManager.ts` 用 `.dsfct-topgrid` 网格把「官方提示词中文化」「子智能体工具与连接器」「自动检测并翻译」「应用说明」四张卡片放在同一行；宽于 `1180px` 时四列等高并排，`≤1180px` 两列、`≤720px` 单列。文案中的相对方位从“下方”改为“旁边”，npm 只读说明补充官方桌面安装程序入口；暂存、应用并重启、取消、自动翻译与冻结数据逻辑不变。
- **原文/译文详情撑满下边缘（测试版专属）**：提示词页改为弹性纵向布局，`.dsfct-browser` 占满四栏卡片与日志按钮之间的剩余高度，左右面板拉伸等高；`.dsfct-detail` 改为弹性列并新增 `.dsfct-detail-body`，完整原文/完整译文（`.dsfct-fulltext`）与中英对照两列的 `.dsfct-pre` 取消 520px 高度上限、填满面板并各自内部滚动，不再在下方留下大半屏空白。
- `lib/client.js` 已用 `node tools/build-context-experiment.mjs` 重建为 1,677,755 字节（SHA-256 `46da0aa3a544a76d88b0088cf07913c5f3588727414abea710b2f578db351b84`）；`lib/context/index.js` 同步构建为 264,828 字节（SHA-256 `9e858b0b68352cb49a5f815f0d2ce0c4ee463444f8ee99746dd1ab822d755e64`）。
- **桌面安装程序下的运行布局**：官方 `0.4.1-alpha.1` 桌面安装程序部署在 `VENV\0.4.1`，运行时识别为 `runtimeLayout: "asar"`、`desktop: true`、`readOnlyOfficial: false`，因此官方提示词主开关、选装开关（已安装对应官方插件时）与自动翻译开关在测试版桌面版中可用，与正式版相同的退出／重启握手路径生效；npm 运行时（`runtimeLayout: "npm"`）仍只读。
- **桌面应用交接路径修复（2026-12-30）**：隔离安装中点击开关并「应用并重启」后曾无法生效，日志报 `找不到 app.asar: ...\dsh-user\AppData\Local\Programs\DeepSeek Harness\resources\app.asar`。根因是 `lib/host.js` 的 `schedule()` 没有把已解析的 `RUNTIME_RESOURCES`、`DATA`、`PROFILE`、`STATE_DIR`、备份目录写入 handoff，退出后独立运行的 `lib/apply.ps1` → `apply.mjs` 只能回落默认 `%LOCALAPPDATA%\Programs\DeepSeek Harness` 与 `~/.dsh`；隔离环境的 `LOCALAPPDATA` 在 `VENV\0.4.1\dsh-user\AppData\Local`，默认路径不存在。修复：handoff 增加 `resourcesDir/dataDir/profileDir/stateDir/backupRoot`，`apply.ps1` 读取后追加 `--resources/--data/--profile/--state-dir/--backup-root` 传给 `apply.mjs`（旧 handoff 缺字段保持默认；脚本仍为纯 ASCII）。这属于隔离安装暴露出的交接缺陷，不是 npm 只读模式或选装全缺的预期禁用。

## 6. 手动安装测试（仅供 DSH 0.4.1-alpha.1）

### 6.1 官方桌面安装程序（2026-12-30 起，推荐）

官方安装程序 `deepseek-harness-0.4.1-alpha.1-win-x64.exe` 已发布（本机位于 `D:\DeepSeek Harness\Installer\`）。推荐使用独立的版本槽和用户目录，以免影响日常桌面版与正式版插件；本次验证使用技能脚本部署到 `VENV\0.4.1`：

1. 准备隔离槽位：`ensure-isolated-env.ps1 -Version '0.4.1-alpha.1' -ResetSlot`。它只清空 `VENV\0.4.1` 槽位，再用 7-Zip 解包官方安装程序（不运行安装向导、不写注册表）；部署后核对 `DeepSeek Harness.exe` 的 `FileVersion` 为 `0.4.1-alpha.1`。
2. 启动隔离桌面 GUI 前，把 `DSH_HOME`、`DSH_PROFILE_DIR` 指向 `VENV\0.4.1\dsh-home` 及 `...\profiles\desktop`，把 `USERPROFILE`、`HOME`、`APPDATA`、`LOCALAPPDATA`、`TEMP`、`TMP` 指向 `VENV\0.4.1\dsh-user` / 任务临时目录；另用 `--user-data-dir=VENV\0.4.1\dsh-user\AppData\Roaming\dsh-cot-v041-desktop` 隔离 Electron 状态。不要直接使用日常 `~/.dsh`。
3. 首次启动官方桌面版以初始化 `dsh-home\profiles\desktop`。欢迎页可点「添加 API Key → 稍后配置」跳过登录（不需要输入密钥；跳过只进入工作区页面，模型调用仍需自行配置）。完全退出桌面版后，在隔离槽位安装测试 tgz：

   ```powershell
   & 'C:\Users\Kokom\.agents\skills\dsh-plugin-release\scripts\invoke-isolated-dsh.ps1' -Version '0.4.1-alpha.1' -TaskName 'dsh-cot-v041-layout' -CliArgs @('plugin','--profile','desktop','add','D:\DeepSeek Harness\Temp\dsh-cot-v041-layout\pkg\dsh-cot-cn-constraint-0.4.1-alpha.1.tgz')
   ```

4. 再次启动隔离桌面版，进入左侧「思维链管理」：提示词管理顶部应看到「官方提示词中文化」「子智能体工具与连接器」「自动检测并翻译」「应用说明」四块并排（最大化窗口时四列最清晰）。本次验证使用官方 `0.4.1-alpha.1` 桌面安装程序，状态为 `runtimeLayout: "asar"`、`desktop: true`、`readOnlyOfficial: false`。

### 6.2 npm 运行时备用（只读）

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

### 7.0 2026-12-30 修订：四栏并排布局与官方桌面版验证

- **自动化测试**：新增布局、交接路径等断言后，隔离 Node v24.22.3 与系统 Node v26.12.1 下全量 **86 / 86 通过**；`npm run check`、`git diff --check` 通过；`lib/client.js` 与 `lib/context/index.js` 经 `node --check`。
- **官方桌面版部署**：本地安装程序 `deepseek-harness-0.4.1-alpha.1-win-x64.exe`（313,638,304 字节）；`ensure-isolated-env.ps1 -Version '0.4.1-alpha.1' -ResetSlot` 返回 `Ready=true, Action=deployed, Slot=0.4.1, Reinitialized=true`，`DeepSeek Harness.exe` 的 `FileVersion` 为 `0.4.1-alpha.1`；槽内自带 Node v24.22.3、pnpm 11.28.5；`invoke-isolated-dsh.ps1 ... --version` 输出 `0.4.1-alpha.1`。
- **真实 Electron GUI**：在 `VENV\0.4.1` 槽位的隔离 `dsh-home\profiles\desktop` 无版本豁免安装新测试包（`plugin list` 显示 `dsh-cot-cn-constraint@0.4.1-alpha.1`，依赖 `@deepseek-ai/dsh-session@0.4.1-alpha.1`）。实际启动 `VENV\0.4.1\DeepSeek Harness.exe`（独立 `--user-data-dir` 与隔离环境），通过欢迎页「添加 API Key → 稍后配置」进入工作区并打开「思维链管理」；**真实桌面窗口显示四张卡片并排**，窗口截图与 DOM 实测见下：
  - 1282×821 窗口：4 个 `.dsfct-topgrid > .dsfct-card`，左上角 top 均为 161px，宽度均 228px、高度均 508px，`gridTemplateColumns` 为 `227.75px × 4`，无横向溢出；
  - 最大化 3840×2160：同一顶线 top=161px，四列均宽 869px、等高 246px，`gridTemplateColumns` 为 `869px × 4`，卡片与页面 `scrollWidth` 均未超过可用宽度；
  - 四张卡片标题/内容依次为「官方提示词中文化」「子智能体工具与连接器」「自动检测并翻译」「应用说明（先修改任意多个开关…）」。
- **原文/译文填满下边缘（最大化 3840×2160）**：`.dsfct-page` 的 `scrollHeight=clientHeight=2118px`，无整页纵向滚动；`.dsfct-browser`、左右两个 `.dsfct-pane`、右侧 `.dsfct-detail` 均为 top=421px → bottom=2064px、高 1643px；「原版」「中文译文」两列 `.dsfct-pre` 均为 top=606px → bottom=2048px、高 1442px，可读内容在各自面板内部滚动并一直延伸到窗口下边缘附近。修复前详情面板仅高 753px、文字区被 `max-height:520px` 限制，约 1100px 下方区域空白，现已修正。
- **桌面运行态 API**：`/api/dsh-cot-cn-constraint/status` 返回 `ok: true`、`runtimeVersion: "0.4.1-alpha.1"`、`runtimeLayout: "asar"`、`desktop: true`、`readOnlyOfficial: false`、`resources: "...\\VENV\\0.4.1\\resources"`、`profile: "...\\VENV\\0.4.1\\dsh-home\\profiles\\desktop"`、`stateDir: "...\\VENV\\0.4.1\\dsh-user\\.dsh\\dsh-cot-cn-constraint"`、`dataset: "...\\profiles\\desktop\\node_modules\\dsh-cot-cn-constraint\\data\\releases\\0.4.1-alpha.1"`；官方计数 `zh=0, source=90, missing=6`（全新 profile 未安装 6 项官方选装；对应原子智能体工具与连接器开关因全部缺失而禁用），第三方动态 0 条，`auto.enabled=false`；官方提示词主开关和自动翻译开关在桌面版中为可点击状态。界面未出现错误提示。
- **修复后实际启用验证**：修复包重装进隔离 desktop profile 后，在真实 alpha GUI 点击「官方提示词中文化」暂存 90 项并点「应用并重启」：`last-result.json` 返回 `operation=batch, exitCode=0, changed=90, changedAsar=90, changedProfile=0, relaunched=true, relaunchError=""`，备份位于隔离状态目录的 `backups\2026-12-30T05-22-00-270Z`；重启后 `/status` 官方计数为 `zh=90, source=0, changed=0, missing=6`，界面显示「已开启」「已中文化 90/90 · 原版 0」，内容清单第一项标为「已中文化」。随后在 GUI 暂存并开启「自动检测并翻译」，界面显示「已开启」，`/status` 的 `auto.enabled=true`，`auto-state.json` 为 `phase=idle, reason=enabled, found=0`（隔离 profile 无第三方插件说明，未联网翻译），无需重启；验证结束时两项开关保持启用。
- **未执行项**：未点击「取消」/还原、未测试逐项开关；未配置模型或发起真实模型对话、未联网自动翻译第三方说明；提示词注入/语言统计与 `dsh-context` 的完整回归仍以历史 Web 冒烟与自动化测试为依据。
- **验证产物**：工作区内 `dist\dsh-cot-cn-constraint-0.4.1-alpha.1.tgz` 与 `dist\dsh-cot-cn-constraint-0.4.1-alpha.1-verify.zip`（最终哈希见交付汇报与 `SHA256SUMS-0.4.1-alpha.1.txt`）。本次为同一测试版版本号 `0.4.1-alpha.1` 的后续修订，已在 GitHub 的同一 `v0.4.1-alpha.1` Pre-release 中更新说明并替换附件（原 2026-12-29 首发构建被覆盖）。

### 7.0.1 2026-12-30 修订：测试版提示词数据改为内容寻址存储

- 新增 `lib/storage.mjs` 作为存储层：`formatVersion: 3`、`storage.kind = content-addressed`、`algorithm = sha256`；共享仓库 `data/blobs/<sha256>`，读取时按清单哈希校验，写入时按内容哈希原子落盘。
- 迁移结果：根清单 99 项（217 次内容引用）、rc.1 98 项（196 次）、alpha.1 96 项（192 次），合计 605 次引用 → 388 个唯一 blob（11,893,952 字节）；旧引用文件 15,673,979 字节，去重省 217 文件 / 3,780,027 字节。清单变体仅保留哈希与适用版本；旧按路径目录已移除。
- 运行时：`lib/apply.mjs` 的写入/还原从共享 blob 按哈希读取原文、主译文、原版变体与专属译文，并保留旧 `formatVersion <= 2` 目录布局的兼容回落；`lib/host.js` 的内容详情 API（`/content`）同样按清单哈希从 blob 读取原文/中文译文，界面「原版 / 中文译文」不再依赖旧 `source/`、`files/` 目录；`lib/third-party.mjs`、`autotranslate.mjs` 的清单/迁移读取不变。测试版 npm 运行时只读边界、提示词注入默认全关等行为不变。
- 工具：`tools/build.mjs`、`tools/build-rc1-release.mjs`、`tools/verify-patch.mjs`、`tools/extract-base.mjs`、`tools/extract-new.mjs` 均改为读写共享 blob；两个构建脚本在迁移后重建成功（根 99 项、rc.1 98 项，blob 仍 388 个）。
- 自动化：新增 `test/blob-storage.test.mjs`（随包清单覆盖/无重复无孤立、模拟未来 0.4.1-rc.1 只新增 1 个变化译文 blob），`test/apply-engine.test.mjs` 增加 `formatVersion: 3` 仅 blob 仓库的读写与损坏拒绝断言；现有数据/版本测试改为通过 `readBlob` 校验。全量 **89 / 89 通过**（系统 Node v26.12.1 与隔离 Node v24.22.3）、`npm run check`、`git diff --check` 通过。布局、交接路径与内容寻址存储修订已随 2026-12-30 的测试分支提交并替换 GitHub `v0.4.1-alpha.1` Pre-release 附件。

### 7.1 自动化测试

- `npm run check`（包含 `lib/dataset.mjs`、`lib/apply.mjs`、`lib/host.js` 等）通过。
- 初始构建全量测试共 **84 项**，在系统 Node v26.12.1 与隔离 Node v24.22.3 下均 **84 / 84 通过**（新增 6 项预发布测试 + 既有 78 项更新版本断言后全部通过）；2026-12-30 修订新增布局与交接路径 2 项后为 **86 / 86 通过**。
- 新增 `test/prerelease-alpha-0.4.1.test.mjs`（6 项）：覆盖测试版版本/引擎/依赖、96 项数据代哈希与分类、Creator 退役、npm 布局识别与版本读取、npm 布局状态逐文件只读（source→zh→changed→missing）与拒绝写入、测试版文档。
- alpha 冻结数据校验独立脚本（`validate-alpha-stage.mjs`）：`checked entries=96 jsSyntax=74 yaml=12 errors=0`；哈希、无冲突标记与 rc.1 既有译文新增行保留均通过。

### 7.2 隔离运行验证

- 隔离环境：`VENV\0.4.1\runtime` 为通过 npm 安装的官方 `@deepseek-ai/dsh@0.4.1-alpha.1`（安装时 `npm install --ignore-scripts --no-audit --no-fund @deepseek-ai/dsh@0.4.1-alpha.1` 成功，394 个 `@deepseek-ai` 包）；运行时用 Node **v24.22.3**，并设置 `DSH_HOME=VENV\0.4.1\dsh-home`、`DSH_PROFILE_DIR=VENV\0.4.1\dsh-home\profiles\web`、`USERPROFILE/HOME/APPDATA/LOCALAPPDATA=VENV\0.4.1\dsh-user` 指向隔离目录，端口 `3913`，不触碰日常 `~/.dsh`。
- 官方 alpha CLI 的 `plugin --profile web add` 把本地测试 tgz 装入隔离 web profile（使用 DSH Desktop 自带 pnpm 11.28.5 的 shim；无版本豁免），最终安装 `dsh-cot-cn-constraint@0.4.1-alpha.1` 与 `@deepseek-ai/dsh-session@0.4.1-alpha.1`；`plugin --profile web list dsh-cot-cn-constraint` 显示 `dsh-cot-cn-constraint 0.4.1-alpha.1`。
- 最终重装后的 Web `/api/dsh-cot-cn-constraint/status` 返回 HTTP 200：`runtimeVersion="0.4.1-alpha.1"`、`runtimeLayout="npm"`、`readOnlyOfficial=true`、`desktop=false`；`resources="...\VENV\0.4.1\runtime\node_modules"`；`dataset="...\VENV\0.4.1\dsh-home\profiles\web\node_modules\dsh-cot-cn-constraint\data\releases\0.4.1-alpha.1"`；`profile`、`stateDir`、`backupRoot` 均在 `VENV\0.4.1` 内。官方计数：`zh=0, source=90, previous=0, changed=0, missing=6`；分类 `initial-system 15/0、dynamic-context 27/0、tool-info 36/0、skill-guide 12/0、subagent-connectors 0/missing 6`（全新隔离 profile 未安装任何官方选装包）。`/catalog` 为 5 个分类共 96 项，`third-party` 为空；`/settings` 返回提示词注入六项默认全关（`promptInjection=off`、`trailingReminder=off`、`trailingNeutral=off`、`correctionBudget="0"`、`tailGuard=off`、`adaptiveBudget=off`）。
- 无头 Edge（CDP 真实鼠标事件，独立临时用户目录）打开隔离实例：侧栏「思维链管理」可进入，三标签「提示词管理」「提示词注入」「上下文洞察」切换正常；提示词管理显示测试版只读说明（npm 运行时启动、官方提示词仅只读、官方开关与自动翻译暂不可用），保留统一自动翻译卡片与旧硬编码开关已移除说明；可见 99 个开关全部禁用（官方主开关、自动翻译与逐项开关；无第三方总开关或静态第三方开关）。「提示词注入」显示「注入已关闭」「尾部便签 关闭」「默认全部关闭，请按需开启」；「上下文洞察」可见 `Token 消耗`、`Token 统计`、`插件设置` 等区块；控制台错误 **0**。测试后已停止自己启动的隔离服务和浏览器进程。
- 验证截图与报告位于 `D:\DeepSeek Harness\Temp\dsh-cot-v041-alpha\`（`ui-v041-*.png`、`ui-smoke-alpha-v041-report.json`、`alpha-status.json` 等，不随包发布）。

### 7.3 已知限制与未覆盖范围（截至 v0.4.1-alpha.1 构建时）

- 初始构建时官方 `0.4.1-alpha.1` **没有桌面安装程序**，当时只在官方 npm 包 + Node v24.22.3 + 隔离 Web profile 验证；2026-12-30 官方桌面安装程序发布后，已在隔离官方桌面版中验证四栏布局与加载（见 7.0）。本次未在真实模型会话或完整功能流程中逐项复测桌面版。
- npm 运行时中**官方提示词只能只读识别，不能切换中文化**；没有 asar 写入与自动重启。实际中文化官方提示词需要在正式版桌面安装包上使用正式版插件（或等待官方提供带桌面安装程序的版本后另做适配）。
- **自动翻译的启用/应用未在测试版开放**：v1.4.6 的自动应用依赖桌面退出／重启握手；测试版在 npm 运行时中把官方提示词与自动翻译开关禁用并展示只读说明。提示词管理仍可浏览 96 项官方中英原文/译文清单。提示词注入（默认全关）与上下文洞察、语言统计等热设置功能仍可使用。
- 未执行真实模型会话：提示词注入（默认全关）的实际效果、字符语言统计对真实会话的读取、联网自动翻译与费用估算未在 alpha.1 上做端到端验证。
- 旧 rc 根数据与 `0.4.0-rc.1` 数据代保留在测试分支中用于历史/校验，但未在 alpha.1 重测旧版本运行；测试版不支持旧 alpha 数据。
- 内置 `dsh-context@0.101.2` 未升级到任何新版本；它在 alpha.1 下只做了加载、路由、界面与无头浏览器冒烟，未做完整的上下文洞察数据写入/读取回归。
- 2026-12-30 首次桌面实机验证使用「跳过登录」进入工作区；之后用户在隔离实例中自行登录/配置了模型。修复交接路径后，桌面实机已执行「应用并重启」并成功启用官方提示词（90 项，写入隔离槽位 `app.asar` 并有备份）与自动翻译开关；未点击取消/还原、未发送真实模型请求、未联网翻译第三方说明。四栏布局在最大化 4K 窗口和 1282×821 窗口实测；更窄窗口的两列/单列断点仅由 CSS 规则覆盖，未逐像素截图验证。

## 8. 维护流程（下次测试版）

1. 从稳定 `main`（或上一测试分支的已确认改动）新建分支 `prerelease/dsh-<DSH版本>`，保持 `main` 不变。
2. 获取官方该版本运行时（首选官方安装程序；无安装程序时从 npm 官方包解包），核对版本与来源哈希。
3. 新建/更新该版本的冻结数据代 `data/releases/<DSH版本>/`：逐项比对官方原件，未变内容直接复用已有哈希，对变更项做三方合并并补译新模型可见文案；用 `writeBlob` 只把新原文/新译文写入共享 `data/blobs/`（已存在哈希不重复落盘），写完整 `formatVersion: 3` 逻辑清单与 catalog，再在 `lib/dataset.mjs` 登记该版本；不再为每个版本复制整份 `source/`、`files/`。
4. 更新 `lib/dataset.mjs` 的版本映射与运行时布局识别（必要时适配）、`lib/apply.mjs` 只读/写入边界、`package.json` 版本/engines/依赖、README 测试版说明。
5. 在 [CHANGELOG-PRERELEASE.md](CHANGELOG-PRERELEASE.md) 顶部追加该版本的日期、上游变化、数据覆盖、适配实现、验证结果与限制；不把测试版条目写入稳定版 CHANGELOG（除非稳定线也发布对应内容）。
6. 在 `VENV\<主.次.修订>` 隔离槽位验证：测试包无豁免安装、`get status` 的 `runtimeVersion` / `dataset` / 计数与默认 `/settings`、只读写入拒绝、无头浏览器界面与控制台无错误；产出并交付一个验证压缩包。
7. 用户明确实机验证通过并授权后，只在 GitHub 创建 **Pre-release** + 附件，推送测试分支与 `v<DSH版本>` tag；**不**执行 `npm publish`、**不**创建正式 Release、**不**更新插件市场条目。稳定版发布仍走 `1.4.x` 流程。
