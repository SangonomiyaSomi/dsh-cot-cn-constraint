// v2 提示词注入：引擎直接来自 src/prompt-injection/dsh-zh-yayan（上游 1.2.4）。
// 覆盖上游原样行为（51 项自测）与本插件适配：函数式热设置、默认沿用上游推荐配置、关闭后透传。
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import {
  applyPromptInjection, PROMPT_INJECTION_INFO, UPSTREAM_VERSION, VERSION,
  STRONG_TEXT, TRAILING_TEXT, TRAILING_TEXT_SHORT, CORRECTION_TEXT, ZH_SKIP,
  detectV2, detectV4, isExplicitEnglishRequest, createTracker, Config,
} from '../lib/prompt-injection.mjs'
import { DEFAULT_EXPERIMENTAL_SETTINGS } from '../lib/experimental-settings.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const UPSTREAM_DIR = path.join(ROOT, 'src', 'prompt-injection', 'dsh-zh-yayan')
const NEXT = Symbol('next-stream')

test('上游 dsh-zh-yayan@1.2.4 源码完整随包：版本/导出/原文案/MIT 许可与 51 项原版自测', () => {
  assert.equal(VERSION, '1.2.4')
  assert.equal(UPSTREAM_VERSION, '1.2.4')
  assert.equal(PROMPT_INJECTION_INFO.upstream, 'dsh-zh-yayan@1.2.4')
  assert.equal(PROMPT_INJECTION_INFO.upstreamLicense, 'MIT')
  assert.equal(PROMPT_INJECTION_INFO.upstreamCommit, '2d23cc1f60eeab3706b7017731d686fc15dced39')
  assert.ok(STRONG_TEXT.includes('含起句与收尾') && STRONG_TEXT.includes('不得用英文短句起句、过渡或总结'))
  assert.equal(TRAILING_TEXT_SHORT, '【思考语言】reasoning 全程用简体中文，含收尾。')
  assert.ok(TRAILING_TEXT.includes('读完英文工具结果、代码后同样用中文'))
  assert.ok(CORRECTION_TEXT.includes('上一步 reasoning 用了英文'))
  assert.equal(typeof Config, 'function')
  for (const file of ['index.js', 'client.js', 'LICENSE', 'tools/selftest.mjs', 'tools/fixtures/f4_misses.json', 'tools/fixtures/zh_hard.json']) {
    assert.ok(fs.existsSync(path.join(UPSTREAM_DIR, ...file.split('/'))), '缺少上游源码: ' + file)
  }
  assert.ok(fs.readFileSync(path.join(UPSTREAM_DIR, 'LICENSE'), 'utf8').includes('MIT License'))
  assert.ok(fs.readFileSync(path.join(UPSTREAM_DIR, 'index.js'), 'utf8').includes('本地适配仅两处'))
  const r = spawnSync(process.execPath, [path.join(UPSTREAM_DIR, 'tools', 'selftest.mjs')], { cwd: UPSTREAM_DIR, encoding: 'utf8' })
  assert.equal(r.status, 0, r.stderr || r.stdout)
  assert.match(r.stdout, /51 passed, 0 failed/)
})

test('直接用上游检测器：detectV4 自然语言/句级尾部证据；detectV3 保持三档；英文请求识别', () => {
  const zh = detectV4('我们先用简体中文分析这个问题，然后检查构建结果。接下来确认测试全部通过。')
  assert.equal(zh.lang, 'zh'); assert.equal(zh.hardDrift, false); assert.equal(zh.softDrift, false)
  const en = detectV4('We need inspect the repository and then run all tests carefully. The next step is to update the configuration file.')
  assert.equal(en.lang, 'en'); assert.equal(en.hardDrift, true); assert.ok(en.zhScore < 0.30)
  const mixed = detectV4('先检查这个模块的实现，再看 test 输出，Then we should carefully verify every generated file and update the final report.')
  assert.ok(mixed.zhScore < 0.65 || mixed.hardDrift || mixed.softDrift)
  assert.equal(detectV2('This is an entirely English reasoning block with many words.').lang, 'en')
  assert.equal(detectV2('这是一个完全用简体中文写成的推理段落，没有任何英文词。').lang, 'zh')
  assert.ok(isExplicitEnglishRequest('Please think in English for this answer.'))
  assert.ok(!isExplicitEnglishRequest('请不要用英文思考，用简体中文。'))
  const t = createTracker()
  t.onEvent('s1', { type: 'turn/start', data: { turn: 1 } })
  assert.equal(t.decideAuto('s1', 3), 'anchor')
})

function makeCtx() {
  const reg = { sections: [], handlers: {}, effects: [], clones: [] }
  const ctx = {
    systemPrompt: { section(s) { reg.sections.push(s); return () => { reg.sections = reg.sections.filter((x) => x !== s) } } },
    llm: { stream(o) { reg.clones.push(o); return (async function* () { yield 1 })() } },
    logger: { debug() {} },
    effect(fn) { const d = fn(); if (typeof d === 'function') reg.effects.push(d); return () => { if (typeof d === 'function') d() } },
    on(name, handler) { reg.handlers[name] = handler; return () => { delete reg.handlers[name] } },
  }
  return { ctx, reg }
}

test('本插件默认启用上游推荐设置：固定强段生效，auto 首请求克隆 messages 追加短锚且不改原请求', () => {
  const state = { ...DEFAULT_EXPERIMENTAL_SETTINGS }
  const { ctx, reg } = makeCtx()
  applyPromptInjection(ctx, () => ({ ...state }))
  assert.ok(reg.handlers['llm/stream'] && reg.handlers['session/event'])
  assert.equal(reg.sections.length, 1)
  assert.equal(reg.sections[0].name, 'zh-yayan:strong')
  assert.equal(reg.sections[0].text(), STRONG_TEXT)
  const original = { sessionId: 's-default', messages: [{ role: 'user', content: [{ type: 'text', text: 'hi' }] }] }
  const before = structuredClone(original)
  let nextCount = 0
  const out = reg.handlers['llm/stream'](original, () => { nextCount += 1; return NEXT })
  assert.equal(typeof out?.[Symbol.asyncIterator], 'function')
  assert.deepEqual(original, before, '原请求不可被修改')
  assert.equal(reg.clones.length, 1)
  const clone = reg.clones[0]
  assert.ok(clone !== original)
  assert.equal(clone.messages.length, original.messages.length + 1)
  const reminder = clone.messages.at(-1)
  assert.equal(reminder.role, 'system')
  assert.match(reminder.id, /^zh-yayan-reminder-/)
  assert.match(reminder.content[0].text, /【思考语言】/)
  assert.equal(clone[ZH_SKIP], true)
  assert.equal(nextCount, 0)
})

test('关闭即恢复透传，重新开启后使用上游三层：固定强段 + 克隆 messages 末尾临时 system；关闭后再次透传', () => {
  const state = { ...DEFAULT_EXPERIMENTAL_SETTINGS }
  const { ctx, reg } = makeCtx()
  applyPromptInjection(ctx, () => ({ ...state }))
  // 关闭总开关：固定层为空，handler 原样 next。
  state.promptInjection = 'off'
  assert.equal(reg.sections[0].text(), '')
  let offNext = 0
  assert.equal(reg.handlers['llm/stream']({ sessionId: 's-off', messages: [] }, () => { offNext += 1; return NEXT }), NEXT)
  assert.equal(offNext, 1); assert.equal(reg.clones.length, 0)
  // 只开总开关、尾部 off：仅固定强段生效，handler 不注入。
  state.promptInjection = 'on'; state.trailingReminder = 'off'
  assert.equal(reg.sections[0].text(), STRONG_TEXT)
  let fixedNext = 0
  assert.equal(reg.handlers['llm/stream']({ sessionId: 's-fixed', messages: [{ role: 'user', content: [] }] }, () => { fixedNext += 1; return NEXT }), NEXT)
  assert.equal(fixedNext, 1)
  assert.equal(reg.clones.length, 0)
  // 打开尾部通道 + short：克隆请求，在 messages 末尾追加一条临时 system（中性便签），不产生 user 消息。
  state.trailingReminder = 'stream'; state.trailingNeutral = 'short'; state.maxPerTurn = 3; state.stableAnchorEvery = 3
  reg.handlers['session/event'](ctx, { type: 'turn/start', data: { turn: 1 } })
  const orig = { sessionId: 's-clone', messages: [{ role: 'system', content: [{ type: 'text', text: 'base' }] }, { role: 'user', content: [{ type: 'text', text: 'go' }] }] }
  const origCopy = structuredClone(orig)
  const st = reg.handlers['llm/stream'](orig, () => NEXT)
  assert.equal(typeof st?.[Symbol.asyncIterator], 'function')
  assert.deepEqual(orig, origCopy, '原请求与原 messages 不可被修改')
  assert.equal(reg.clones.length, 1)
  const clone = reg.clones[0]
  assert.ok(clone !== orig)
  assert.equal(clone.messages.length, orig.messages.length + 1)
  const reminder = clone.messages.at(-1)
  assert.equal(reminder.role, 'system')
  assert.match(reminder.id, /^zh-yayan-reminder-/)
  assert.deepEqual(reminder.content, [{ type: 'text', text: TRAILING_TEXT_SHORT }])
  assert.equal(clone.messages.some((m) => m.source?.kind === 'zh-yayan-inline'), false, '1.2.4 不再注入 user 消息')
  assert.equal(clone[ZH_SKIP], true)
  // 关闭总开关：固定层立刻为空，handler 立刻透传；disposer 不抛。
  state.promptInjection = 'off'
  assert.equal(reg.sections[0].text(), '')
  let n = 0
  const after = reg.handlers['llm/stream']({ sessionId: 's-clone', messages: [] }, () => { n += 1; return NEXT })
  assert.equal(after, NEXT); assert.equal(n, 1)
  assert.equal(reg.clones.length, 1)
  assert.doesNotThrow(() => { for (const dispose of reg.effects) dispose() })
})
