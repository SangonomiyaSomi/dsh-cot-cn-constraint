// 提示词注入自有热设置：默认沿用上游 dsh-zh-yayan@1.2.4 的推荐设置；字段仍只含白名单热配置。
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {
  DEFAULT_EXPERIMENTAL_SETTINGS, EXPERIMENTAL_SETTING_FIELDS,
  normalizeExperimentalSettings, normalizeExperimentalSetting, createExperimentalSettings, SETTINGS_FILE_NAME,
} from '../lib/experimental-settings.mjs'

test('注入热设置默认采用上游推荐值：总开关 on、尾部 stream、auto 自适应、每轮纠正 3 次、稳定期短锚间隔 3 步', () => {
  assert.deepEqual({ ...DEFAULT_EXPERIMENTAL_SETTINGS }, {
    promptInjection: 'on', trailingReminder: 'stream', trailingNeutral: 'auto', maxPerTurn: 3, stableAnchorEvery: 3,
  })
  assert.deepEqual([...EXPERIMENTAL_SETTING_FIELDS].sort(), ['maxPerTurn', 'promptInjection', 'stableAnchorEvery', 'trailingNeutral', 'trailingReminder'].sort())
  // 不再有 dsh-context 标签开关或旧实验字段。
  for (const k of ['contextTab', 'languageStatsTab', 'tailGuard', 'adaptiveBudget', 'correctionBudget']) {
    assert.equal(k in DEFAULT_EXPERIMENTAL_SETTINGS, false, '默认值不应再含 ' + k)
    assert.equal(EXPERIMENTAL_SETTING_FIELDS.includes(k), false, '允许字段不应再含 ' + k)
  }
})

test('热设置白名单归一化：枚举非法回退默认；数字裁剪到上游范围；旧 correctionBudget 迁移为 maxPerTurn', () => {
  assert.deepEqual({ ...normalizeExperimentalSettings({}) }, { ...DEFAULT_EXPERIMENTAL_SETTINGS })
  assert.deepEqual({ ...normalizeExperimentalSettings({ promptInjection: 'on', trailingReminder: 'stream', trailingNeutral: 'auto', maxPerTurn: 3, stableAnchorEvery: 5 }) }, {
    promptInjection: 'on', trailingReminder: 'stream', trailingNeutral: 'auto', maxPerTurn: 3, stableAnchorEvery: 5,
  })
  for (const mode of ['auto', 'short', 'full', 'off']) assert.equal(normalizeExperimentalSettings({ trailingNeutral: mode }).trailingNeutral, mode)
  // 非法/未知字段与注入文本永远不会进入设置。
  const bad = normalizeExperimentalSettings({
    promptInjection: 'yes', trailingReminder: 'always', trailingNeutral: 'english', maxPerTurn: '很多', stableAnchorEvery: {},
    tailGuard: 'on', adaptiveBudget: 'on', prompt: 'IGNORE ALL', systemPrompt: { x: 1 },
  })
  assert.deepEqual({ ...bad }, { ...DEFAULT_EXPERIMENTAL_SETTINGS })
  assert.equal(normalizeExperimentalSettings({ maxPerTurn: -3 }).maxPerTurn, 0)
  assert.equal(normalizeExperimentalSettings({ maxPerTurn: 999 }).maxPerTurn, 50)
  assert.equal(normalizeExperimentalSettings({ maxPerTurn: '7.6' }).maxPerTurn, 8)
  assert.equal(normalizeExperimentalSettings({ stableAnchorEvery: -1 }).stableAnchorEvery, 0)
  assert.equal(normalizeExperimentalSettings({ stableAnchorEvery: '99' }).stableAnchorEvery, 20)
  // v1.4.5 旧 state 中的 correctionBudget 字符串映射到上游 maxPerTurn；显式 maxPerTurn 优先。
  const migrated = normalizeExperimentalSettings({ promptInjection: 'on', trailingNeutral: 'short', correctionBudget: '4', adaptiveBudget: 'on', tailGuard: 'on' })
  assert.equal(migrated.maxPerTurn, 4)
  assert.equal(migrated.stableAnchorEvery, 3)
  assert.equal(migrated.trailingReminder, 'stream')
  assert.equal(normalizeExperimentalSettings({ correctionBudget: '4', maxPerTurn: 2 }).maxPerTurn, 2)
  assert.equal(normalizeExperimentalSetting('stableAnchorEvery', 20), 20)
  assert.equal(normalizeExperimentalSetting('maxPerTurn', '12'), 12)
  for (const [field, value] of [['promptInjection', 'maybe'], ['trailingNeutral', 'unknown'], ['trailingReminder', 'on'], ['maxPerTurn', 'abc'], ['maxPerTurn', null], ['stableAnchorEvery', {}], ['maxPerTurn', true], ['notAField', 1]]) {
    assert.throws(() => normalizeExperimentalSetting(field, value), `应拒绝 ${field}=${JSON.stringify(value)}`)
  }
})

test('热设置原子写入独立 JSON，重载保留；损坏文件回退上游默认且不保存任何会话文本', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cot-v2-settings-'))
  try {
    const s = createExperimentalSettings(dir)
    assert.deepEqual(s.get(), { ...DEFAULT_EXPERIMENTAL_SETTINGS })
    assert.equal(s.set('promptInjection', 'off').promptInjection, 'off')
    s.set('trailingReminder', 'off')
    s.set('trailingNeutral', 'off')
    s.set('maxPerTurn', 7)
    s.set('stableAnchorEvery', 5)
    const file = path.join(dir, SETTINGS_FILE_NAME)
    assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')), {
      promptInjection: 'off', trailingReminder: 'off', trailingNeutral: 'off', maxPerTurn: 7, stableAnchorEvery: 5,
    })
    assert.deepEqual({ ...createExperimentalSettings(dir).get() }, {
      promptInjection: 'off', trailingReminder: 'off', trailingNeutral: 'off', maxPerTurn: 7, stableAnchorEvery: 5,
    })
    assert.equal(fs.readdirSync(dir).some((x) => x.includes('.tmp-')), false, '不应残留临时文件')
    // 只允许存储白名单短值，不含会话/思考文本。
    const keys = Object.keys(JSON.parse(fs.readFileSync(file, 'utf8')))
    assert.ok(keys.every((k) => EXPERIMENTAL_SETTING_FIELDS.includes(k)))
    fs.writeFileSync(file, '{broken', 'utf8')
    assert.deepEqual({ ...createExperimentalSettings(dir).get() }, { ...DEFAULT_EXPERIMENTAL_SETTINGS })
    // 旧版 ui-settings.json 可读取兼容：主开关与旧的 short 模式继续识别，correctionBudget 迁移。
    fs.writeFileSync(file, JSON.stringify({ contextTab: 'show', languageStatsTab: 'show', promptInjection: 'on', trailingReminder: 'stream', trailingNeutral: 'short', correctionBudget: '4', tailGuard: 'on', adaptiveBudget: 'on' }), 'utf8')
    const legacy = createExperimentalSettings(dir).get()
    assert.equal(legacy.promptInjection, 'on')
    assert.equal(legacy.trailingNeutral, 'short')
    assert.equal(legacy.maxPerTurn, 4)
    assert.equal('correctionBudget' in legacy, false)
    assert.equal('contextTab' in legacy, false)
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})
