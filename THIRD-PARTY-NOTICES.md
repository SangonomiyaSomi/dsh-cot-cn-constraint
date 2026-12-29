# 第三方说明

本仓库是正式发行的整合版 `dsh-cot-cn-constraint`（自 v1.4.0 起）。它在原正式版 `dsh-cot-cn-constraint` 的 MIT 基础上并入以下两项第三方开源成果，并保留了各自的版权、许可与来源说明。

自 v1.4.6 起，本插件不再随包提供任何第三方插件说明的内置静态精翻或硬编码分插件开关；旧版精翻的英文原件与其曾应用的中文哈希只作为 `data/legacy-thirdparty/` 迁移素材保留，由可选的「自动检测并翻译」统一接管。`dsh-context` 版本保持 `0.101.2`。

## bowenliang123/dsh-context 0.101.2 — Apache-2.0

- 上游项目：[bowenliang123/dsh-context](https://github.com/bowenliang123/dsh-context)，版本 `0.101.2`（上游发布提交 `f784e60ecfc0676f5843f1aa9b3c0a9d3a25366e`，标签 `v0.101.2`；Apache-2.0）。本仓库自 v1.4.0 起整合 `0.99.1`，v1.4.2 升级至 `0.100.0`，v1.4.3 升级至 `0.100.1`，v1.4.5 升级至 `0.101.2`。
- 上游许可证：Apache License 2.0；许可证全文随构建产物保存在 [`lib/context/LICENSE`](lib/context/LICENSE)，版权、作者与修改声明以该许可和保留的上游文件头为准。
- 上游编译产物中的版权、作者、版本与来源标识保留在 `lib/context/index.js` 与 `lib/client.js` 的文件头。
- 本版修改：重命名打包模块标识以便与本插件同包加载；在宿主外层组合功能的 `apply`、`inject` 与 `Config`；客户端保留上游视图和命令，并入提示词管理、提示词注入与「语言统计」标签；新增语言统计后端。根据长程会话分析，移除原生插件详情页的直接表单注册，将配置入口改为上下文洞察标题栏的「插件设置」自定义弹层，把旧四选一入口改为独立的上下文标签页/语言统计标签页显示开关，并让编队标签页的可见性独立于旧的入口选项。上述客户端改动在 `src/client/index.ts`、`settings.ts`、`placement.ts`、`components/settingsCard.tsx`、`components/contextView.tsx`、新增的 `components/pluginSettingsDialog.tsx`、`components/promptInjectionView.tsx` 与 `cotPromptManager.ts` 中；后端新增 `/api/dsh-cot-cn-constraint/lang-stats` 与本版自有 `/api/dsh-cot-cn-constraint/settings`。上游原有主要功能未删除。
- DSH alpha.1 服务键适配：v1.4.1 曾在本地把两处注入键改为 `remote:desktopFiles`、`remote:session`；上游 `0.100.1` 已用更完整的 `watchRemoteChild` 实现取代该局部做法：只注入 `remote`，按形状读取冒号或点号服务键，并监听 `internal/service` 的激活变化。本版采用上游新实现并移除了本地旧注入改写，不声称该适配仍是本地独有修改。
- 从 `0.100.1` 升级到 `0.101.2`（v1.4.5）：以上游官方 `v0.101.2` 的 `src/` 为新底座，同步上游新版 `scripts/build.ts`、`scripts/localRecoms.ts`、新增的 `scripts/watchLog.mjs`／`watchLog.d.mts`、`package.json` 的引擎与 peer 声明以及 `pnpm-workspace.yaml`，再叠加本地定制。上游 0.101.0 以 DSH `0.4.0-rc.1` 为固定的 `0.4` 稳定基线，带来会话面板与时间线增量色块、压缩预留策略、冷回填、路由响应取消、极端数值与原型链键防护等改进；0.101.1／0.101.2 带来 Delta 详情真实用量、联动悬停、斑马纹、术语统一和 Token Stats 环形图颜色修复。合并时保留本地 4 个新增文件（`cotPromptManager.ts`、`charStatsView.tsx`、`pluginSettingsDialog.tsx`、`promptInjectionView.tsx`）与 9 个上游未变文件的本地定制；对双方均改动的 `contextPanel.tsx`、`fleetView.tsx`、`overviewPanel.tsx` 作语义合并，在 8 个语言包与 `shared/types.ts` 上叠加本地键与类型。随后由 `tools/build-context-experiment.mjs` 用嵌入的 Bun 1.5.0 重新生成并同步 `lib/client.js` 与 `lib/context/index.js`（文件头 `dsh-cot-cn-constraint v0.101.2`）。此前从 `0.100.0` 到 `0.100.1` 的迁移中，`src/client/dshFaces.ts` 与 `src/client/historyPage.ts` 的旧冒号键改写已由上游新实现取代，`contextView.tsx` 保留本地编队标签独立显示的定制。
- 上游构建源代码位于 `experimental/dsh-context/`，`lib/` 与本仓库根 `lib/context/` 等为本地构建产物；自 `0.100.x` 起上游不再发布单独的 TypeScript 声明输出，本插件继续不携带旧版 `lib/context/index.d.ts`。

## ArthurZhu1992/dsh-zh-yayan 1.2.0 — MIT

- 上游项目：[ArthurZhu1992/dsh-zh-yayan](https://github.com/ArthurZhu1992/dsh-zh-yayan)，版本 `1.2.0`，作者 ArthurZhu1992，License：MIT，版权行 `Copyright (c) 2026 ArthurZhu1992`。
- 上游许可证全文逐字保存在 [`experimental/dsh-zh-yayan/LICENSE`](experimental/dsh-zh-yayan/LICENSE)。
- 本版参考并改写其三层提示词注入设计：固定 system 强段 `zh-yayan:strong`、`llm/stream` 尾部临时 user 便签、基于 `session/event` 的每会话语言跟踪和按需【语言纠正】；保留上游 `STRONG_TEXT`、`TRAILING_TEXT`、`TRAILING_TEXT_SHORT`、阈值 0.30、`Symbol.for('dsh.zh-yayan.injectSkip')` 防重入标记、`source.kind = 'zh-yayan-inline'` 与临时便签不落盘原则。上游原始实现的默认形态为 `short`、`stream`、预算 3；本插件自 v1.4.5 起把自身提示词注入的全部设置（含总开关）默认关闭，需用户在面板中按需开启，不再沿用开启型推荐基线。
- 整合修改位于 [`lib/prompt-injection.mjs`](lib/prompt-injection.mjs)（融合重构后的注入引擎）与 [`lib/experimental-settings.mjs`](lib/experimental-settings.mjs)（自有白名单热设置）、`experimental/dsh-context/src/client/components/promptInjectionView.tsx`（设置与机制说明）：新增尾部 60 语言信号守卫、24 步滚动纠正预算、总开关与策略开关、强化的整段技术规划中文纠正文案，以及内置在实验主界面的设置页。v1.4.5 将全部六项注入设置（总开关、尾部提醒、中性便签、尾部守卫、滚动预算、纠正预算）默认设为关闭／0，在界面顶部加入「默认全部关闭，请按需开启」提示，并把原「恢复推荐设置」改为「恢复默认（全部关闭）」。本版没有更改上游独立安装包；其上游 `client.js` 原生插件详情页/设置卡片形式未照搬，而是按用户要求合入「提示词注入」标签。
- 上述 MIT 许可允许使用、复制、修改、合并、发布、分发、再许可及销售，条件是保留版权与许可声明。上游原始实现的任何著作权属于 ArthurZhu1992；整合新增/改动及可能的错误由本版维护者承担，不表示上游作者对本合并版背书。

本版不改变 `dsh-cot-cn-constraint` 原仓库的 MIT 许可证。
