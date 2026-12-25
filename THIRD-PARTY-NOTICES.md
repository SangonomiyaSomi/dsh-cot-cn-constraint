# 第三方说明

本仓库是正式发行的整合版 `dsh-cot-cn-constraint`（自 v1.4.0 起）。它在原正式版 `dsh-cot-cn-constraint` 的 MIT 基础上并入以下两项第三方开源成果，并保留了各自的版权、许可与来源说明。

## bowenliang123/dsh-context 0.100.0 — Apache-2.0

- 上游项目：[bowenliang123/dsh-context](https://github.com/bowenliang123/dsh-context)，版本 `0.100.0`（上游提交 `10ff0db721fcdb12f62390be9f6149a181849394`，标签 `v0.100.0`；Apache-2.0）。本仓库自 v1.4.0 起整合 `0.99.1`，v1.4.2 将嵌入部分升级至 `0.100.0`。
- 上游许可证：Apache License 2.0；许可证全文随构建产物保存在 [`lib/context/LICENSE`](lib/context/LICENSE)，版权、作者与修改声明以该许可和保留的上游文件头为准。
- 上游编译产物中的版权、作者、版本与来源标识保留在 `lib/context/index.js` 与 `lib/client.js` 的文件头。
- 本版修改：重命名打包模块标识以便与本插件同包加载；在宿主外层组合功能的 `apply`、`inject` 与 `Config`；客户端保留上游视图和命令，并入提示词管理、提示词注入与「语言统计」标签；新增语言统计后端。根据长程会话分析，移除原生插件详情页的直接表单注册，将配置入口改为上下文洞察标题栏的「插件设置」自定义弹层，把旧四选一入口改为独立的上下文标签页/语言统计标签页显示开关。上述客户端改动在 `src/client/index.ts`、`settings.ts`、`placement.ts`、`components/settingsCard.tsx`、新增的 `components/pluginSettingsDialog.tsx`、`components/promptInjectionView.tsx` 与 `cotPromptManager.ts` 中；后端新增 `/api/dsh-cot-cn-constraint/lang-stats` 与本版自有 `/api/dsh-cot-cn-constraint/settings`。此外，v1.4.1 为 DSH `0.4.0-alpha.1` 将两处关联键迁移为 `remote:desktopFiles`、`remote:session`。上游原有主要功能未删除。
- 从 `0.99.1` 升级到 `0.100.0`：以上游 `v0.100.0` 的 `src/` 为新底座，通过三方合并叠加 28 个本地修改或新增文件，仅 `src/client/index.ts` 的 import 冲突需人工解决（保留上游 `installFallbackStyles` 与本地自定义入口注册，不恢复已被本地改版移除的原生侧边栏入口）。上游 0.100.0 将构建迁移至 Bun（`scripts/build.ts`）；本仓库同步其构建脚本、依赖清单与锁文件，再由 `tools/build-context-experiment.mjs` 重建并同步 `lib/client.js` 与 `lib/context/index.js`。本地定制的语言统计、提示词注入视图、统一设置弹层、热设置以及 DSH alpha.1 关联键适配均保留。
- 上游构建源代码位于 `experimental/dsh-context/`，`lib/` 与本仓库根 `lib/context/` 等为本地构建产物；`0.100.0` 起上游不再发布单独的 TypeScript 声明输出，本插件同步移除旧版残留的 `lib/context/index.d.ts`。

## ArthurZhu1992/dsh-zh-yayan 1.2.0 — MIT

- 上游项目：[ArthurZhu1992/dsh-zh-yayan](https://github.com/ArthurZhu1992/dsh-zh-yayan)，版本 `1.2.0`，作者 ArthurZhu1992，License：MIT，版权行 `Copyright (c) 2026 ArthurZhu1992`。
- 上游许可证全文逐字保存在 [`experimental/dsh-zh-yayan/LICENSE`](experimental/dsh-zh-yayan/LICENSE)。
- 本版参考并改写其三层提示词注入设计：固定 system 强段 `zh-yayan:strong`、`llm/stream` 尾部临时 user 便签、基于 `session/event` 的每会话语言跟踪和按需【语言纠正】；保留上游 `STRONG_TEXT`、`TRAILING_TEXT`、`TRAILING_TEXT_SHORT`、默认阈值 0.30、`Symbol.for('dsh.zh-yayan.injectSkip')` 防重入标记、`source.kind = 'zh-yayan-inline'` 与临时便签不落盘原则，初始基线为其默认 `short`、`stream`、预算 3。
- 整合修改位于 [`lib/prompt-injection.mjs`](lib/prompt-injection.mjs)（融合重构后的注入引擎）与 [`lib/experimental-settings.mjs`](lib/experimental-settings.mjs)（自有白名单热设置）、`experimental/dsh-context/src/client/components/promptInjectionView.tsx`（设置与机制说明）：新增尾部 60 语言信号守卫、24 步滚动纠正预算、总开关与策略开关、强化的整段技术规划中文纠正文案，以及内置在实验主界面的设置页。本版没有更改上游独立安装包；其上游 `client.js` 原生插件详情页/设置卡片形式未照搬，而是按用户要求合入「提示词注入」标签。
- 上述 MIT 许可允许使用、复制、修改、合并、发布、分发、再许可及销售，条件是保留版权与许可声明。上游原始实现的任何著作权属于 ArthurZhu1992；整合新增/改动及可能的错误由本版维护者承担，不表示上游作者对本合并版背书。

本版不改变 `dsh-cot-cn-constraint` 原仓库的 MIT 许可证。
