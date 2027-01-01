// 提示词注入适配层：引擎直接来自 src/prompt-injection/dsh-zh-yayan/index.js（上游 1.2.4）。
// 本文件只提供本插件的导出别名与版本元数据，不放检测/状态机/注入逻辑。
// 上游：https://github.com/ArthurZhu1992/dsh-zh-yayan （MIT © 2026 ArthurZhu1992）。
import { apply as applyUpstream, VERSION } from '../src/prompt-injection/dsh-zh-yayan/index.js'

export * from '../src/prompt-injection/dsh-zh-yayan/index.js'

export const UPSTREAM_VERSION = VERSION

/** 本插件宿主调用的入口：传入返回最新热设置的函数；默认开启并沿用上游推荐参数。 */
export function applyPromptInjection(ctx, config = {}) {
  return applyUpstream(ctx, config)
}

export const PROMPT_INJECTION_INFO = Object.freeze({
  upstream: `dsh-zh-yayan@${VERSION}`,
  upstreamUrl: 'https://github.com/ArthurZhu1992/dsh-zh-yayan',
  upstreamLicense: 'MIT',
  upstreamCommit: '2d23cc1f60eeab3706b7017731d686fc15dced39',
})
