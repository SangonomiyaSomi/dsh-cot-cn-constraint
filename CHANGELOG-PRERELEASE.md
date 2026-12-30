# 测试版更新记录（DSH 版本同步）

本文件只记录 **测试版**（版本号与 DSH 同步，仅 GitHub Pre-release 手动分发）。正式版 1.4.x 的更新仍见 [CHANGELOG.md](CHANGELOG.md)；测试版定位、分支与数据来源见 [PRERELEASE.md](PRERELEASE.md)。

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
- 用 `node tools/build-context-experiment.mjs` 重建 `lib/client.js`（1,677,755 字节，SHA-256 `46da0aa3a544a76d88b0088cf07913c5f3588727414abea710b2f578db351b84`）与 `lib/context/index.js`（264,828 字节，SHA-256 `9e858b0b68352cb49a5f815f0d2ce0c4ee463444f8ee99746dd1ab822d755e64`），`node --check` 通过。

### 修复隔离桌面版无法启用开关（应用交接路径）

- **现象与根因**：在隔离的官方 `0.4.1-alpha.1` 桌面版中点击开关并「应用并重启」后，重启完成但官方提示词仍为 `已中文化 0/90`、自动翻译仍关闭。隔离状态目录的 `last-result.json` / `apply.log` 显示替换助手退出码 1，报错 `找不到 app.asar: D:\DeepSeek Harness\VENV\0.4.1\dsh-user\AppData\Local\Programs\DeepSeek Harness\resources\app.asar`。根因是 `lib/host.js` 的 `schedule()` 只写操作计划，未把本 Host 已解析的 `resourcesDir/dataDir/profileDir/stateDir/backupRoot` 交给退出后独立运行的替换助手；`lib/apply.ps1` 调用 `apply.mjs` 时也未传 `--resources` 等参数，后者回落到默认 `%LOCALAPPDATA%\Programs\DeepSeek Harness\resources\app.asar`。隔离运行时把 `LOCALAPPDATA` 指向 `VENV\0.4.1\dsh-user\AppData\Local`，那里没有安装程序，故失败。这不是 npm 只读模式（`runtimeLayout=asar`、`desktop=true`、`readOnlyOfficial=false`），也不是「子智能体工具与连接器」因 0/6 选装、全部缺失而禁用的状态；这是测试版在非默认安装位置的交接缺陷（正式版日常默认安装路径恰好匹配，所以此前没有暴露）。
- **修复**：`schedule()` 的 handoff 增加 `resourcesDir: RUNTIME_RESOURCES`、`dataDir: DATA`、`profileDir: PROFILE`、`stateDir: STATE_DIR`、`backupRoot: join(STATE_DIR, 'backups')`；`lib/apply.ps1` 读取这些字段，为原命令追加 `--resources/--data/--profile/--state-dir/--backup-root` 后调用 `apply.mjs`（旧 handoff 缺字段时保持旧默认；`apply.ps1` 仍为纯 ASCII）。`apply.mjs` 的参数解析已支持这些开关，未改替换/还原算法。新增测试断言 handoff 字段、透传参数与 ASCII 约束。
- **真实桌面复测**：将修复包重装进隔离 desktop profile 后，在真实 alpha GUI 点击「官方提示词中文化」→暂存 90 项→「应用并重启」一次。`last-result.json`：`operation=batch`、`exitCode=0`、`changed=90`、`changedAsar=90`、`changedProfile=0`，备份位于 `...\backups\2026-12-30T05-22-00-270Z`，`relaunched=true`、`relaunchError=""`；重启后 `/status` 返回官方 `zh=90, source=0, changed=0, missing=6`，界面显示「已开启」「已中文化 90/90 · 原版 0」，内容清单第一项标为「已中文化」。随后同样通过 GUI 暂存并开启「自动检测并翻译」，界面显示「已开启」，`/status` 的 `auto.enabled=true`，`auto-state.json` 为 `phase=idle, reason=enabled, found=0`（隔离 profile 没有第三方插件说明，未联网翻译），无需重启即生效。验证后保持这两个开关在隔离实例中启用，供用户直接查看。

### 官方桌面安装程序与实机验证

- 官方已发布 DSH `0.4.1-alpha.1` 桌面安装程序（本机 `Installer\deepseek-harness-0.4.1-alpha.1-win-x64.exe`，313,638,304 字节）。测试版已改为可在隔离的官方桌面版中加载：`ensure-isolated-env.ps1 -Version '0.4.1-alpha.1' -ResetSlot` 部署至 `VENV\0.4.1`，`DeepSeek Harness.exe` 的 `FileVersion` 为 `0.4.1-alpha.1`；自带 Node v24.22.3、pnpm 11.28.5。npm 运行时 + 只读 Web 模式仍保留为备用路径。
- 隔离 `dsh-home\profiles\desktop` 无版本豁免安装新测试 tgz（`dsh-cot-cn-constraint@0.4.1-alpha.1`、`@deepseek-ai/dsh-session@0.4.1-alpha.1`）；使用独立环境变量与 `--user-data-dir` 启动真实 Electron 桌面窗口，在欢迎页通过「添加 API Key → 稍后配置」进入工作区（未输入或配置任何 API Key）。
- 真实桌面窗口打开「思维链管理」：四张卡片并排可见；DOM 实测直接子卡片数 4、同一顶线、等高且无横向溢出。窗口 1282×821 时四列各宽 228px、高 508px（`gridTemplateColumns: 227.75px ×4`）；最大化 3840×2160 时各宽 869px、高 246px（`869px ×4`）。
- **下半区高度实测（最大化 3840×2160）**：`.dsfct-page` 的 `scrollHeight = clientHeight = 2118px`（无整页纵向滚动）；未显示顶部状态通知时 `.dsfct-browser`、左右 `.dsfct-pane` 与 `.dsfct-detail` 为 top=421px → bottom=2064px、高 **1643px**，「原版/中文译文」两列 `.dsfct-pre` 为 top=606px → bottom=2048px、高 **1442px**；启用后显示顶部状态通知时，四栏 top=213px、bottom=458px，`.dsfct-browser` 与 `.dsfct-detail` 仍为 bottom=2064px、高 **1592px**，两列 `.dsfct-pre` 仍为 bottom=2048px、高 **1391px**，在各自面板内部滚动。修复前右侧详情仅 753px 高、文字区被限制在 520px 并留下约 1100px 空白，此问题已修正。
- 实际桌面运行态：`GET /api/dsh-cot-cn-constraint/status`（`ok: true`）返回 `runtimeVersion: "0.4.1-alpha.1"`、`runtimeLayout: "asar"`、`desktop: true`、`readOnlyOfficial: false`；`resources: "...\\VENV\\0.4.1\\resources"`、`profile: "...\\VENV\\0.4.1\\dsh-home\\profiles\\desktop"`、`stateDir: "...\\VENV\\0.4.1\\dsh-user\\.dsh\\dsh-cot-cn-constraint"`、`dataset` 指向隔离安装副本的 `data\\releases\\0.4.1-alpha.1`。修复交接路径并实际启用后，最终为官方 `zh=90, source=0, changed=0, missing=6`（6 项官方选装未安装，对应选装开关禁用）、第三方动态 0、`auto.enabled=true`；官方主开关与自动翻译开关均为「已开启」且可点击，界面无错误提示。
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
- **隔离运行**：官方 `@deepseek-ai/dsh@0.4.1-alpha.1` 经 npm 装入 `VENV\0.4.1\runtime`（Node v24.22.3）；隔离 `DSH_HOME=VENV\0.4.1\dsh-home` 的 `web` profile 无豁免安装最终测试包 `dsh-cot-cn-constraint@0.4.1-alpha.1`（依赖 `@deepseek-ai/dsh-session@0.4.1-alpha.1`）。最终重装的 Web 实例经 `/api/dsh-cot-cn-constraint/status` 返回 HTTP 200：`runtimeVersion=0.4.1-alpha.1`、`runtimeLayout=npm`、`readOnlyOfficial=true`、`desktop=false`；`dataset=...\data\releases\0.4.1-alpha.1`、`resources=...\VENV\0.4.1\runtime\node_modules`；官方 `source=90, changed=0, missing=6`（全新 profile 未安装 6 项官方选装，均正确标为缺失），5 类共 96 项；`/catalog` 第三方 0 项；`/settings` 六项提示词注入默认全关。
- **真实浏览器冒烟**：无头 Edge（CDP 真实鼠标点击，独立临时用户目录）进入「思维链管理 → 提示词管理」，显示「当前以 DSH 0.4.1-alpha.1 的 npm 运行时启动（测试版只读模式）」等只读说明与统一自动翻译卡片，无旧第三方总开关/静态第三方开关；99 个可见开关全部禁用；依次切换「提示词注入」（注入已关闭、尾部便签关闭、默认全部关闭提醒）、「上下文洞察」（Token 消耗/统计/插件设置）并返回；控制台错误 **0**。测试后已停止隔离服务和浏览器。
- **验证包**：工作区内交付唯一的新验证压缩包 `dist\dsh-cot-cn-constraint-0.4.1-alpha.1-verify.zip`（含 tgz、`验证说明.md`、`SHA256SUMS.txt`）；最终校验值见验证说明与交付汇报。

### 已知限制

- 官方 0.4.1-alpha.1 无桌面安装程序，仅在 npm 运行时 + Node v24.22.3 的隔离 Web profile 验证；未在桌面 Electron GUI 中运行。
- npm 布局下官方提示词仅只读识别，不能切换中文化或改写 asar；完整官方提示词中文化仍需桌面正式版。
- npm 运行时下官方提示词与自动翻译开关禁用（自动翻译应用依赖桌面退出/重启握手），仅提示词注入/上下文洞察/语言统计等热设置可用。
- 未运行真实模型会话、联网自动翻译与实际计费/语言统计；内置 dsh-context 0.101.2 仅做加载与界面冒烟。
