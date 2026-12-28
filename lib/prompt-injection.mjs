// 提示词注入层：融合 dsh-zh-yayan@1.2.0 的三层机制，并按长程会话复盘改进。
// 上游理念与原始文案来自 ArthurZhu1992/dsh-zh-yayan（MIT，见 THIRD-PARTY-NOTICES.md）。
// 本文件不落盘模型正文或检测片段；每个会话只在内存保留匿名计数和少量状态。

import { AsyncLocalStorage } from 'node:async_hooks'

export const UPSTREAM_VERSION = '1.2.0'
export const ZH_THRESHOLD = 0.30
export const TAIL_WINDOW = 60
/** 所有注入设置默认关闭；纠正预算默认 0，需按需开启。 */
export const DEFAULT_MAX_PER_TURN = 0
export const BUDGET_WINDOW_STEPS = 24
export const MAX_REMINDERS_PER_TURN = 50
export const DEFAULT_SECTION_ORDER = 10250
export const ZH_SKIP = Symbol.for('dsh.zh-yayan.injectSkip')

export const STRONG_TEXT =
  '【思考语言】reasoning 全程用简体中文（从第一个字到最后一个字）；读完英文工具结果、代码或文档后也一样。' +
  '不得用英文短句（如 Let me check.）起句、过渡或总结；代码、路径、标识符、报错原文可保留。发现自己在用英文，立即改回中文。'

export const TRAILING_TEXT =
  '【思考语言】reasoning 全程用简体中文思考；读完英文工具结果、代码后同样用中文；代码、路径、标识符可保留原文。'

export const TRAILING_TEXT_SHORT = '【思考语言】reasoning 全程用简体中文思考。'

// 改进：不仅要求“从第一个字起中文”，还要求把正在进行的整段技术规划全部用中文展开。
export const CORRECTION_TEXT =
  '【语言纠正】检测到上一步 reasoning 已转向英文，或在中文起笔后以英文收尾；现在从第一个字起，把当前技术规划、方案比较、步骤和检查项全部用简体中文思考和续写。代码、路径、标识符、命令与报错原文可保留，不要把规划句、过渡句或总结写成英文。'

export function stripNonLanguage(text) {
  let t = String(text ?? '')
  t = t.replace(/```[\s\S]*?```/g, ' ')
  t = t.replace(/`[^`\n]*`/g, ' ')
  t = t.replace(/https?:\/\/[^\s)）]+/g, ' ')
  t = t.replace(/\b[A-Za-z]:\\[^\s]+/g, ' ')
  t = t.replace(/(?:^|\s)\/[A-Za-z0-9_.\-]+\/[^\s]+/g, ' ')
  return t
}

/** yayan 1.2.0 的整块词级检测，字段与阈值保持兼容。 */
export function detectV2(text) {
  const raw = String(text ?? '')
  if (raw.trim() === '') return { lang: 'skip', han: 0, enWords: 0, zhScore: 0 }
  const t = stripNonLanguage(raw)
  const han = (t.match(/[\u4e00-\u9fff]/g) || []).length
  const enWords = (t.match(/[A-Za-z]{2,}/g) || []).length
  if (han + enWords < 2) return { lang: 'skip', han, enWords, zhScore: 0 }
  const zhScore = han / (han + enWords)
  return { lang: zhScore < ZH_THRESHOLD ? 'en' : 'zh', han, enWords, zhScore }
}

/**
 * 整块判定 + 尾部守卫。只有整块仍判中文、且语言信号长于一个尾部窗口时才可能由尾窗升级。
 * 返回的 nativeLang / effectiveLang 分开保存，便于显示“原生判中文、尾部已判英”的漏报情形。
 */
export function detectReasoning(text, options = {}) {
  const native = detectV2(text)
  const stripped = stripNonLanguage(text)
  const signals = []
  for (const m of stripped.matchAll(/[\u4e00-\u9fff]|[A-Za-z]{2,}/g)) signals.push(m[0].charCodeAt(0) >= 0x4e00 ? 1 : 0)
  const totalSignals = signals.length
  const tailSlice = signals.slice(-TAIL_WINDOW)
  const tailHan = tailSlice.reduce((a, b) => a + b, 0)
  const tailZhScore = tailSlice.length === 0 ? 0 : tailHan / tailSlice.length
  const tailEvaluated = options.tailGuard !== false && native.lang === 'zh' && totalSignals > TAIL_WINDOW
  const tailLang = !tailEvaluated ? native.lang : tailZhScore < ZH_THRESHOLD ? 'en' : 'zh'
  const tailDrift = tailEvaluated && tailLang === 'en'
  return {
    ...native,
    nativeLang: native.lang,
    effectiveLang: tailDrift ? 'en' : native.lang,
    tailDrift,
    totalSignals,
    tail: { evaluated: tailEvaluated, window: tailSlice.length, han: tailHan, enWords: tailSlice.length - tailHan, zhScore: tailZhScore, lang: tailLang },
  }
}

export function reasoningTextOf(event) {
  const parts = event?.data?.message?.content
  if (!Array.isArray(parts)) return ''
  return parts.filter((p) => p && p.type === 'reasoning' && typeof p.text === 'string').map((p) => p.text).join('\n')
}

export function cfgVal(v, fallback) {
  try {
    if (v && typeof v === 'object' && typeof v.get === 'function') {
      const x = v.get()
      return x === undefined ? fallback : x
    }
    return v === undefined ? fallback : v
  } catch {
    return fallback
  }
}

export function normalizeNeutral(v) {
  if (v === 'full' || v === true) return 'full'
  if (v === 'off' || v === false) return 'off'
  return 'short'
}

/**
 * per-session 跟踪器。adaptiveBudget=true 时把 maxPerTurn 解释为“最近 windowSteps 个
 * 有 reasoning 的步骤内最多追加几次”，额度随步骤滚出窗口而恢复；不是整个 turn 的永久上限。
 * adaptiveBudget=false（运行时默认）时保留 yayan 1.2.0 的每 turn 硬上限，便于对照。
 */
export function createTracker(maxStates = 256) {
  const states = new Map()
  function blank() {
    return {
      lastLang: null, nativeLang: null, consecutiveEnglish: 0, remindersThisTurn: 0,
      stepsSinceLastReminder: 0, lastTurn: null, step: 0, issuedSteps: [], tailDriftCount: 0,
      lastDetection: null,
    }
  }
  function get(id) {
    let s = states.get(id)
    if (s) {
      states.delete(id)
      states.set(id, s)
      return s
    }
    s = blank()
    states.set(id, s)
    if (states.size > maxStates) states.delete(states.keys().next().value)
    return s
  }
  return {
    get,
    size() { return states.size },
    onEvent(sid, event, options = {}) {
      try {
        if (!sid || !event || typeof event !== 'object') return
        const s = get(sid)
        if (event.type === 'turn/start') {
          s.lastTurn = event.data?.turn ?? s.lastTurn
          s.lastLang = null
          s.nativeLang = null
          s.consecutiveEnglish = 0
          s.remindersThisTurn = 0
          s.stepsSinceLastReminder = 0
          s.issuedSteps = []
          s.tailDriftCount = 0
          return
        }
        if (event.type !== 'assistant/message') return
        const text = reasoningTextOf(event)
        if (!text.trim()) return
        const d = detectReasoning(text, options)
        s.step += 1
        s.nativeLang = d.nativeLang
        s.lastLang = d.effectiveLang
        s.lastDetection = {
          nativeLang: d.nativeLang, effectiveLang: d.effectiveLang, tailDrift: d.tailDrift,
          zhScore: d.zhScore, tailZhScore: d.tail.zhScore, totalSignals: d.totalSignals,
        }
        if (d.tailDrift) s.tailDriftCount += 1
        if (d.effectiveLang === 'en') s.consecutiveEnglish += 1
        else if (d.effectiveLang === 'zh') s.consecutiveEnglish = 0
        if (s.remindersThisTurn > 0 || s.stepsSinceLastReminder > 0) s.stepsSinceLastReminder += 1
      } catch { /* 失败不影响主链 */ }
    },
    decide(sid, maxPerTurn, options = {}) {
      const s = sid ? states.get(sid) : null
      if (!s || s.consecutiveEnglish <= 0) return false
      const cap = Number.isFinite(maxPerTurn) ? Math.max(0, Math.min(MAX_REMINDERS_PER_TURN, Math.round(maxPerTurn))) : MAX_REMINDERS_PER_TURN
      if (cap === 0) return false
      if (options.adaptiveBudget === false) {
        if (s.remindersThisTurn >= cap) return false
      } else {
        const width = Number.isFinite(options.windowSteps) && options.windowSteps > 0 ? options.windowSteps : BUDGET_WINDOW_STEPS
        s.issuedSteps = s.issuedSteps.filter((step) => s.step - step < width)
        if (s.issuedSteps.length >= cap) return false
      }
      const gap = s.consecutiveEnglish >= 2 ? 2 : 1
      if (s.remindersThisTurn > 0 && s.stepsSinceLastReminder < gap) return false
      return true
    },
    markIssued(sid) {
      const s = sid ? states.get(sid) : null
      if (!s) return
      s.remindersThisTurn += 1
      s.stepsSinceLastReminder = 0
      s.issuedSteps.push(s.step)
    },
  }
}

export function applyPromptInjection(ctx, config = {}) {
  const settings = config && typeof config === 'object' ? config : {}
  const readSettings = () => (typeof config === 'function' ? (config() ?? {}) : settings)
  // 默认全部关闭：仅当 promptInjection === 'on'（或旧调用方显式传 enabled: true 且未设 promptInjection）时启用。
  const enabled = () => {
    const s = readSettings()
    const explicit = cfgVal(s.enabled, undefined)
    if (explicit === false) return false
    const master = cfgVal(s.promptInjection, undefined)
    if (master !== undefined) return master === 'on'
    return explicit === true
  }
  const debug = (message, meta) => { try { ctx?.logger?.debug?.(message, meta) } catch {} }
  const tracker = createTracker()
  const als = new AsyncLocalStorage()

  const registry = ctx?.systemPrompt
  if (registry && typeof registry.section === 'function') {
    try {
      const section = () => { const s = readSettings(); return registry.section({
        name: 'zh-yayan:strong', order: Number.isFinite(Number(cfgVal(s.sectionOrder, DEFAULT_SECTION_ORDER))) ? Number(cfgVal(s.sectionOrder, DEFAULT_SECTION_ORDER)) : DEFAULT_SECTION_ORDER,
        interpolate: false, text: () => (enabled() ? STRONG_TEXT : ''),
      }) }
      if (typeof ctx?.effect === 'function') {
        ctx.effect(() => {
          let dispose
          try { dispose = section() } catch (error) { debug('[prompt-injection] section 注册失败', { error: String(error?.message ?? error) }) }
          return () => { try { if (typeof dispose === 'function') dispose() } catch {} }
        }, 'prompt-injection: system section')
      } else section()
    } catch (error) { debug('[prompt-injection] 固定层异常', { error: String(error?.message ?? error) }) }
  } else debug('[prompt-injection] systemPrompt 不可用，仅跳过固定层')

  try {
    const listener = (subject, event) => {
      try { tracker.onEvent(subject?.id, event, { tailGuard: cfgVal(readSettings().tailGuard, 'off') === 'on' }) } catch {}
    }
    if (typeof ctx?.effect === 'function') ctx.effect(() => ctx.on('session/event', listener), 'prompt-injection: tracker')
    else ctx.on?.('session/event', listener)
  } catch (error) { debug('[prompt-injection] session/event 监听失败', { error: String(error?.message ?? error) }) }

  const handler = (options, next) => {
    try {
      if (!options || typeof options !== 'object') return next()
      if (!enabled()) return next()
      const s = readSettings()
      if (cfgVal(s.trailingReminder, 'off') !== 'stream') return next()
      if (options[ZH_SKIP] || als.getStore()?.skip) return next()
      if (options.purpose !== undefined && options.purpose !== null) return next()
      const sid = typeof options.sessionId === 'string' && options.sessionId ? options.sessionId : null
      if (!sid) return next()
      const llm = ctx.llm
      if (!llm || typeof llm.stream !== 'function') return next()
      const neutralMode = normalizeNeutral(cfgVal(s.trailingNeutral, 'off'))
      const trailingFull = typeof s.trailingText === 'string' && s.trailingText.trim() !== '' ? s.trailingText : TRAILING_TEXT
      const correctionText = typeof s.correctionText === 'string' && s.correctionText.trim() !== '' ? s.correctionText : CORRECTION_TEXT
      const neutralText = neutralMode === 'full' ? trailingFull : neutralMode === 'short' ? TRAILING_TEXT_SHORT : ''
      const budgetText = cfgVal(s.correctionBudget, undefined)
      const mt = Number(budgetText !== undefined ? budgetText : cfgVal(s.maxPerTurn, DEFAULT_MAX_PER_TURN))
      const maxNow = Number.isFinite(mt) ? Math.max(0, Math.min(MAX_REMINDERS_PER_TURN, Math.round(mt))) : DEFAULT_MAX_PER_TURN
      const adaptive = cfgVal(s.adaptiveBudget, 'off') === 'on'
      const corrective = tracker.decide(sid, maxNow, { adaptiveBudget: adaptive })
      let text = corrective ? (neutralText ? neutralText + '\n' + correctionText : correctionText) : neutralText
      if (!text) return next()
      const messages = Array.isArray(options.messages) ? options.messages.slice() : []
      messages.push({ role: 'user', content: [{ type: 'text', text }], source: { kind: 'zh-yayan-inline' } })
      const clone = Object.assign({}, options)
      clone.messages = messages
      clone[ZH_SKIP] = true
      let stream
      try { stream = als.run({ skip: true }, () => llm.stream(clone)) } catch { return next() }
      if (!stream || typeof stream[Symbol.asyncIterator] !== 'function') return next()
      if (corrective) tracker.markIssued(sid)
      return stream
    } catch { return next() }
  }
  try {
    if (typeof ctx?.effect === 'function') ctx.effect(() => ctx.on('llm/stream', handler), 'prompt-injection: llm-stream')
    else ctx.on?.('llm/stream', handler)
  } catch (error) { debug('[prompt-injection] llm/stream 监听失败', { error: String(error?.message ?? error) }) }
  return { tracker, upstreamVersion: UPSTREAM_VERSION, enabled }
}

export const PROMPT_INJECTION_INFO = Object.freeze({
  upstream: 'dsh-zh-yayan@1.2.0', tailWindow: TAIL_WINDOW, threshold: ZH_THRESHOLD,
  budgetWindowSteps: BUDGET_WINDOW_STEPS, defaultMaxPerTurn: DEFAULT_MAX_PER_TURN,
})
