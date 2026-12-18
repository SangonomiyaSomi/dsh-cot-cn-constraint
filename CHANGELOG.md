# Changelog

## 1.0.0 — 2026-12-18

`dsh-cot-cn-constraint` 的首个正式发布（提示词中文约束 / 侧栏入口「提示词管理」）。

- **定位**：把模型可见的提示词、动态注入的上下文、技能说明、工具说明以及第三方插件说明替换为中文，提高模型思维链保持中文的概率；不能保证推理中途不会突然跳到英文。
- 左侧栏「代码评审」下方新增「提示词管理」入口（`sidebar.panellist`，order 25）。
- 两个开关：官方提示词中文化（89 个文件）/ 第三方插件说明中文化（5 个文件）。切换后由脱离进程的助手调用 PowerShell 脚本完成校验与替换，并自动重启 DSH。
- 替换前自动备份到 `~/.dsh/dsh-cot-cn-constraint/backups/`，失败自动回滚；哈希状态机识别「原版 / 中文 / 旧版译文 / 已变化 / 缺失」。
- 内容清单：分组、分类、中英对照片段、完整原文、完整译文；另有最近执行日志与最近结果。
- 覆盖范围：官方初始系统提示词、动态上下文、工具信息（含参数说明）、技能说明（含 SDK 预设与技能文档）；第三方 `dsh-win-pwsh7`、`billion-context`、`dsh-pet` 等插件说明。
- 离线自包含：插件包内带原版与中文版文本，不依赖 Prompt Backup 目录。
- 兼容声明：`engines.dsh` 为 `>=0.3.0-rc.3 <=0.3.0-rc.4`（Windows 桌面版）。
- 修复：点击开关后 DSH 未能退出/重启。根因是 Host 直接 detached 启动 `powershell.exe` 时，Windows PowerShell 5.1 在无控制台父进程下会立即静默退出；现改为 detached 启动 Electron-node 助手（`lib/helper.cjs`），由助手以非 detached 方式运行 `lib/apply.ps1`（与 `dsh-desktop-power-menu` 的做法一致）。

## 历史

- 更名前尝试过基于 `llm/stream` 钩子翻译模型请求的早期方案，该方案未被采用，对应的旧发布已全部撤回。
