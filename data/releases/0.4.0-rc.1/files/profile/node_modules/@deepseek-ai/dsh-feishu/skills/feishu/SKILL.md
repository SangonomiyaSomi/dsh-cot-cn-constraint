---
name: feishu
description: "飞书（Feishu）与 Lark：通过内置的 lark-cli 使用文档和知识库、Base、表格、幻灯片、云盘文件、消息和群聊、日历、视频会议和妙记、任务、审批、邮件、通讯录、OKR、考勤、事件，以及该 CLI 的应用配置与登录。进行任何飞书或 Lark 任务前先加载本技能；它索引了各项指南以及打开它们的方式。"
---

# DSH 中的飞书

在面向用户的回复中，请把这项集成称为飞书插件（中文写作 飞书插件）。请在 Host Shell 中按当前 runtime context 给出的绝对路径运行 `lark-cli`，不要直接按名称运行；DSH 安装的是本插件固定的版本。它使用与用户自己终端共享的默认 lark-cli 配置和登录状态，因此除非用户要求，不要删除、切换或退出应用或 profile。

当命令报告缺少应用配置或登录时，先请用户在「插件」中的飞书插件页面连接飞书。只有当用户要求在本次对话中完成时，才打开 lark-shared 指南并自行执行其中的配置和认证流程。绝不索取或输出应用密钥或令牌。

保存登录状态的命令（例如 `auth login --device-code` 和 `config init`）会写入工作区之外，而且即使保存被拒绝也会消耗其一次性授权：首次尝试时，请将 Shell 工具的 `sandbox_permissions` 设为能写工作区之外的最窄模式，并填写 `justification`。其他命令在现有沙箱中运行，只有凭据、锁、日志或缓存写入被拒绝时才设置 `sandbox_permissions`。

不要安装另一个 lark-cli，也不要运行 `lark-cli update`。

## 指南

- `lark-approval`: 飞书审批：列出并处理审批任务、查询审批实例、搜索可发起的审批定义并发起原生审批实例；不属于审批的待办归 `lark-task`。
- `lark-apps`: 妙搭（Spark）应用开发与托管：创建应用、本地或云端开发、设计 mockup 和原型、部署与发布，以及管理日志、指标、环境变量、协作者、角色和自动化触发器；适用于 `/app/app_xxx` 和 `/page/<token>` 链接，以及由 `*.feishuapp.com` 提供服务的应用。
- `lark-attendance`: 飞书考勤：读取自己的打卡记录。
- `lark-base`: 飞书 Base（多维表格）：数据表、字段、记录、视图、统计、公式、表单、仪表盘、BaseApp 页面、工作空间、工作流、角色和模板；适用于 `/base/` 和 `/app/` 链接。
- `lark-calendar`: 飞书日历：查看、搜索、创建和更新日程，管理参会人，查询空闲/忙碌状态和建议时间，预订会议室；过去的视频会议归 `lark-meeting`，待办归 `lark-task`。
- `lark-contact`: 飞书通讯录：将姓名或邮箱解析为 `open_id`，按 `open_id` 查询用户，搜索你可见的机器人和智能体；部门树需要使用原生 OpenAPI。
- `lark-doc`: 飞书文档与知识库文档：读取、创建和编辑文档，插入或下载图片附件，以及处理思维笔记；按文档 URL 或 token 路由，包括 `doubao.com` 的 `/docx/` 和 `/wiki/` 链接；`/page/<token>` 链接是妙搭应用，归 `lark-apps`。
- `lark-drive`: 飞书云盘：文件和文件夹、上传和下载、复制、移动、删除、元数据、权限、评论、订阅、标题、版本、密级标签，以及将本地 Word、Markdown、Excel、CSV、PPTX 或 `.base` 文件导入为飞书文档。
- `lark-event`: 飞书实时事件：以 NDJSON 订阅并消费消息、审批、任务、会议、妙记、白板和云盘评论事件，并支持面向作为子进程运行的智能体的有界运行。
- `lark-im`: 飞书消息：发送和回复消息、搜索聊天记录、管理群聊和群成员、传输图片和文件、表情回复、加急通知、置顶消息流、互动卡片和卡片回调。
- `lark-mail`: 飞书邮箱：起草、发送、回复、转发、读取和搜索邮件，以及管理文件夹、标签、邮件联系人、新邮件监听和收件箱规则；仅用于邮件意图。
- `lark-markdown`: 飞书 Markdown 文件：查看、创建、上传、编辑和比对飞书中的原生 Markdown 文件，包括将远端版本与本地草稿进行比较。
- `lark-meeting`: 飞书视频会议：会议记录及妙记、转写等产物，妙记的搜索、上传、下载和编辑，机器人参会，实时会议内容和会中聊天；日程、空闲/忙碌和会议室归 `lark-calendar`。
- `lark-note`: 指向 `lark-meeting` 的别名；仅当用户或配置提到它时才打开。
- `lark-okr`: 飞书 OKR：查看和编辑周期、目标、关键结果、对齐关系、指标和进度记录。
- `lark-openapi-explorer`: 飞书原生 OpenAPI 探索：当没有其他指南或已注册命令适用时，查找并调用 CLI 未封装的 OpenAPI 端点。
- `lark-shared`: lark-cli 配置与认证：登录、状态和登出，用户身份与机器人身份，业务域权限，缺失的 scope，撤销授权，以及 `_notice` JSON。
- `lark-sheets`: 飞书表格：创建和编辑电子表格、工作表和行列结构、单元格值、公式、样式、图表、透视表、条件格式、筛选，以及 Excel 或 CSV 导入导出；Base 归 `lark-base`，在云盘中搜索表格归 `lark-drive`。
- `lark-skill-maker`: 创建自定义 lark-cli 技能，用于封装飞书 API 操作或多步流程。
- `lark-slides`: 飞书幻灯片：创建演示文稿、读取幻灯片内容，以及创建、删除、读取或部分替换页面；文档中的白板归 `lark-whiteboard`。
- `lark-task`: 飞书任务：创建和更新任务及其状态、子任务、任务清单、负责人、附件和任务智能体。
- `lark-whiteboard`: 飞书文档中的白板：将白板导出为图片或原始节点，并以多种格式更新其内容。
- `lark-wiki`: 飞书知识库：知识空间、空间成员、节点层级，以及整理文档和快捷方式；适用于 `/wiki/` 链接，而文档内容归 `lark-doc`。
- `lark-workflow-meeting-summary`: 将某个日期范围内的会议妙记收集为结构化报告的工作流。
- `lark-workflow-standup-report`: 将日历日程和未完成任务汇总为当天或当周总结的工作流。

## 打开指南

这些指南属于 lark-cli，不是技能：请在 Host Shell 中用 `lark-cli skills read <name>` 打开，不要使用 skill 工具。

指南引用的文件（例如 `references/...`）用 `lark-cli skills read <name> <relative-path>` 读取。对另一个指南的引用（例如 `../lark-foo/...`）用同样的命令但去掉开头的 `../`：`lark-cli skills read lark-foo/...`。
