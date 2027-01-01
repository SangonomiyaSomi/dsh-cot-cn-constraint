// v1.4.5：内嵌 dsh-context 升级至 0.101.2；提示词注入全部设置（含启用状态）默认关闭，并提醒按需开启。
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { DEFAULT_EXPERIMENTAL_SETTINGS } from '../lib/experimental-settings.mjs'
import { DEFAULT_MAX_PER_TURN, PROMPT_INJECTION_INFO } from '../lib/prompt-injection.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const read = (...parts) => fs.readFileSync(path.join(ROOT, ...parts), 'utf8')
const EMBEDDED = path.join('experimental', 'dsh-context')

const OFF_DEFAULTS = {
  promptInjection: 'off',
  trailingReminder: 'off',
  trailingNeutral: 'off',
  correctionBudget: '0',
  tailGuard: 'off',
  adaptiveBudget: 'off',
}

test('v1.4.5 服务端、授权回退值与客户端状态：提示词注入全部设置默认关闭', () => {
  assert.deepEqual(DEFAULT_EXPERIMENTAL_SETTINGS, {
    contextTab: 'show', languageStatsTab: 'show', ...OFF_DEFAULTS,
  })
  assert.equal(DEFAULT_MAX_PER_TURN, 0)
  assert.equal(PROMPT_INJECTION_INFO.defaultMaxPerTurn, 0)
  const clientSettings = read(EMBEDDED, 'src', 'client', 'settings.ts')
  const block = clientSettings.match(/promptInjection: 'off',[\s\S]*?adaptiveBudget: 'off',/)
  assert.ok(block, '客户端 SettingsState 的默认值应全部关闭')
  for (const [key, value] of Object.entries(OFF_DEFAULTS)) {
    assert.ok(new RegExp(`${key}: '${value}'`).test(block[0]), `客户端默认 ${key} 应为 ${value}`)
  }
  assert.ok(clientSettings.includes('normalizeCorrectionBudget(v.correctionBudget, 0)'), '客户端纠正预算回退应为 0')
})

test('v1.4.5 提示词注入界面：默认关闭提醒、按需开启说明与全部关闭的恢复按钮', () => {
  const view = read(EMBEDDED, 'src', 'client', 'components', 'promptInjectionView.tsx')
  assert.ok(view.includes('默认全部关闭，请按需开启。'))
  assert.ok(view.includes('恢复默认（全部关闭）'))
  assert.ok(view.includes("['promptInjection', 'off'], ['trailingReminder', 'off'], ['trailingNeutral', 'off'],"))
  assert.ok(view.includes("['correctionBudget', '0'], ['tailGuard', 'off'], ['adaptiveBudget', 'off'],"))
  assert.ok(view.includes('已恢复默认设置：全部关闭'))
  assert.ok(!view.includes('恢复推荐设置') && !view.includes('（推荐）'), '旧的推荐开启文案不应残留')
  const clientBundle = read('lib', 'client.js')
  assert.ok(clientBundle.includes('默认全部关闭，请按需开启。'), '构建后的客户端应包含默认关闭提醒')
  assert.ok(clientBundle.includes('恢复默认（全部关闭）'), '构建后的客户端应包含新的恢复按钮文案')
  assert.ok(clientBundle.includes('已恢复默认设置：全部关闭'))
})

test('v1.4.5 版本、文档与 Release note 原因说明齐全，文档同步当前嵌入式 dsh-context 版本', () => {
  const pkg = JSON.parse(read('package.json'))
  assert.equal(pkg.version, '1.4.7')
  assert.equal(JSON.parse(read(EMBEDDED, 'package.json')).version, '0.101.3')
  const changelog = read('docs', 'CHANGELOG.md')
  const start = changelog.indexOf('## 1.4.5')
  assert.ok(start > 0, 'CHANGELOG 应保留 1.4.5 历史记录')
  const head = changelog.slice(start, changelog.indexOf('## 1.4.4'))
  assert.match(head, /^## 1\.4\.5 — 2026-12-29/)
  assert.ok(head.includes('dsh-context@0.101.2') || head.includes('dsh-context` 升级至 `0.101.2') || head.includes('0.101.2'))
  assert.ok(head.includes('继续以简体中文思考'), '应说明旧推荐设置可能让思维链以类似“继续以简体中文思考”开头')
  assert.ok(head.includes('性能下降') && head.includes('加速思维链崩坏'), '应说明可能影响代码任务性能并加速思维链崩坏')
  assert.ok(head.includes('默认全部关闭') && head.includes('按需开启'), '应说明全部设置默认关闭并按需开启')
  const readme = read('README.md')
  assert.ok(readme.includes('0.101.3'))
  assert.ok(readme.includes('默认全部关闭') && readme.includes('按需开启'))
  const notices = read('docs', 'THIRD-PARTY-NOTICES.md')
  assert.ok(notices.includes('0.101.3'))
})
