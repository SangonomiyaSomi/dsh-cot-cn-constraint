// 模型生成文本的字符统计（纯函数，只返回计数和比例，不返回任何正文）。
// 分类以 Unicode 码点为单位：拉丁字母 Script=Latin；中文字符 Script=Han；
// 其余全部归入 other（包括标点、数字、空白、emoji、控制符等），control 是 other 的子集。

export const CHAR_SCOPES = Object.freeze(['reasoning', 'reply', 'toolArgs', 'all'])
export const CHAR_SCOPE_LABELS = Object.freeze({
  reasoning: '思维链 reasoning',
  reply: '可见回复 text',
  toolArgs: '工具调用参数',
  all: '全部生成（思维链＋回复＋工具参数）',
})

export const CHAR_DEFINITIONS = Object.freeze({
  unit: 'Unicode code point；一个字符是一个码点（不是 UTF-16 码元）',
  latin: '拉丁字母，Unicode Script=Latin（含全角拉丁字母与带重音字母）',
  han: '汉字，Unicode Script=Han（含汉字、〇、々等）',
  other: '所有其余码点：标点、数字、空白、emoji、符号、控制符等',
  control: 'other 的子集：Unicode 一般类别 Cc（含 \\r \\n \\t、NUL、DEL）与 Cf（零宽空格、ZWJ、BOM 等格式控制符）',
  share: '该类计数 ÷ total × 100%；total 为全部码点数',
  delta: '当前记录与上一条 total>0 的同范围记录相比的百分点差值（pp）及字符总数变化',
})

const LATIN = /^\p{Script=Latin}$/u
const HAN = /^\p{Script=Han}$/u
const CONTROL = /^[\p{Cc}\p{Cf}]$/u

export function emptyCounts() {
  return { total: 0, latin: 0, han: 0, other: 0, control: 0 }
}

export function countChars(text) {
  const counts = emptyCounts()
  if (typeof text !== 'string' || text.length === 0) return counts
  for (const ch of text) {
    counts.total++
    if (LATIN.test(ch)) counts.latin++
    else if (HAN.test(ch)) counts.han++
    else {
      counts.other++
      if (CONTROL.test(ch)) counts.control++
    }
  }
  return counts
}

export function addCounts(target, source) {
  target.total += source.total
  target.latin += source.latin
  target.han += source.han
  target.other += source.other
  target.control += source.control
  return target
}

export function sharesOf(counts) {
  if (!counts || counts.total === 0) return null
  const share = (n) => (n / counts.total) * 100
  return {
    latin: share(counts.latin),
    han: share(counts.han),
    other: share(counts.other),
    control: share(counts.control),
  }
}

function fragment(part, scope) {
  if (!part || typeof part !== 'object') return ''
  if (scope === 'reasoning') return part.type === 'reasoning' && typeof part.text === 'string' ? part.text : ''
  if (scope === 'reply') return part.type === 'text' && typeof part.text === 'string' ? part.text : ''
  if (scope === 'toolArgs' && part.type === 'tool-call') {
    if (typeof part.arguments === 'string') return part.arguments
    if (part.arguments !== undefined) {
      try { return JSON.stringify(part.arguments) } catch { return '' }
    }
  }
  return ''
}

function measure(content, scope) {
  if (!Array.isArray(content)) return emptyCounts()
  if (scope !== 'all') {
    const counts = emptyCounts()
    for (const part of content) addCounts(counts, countChars(fragment(part, scope)))
    return counts
  }
  const counts = emptyCounts()
  for (const part of content) {
    for (const kind of ['reasoning', 'reply', 'toolArgs']) addCounts(counts, countChars(fragment(part, kind)))
  }
  return counts
}

function positiveInteger(value) {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 ? value : null
}

function deltaOf(counts, shares, previous) {
  if (!previous || !previous.counts || !previous.shares || counts.total === 0 || previous.counts.total === 0) return null
  return {
    comparedTo: previous.ordinal,
    latinPp: shares.latin - previous.shares.latin,
    hanPp: shares.han - previous.shares.han,
    otherPp: shares.other - previous.shares.other,
    controlPp: shares.control - previous.shares.control,
    totalChars: counts.total - previous.counts.total,
    latinChars: counts.latin - previous.counts.latin,
    hanChars: counts.han - previous.counts.han,
    otherChars: counts.other - previous.counts.other,
    controlChars: counts.control - previous.counts.control,
  }
}

function recordView(record, previous) {
  const shares = sharesOf(record.counts)
  return {
    ...record,
    shares,
    delta: previous ? deltaOf(record.counts, shares, previous) : null,
  }
}

// events 为 dsh 会话 v4 的原始事件数组；对 assistant/message 的 data.message.content 计数。
export function computeLanguageStats(events, options = {}) {
  const scope = options.scope ?? 'reasoning'
  if (!CHAR_SCOPES.includes(scope)) throw new RangeError(`未知字符统计范围：${String(scope)}`)
  if (!Array.isArray(events)) throw new TypeError('events 必须是数组')
  const totals = emptyCounts()
  const rawSteps = []
  const rawTurns = []
  const turnByKey = new Map()
  let ordinal = 0
  let firstTime = null
  let lastTime = null
  for (const event of events) {
    if (!event || typeof event !== 'object' || event.type !== 'assistant/message') continue
    const data = event.data && typeof event.data === 'object' ? event.data : {}
    const message = data.message && typeof data.message === 'object' ? data.message : {}
    const counts = measure(message.content, scope)
    addCounts(totals, counts)
    ordinal++
    const turn = positiveInteger(data.turn)
    const step = positiveInteger(data.step)
    const seq = positiveInteger(event.seq)
    const time = typeof event.time === 'number' && Number.isFinite(event.time) ? event.time : null
    if (firstTime === null && time !== null) firstTime = time
    if (time !== null) lastTime = time
    const turnKey = turn === null ? `ordinal:${ordinal}` : `turn:${turn}`
    let turnEntry = turnByKey.get(turnKey)
    if (!turnEntry) {
      turnEntry = { turn, ordinal: rawTurns.length + 1, raw: { counts: emptyCounts(), stepCount: 0, firstSeq: seq, lastSeq: seq, firstTime: time, lastTime: time, slices: [] } }
      turnByKey.set(turnKey, turnEntry)
      rawTurns.push(turnEntry)
    }
    turnEntry.raw.counts = addCounts(turnEntry.raw.counts, counts)
    turnEntry.raw.stepCount++
    if (seq !== null) {
      if (turnEntry.raw.firstSeq === null) turnEntry.raw.firstSeq = seq
      turnEntry.raw.lastSeq = seq
    }
    if (time !== null) {
      if (turnEntry.raw.firstTime === null) turnEntry.raw.firstTime = time
      turnEntry.raw.lastTime = time
    }
    turnEntry.raw.steps = (turnEntry.raw.steps ?? 0) + 1
    rawSteps.push({
      ordinal,
      globalStep: ordinal,
      turn,
      turnOrdinal: turnEntry.ordinal,
      stepInTurn: turnEntry.raw.steps,
      step,
      seq,
      time,
      counts,
    })
  }
  const steps = []
  let previousStep = null
  for (const record of rawSteps) {
    const view = recordView(record, record.counts.total > 0 ? previousStep : null)
    steps.push(view)
    if (record.counts.total > 0) previousStep = { ordinal: record.ordinal, counts: record.counts, shares: view.shares }
  }
  const turns = []
  let previousTurn = null
  for (const entry of rawTurns) {
    const r = entry.raw
    const record = {
      turn: entry.turn,
      ordinal: entry.ordinal,
      steps: r.stepCount,
      firstSeq: r.firstSeq,
      lastSeq: r.lastSeq,
      firstTime: r.firstTime,
      lastTime: r.lastTime,
      counts: r.counts,
    }
    const view = recordView(record, r.counts.total > 0 ? previousTurn : null)
    turns.push(view)
    if (r.counts.total > 0) previousTurn = { ordinal: entry.ordinal, counts: r.counts, shares: view.shares }
  }
  return {
    version: 1,
    generatedAt: new Date(options.now ?? Date.now()).toISOString(),
    scope,
    scopeLabel: CHAR_SCOPE_LABELS[scope],
    definitions: CHAR_DEFINITIONS,
    eventCount: events.length,
    assistantMessages: ordinal,
    firstTime,
    lastTime,
    totals: { counts: totals, shares: sharesOf(totals) },
    steps,
    turns,
  }
}
