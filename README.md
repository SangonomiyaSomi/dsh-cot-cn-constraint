# dsh-cot-cn-constraint

用于 DeepSeek Harness Desktop 的**模型思维链中文约束**插件（包名 `dsh-cot-cn-constraint`，侧栏入口：**提示词管理**），给提示词做中文化 / 还原。当前版本 **1.2.0**。

> **它能做什么、不能做什么**
>
> 模型生成思维链时会受输入语言与上下文的影响。当系统提示词、动态上下文、工具与技能说明都是英文时，模型更容易顺势用英文推理；把它们统一成中文，可以减少英文提示的「语言牵引」，让中文思维链更可能持续下去。
> 
> 本插件把模型能看到的**提示词、动态注入的上下文、技能说明、工具说明、自动化任务/会话续跑/目标续轮/后台任务等运行时执行请求与提醒**，以及第三方插件注入到上下文中的说明文本，**替换为中文**，让模型在中文语境中思考，从而**提高**模型思维链（Chain of Thought）保持中文的**概率**。
>
> 它**不能保证**模型推理中途绝不会突然跳到英文。模型是否、何时切换语言由模型自身决定，中文提示词只能影响这种倾向，不是硬性约束，实测一旦工具用多了，代码写多了，还是会跳会英文，尝试多种方法均告失败；对语言一致性要求极高的场合，请把本插件当作提高概率的手段，而不是确定性保证。
> 
> 本插件只做**输入侧的中文语境提示**：不拦截、不改写模型的输出，也不改变解码或采样策略。

## 界面预览

以下截图取自实际运行的提示词管理面板，已裁去左侧会话栏，不含个人会话内容。

![提示词管理总览：官方核心提示词、第三方说明与自动翻译开关、选装分类](assets/screenshots/01-prompt-manager-overview.png)

*总览：官方核心提示词与第三方说明可分别开关；选装分类独立管理；逐项列表与当前译文状态。*

![官方预设中英对照：左侧文件列表，右侧逐段差异](assets/screenshots/02-official-prompt-comparison.png)

*每个官方预设都保留原文、完整译文与逐段中英对照，可查看具体改动了哪里。*

![第三方提示词中英对照：自动检测并翻译，记录文件片段与缓存](assets/screenshots/03-third-party-auto-translation.png)

*第三方说明自动检测翻译：保留代码、命令与标识符，可逐文件核对并一键还原。*

## 安装

- 在 DSH 中：打开插件页 → 点击`添加插件` → 键入 `dsh-cot-cn-constraint` → 点击`安装`。
- 在 PowerShell 安装
```powershell
dsh plugin --profile desktop add dsh-cot-cn-constraint
```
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

## 版本更新

各版本的更新内容与安装方式见 [GitHub Releases](https://github.com/SangonomiyaSomi/dsh-cot-cn-constraint/releases)。

## 许可证

MIT
