import test from 'node:test'
import assert from 'node:assert/strict'
import {
  STRONG_TEXT, TRAILING_TEXT, TRAILING_TEXT_SHORT, CORRECTION_TEXT, ZH_SKIP,
  ZH_THRESHOLD, TAIL_WINDOW, BUDGET_WINDOW_STEPS, DEFAULT_MAX_PER_TURN,
  stripNonLanguage, detectV2, detectReasoning, reasoningTextOf, createTracker, applyPromptInjection,
} from '../lib/prompt-injection.mjs'

const zh = '我们需要继续仔细检查技术方案并核对每一步的实际结果，保持完整的中文规划。'.repeat(4)
const en = 'We need to inspect the current implementation carefully and plan the next concrete changes before running any verification command. '.repeat(3)
const eventOf = (text) => ({ type: 'assistant/message', data: { message: { content: [{ type: 'reasoning', text }] } } })
const ENABLED = { promptInjection: 'on', trailingReminder: 'stream', trailingNeutral: 'short', correctionBudget: '3', tailGuard: 'on', adaptiveBudget: 'on' }

test('保留 yayan 1.2.0 的固定强段、尾部便签及整块 detector v2 语义', () => {
  assert.equal(ZH_THRESHOLD, 0.30)
  assert.equal(DEFAULT_MAX_PER_TURN, 0, '纠正预算默认 0：全部注入设置默认关闭')
  assert.ok(STRONG_TEXT.includes('reasoning 全程用简体中文') && STRONG_TEXT.includes('发现自己在用英文，立即改回中文'))
  assert.equal(TRAILING_TEXT_SHORT, '【思考语言】reasoning 全程用简体中文思考。')
  assert.ok(TRAILING_TEXT.length > TRAILING_TEXT_SHORT.length)
  assert.ok(CORRECTION_TEXT.includes('全部用简体中文思考和续写'))
  assert.equal(stripNonLanguage('中文 `inlineCode` ```js\nconst x = 1\n``` 中文').replace(/\s+/g, ' '), '中文 中文')
  assert.deepEqual(detectV2(''), { lang: 'skip', han: 0, enWords: 0, zhScore: 0 })
  assert.equal(detectV2('检查 this implementation carefully before running any verification command').lang, 'en')
  assert.equal(detectV2('继续检查这个实现并验证').lang, 'zh')
  assert.equal(detectV2('好').lang, 'skip')
  assert.equal(reasoningTextOf(eventOf('推理正文')), '推理正文')
})

test('尾部守卫捕获整块判中文、最后 60 个语言信号已判英文的漂移', () => {
  const text = zh + en
  const native = detectV2(text)
  assert.equal(native.lang, 'zh', '整块原生仍应判中文，重现漏报场景')
  const d = detectReasoning(text)
  assert.equal(d.effectiveLang, 'en')
  assert.equal(d.nativeLang, 'zh')
  assert.equal(d.tailDrift, true)
  assert.equal(d.totalSignals > TAIL_WINDOW, true)
  assert.equal(d.tail.window, TAIL_WINDOW)
  assert.equal(d.tail.lang, 'en')
  assert.ok(d.tail.zhScore < ZH_THRESHOLD)
  assert.deepEqual(detectV2(text), native, '整块原始检测结果不改写，便于对照')
  const off = detectReasoning(text, { tailGuard: false })
  assert.equal(off.tailDrift, false)
  assert.equal(off.effectiveLang, 'zh')
})

test('纯中文、短块不误升级；代码围栏内的英文不进入尾部信号', () => {
  const pure = detectReasoning(zh.repeat(3))
  assert.equal(pure.tailDrift, false)
  assert.equal(pure.effectiveLang, 'zh')
  const shortMixed = detectReasoning('继续检查这个实现 and verify next')
  assert.equal(shortMixed.totalSignals <= TAIL_WINDOW, true)
  assert.equal(shortMixed.tailDrift, false)
  assert.equal(shortMixed.effectiveLang, shortMixed.nativeLang)
  const coded = detectReasoning(zh.repeat(3) + '\n```ts\n' + en + '\n```\n')
  assert.equal(coded.tailDrift, false)
  assert.equal(coded.effectiveLang, 'zh')
})

test('长 turn 纠正预算：默认按 24 步滚动补充，而非全 turn 只有 3 次；硬上限仅供对照', () => {
  assert.equal(BUDGET_WINDOW_STEPS, 24)
  const adaptive = createTracker()
  const legacy = createTracker()
  const steps = []
  for (let step = 1; step <= 80; step++) {
    const ev = eventOf(en)
    adaptive.onEvent('s', ev)
    legacy.onEvent('s', ev)
    if (adaptive.decide('s', 3)) {
      adaptive.markIssued('s')
      steps.push(step)
    }
    if (legacy.decide('s', 3, { adaptiveBudget: false })) legacy.markIssued('s')
  }
  assert.deepEqual(steps, [1, 3, 5, 25, 27, 29, 49, 51, 53, 73, 75, 77])
  assert.equal(legacy.get('s').remindersThisTurn, 3)
  assert.equal(adaptive.get('s').remindersThisTurn, 12)
  assert.equal(adaptive.get('s').consecutiveEnglish, 80)
  assert.equal(adaptive.decide('s', 0), false, '0 始终表示不纠正')
})

test('尾部判英也进入纠正；恢复中文会清零连续英文；新 turn 重置预算', () => {
  const t = createTracker()
  t.onEvent('s', eventOf(zh + en))
  assert.equal(t.get('s').nativeLang, 'zh')
  assert.equal(t.get('s').lastLang, 'en')
  assert.equal(t.get('s').tailDriftCount, 1)
  assert.equal(t.decide('s', 3), true)
  t.markIssued('s')
  t.onEvent('s', eventOf(zh.repeat(3)))
  assert.equal(t.get('s').lastLang, 'zh')
  assert.equal(t.get('s').consecutiveEnglish, 0)
  assert.equal(t.decide('s', 3), false)
  t.onEvent('s', { type: 'turn/start', data: { turn: 2 } })
  assert.equal(t.get('s').remindersThisTurn, 0)
  assert.deepEqual(t.get('s').issuedSteps, [])
  assert.equal(t.get('s').step, 2, '步骤序号可用于匿名观测，但新 turn 不再携带旧预算')
})

function harness(config = {}) {
  const handlers = new Map()
  const sections = []
  const calls = []
  const ctx = {
    systemPrompt: { section(def) { sections.push(def); return () => {} } },
    llm: {
      stream(options) {
        calls.push(options)
        return (async function* () { yield 'ok' })()
      },
    },
    on(name, fn) {
      const list = handlers.get(name) ?? []
      list.push(fn)
      handlers.set(name, list)
      return () => {}
    },
    effect(fn) { return fn() },
    logger: { debug() {} },
  }
  const runtime = applyPromptInjection(ctx, config)
  return {
    ctx, sections, calls, runtime,
    emit(name, ...args) { for (const fn of handlers.get(name) ?? []) fn(...args) },
    stream(options, next = () => ({ passThrough: true })) { return handlers.get('llm/stream')[0](options, next) },
  }
}

test('llm/stream 注入：固定层文本随总开关变化，尾部临时 user 消息不修改原请求且可防重入', async () => {
  const h = harness(ENABLED)
  assert.equal(h.sections.length, 1)
  assert.equal(h.sections[0].name, 'zh-yayan:strong')
  assert.equal(h.sections[0].text(), STRONG_TEXT)
  const original = { sessionId: 's1', messages: [{ role: 'user', content: '任务' }] }
  const frozen = JSON.stringify(original)
  const s1 = h.stream(original)
  assert.equal(typeof s1?.[Symbol.asyncIterator], 'function')
  assert.equal(JSON.stringify(original), frozen, '原请求与历史不变')
  assert.equal(h.calls.length, 1)
  const injected = h.calls[0]
  assert.notEqual(injected, original)
  assert.equal(injected[ZH_SKIP], true)
  assert.equal(injected.messages.length, 2)
  assert.equal(injected.messages[1].role, 'user')
  assert.equal(injected.messages[1].content[0].text, TRAILING_TEXT_SHORT)
  assert.equal(injected.messages[1].source.kind, 'zh-yayan-inline')
  assert.deepEqual(h.stream(injected), { passThrough: true }, '克隆请求防重入')
  assert.deepEqual(h.stream({ ...original, purpose: 'title' }), { passThrough: true }, '非主循环不注入')
  assert.deepEqual(h.stream({ messages: original.messages }), { passThrough: true }, '无 sessionId 不注入')
})

test('按需纠正、隔步、尾部漂移与热配置读取；关闭总开关或 stream 仅透传', () => {
  let cfg = { promptInjection: { get: () => 'on' }, trailingReminder: { get: () => 'stream' }, trailingNeutral: { get: () => 'short' }, tailGuard: { get: () => 'on' }, maxPerTurn: { get: () => 3 } }
  const h = harness(cfg)
  h.emit('session/event', { id: 's2' }, eventOf(en))
  const options = { sessionId: 's2', messages: [] }
  h.stream(options)
  assert.ok(h.calls.at(-1).messages.at(-1).content[0].text.includes('【语言纠正】'))
  assert.ok(h.calls.at(-1).messages.at(-1).content[0].text.includes('不要把规划句'))
  h.stream(options)
  assert.equal(h.calls.at(-1).messages.at(-1).content[0].text, TRAILING_TEXT_SHORT, '连续英文隔步，下一步只贴中性便签')
  h.emit('session/event', { id: 's2' }, eventOf(zh + en))
  assert.equal(h.runtime.tracker.get('s2').nativeLang, 'zh')
  assert.equal(h.runtime.tracker.get('s2').tailDriftCount, 1)
  h.emit('session/event', { id: 's2' }, eventOf(zh + en))
  h.stream(options)
  assert.ok(h.calls.at(-1).messages.at(-1).content[0].text.includes('中文起笔后以英文收尾'))
  cfg.promptInjection = { get: () => 'off' }
  assert.equal(h.sections[0].text(), '')
  assert.deepEqual(h.stream(options), { passThrough: true }, '总开关热关闭 fail-open')
  cfg.promptInjection = { get: () => 'on' }
  assert.equal(h.sections[0].text(), STRONG_TEXT)
  cfg.trailingReminder = { get: () => 'off' }
  assert.deepEqual(h.stream(options), { passThrough: true })
})

test('llm.stream 抛错时回退 next，且不误扣纠正额度', () => {
  let calls = 0
  const trackerRef = []
  const h = harness(ENABLED)
  h.ctx.llm.stream = () => { calls++; throw new Error('boom') }
  h.emit('session/event', { id: 's3' }, eventOf(en))
  const fallback = { pass: true }
  assert.equal(h.stream({ sessionId: 's3', messages: [] }, () => fallback), fallback)
  assert.equal(calls, 1)
  const rt = h.runtime
  assert.equal(rt.tracker.get('s3').remindersThisTurn, 0)
  assert.equal(trackerRef.length, 0)
})

test('合并运行时从可热更新的设置函数读取滚动预算：0 禁止纠正，改大即时生效', () => {
  let current = { promptInjection: 'on', trailingReminder: 'stream', trailingNeutral: 'short', correctionBudget: '0' }
  const h = harness(() => current)
  h.emit('session/event', { id: 'hot' }, eventOf(en))
  const options = { sessionId: 'hot', messages: [] }
  h.stream(options)
  assert.equal(h.calls.at(-1).messages.at(-1).content[0].text, TRAILING_TEXT_SHORT, '预算 0 只保留中性便签')
  current = { ...current, correctionBudget: '6' }
  h.stream(options)
  assert.ok(h.calls.at(-1).messages.at(-1).content[0].text.includes('【语言纠正】'))
  current = { ...current, trailingNeutral: 'off', tailGuard: 'off', promptInjection: 'off' }
  assert.equal(h.sections[0].text(), '')
  assert.deepEqual(h.stream(options), { passThrough: true })
})

test('默认全部关闭：未配置时不注入强段或尾部消息，按需逐项开启后才生效', () => {
  const off = harness({})
  assert.equal(off.sections[0].text(), '')
  off.emit('session/event', { id: 'off' }, eventOf(en))
  const options = { sessionId: 'off', messages: [{ role: 'user', content: '任务' }] }
  assert.deepEqual(off.stream(options), { passThrough: true }, '默认关闭时原样透传')
  assert.equal(off.calls.length, 0, '默认关闭时不调用底层流、不追加任何消息')

  const masterOnly = harness({ promptInjection: 'on' })
  assert.equal(masterOnly.sections[0].text(), STRONG_TEXT, '只开启总开关时仅固定强段生效')
  masterOnly.emit('session/event', { id: 'master' }, eventOf(en))
  assert.deepEqual(masterOnly.stream({ sessionId: 'master', messages: [] }), { passThrough: true }, '尾部提醒未开启时仍原样透传')

  const optedIn = harness({ promptInjection: 'on', trailingReminder: 'stream', trailingNeutral: 'short' })
  optedIn.emit('session/event', { id: 'optin' }, eventOf(en))
  optedIn.stream({ sessionId: 'optin', messages: [] })
  assert.equal(optedIn.calls.length, 1)
  assert.equal(optedIn.calls[0].messages.at(-1).content[0].text, TRAILING_TEXT_SHORT, '仅显式开启的设置生效；纠正预算仍默认 0')

  const legacyFlag = harness({ enabled: true })
  assert.equal(legacyFlag.sections[0].text(), STRONG_TEXT, '旧调用方显式 enabled:true 且未设置 promptInjection 时仍可启用固定层')
})
