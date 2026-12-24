import test from 'node:test'
import assert from 'node:assert/strict'
import {
  CHAR_SCOPES, countChars, addCounts, emptyCounts, sharesOf, computeLanguageStats,
} from '../lib/lang-stats.mjs'

const close = (actual, expected, eps = 1e-9) => assert.ok(Math.abs(actual - expected) <= eps, `${actual} 与 ${expected} 的差超过 ${eps}`)

test('字符分类：拉丁字母、汉字、其它字符（含 Cc/Cf 控制符）穷尽且互斥', () => {
  const text = '中文Aé１２\t\n😀，Ω '
  const c = countChars(text)
  assert.deepEqual(c, { total: 12, latin: 2, han: 2, other: 8, control: 2 })
  assert.equal(c.latin + c.han + c.other, c.total)
  const s = sharesOf(c)
  close(s.latin, 100 * 2 / 12)
  close(s.han, 100 * 2 / 12)
  close(s.other, 100 * 8 / 12)
  close(s.latin + s.han + s.other, 100)
  close(s.control, 100 * 2 / 12)
  assert.deepEqual(countChars('a\u200d界\ufeff'), { total: 4, latin: 1, han: 1, other: 2, control: 2 }, 'ZWJ、BOM 属格式控制符')
  assert.deepEqual(countChars('😀😀'), { total: 2, latin: 0, han: 0, other: 2, control: 0 }, '辅助平面字符按一个 Unicode 码点计')
  assert.deepEqual(countChars('ＡéΩ'), { total: 3, latin: 2, han: 0, other: 1, control: 0 }, '全角与带重音拉丁字母算拉丁，希腊字母 Ω 归其它')
  assert.deepEqual(countChars(''), { total: 0, latin: 0, han: 0, other: 0, control: 0 })
  assert.equal(sharesOf(emptyCounts()), null)
  assert.equal(sharesOf(countChars(''))?.latin, undefined)
})

function assistant(seq, time, turn, step, content) {
  return { type: 'assistant/message', seq, time, data: { turn, step, message: { role: 'assistant', content } } }
}

const EVENTS = [
  { type: 'session', id: 'session-test' },
  { type: 'user/message', seq: 1, time: 1000, data: { turn: 1, step: 1, message: { role: 'user', content: [{ type: 'text', text: '不应计入的题面中文' }] } } },
  { type: 'tool/result', seq: 2, time: 1001, data: { message: { role: 'tool', content: [{ type: 'text', text: '不应计入的输出' }] } } },
  assistant(3, 1002, 1, 1, [
    { type: 'reasoning', text: '中文abc' },
    { type: 'text', text: '完成！' },
    { type: 'tool-call', id: 't1', name: 'demo', arguments: '{"x":1}' },
  ]),
  assistant(4, 1003, 1, 2, [{ type: 'reasoning', text: 'Let me check.' }]),
  assistant(5, 2004, 2, 1, [{ type: 'reasoning', text: '' }]),
  assistant(6, 2005, 2, 2, [{ type: 'reasoning', text: '好的🙂' }]),
]

test('分范围统计：reasoning / reply / toolArgs / all 不串项，非 assistant 事件不计入', () => {
  const r = computeLanguageStats(EVENTS, { scope: 'reasoning', now: 123456 })
  assert.equal(r.generatedAt, new Date(123456).toISOString())
  assert.equal(r.assistantMessages, 4)
  assert.equal(r.steps.length, 4)
  const expectedTotal = addCounts(addCounts(emptyCounts(), countChars('中文abc')), countChars('Let me check.'))
  addCounts(expectedTotal, countChars('好的🙂'))
  assert.deepEqual(r.totals.counts, expectedTotal)
  assert.deepEqual(r.steps[0].counts, { total: 5, latin: 3, han: 2, other: 0, control: 0 })
  assert.deepEqual(r.steps[1].counts, countChars('Let me check.'))
  assert.deepEqual(r.steps[2].counts, { total: 0, latin: 0, han: 0, other: 0, control: 0 })
  assert.deepEqual(r.steps[3].counts, { total: 3, latin: 0, han: 2, other: 1, control: 0 })
  assert.equal(r.steps[2].shares, null)
  assert.equal(r.steps[1].delta.comparedTo, 1)
  assert.equal(r.steps[2].delta, null, '空片段没有占比变化')
  assert.equal(r.steps[3].delta.comparedTo, 2, '空片段之后与上一条非空片段比较')
  close(r.steps[3].delta.hanPp, 100 * 2 / 3 - r.steps[1].shares.han)
  assert.equal(r.steps.reduce((a, s) => a + s.counts.total, 0), r.totals.counts.total)
  assert.equal(r.eventCount, EVENTS.length)

  const reply = computeLanguageStats(EVENTS, { scope: 'reply' })
  assert.deepEqual(reply.totals.counts, { total: 3, latin: 0, han: 2, other: 1, control: 0 })
  assert.deepEqual(reply.steps.map(s => s.counts.total), [3, 0, 0, 0])

  const args = computeLanguageStats(EVENTS, { scope: 'toolArgs' })
  assert.deepEqual(args.totals.counts, { total: 7, latin: 1, han: 0, other: 6, control: 0 })
  assert.deepEqual(args.steps.map(s => s.counts.total), [7, 0, 0, 0])

  const all = computeLanguageStats(EVENTS, { scope: 'all' })
  for (let i = 0; i < 4; i++) {
    const sum = r.steps[i].counts.total + reply.steps[i].counts.total + args.steps[i].counts.total
    assert.equal(all.steps[i].counts.total, sum)
    for (const k of ['latin', 'han', 'other', 'control']) {
      assert.equal(all.steps[i].counts[k], r.steps[i].counts[k] + reply.steps[i].counts[k] + args.steps[i].counts[k])
    }
  }
  assert.equal(all.totals.counts.total, 5 + countChars('Let me check.').total + 3 + 3 + 7)
})

test('按轮聚合与变化：轮内包含全部步骤和空步骤，轮间变化与上一非空轮比较', () => {
  const r = computeLanguageStats(EVENTS, { scope: 'reasoning' })
  assert.equal(r.turns.length, 2)
  const [t1, t2] = r.turns
  assert.deepEqual({ turn: t1.turn, ordinal: t1.ordinal, steps: t1.steps, firstSeq: t1.firstSeq, lastSeq: t1.lastSeq }, { turn: 1, ordinal: 1, steps: 2, firstSeq: 3, lastSeq: 4 })
  assert.equal(t1.delta, null)
  assert.equal(t2.steps, 2)
  const merged = addCounts(addCounts(emptyCounts(), r.steps[0].counts), r.steps[1].counts)
  assert.deepEqual(t1.counts, merged)
  close(t1.shares.han + t1.shares.latin + t1.shares.other, 100)
  assert.equal(t2.delta.comparedTo, 1)
  assert.deepEqual(t2.counts, r.steps[3].counts)
  close(t2.delta.hanPp, t2.shares.han - t1.shares.han)
  assert.equal(t2.delta.hanChars, t2.counts.han - t1.counts.han)
  assert.deepEqual(r.steps.map(s => [s.globalStep, s.turnOrdinal, s.stepInTurn]), [[1, 1, 1], [2, 1, 2], [3, 2, 1], [4, 2, 2]])
})

test('控制符计入“其它”而非第四类；输出只有统计不含任何原始正文', () => {
  const secret = '绝密原文XYZ\n下一步'
  const r = computeLanguageStats([assistant(1, 10, 1, 1, [{ type: 'reasoning', text: secret }])], { scope: 'reasoning' })
  const expected = countChars(secret)
  assert.equal(expected.control, 1)
  assert.equal(r.totals.counts.other, expected.other)
  assert.equal(r.totals.counts.control, 1)
  assert.equal(r.totals.counts.latin + r.totals.counts.han + r.totals.counts.other, r.totals.counts.total)
  const json = JSON.stringify(r)
  for (const part of ['绝密原文', '下一步']) assert.equal(json.includes(part), false)
  assert.equal(CHAR_SCOPES.length, 4)
})

test('边界输入：空会话、缺字段、对象参数、非字符串与非法 scope', () => {
  const empty = computeLanguageStats([], { scope: 'all' })
  assert.deepEqual(empty.totals, { counts: emptyCounts(), shares: null })
  assert.deepEqual(empty.steps, [])
  assert.deepEqual(empty.turns, [])
  const odd = [
    null, 42, { type: 'assistant/message' },
    { type: 'assistant/message', seq: 1, data: { message: { content: [{ type: 'reasoning' }, { type: 'tool-call', arguments: { text: 'ab' } }, { type: 'text', text: 123 }] } } },
  ]
  const r = computeLanguageStats(odd, { scope: 'all' })
  assert.equal(r.steps[0].ordinal, 1)
  assert.equal(r.steps[0].turn, null)
  assert.equal(r.steps[0].stepInTurn, 1)
  assert.equal(r.steps[0].counts.total, 0, '缺少消息内容的 assistant/message 仍保留为零计数步骤')
  assert.equal(r.steps[1].counts.total, 13, '对象参数按 JSON.stringify 后的字符计')
  assert.equal(r.steps[1].delta, null, '上一条 total=0 时不计算变化百分比')
  assert.equal(r.turns.length, 2)
  assert.equal(r.turns[0].turn, null)
  assert.equal(r.turns[1].steps, 1)
  assert.throws(() => computeLanguageStats(EVENTS, { scope: 'thoughts' }), /未知字符统计范围/)
  assert.throws(() => computeLanguageStats(null), /events 必须是数组/)
})
