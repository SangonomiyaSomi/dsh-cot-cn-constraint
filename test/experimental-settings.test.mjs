import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {
  DEFAULT_EXPERIMENTAL_SETTINGS, normalizeExperimentalSettings, normalizeExperimentalSetting, createExperimentalSettings,
} from '../lib/experimental-settings.mjs'

test('实验热设置默认值：两个标签显示、提示词注入全部设置默认关闭', () => {
  assert.deepEqual(DEFAULT_EXPERIMENTAL_SETTINGS, {
    contextTab: 'show', languageStatsTab: 'show', promptInjection: 'off', trailingReminder: 'off',
    trailingNeutral: 'off', correctionBudget: '0', tailGuard: 'off', adaptiveBudget: 'off',
  })
  assert.deepEqual(normalizeExperimentalSettings(null), DEFAULT_EXPERIMENTAL_SETTINGS)
  assert.deepEqual(normalizeExperimentalSettings({ promptInjection: 'on' }), {
    ...DEFAULT_EXPERIMENTAL_SETTINGS, promptInjection: 'on',
  }, '只开启总开关时，其余设置保持默认关闭')
  assert.deepEqual(normalizeExperimentalSettings({ contextTab: 'hide', languageStatsTab: 'hide', trailingNeutral: 'full', extra: '<script>' }), {
    ...DEFAULT_EXPERIMENTAL_SETTINGS, contextTab: 'hide', languageStatsTab: 'hide', trailingNeutral: 'full',
  })
  assert.deepEqual(normalizeExperimentalSettings({
    promptInjection: 'on', trailingReminder: 'stream', trailingNeutral: 'short',
    correctionBudget: '3', tailGuard: 'on', adaptiveBudget: 'on',
  }), {
    ...DEFAULT_EXPERIMENTAL_SETTINGS, promptInjection: 'on', trailingReminder: 'stream', trailingNeutral: 'short',
    correctionBudget: '3', tailGuard: 'on', adaptiveBudget: 'on',
  }, '用户已保存的显式设置继续生效，不强制重置')
})

test('热设置白名单归一化：预算限制 0–50 整数，非法枚举被拒绝', () => {
  assert.equal(normalizeExperimentalSetting('correctionBudget', '0'), '0')
  assert.equal(normalizeExperimentalSetting('correctionBudget', 9), '9')
  assert.equal(normalizeExperimentalSetting('correctionBudget', -2), '0')
  assert.equal(normalizeExperimentalSetting('correctionBudget', 99), '50')
  assert.equal(normalizeExperimentalSetting('correctionBudget', '4.6'), '5')
  assert.equal(normalizeExperimentalSetting('tailGuard', 'off'), 'off')
  for (const bad of ['abc', '', null, {}, Number.NaN]) assert.throws(() => normalizeExperimentalSetting('correctionBudget', bad))
  assert.throws(() => normalizeExperimentalSetting('contextTab', 'tab'))
  assert.throws(() => normalizeExperimentalSetting('unknown', 'x'))
})

test('实验热设置原子写入独立 JSON，重载保留；损坏文件回退默认且不含任何会话文本字段', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-exp-settings-'))
  try {
    const store = createExperimentalSettings(dir)
    assert.deepEqual(store.get(), DEFAULT_EXPERIMENTAL_SETTINGS)
    const after = store.set('contextTab', 'hide')
    assert.equal(after.contextTab, 'hide')
    assert.equal(store.set('languageStatsTab', 'hide').languageStatsTab, 'hide')
    assert.equal(store.set('promptInjection', 'on').promptInjection, 'on')
    assert.equal(store.set('trailingReminder', 'stream').trailingReminder, 'stream')
    assert.equal(store.set('trailingNeutral', 'full').trailingNeutral, 'full')
    assert.equal(store.set('correctionBudget', 7).correctionBudget, '7')
    assert.equal(store.set('tailGuard', 'on').tailGuard, 'on')
    assert.equal(store.set('adaptiveBudget', 'on').adaptiveBudget, 'on')
    assert.throws(() => store.set('contextTab', 'bogus'))
    assert.equal(store.get().contextTab, 'hide', '失败写入不改内存状态')
    const raw = JSON.parse(fs.readFileSync(path.join(dir, 'ui-settings.json'), 'utf8'))
    assert.deepEqual(Object.keys(raw).sort(), [
      'adaptiveBudget', 'contextTab', 'correctionBudget', 'languageStatsTab', 'promptInjection', 'tailGuard', 'trailingNeutral', 'trailingReminder',
    ])
    assert.equal(raw.correctionBudget, '7')
    assert.equal(raw.promptInjection, 'on')
    assert.deepEqual(createExperimentalSettings(dir).get(), raw, '从磁盘重新加载')
    fs.writeFileSync(path.join(dir, 'ui-settings.json'), '{broken', 'utf8')
    assert.deepEqual(createExperimentalSettings(dir).get(), DEFAULT_EXPERIMENTAL_SETTINGS)
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})
