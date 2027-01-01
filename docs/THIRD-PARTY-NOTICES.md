# 第三方说明

本文件说明当前 `alpha` 分支测试预览 `dsh-cot-cn-constraint@1.4.9` 实际随包使用的第三方开源成果，并保留已移除组件的历史来源记录。本仓库原有代码继续以 MIT 许可证发布。

> **内嵌 dsh-context 尚未进入正式移除：当前只在 `alpha` 测试预览 `v1.4.9` 中移除**。误以 `v1.4.8` 发布的构建已于 2027-01-01 撤回，`main` 已恢复为 `v1.4.7`；正式版 v1.4.7 仍保留原有 dsh-context 能力。测试预览包中不再包含 dsh-context 的源代码、编译产物、许可证文件或运行时依赖，原来的 `experimental/`、`lib/context/` 与相关构建脚本均已删除。旧版 `v1.4.0`–`v1.4.7` 曾整合 dsh-context，其历史记录与致谢保留在本文件下方；如需上下文洞察，请在对应 profile 独立安装官方 [bowenliang123/dsh-context](https://github.com/bowenliang123/dsh-context)（Apache-2.0）。测试预览仅通过 GitHub Pre-release 手动分发，不发布 npm。

## 当前随包使用：ArthurZhu1992/dsh-zh-yayan 1.2.4 — MIT

- 上游项目：[ArthurZhu1992/dsh-zh-yayan](https://github.com/ArthurZhu1992/dsh-zh-yayan)，版本 `1.2.4`，上游主分支提交 `2d23cc1f60eeab3706b7017731d686fc15dced39`，作者 ArthurZhu1992，License：MIT，版权行 `Copyright (c) 2026 ArthurZhu1992`。
- 上游许可证全文逐字保存在 [`src/prompt-injection/dsh-zh-yayan/LICENSE`](../src/prompt-injection/dsh-zh-yayan/LICENSE)。上游 `index.js`（Host 引擎）与 `client.js`（上游设置面板原文）随源码目录保留；`upstream-package.json` 是上游 `package.json` 元数据快照；`tools/selftest.mjs` 与 `tools/fixtures/` 是上游回归自测与原版语料（用于核对直接采用的引擎行为）。
- **本版直接使用上游源码实现提示词注入**，不再自行维护早期基于 1.2.0 的改写引擎、尾部守卫或 24 步滚动预算：
  - 运行时直接导入 [`src/prompt-injection/dsh-zh-yayan/index.js`](../src/prompt-injection/dsh-zh-yayan/index.js)，由其注册固定 system 强段 `zh-yayan:strong@10250`、监听 `llm/stream` 在克隆的 `messages` 末尾追加临时 `system` 消息，并用 `session/event` 驱动每会话 tracker（`detectV2`/`detectV4`、`auto` 自适应状态机、短锚/完整中性/纠正文案、显式英文请求暂停、fail-open 与防重入标记）。
  - 本地对 `index.js` 的修改仅两处，并在文件头注明：① `apply(ctx, config)` 支持函数式热设置读取器，每次事件读取最新设置；普通配置对象调用维持上游语义；② 增加本插件总开关 `promptInjection`（本插件缺省 `on`，普通对象未提供时同样按上游默认启用，原版自测通过）。在界面关闭总开关并保存后，`zh-yayan:strong` 返回空文本、`llm/stream` 原样透传；开启时上游全部行为原样执行。
  - 本插件自有设置字段为 `promptInjection`、`trailingReminder`、`trailingNeutral`、`maxPerTurn`、`stableAnchorEvery`，热设置由 [`lib/experimental-settings.mjs`](../lib/experimental-settings.mjs) 保存并由本插件 `/api/dsh-cot-cn-constraint/settings` 读写；**默认沿用上游推荐设置**：`promptInjection=on`、`trailingNeutral=auto`、`trailingReminder=stream`、`maxPerTurn=3`、`stableAnchorEvery=3`。可以在面板中逐项调低或关闭并保存；从未保存设置的全新 profile 首次启动即启用推荐设置，而保存过的偏好（包括全部关闭）继续生效。
  - [`lib/prompt-injection.mjs`](../lib/prompt-injection.mjs) 只是再导出上游引擎与版本元数据的薄适配层；注入逻辑不在该文件重复实现。
  - [`src/client/promptInjectionView.tsx`](../src/client/promptInjectionView.tsx) 的模式卡片、CSS 视觉元素与界面文案（中性便签 auto/short/full/off 的描述、token 估算、预览规则等）直接改写自上游 `client.js`（MIT）；布局与数据接入按本插件需要调整：改为从自有 `/settings` 读写（保留草稿/放弃/保存交互）、总开关与「三层机制」说明，并按用户要求左侧仅「注入控制」、右侧「三层机制」与预览。默认值与上游推荐一致（开启、auto、stream、3、3），面板本身只称「推荐设置」，不显示上游项目名、版本或来源署名。
- 上述 MIT 许可允许使用、复制、修改、合并、发布、分发、再许可及销售，条件是保留版权与许可声明。上游原始实现的著作权属于 ArthurZhu1992；本插件的热设置/总开关适配、面板布局与任何相关错误由本插件维护者承担，不代表上游作者背书。上游独立插件与本插件可并存，但两者同时启用注入会造成重复，请只保留一个。

## 独立 dsh-context 与语言统计

- 当前 `alpha` 分支的 `v1.4.9` 测试预览不包含 dsh-context 的任何代码、构建产物、许可证文件或运行时依赖；计划在下一个正式版发布后完成正式移除，正式版完成之前 `main` 的 v1.4.7 不受影响。
- 「语言统计」页采用 dsh-context 仪表板风格的视觉重做（[`src/client/charStatsView.tsx`](../src/client/charStatsView.tsx)），属于本插件独立实现；数据由本插件 `/lang-stats` 接口提供，没有复用 dsh-context 的组件、样式表、Store 或服务。
- 若用户在 profile 中另行安装独立 `dsh-context`（例如 `0.101.3`，Apache-2.0），其许可证与使用条件以该独立包为准；本插件的 `/placement` 只读取其 `package.json` 判断是否安装，用于把「语言统计」放在其「上下文」页左边。dsh-context 归原作者 bowenliang123 所有，本插件不是其官方整合发行版。

## 历史记录：bowenliang123/dsh-context（v1.4.0–v1.4.7 曾整合；计划在下一个正式版后正式移除）

- 整合期间使用过的版本：`0.99.1`（v1.4.0–v1.4.1）、`0.100.0`（v1.4.2）、`0.100.1`（v1.4.3–v1.4.4）、`0.101.2`（v1.4.5–v1.4.6）、`0.101.3`（v1.4.7）；上游项目 [bowenliang123/dsh-context](https://github.com/bowenliang123/dsh-context)，许可证 Apache License 2.0，版权归原作者所有。
- 历史版本中，本插件曾重命名上游打包模块标识、在宿主外层组合 `apply`/`inject`/`Config`、合并上下文洞察与语言统计入口，并保留上游的上下文概览、会话仪表板、时间线、上下文浏览器、文件活动、命令执行、编队与设置弹层等实现。相关修改属于 `v1.4.7` 及更早的正式版本，也是当前 `main` v1.4.7 的正式内容；不再属于 `alpha` 分支的 `v1.4.9` 测试预览源码或安装包。误发后撤回的 `v1.4.8` 不属于任何正式版本。
- 若需要继续使用上下文洞察等能力，请独立安装官方 `dsh-context` 并遵循其许可证与支持渠道。

## 本仓库许可

本仓库原有代码保持 `dsh-cot-cn-constraint` 的 MIT 许可证；`src/prompt-injection/dsh-zh-yayan/` 下 ArthurZhu1992 的原始成果按上述 MIT 声明使用。
