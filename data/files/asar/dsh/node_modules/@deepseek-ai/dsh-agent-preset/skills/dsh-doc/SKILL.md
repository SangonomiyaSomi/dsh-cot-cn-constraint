---
name: dsh-doc
description: 当任务需要关于 DeepSeek Harness (DSH) 本身的事实时使用，例如运行中安装的某个功能、设置、插件、智能体预设、工具或 Cordis API 如何工作；当用户要求设计、审查、构建、安装、启用或调试 DSH 插件、bundle、MCP 连接、智能体预设、插件图标或详情页，或 DSH 工具定义或技能时；以及将插件或 profile 升级到更新的 DSH 发行版时。加载它不授予更改文件或 profile 的权限。
---

# DeepSeek Harness 文档

回答关于 DSH 的问题时，请依据已安装版本的文档和源码，而不是记忆，并通过安装在当前 profile 中的 bundle 扩展 DSH。

加载本技能并不授权更改。只有当用户要求更改 DSH 或其 profile 时，才写入 bundle 文件、运行变更性的 `plugin_manager` 操作（例如安装、启用、禁用或移除），或更改预设。对于问题、设计或审查，只读查询仍然可用，包括在工具权限范围内的 `list_plugins` 和 `list_bundles`；请汇报发现，并保持文件和 profile 不变。如果对图像、小组件或装饰的请求并不以 DSH 为目标（例如其 Web UI 或 profile），那它就不是对 DSH 插件的请求；请交付任务所需的普通产物。

## 按此顺序查找事实

1. 运行时检查（当 `cordis_inspect` 在你的工具中时）：精确的 Service 方法和 Event 模式、已挂载插件的 Config schema 和 `packageDir`、此智能体可调用的工具，以及实时 Client Slots 和主题 token。
2. 已安装的文档和包源码，按 `references/locate-docs.md` 所述定位。
3. 当答案依赖于既无法检查也无法读取的实时 API 时，说明哪些内容仍未验证。不要为了获得工具而更改预设或 profile。

## 接下来阅读

以下文件位于本技能的基础目录中（`skill` 工具已报告该目录），该表是完整列表：不要枚举该目录。使用文件读取工具读取它们，使用文件写入工具将副本写入工作区，并通过读回副本来验证。在 Desktop 中，该目录位于 `app.asar` 内，文件读取工具以及 `references/locate-docs.md` 所述的运行时可打开它；`ls`、`cat`、`cp`、`cmp` 等原生实用工具、glob 和搜索工具、来自 `PATH` 的 `node` 以及 pnpm 对它都会失败。绝不要原地安装模板或对模板做语法检查；先把其内容复制到工作区。

| 任务 | 文件 |
|---|---|
| 查找已安装版本的文档和包源码 | `references/locate-docs.md` |
| 构建、安装、启用或调试插件或 bundle | `references/plugin-development.md` |
| Bundle 清单、locale 资源、详情文档、图标、安装、Host 导出与 Config | `references/host-plugin.md` |
| 读取运行中的 DSH 版本；声明 `engines.dsh` | `references/dsh-version.md` |
| Bundle 描述、可选的单图详情、locale 路径与预览验证 | `references/plugin-details.md` |
| 保存插件配置或凭据 | `references/configuration.md` |
| Web UI：Client 清单、模块加载器、slot 注册 | `references/ui-plugin.md` |
| 通过仅含配置的 bundle 连接 MCP 服务器 | `references/mcp-bundle.md` |
| 选择扩展点、上下文和状态机制 | `references/practices.md` |
| 在 UI 操作与智能体工具之间共享应用操作 | `references/user-actions.md` |
| 验证页面或面板、评审其用户体验，或在不控制浏览器的情况下工作 | `references/verification.md` |
| 绘制图标和特色图像 | `references/artwork.md` |
| 创建、更改或迁移智能体预设；选择 Host 或预设放置位置 | `references/compositions.md` |
| 将插件或 profile 升级到更新的 DSH 发行版 | `references/upgrading.md` |
| Loader 补丁方言 | `references/composition-reference.md` |
| 可安装的插件包，每个包组一张表 | `references/packages.md` |
| 编写 DSH 工具定义、技能或多步骤工作流 | `references/tool-design.md` |
| UI 插件模板 | `templates/decoration/package.json`, `templates/decoration/cordis.patch.yml`, `templates/decoration/index.js`, `templates/decoration/client.js`, `templates/decoration/locale`, `templates/decoration/docs/DETAIL.md`, `templates/decoration/docs/preview.svg`, `templates/decoration/icon.svg` |
| MCP bundle 模板 | `templates/mcp/package.json`, `templates/mcp/cordis.patch.yml`, `templates/mcp/locale`, `templates/mcp/docs/DETAIL.md`, `templates/mcp/docs/preview.svg`, `templates/mcp/icon.svg` |

对于运行中的版本拒绝加载的已安装插件，请加载 `dsh-upgrade-plugin` 技能；它决定修复方案，并读取此处的 `references/upgrading.md` 和 `references/dsh-version.md`。
