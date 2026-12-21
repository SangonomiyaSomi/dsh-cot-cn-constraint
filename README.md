# dsh-cot-cn-constraint

**模型思维链中文约束**（包名 `dsh-cot-cn-constraint`，侧栏入口：**提示词管理**）—— 给 DeepSeek Harness 的提示词做中文化 / 还原的插件。当前版本 **1.2.0**。

> **它能做什么、不能做什么**
>
> 本插件把模型能看到的**提示词、动态注入的上下文、技能说明、工具说明、自动化任务/会话续跑/目标续轮/后台任务等运行时执行请求与提醒**，以及第三方插件注入到上下文中的说明文本，**替换为中文**，让模型在中文语境中思考，从而**提高**模型思维链（Chain of Thought）保持中文的**概率**。
>
> 它**不能保证**模型推理中途绝不会突然跳到英文。模型是否、何时切换语言由模型自身决定，中文提示词只能影响这种倾向，不是硬性约束；对语言一致性要求极高的场合，请把本插件当作提高概率的手段，而不是确定性保证。

在左侧栏「代码评审」下方新增入口「提示词管理」，提供官方核心提示词开关、「子智能体工具与连接器」选装分类独立开关、第三方插件说明开关、自动检测并翻译开关、每个提示词自己的开关、全部内容清单和最近执行日志。

## 界面预览

以下截图取自实际运行的提示词管理面板，已裁去左侧会话栏，不含个人会话内容。

![提示词管理总览：官方核心提示词、第三方说明与自动翻译开关、选装分类](assets/screenshots/01-prompt-manager-overview.png)

*总览：官方核心提示词与第三方说明可分别开关；选装分类独立管理；逐项列表与当前译文状态。*

![官方预设中英对照：左侧文件列表，右侧逐段差异](assets/screenshots/02-official-prompt-comparison.png)

*每个官方预设都保留原文、完整译文与逐段中英对照，可查看具体改动了哪里。*

![第三方提示词中英对照：自动检测并翻译，记录文件片段与缓存](assets/screenshots/03-third-party-auto-translation.png)

*第三方说明自动检测翻译：保留代码、命令与标识符，可逐文件核对并一键还原。*

## v1.2.0 更新（运行时注入自动翻译：REA 与任意第三方 MCP / 插件）

### 为什么不能只靠静态补丁

MCP 服务（如 REA）、第三方 Cordis 插件和后台工具会在**运行时**把说明注入初始系统提示词：可能来自正在运行的 MCP 服务器的 `initialize.instructions`，可能来自第三方插件调用 `systemPrompt.section()` / `context()`。它们不一定是 profile 里的普通文件，部署路径、版本和文字都会变化，逐个写进 `data/manifest.json` 既滞后又会漏。因此本版把适配点放到 DSH 官方的 **`system-prompt/assemble` 组装瀑布**上：在所有提供者组装完成后、送入模型之前，按当前实际出现的段落翻译。

### 工作方式

1. **内置精确译文（离线、始终生效）**：`data/runtime/injected.json` 收录 REA 运行时 7.2.0 的实际 MCP `instructions`（2604 字符）及人工校对的中文译文。Host 看到 `mcp:rea` 段落时，按「段落名 + DSH 的 `### MCP server: rea` 标题 + 正文 SHA-256」精确命中，只替换正文，保留 `close_binary`、`snapshot_path`、`tools/list`、`provider_timeout`、`update_analysis_settings`、`analysis_timeout_ms`、`mcp_servers.<server>.tool_timeout_sec`、`rea doctor`、`_meta.provenance.untrusted_content` 等标识符。**没部署 REA 就没有这个段落，全部原样返回，不产生「缺失」项、不联网、无需额外设置。**
2. **通用自动适配（无需逐个发版）**：现有「自动检测并翻译」开关开启时，任何其它第三方注入的英文自然语言段落都会按需机器翻译并缓存，例如另一个 MCP 服务 `mcp:acme`、或第三方插件以自己包名注册的 `dsh-demo:rules`。只翻译第三方命名空间（所有 `mcp:*`、已启用第三方 bundle 名及其 scoped 短名），官方命名空间保持由内置数据管理，避免重复翻译或误伤官方动态上下文。
3. **只在内存中改本次装配**：不改 `app.asar`、不改第三方包文件、不要求重启应用才能生效。译文按原文哈希缓存在 `~/.dsh/dsh-cot-cn-constraint/auto/runtime-cache.json`，后续轮次和重启后直接复用、不再联网。
4. **安全降级**：只替换 `text`，保留 `name/order/interpolate/retire` 等字段；翻译失败、超时或自动开关关闭时保留原文，不让模型请求失败。首次新文本最多等待 9 秒，超时后后台继续翻并写缓存；失败冷却 30 分钟后可重试。REA 若升级后内容哈希变化，不会误套旧译文：自动开关开着就走通用翻译，否则保留英文，等待内置目录更新。

### 可观测性与兼容

- `~/.dsh/dsh-cot-cn-constraint/runtime-state.json` 记录最近装配中各段的名字、动作（`bundled` / `machine` / `cache` / `auto-disabled` / `machine-failed` 等）与缓存数量，不保存提示词正文。
- 静态清单与引擎不变：官方核心仍 89 项、官方选装 6 项、第三方 5 项，共 100 个文件；REA 是额外的运行时目录条目，不会让没装 REA 的机器出现缺失或变红。
- 自动翻译关闭时：内置 REA 精确译文仍生效；其它未内置的第三方运行时注入保留原文，直到重新开启。
- 本版实现位于 `lib/runtime-translate.mjs` + `lib/host.js` 的 `system-prompt/assemble` 监听；测试见 `test/runtime-translate.test.mjs`。

## v1.1.6 修复（billion-context 的 TIMELINE 锚点自检）

- **现象**：升级后插件列表报 `组件启用失败：dsh: warning: 1 entry did not activate bili-native (billion-context): failed to import: Error: packs: TIMELINE anchor bullet missing from LEAN_HOW_TO_COMPRESS`，billion-context 的 `bili-native` 一直「未运行」。
- **定位**：报错来自第三方 `billion-context` 的 `dist/chunks/bili-GMQIBOHH.js`，不是官方 `dsh-timeline/lib/index.js`。后者在 v1.1.4 只是汉化了通知正文，与这个导入自检无关。billion-context 的精简压缩提示词 `LEAN_HOW_TO_COMPRESS` 在运行时用 `LEAN_TIMELINE_ANCHOR` 常量去 `.replace()` 锚点要点并插入 `TIMELINE_RULE_LINE`，若没命中就抛该错。
- **根因**：本插件内置补丁 `thirdparty-billion.json` 已把提示词里的锚点要点译成中文「- 关键锚点的消息引用（m00420、m00510–m00520），用于 decompress。」，也译了 TIMELINE 规则，却遗漏了代码常量 `LEAN_TIMELINE_ANCHOR`（仍是 `- Message refs of key anchors (m00420, m00510–m00520) for decompress.`），导致 `.replace()` 返回原串，模块导入失败。自动翻译对 `dist/agent/dsh-native.js` 中 `acp`、`acp-cache` 两处命令描述的改写与此无关。
- **修复**：在 `thirdparty-billion.json` 为该文件追加一条补丁，把 `LEAN_TIMELINE_ANCHOR` 同步为与译文提示词完全一致的中文要点。生成后的模板经 `vm` 实测 `.replace()` 命中，输出的精简压缩说明保留中文锚点示例并追加中文 TIMELINE 规则，模块导入自检通过。`previousSha256` 登记为 v1.1.5 旧译文哈希，升级时可平滑更新；其余计数不变（官方核心 89、选装 6、第三方 5、总 100）。
- **验证**：新增回归测试，全套 24/24 通过；本机升级应用后 billion-context 插件页的 `bili-native` 恢复「运行中」（见实机验证）。

## v1.1.4 更新（汉化运行时执行请求与提醒）

**问题**：只翻译系统提示词、工具说明和静态上下文还不够。DSH 的一些官方运行时会在特定事件发生时**动态拼出一段英文用户消息并写入会话**，即使界面卡片标题已经是中文，展开后的正文仍是英文。最典型的是「会话续跑」重启后发来的 `The Harness was restarted while you were working in this session…`。

**本次覆盖的位置（均在官方 `app.asar` 的 `lib/index.js` 实际运行代码中）**：

| 来源 | 包 / 文件 | 触发时机与原先的英文 | v1.1.4 处理 |
|---|---|---|---|
| **会话续跑** | `@deepseek-ai/dsh-session-auto-resume/lib/index.js` | 重启后由 `followup` 发给被中断会话的 `CONTINUATION_TEXT` 整段续跑指令，显示为「收到执行请求」 | 整段译为中文：说明 Harness 重启、要求回顾对话并检查被中断工具调用的结果、避免重复、从中断处继续，以及需要时继续或重新委派被中断的子智能体 |
| **自动化任务** | `@deepseek-ai/dsh-schedule/lib/index.js` | `renderReminderFraming()` 单条定时提醒、`renderRecurringReminderBatchFraming()` 批量提醒、带 `source_input_json` 的投递、`notify()` 跨会话任务变更通知 | `[SCHEDULE REMINDER]` / `[SCHEDULE REMINDER BATCH]` / `[SCHEDULE CHANGE]` 及来源说明、数据边界提醒、变更说明均译为中文；用户填写的任务标题/指令/来源数据、协议字段名和动态片段保持原样 |
| **目标自动续轮**（额外发现） | `@deepseek-ai/dsh-goal-round-driver/lib/index.js` | 目标每轮自动推进时 `followup` 的 `<goal_round>` 提示，界面标题为「继续执行目标」 | 保留 `<goal_round>` 标签和动态目标/轮次，将目标/轮次字段与整段推进指令译为中文 |
| **后台任务完成唤醒**（额外发现，已覆盖文件补齐） | `@deepseek-ai/dsh-tool-jobs/lib/index.js` | 后台任务结束时默认 `wakeup` 会 `followup` 空闲会话；工具说明早已中文，但完成通知仍是 `background job … finished …`、`No new output.`、`Done; job_output.` 等 | 补齐 `completionSummary` / `statusLine` / `noticeDetail` / `inlineCompletionNotice` / `fitCompletionNotice` 的中文框架；任务 ID、标签、输出、状态码值保持原样 |
| **时间线继续/移除任务树**（额外发现，已覆盖文件补齐） | `@deepseek-ai/dsh-timeline/lib/index.js` | 继续导入/恢复任务树、从会话移除任务树时写入的 `Continue task tree …` / `User removed task tree …` 通知（优先级提醒与进度检查点此前已中文） | 两条 `followup` 通知译为中文；树标题、ID、活动任务 ID 保留 |
| **重复工具调用提醒**（同轮注入） | `@deepseek-ai/dsh-repeat-tool-reminder/lib/index.js` | 模型连续以相同参数重复调用工具时，`GENTLE_REMINDER` 与带工具名/次数/参数的详细提醒 | 两条提醒正文译为中文，工具名、次数、参数预览保留 |
| **操作卡片状态通知**（同轮注入） | `@deepseek-ai/dsh-action-cards/lib/index.js` | 用户操作或后台工作的操作卡片状态更新后，注入下一步的状态说明 | `STATUS_PREAMBLE`、`STATUS_CLOSING` 与摘要 `Action card status updated` 译为中文；回执 JSON 结构保持原样 |

- 新增补丁文件 `tools/patches/official-runtime-notices.json`（5 个新文件、14 处翻译）；`dsh-tool-jobs` 与 `dsh-timeline` 是已有基础覆盖文件，直接修订其 `data/files`。
- 当前内置计数：官方核心 **89** 个（初始系统提示词 16、动态上下文 **27**、工具信息 38、技能说明 8；其中本次新增 5 个运行时文件），选装「子智能体工具与连接器」6 个，官方共 **95** 个；第三方 5 个；全部共 **100** 个文件。
- **升级后如何生效**：安装 v1.1.4 后官方卡片会显示「部分开启」（原已应用的 82 项仍为中文，`dsh-tool-jobs` / `dsh-timeline` 两项为「旧版译文」，5 个新运行时文件为「原版」）。点击「官方提示词中文化」全局开关（或逐项开启），插件会退出 DSH、把 7 个文件切换为中文并自动重启。重启后续跑、自动化任务等执行请求的正文即为中文。
- **v1.1.5 升级识别修正**：v1.1.4 实机升级时发现 `dsh-timeline` 的 `previousSha256` 仍指向更早的译文，导致已安装 v1.1.3 的 timeline 中文文件被误报「已变化」。v1.1.5 已把 `data/base.json` 中 timeline 的旧译文哈希更正为 v1.1.3 实际发布的 `ab3a4aea…`（jobs 的 `350515ba…` 原本正确）；从 v1.1.3 升级到 v1.1.5 后两项均为「旧版译文」，无「已变化」，可一键更新全部 7 个文件。
- 界面标题原本就是 DSH 官方本地化；本次只翻译模型与会话记录中的运行时正文，不修改任务数据、用户输入、工具名称、ID、输出内容或界面代码。

## v1.1.3 更新（官方选装分类独立开关与中文显示名）

- **新增分类「子智能体工具与连接器」**：官方选装插件（安装在 profile 中的 `@deepseek-ai` 插件：子智能体工具、Linear、Notion、腾讯文档、飞书连接器及飞书技能说明，共 6 个文件）从原分类移出，统一归入这一分类（内部 id `subagent-connectors`）。
- **官方「官方提示词中文化」只管理核心提示词**：核心官方为 84 个文件（初始系统提示词 16、动态上下文 22、工具信息 38、技能说明 8）。面板上官方卡片的「已中文化 x/84」、状态与“全部开启”开关只统计和切换核心文件，不再包含这 6 个选装文件；未安装选装插件的机器不再显示官方的 6 项「缺失」，可直接全部开启。官方数据总文件数仍为 90（84 核心 + 6 选装），全部内置数据 95 项。
- **该分类有独立的“全部开启”开关**：面板新增「子智能体工具与连接器」开关卡片。开启时只处理该分类里已安装的文件，全部中文化后可再点关闭还原；缺失/已变化的文件按既有流程跳过或确认；全部未安装时显示「未安装」并禁用开关。内容清单的「官方提示词」标签页里也能看到该分类及每个文件的单独开关。
- **安装后显示正式名称**：新增 `locale/zh.json` / `locale/en.json`（导出 `./locale/*.json` 并随包发布）。插件管理器、插件列表与设置读取 `meta.title`：中文界面显示 **「模型思维链中文约束」**，不再是包名 `dsh-cot-cn-constraint`；描述也改为面向能力的说明。

## v1.1.2 修复（兼容同为 rc.4 的原版变体）

- **现象**：另一台电脑升级 v1.1.1 后，「PTC 运行时与 Agent 预设提示（官方）」显示「已变化」，而 DSH 版本同为 `0.3.0-rc.4`。
- **原因**：版本号相同不代表 `app.asar` 字节相同。该机的 `dsh-tool-registry-ptc/lib/index.js` 在 12 月 17 日前已被早期本地中文化实验改过：`renderSdkInstructions` / `renderToolsSdk` 的 11 行（`## 为 run_code 编写代码`、`在程序内部：` 等）是中文，`stateResetMessage()` 等仍是英文，文件哈希为 `edcbbdcf…`（63390 B）；全新安装的 rc.4 是纯英文 `db4acbe7…`（63318 B）。两者只差这 11 行，属于同一 rc.4 运行时的两个合法原版变体。v1.1.1 把旧机快照误当作污染替换掉，导致旧机原版不再被识别为「原版」。
- **修复**：补丁条目支持 `alternates` 原版变体哈希；旧机原版字节保存在 `data/source-variants/edcbbdcf…/asar/.../lib/index.js`，`manifest.json` 的 `sourceVariants` 列出它。状态机把主原版和变体都识别为「原版」（不会再显示「已变化」），并输出 `sourceVariant`；应用中文后统一得到完整的 66 条译文（`3c5a4d0d…`）。
- **还原也按机器来**：在旧机变体基础上应用中文时，会把原版变体哈希记录到 `~/.dsh/dsh-cot-cn-constraint/source-variants.json`；之后还原为原版会恢复成该机原来的变体字节（旧机回到先前的中文 SDK 指令版本，全新安装机器回到纯英文主原版）。
- **旧机升级后**：官方组为 89 项中文 + 1 项原版（PTC 运行时）的「部分开启」，无「已变化」；点击官方全局开关或该行单独开关即可应用完整中文版，重启后新的 PTC 会话提醒即为中文。

## v1.1.1 修复（Agent 预设 / PTC 运行时提示补全）

- PTC 模式会话（包括以 PTC 为根的 Agent 预设）会在上下文中收到一条来源为 `Ptc-mode` 的 `<system-reminder>`（“This session has a fresh persistent PTC environment for … Recreate variables and object handles before using them. Check files and completed external actions before repeating work. The parent session has its own environment.”）。它由运行时 bundle `dsh-tool-registry-ptc/lib/index.js` 的 `stateResetMessage()` 生成；v1.1.0 只覆盖了同包 `lib/types/*.js`，没有覆盖实际加载的 `lib/index.js`，因此该提醒在上下文预览中仍是英文。
- 本次新增 `tools/patches/official-ptc-runtime.json`，把 `lib/index.js` 纳入内置数据并补充 66 条译文：持久 PTC 环境重置提醒及父会话提醒、PTC 工具与参数说明、SDK 编写与使用指令、输出/沙箱状态提示、常见参数与运行错误消息。官方内置文件由 89 个增至 **90 个**（总计 95 个）。
- 同时把该文件的 `data/source` 主快照恢复为全新安装 DSH 0.3.0-rc.4 的纯英文原文，并由补丁生成译文。（旧快照实际是另一台电脑上早期本地部分中文化的合法原版变体；v1.1.2 已将其作为 `sourceVariants` 重新支持，详见上节。）v1.1.0 升级后官方组会显示 89 项中文 + 1 项原版（PTC 运行时），点击全局开关或该项单独开关应用并重启即可生效。

## v1.1.0 新增

- **不一致时可跳过、部分应用**：全局开关遇到已变化 / 缺失的文件不再直接变灰。点击时先弹窗列出不一致的文件，可选择跳过它们，只把其余可安全处理的文件中文化；完成后开关显示「部分开启」。对基于 rc.4 数据、在 rc.3 上出现个别文件不一致的情况，仍可把其余官方提示词中文化。
- **每个提示词单独的开关**：内容清单里每一行右侧有自己的开关，可单独打开（中文化）或关闭（还原为原版）这一个提示词，不用整组切换。
- **第三方「自动检测并翻译」**：在「第三方插件说明中文化」开关右侧新增独立开关。开启后，插件在后台检测**内置清单没有覆盖到的、当前已启用的第三方 DSH 插件说明**，通过机器翻译生成中文、缓存并自动应用，使其它电脑上新安装的第三方插件也能被汉化，而不用等插件作者更新数据。

## 定位与原理

- 模型生成思维链时会受输入语言与上下文的影响。当系统提示词、动态上下文、工具与技能说明都是英文时，模型更容易顺势用英文推理；把它们统一成中文，可以减少英文提示的「语言牵引」，让中文思维链更可能持续下去。
- 本插件只做**输入侧的中文语境提示**：不拦截、不改写模型的输出，也不改变解码或采样策略。因此它提高的是概率，而不是保证全程中文。

## 功能

- **官方提示词中文化（核心）**：官方初始系统提示词、动态注入的上下文、工具信息、技能说明，以及运行时执行请求与提醒（`app.asar` 内的官方包）。当前核心官方共 **89** 个文件：初始系统提示词 16、动态上下文 **27**（含会话续跑、自动化任务提醒、目标续轮、后台任务完成通知、时间线继续/移除通知、重复工具提醒、操作卡片状态通知等运行时文件）、工具信息 38、技能说明 8。官方「全部开启」只覆盖这 89 项。
- **子智能体工具与连接器（官方选装分类）**：安装在 profile 中的官方选装插件说明共 **6** 个文件（子智能体工具、Linear / Notion / 腾讯文档 / 飞书连接器及飞书技能说明）。由面板上该分类独立的“全部开启”开关管理，不计入官方主开关；未安装时显示「未安装」。官方文件因此共 95 个，另含第三方 5 个，共 100 个文件。
- **第三方插件说明中文化**：内置数据覆盖第三方插件注入到模型上下文中的说明文本（如 `dsh-win-pwsh7`、`billion-context`、`dsh-pet` 等），当前为 5 个文件。
- **自动检测并翻译（第三方补充）**：覆盖内置清单之外的第三方插件说明，见下文专节。
- **部分应用**：全局开关在有已变化 / 缺失文件时先询问是否跳过，确认后只应用可安全处理的文件；已变化 / 缺失的文件原样保留。
- **逐个提示词开关**：清单中每个提示词都能单独中文化或还原；只改动该文件，不影响其它项。
- **内容清单**：分组、分类列出每个文件，每个文件提供「中英对照」「完整原文」「完整译文」三个页签。
- **执行方式**：点击任一开关后，插件先做预检，再以脱离 DSH 进程的方式启动 Electron-node 助手 `lib/helper.cjs`，由助手调用 PowerShell 脚本 `lib/apply.ps1`；PowerShell 等待 DSH 退出，校验并替换文件（替换前自动备份），完成后自动重新启动 DSH。
- **自动备份**：内置数据的替换把原 `app.asar` 与 profile 内文件备份到 `~/.dsh/dsh-cot-cn-constraint/backups/<时间戳>/`；失败时自动回滚。自动翻译把每个被改写文件的原文备份到 `~/.dsh/dsh-cot-cn-constraint/auto/originals/`。
- **离线自包含（内置数据）**：插件包内带有内置原版与中文版文本，以及 `data/manifest.json`（哈希状态机）与 `data/catalog.json`（对照片段），使用内置开关时不依赖 Prompt Backup 目录，也不需要网络。自动翻译模式需要网络（见下文）。

## 安装

本插件面向 **DSH 桌面版 0.3.0-rc.3 / 0.3.0-rc.4（Windows）**，npm 包名为 `dsh-cot-cn-constraint`。

- 通过插件市场 / `plugin_manager install_bundle` 安装本包，或
- 开发时直接把本目录链接进 profile。

安装后重启 DSH（或重新加载插件），左侧栏出现「提示词管理」。升级或改动了 Host 端代码后，需要重启 DSH 让新的 Host 半部分生效。

## 使用

1. 打开左侧栏「提示词管理」。
2. 查看两个全局开关的状态与内容清单（可随时浏览，不需要切换）。
3. 点击「官方提示词中文化」或「第三方插件说明中文化」的全局开关：
   - 所有文件都能识别时直接开始切换；
   - 如果检测到**已变化**（与内置原版、内置译文都不一致）或**缺失**的文件，会弹出确认框列出它们。选择「取消」不会改动任何文件；选择「跳过这些文件并继续」只切换其余可安全处理的文件，完成后全局开关保持「部分开启」；被跳过的文件原样保留。
   - 「部分开启」时：若还有可继续中文化的原版 / 旧版译文，再次点击会继续应用中文化；若剩下的只是已变化 / 缺失 / 译文与原版相同的项，再次点击则是关闭开关，弹窗确认后把已中文化的部分还原为原版。
4. 在内容清单里，每个提示词右侧有单独开关：蓝色表示已中文化，点击只把这一项还原为原版；灰色表示原版，点击只把这一项中文化；「旧版译文」点击后更新为最新译文。已变化、缺失、或内置译文与原版完全相同的项不能单独切换（开关禁用，鼠标悬停有原因）。
5. 在「第三方插件说明中文化」开关右侧打开「自动检测并翻译」（默认关闭）：后台会检测未覆盖的第三方插件说明并翻译，准备好后自动退出 DSH、应用并重启；界面会显示当前阶段、已缓存片段数、已应用条数或错误信息。关闭该开关会还原由自动翻译写入的内容（保留译文缓存）。
6. 重启 DSH 后**新建会话**，新的系统提示词才会生效（旧会话保留历史系统提示词）。
7. 展开「最近执行日志」可查看助手、PowerShell 与 `apply.mjs` 的完整输出与退出码。

> 为什么 rc.3 上会显示「已变化」：内置中文数据基于 DSH 0.3.0-rc.4 的官方文本制作。不同版本之间个别文件文本有差异（例如某个工具说明），其哈希既不同于内置原版也不同于内置译文，状态就是「已变化」。v1.1.0 的全局开关会跳过这些文件并中文化其余文件；这些差异文件的译文需要后续数据更新，当前不会强行覆盖，也不会被自动翻译（自动翻译只针对第三方插件）。

## 自动检测并翻译：范围、流程与限制

这是一个默认关闭、需要联网的补充功能，和内置的静态中文数据相互独立。

### 它检测什么

- 只处理当前 profile `dsh.profile.bundles` 中已启用、`package.json` 含 `dsh.bundle` 或 `dsh.client`、且**不是 `@deepseek-ai/*` 官方包、不是本插件**的第三方插件。
- 只扫描这些插件**实际加载的 Host 入口及其相对导入的模块**（按 `cordis.patch.yml` / `package.json` 的 `exports`/`main` 解析），以及插件包内自带的 `SKILL.md`（技能文档），不扫描 `node_modules` 里的其它库、测试、浏览器 UI 文件。
- 候选文本（启发式、保守过滤）：
  - 对象属性 `description` / `toolDescription` 的英文自然语言字符串字面量（含相邻字符串用 `+` 拼接，或不含插值的模板字符串）——即工具说明、参数说明等；
  - 含 `systemPrompt` 的 Host 模块里，`systemPrompt` 的 `section` / `context` 等注册对象中的 `text` 英文字符串字面量；
  - 第三方插件自带的 `SKILL.md`：按行翻译自然语言段落，Markdown 代码围栏内的内容保持原样。
- 以下内容**不会**被自动翻译：已经是中文的文本；含有 `${...}`、`{{...}}`、`%s` 等占位符的文本；过短、没有自然语言特征、看起来像路径 / 标识符 / URL 的字符串。动态生成的说明（变量、函数、模板插值拼接）也可能检测不到，需要等上游数据更新或人工补丁。
- 已由 `data/manifest.json` 作为 `third-party` 项覆盖的文件**不参与**自动翻译，避免与内置开关冲突。

### 它如何工作

1. 打开「自动检测并翻译」后，Host 在后台扫描（不退出 DSH、不打断当前对话）。
2. 对候选文本逐行/逐句分段，先查本地缓存 `auto/cache.json`；缺失的片段调用翻译。翻译优先使用 DSH 自带的 `translator` 服务（匿名 Bing，失败再试 Google；不使用需要付费/凭据的模型路由）；当前 DSH 没有该服务时，回退到相同的公开匿名端点。每个片段不超过约 3000 字符，带超时与失败记录；失败片段 30 分钟内不重复重试。失败不会影响 DSH 正常运行。
3. 当至少有完整的可用译文时，自动退出 DSH（与手动开关相同的助手流程），在 DSH 离线时把译文写入对应的第三方插件文件（原子替换，写入前备份原文并记录哈希），然后自动重启 DSH。重启后，使用这些插件的新会话会读到中文说明。
4. 每次 Host 启动约 5 秒后自动检查一次：开关仍开启时，会继续翻译还没成功的片段、补翻新安装或更新后的第三方说明；有新译文就再次自动应用并重启。没有新内容时不重启。
5. 关闭「自动检测并翻译」时，如果有由自动翻译改写的文件，会再次退出 DSH、还原这些文件的原始英文并重启。若某文件在此之后被插件更新或外部修改过（当前哈希与自动写入时不一致），**不会覆盖它**，只放弃该文件的还原记录（状态中标记 stale）。
6. 关闭「第三方插件说明中文化」全局开关时，除了还原内置的 5 个第三方文件，也会同时还原自动译文并把自动开关一并关闭（译文缓存保留）。
7. 缓存的译文按片段原文哈希保存，关闭或还原后仍保留；重新打开自动开关时可直接复用缓存，无需再次联网翻译，直到上游文本发生变化。

### 边界与注意事项

- **机器翻译质量有限**：自动模式使用通用机器翻译，技术术语和长段落可能不够准确；它只影响模型读到的说明文字，不改变第三方插件的可执行代码逻辑，但改写的是插件包内的字符串字面量，仍建议在开启前了解这一点。若翻译返回空、与原文相同或不含中文，会被判为失败而不写入。
- **需要网络**：匿名翻译端点不保证长期可用或不被限流；在中国大陆的可用性取决于你的网络。插件不附带任何 API Key。请求只发送识别出的英文说明片段，不发送对话、工具结果、文件或用户数据；翻译端点由 DSH `translator` 或 Bing / Google 的公开匿名翻译接口提供。
- **不是所有第三方说明都能自动识别**：动态拼接、运行时生成、模板插值、占位符文本等会被跳过；自动模式是「尽量覆盖未内置的说明」，不是对所有插件 100% 覆盖的保证。数据仍会随插件版本更新而改进。
- **关闭后立即生效的边界**：自动译文在关闭后需经 DSH 退出→还原→重启才完全恢复英文；重启前已加载到模型上下文里的旧提示不受影响。
- 自动翻译只作用于**第三方插件**，不会翻译官方提示词里已变化 / 未覆盖的英文文本。

### 状态文件

| 文件（位于 `~/.dsh/dsh-cot-cn-constraint/`） | 作用 |
|---|---|
| `settings.json` | 自动开关持久设置 `{ "autoTranslate": true/false }`（默认关闭） |
| `auto-state.json` | 最近一次自动任务的阶段、扫描/翻译/失败数量与中文说明（供面板显示） |
| `auto/cache.json` | 已成功翻译的片段缓存与近期失败记录 |
| `auto/applied.json` | 由自动翻译改写的第三方文件、原/新哈希、条数与原文备份路径 |
| `auto/originals/` | 被自动改写的第三方文件原文备份，用于还原 |
| `apply.log`、`last-result.json` | 助手 / PowerShell / `apply.mjs` 的执行日志与最近一次结果 |
| `backups/<时间戳>/` | 内置开关每次替换前的 `app.asar` 与 profile 文件备份 |

## 工作原理

```
浏览器 (lib/client.js)
   │  GET  /api/dsh-cot-cn-constraint/status | catalog | content | log
   │  POST /api/dsh-cot-cn-constraint/apply { group, target, skipChanged? } 或 { location, path, target }
   │  POST /api/dsh-cot-cn-constraint/auto  { enabled }
   ▼
Host 插件 (lib/host.js)
   │  手动开关：预检 → 有已变化/缺失时返回 needsConfirm（不退出）→ 用户确认后带 skipChanged:true
   │  自动开关：后台扫描/翻译（lib/autotranslate.mjs）→ 有完整译文 → 调度 auto-apply / auto-restore
   │  写 handoff JSON → detached 启动 Electron-node 助手 (lib/helper.cjs)
   ▼
lib/helper.cjs（Electron node 模式，脱离 DSH 后仍存活）
   │  以非 detached 方式启动 powershell.exe
   ▼
lib/apply.ps1（PowerShell 5.1，纯 ASCII）
   │  等待 DSH 主进程退出（必要时 taskkill）→ 等端口释放
   │  按 handoff.operation 运行 lib/apply.mjs（set / set-one / auto-apply / auto-restore）
   │  写结果（含 operation）→ 重新启动 DSH（还原原命令行参数）
   ▼
lib/apply.mjs（Node，无第三方依赖）
   │  asar 头解析 / 重建 / 校验 / 备份 / 回滚 / profile 文件替换
   │  skip-changed 部分应用、set-one 单文件、auto-* 自动译文应用/还原
   ▼
app.asar + profile 文件（第三方插件文件）
```

> 说明：在无控制台的 Host 进程里以 detached 方式直接启动 `powershell.exe` 时，Windows PowerShell 5.1 会立即静默退出，所以需要 `lib/helper.cjs` 这一层助手。

## 数据与补丁制作

- `data/source/<location>/<path>`：原版文本；`data/files/<location>/<path>`：中文版文本。
- `data/source-variants/<sha256>/<location>/<path>`：同一官方文件在其它机器上的合法原版变体（例如早期本地部分译文），由补丁条目的 `alternates` 声明并写入清单的 `sourceVariants`。
- `data/manifest.json` 的 `category`：官方核心使用 `initial-system` / `dynamic-context` / `tool-info` / `skill-guide`；所有 `group: "official"` 且 `location: "profile"` 的选装插件统一归入 `subagent-connectors`。`data/catalog.json` 中该分类带 `optional: true`、`excludeFromAll: true`，供界面与其它消费者识别“独立全部开启”的分类。
- `locale/zh.json`、`locale/en.json`：插件管理器与设置页显示的 `meta.title` / `meta.description`（中文标题为「模型思维链中文约束」）；`package.json` 的 `exports["./locale/*.json"]` 与 `files` 均已包含。
- `data/manifest.json`：每个目标文件的 `sourceSha256`、`sha256`、可选 `previousSha256`、分组与分类。
- `data/catalog.json`：每个文件的对照改动片段（`segments`）。
- `tools/patches/*.json`：翻译补丁（`old` 必须在源文件中恰好出现一次；`new` 为中文）。补丁文件不随包发布，仅用于开发时重建数据。
- `tools/verify-patch.mjs`：校验单个补丁文件；`tools/build.mjs`：从 `data/base.json` + 补丁重建 `data/files`、`data/manifest.json`、`data/catalog.json`。

```powershell
node tools/verify-patch.mjs tools/patches/official-core.json
node tools/build.mjs
npm run check
node --test test/
```

测试说明：`test/data.test.mjs` 校验内置数据；`test/autotranslate.test.mjs` 覆盖自动检测/分段/缓存/应用/还原（不访问网络）；`test/apply-engine.test.mjs` 用合成的 `app.asar` 模拟 DSH rc.3 的不一致场景，验证部分应用、逐项开关和自动译文还原。

## 范围与限制

- 仅面向 **Windows 桌面版**。非桌面版 Host 下所有开关禁用，仍可浏览内容清单。
- 只处理**模型可见的提示文本**：系统提示分节、动态上下文、工具描述与参数说明、技能说明、第三方插件说明；不翻译 UI、日志、错误码、工具结果数据、代码标识符与占位符（自动翻译的启发式过滤见上文）。
- **只提高概率，不做保证**：中文化提示词能增强中文思维链的倾向，但无法保证模型推理全程不出现英文，也不改变模型输出本身。
- `data/` 与 `app.asar` 的哈希状态机一一对应；DSH 更新或文件被外部修改后状态会变为「已变化」。v1.1.0 可跳过已变化项应用其余项，但不会伪造这些文件的译文；需要重新制作/补充补丁并 `tools/build.mjs`。
- 自动翻译是机器翻译，不是人工审校译文；它的质量、网络可用性、匿名端点行为都可能随外部服务变化。
- DSH 版本兼容范围：`>=0.3.0-rc.3 <=0.3.0-rc.4`，即 **v0.3.0-rc.3 与 v0.3.0-rc.4**；其它版本未验证。本机开发环境为 rc.4；rc.3 的不一致场景通过模拟对应哈希状态的合成沙盒验证，未在真实的 rc.3 安装上测试。

## 许可证

MIT
