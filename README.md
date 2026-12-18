# dsh-cot-cn-constraint

**提示词中文约束**（侧栏入口：**提示词管理**）—— 给 DeepSeek Harness 的提示词做中文化 / 还原的插件。

> **它能做什么、不能做什么**
>
> 本插件把模型能看到的**提示词、动态注入的上下文、技能说明、工具说明**，以及第三方插件注入到上下文中的说明文本，**替换为中文**，让模型在中文语境中思考，从而**提高**模型思维链（Chain of Thought）保持中文的**概率**。
>
> 它**不能保证**模型推理中途绝不会突然跳到英文。模型是否、何时切换语言由模型自身决定，中文提示词只能影响这种倾向，不是硬性约束；对语言一致性要求极高的场合，请把本插件当作提高概率的手段，而不是确定性保证。

在左侧栏「代码评审」下方新增入口「提示词管理」，提供两个开关、全部内容清单和最近执行日志。

## 定位与原理

- 模型生成思维链时会受输入语言与上下文的影响。当系统提示词、动态上下文、工具与技能说明都是英文时，模型更容易顺势用英文推理；把它们统一成中文，可以减少英文提示的「语言牵引」，让中文思维链更可能持续下去。
- 本插件只做**输入侧的中文语境提示**：不拦截、不改写模型的输出，也不改变解码或采样策略。因此它提高的是概率，而不是保证全程中文。

## 功能

- **官方提示词中文化**：官方初始系统提示词、动态注入的上下文、工具信息、技能说明（`app.asar` 内的官方包与 profile 内的官方插件）。
- **第三方插件说明中文化**：第三方插件注入到模型上下文中的说明文本（如 `dsh-win-pwsh7`、`billion-context`、`dsh-pet` 等）。
- **内容清单**：分组、分类列出每个文件，每个文件提供「中英对照」「完整原文」「完整译文」三个页签。当前版本共收录 94 个文件：官方 89 个（初始系统提示词 16、动态上下文 26、工具信息 37、技能说明 10），第三方 5 个（插件说明 1、动态上下文 4）。
- **执行方式**：点击开关后，插件先做预检，再以脱离 DSH 进程的方式启动 Electron-node 助手 `lib/helper.cjs`，由助手调用 PowerShell 脚本 `lib/apply.ps1`；PowerShell 等待 DSH 退出，校验并替换文件（替换前自动备份），完成后自动重新启动 DSH。
- **自动备份**：替换前把原 `app.asar` 与 profile 内文件备份到 `~/.dsh/dsh-cot-cn-constraint/backups/<时间戳>/`；失败时自动回滚。日志与最近结果位于 `~/.dsh/dsh-cot-cn-constraint/`（`apply.log`、`last-result.json`）。
- **离线自包含**：插件包内带有原版与中文版两份文本，以及 `data/manifest.json`（哈希状态机）与 `data/catalog.json`（对照片段），运行时不依赖 Prompt Backup 目录。

## 安装

本插件面向 **DSH 桌面版 0.3.0-rc.3 / 0.3.0-rc.4（Windows）**，npm 包名为 `dsh-cot-cn-constraint`。

- 通过插件市场 / `plugin_manager install_bundle` 安装本包，或
- 开发时直接把本目录链接进 profile。

安装后重启 DSH（或重新加载插件），左侧栏出现「提示词管理」。

## 使用

1. 打开左侧栏「提示词管理」。
2. 查看两个开关的状态与内容清单（可随时浏览，不需要切换）。
3. 打开/关闭任一开关：DSH 会退出，助手调用 PowerShell 校验并替换文件，然后自动重启 DSH。
4. 重启后**新建会话**，新的系统提示词才会生效（旧会话保留历史系统提示词）。
5. 展开「最近执行日志」可查看助手、PowerShell 与 `apply.mjs` 的完整输出与退出码。

> 首次切换前，若 DSH 打过补丁，原版与官方文本会不一致的状态会显示为「已变化」并禁用开关；这是为了防止覆盖未知内容。

## 工作原理

```
浏览器 (lib/client.js)
   │  GET  /api/dsh-cot-cn-constraint/status | catalog | content | log
   │  POST /api/dsh-cot-cn-constraint/apply { group, target }
   ▼
Host 插件 (lib/host.js)
   │  预检状态 → 写 handoff JSON → detached 启动 Electron-node 助手 (lib/helper.cjs)
   ▼
lib/helper.cjs（Electron node 模式，脱离 DSH 后仍存活）
   │  以非 detached 方式启动 powershell.exe
   ▼
lib/apply.ps1（PowerShell 5.1，纯 ASCII）
   │  等待 DSH 主进程退出（必要时 taskkill）→ 等端口释放
   │  用 node 运行 lib/apply.mjs --mode set --group <g> --target <zh|source> --json
   │  写结果 → 重新启动 DSH（还原原命令行参数）
   ▼
lib/apply.mjs（Node，无第三方依赖）
   │  asar 头解析 / 重建 / 校验 / 备份 / 回滚 / profile 文件替换
   ▼
app.asar + profile 文件
```

> 说明：在无控制台的 Host 进程里以 detached 方式直接启动 `powershell.exe` 时，Windows PowerShell 5.1 会立即静默退出，所以需要 `lib/helper.cjs` 这一层助手。

## 数据与补丁制作

- `data/source/<location>/<path>`：原版文本；`data/files/<location>/<path>`：中文版文本。
- `data/manifest.json`：每个目标文件的 `sourceSha256`、`sha256`、可选 `previousSha256`、分组与分类。
- `data/catalog.json`：每个文件的对照改动片段（`segments`）。
- `tools/patches/*.json`：翻译补丁（`old` 必须在源文件中恰好出现一次；`new` 为中文）。补丁文件不随包发布，仅用于开发时重建数据。
- `tools/verify-patch.mjs`：校验单个补丁文件；`tools/build.mjs`：从 `data/base.json` + 补丁重建 `data/files`、`data/manifest.json`、`data/catalog.json`。

```powershell
node tools/verify-patch.mjs tools/patches/official-core.json
node tools/build.mjs
```

## 范围与限制

- 仅面向 **Windows 桌面版**。非桌面版 Host 下开关禁用，仍可浏览内容清单。
- 只处理**模型可见的提示文本**：系统提示分节、动态上下文、工具描述与参数说明、技能说明、第三方插件说明；不翻译 UI、日志、错误码、工具结果数据、代码标识符与占位符。
- **只提高概率，不做保证**：中文化提示词能增强中文思维链的倾向，但无法保证模型推理全程不出现英文，也不改变模型输出本身。
- `data/` 与 `app.asar` 的哈希状态机一一对应；DSH 更新或文件被外部修改后状态会变为「已变化」，需要重新制作补丁并 `tools/build.mjs`，不要强行覆盖。
- DSH 版本兼容范围：`>=0.3.0-rc.3 <=0.3.0-rc.4`，即 **v0.3.0-rc.3 与 v0.3.0-rc.4**；其它版本未验证。

## 许可证

MIT
