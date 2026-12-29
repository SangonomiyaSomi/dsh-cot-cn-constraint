# 测试版更新记录（DSH 版本同步）

本文件只记录 **测试版**（版本号与 DSH 同步，仅 GitHub Pre-release 手动分发）。正式版 1.4.x 的更新仍见 [CHANGELOG.md](CHANGELOG.md)；测试版定位、分支与数据来源见 [PRERELEASE.md](PRERELEASE.md)。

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
