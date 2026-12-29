// v1.1.0 自动检测并翻译：文本分段、候选提取、缓存应用、还原与设置的单元测试（不访问网络）。
import test, { after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {
  isNaturalEnglish, splitForTranslation, splitLongCore, pendingSegments, composeCandidate,
  acceptableTranslation, extractJsCandidates, autoApply, autoRestore, autoSummary, scanCandidates,
  loadSettings, saveSettings, loadApplied, loadCache, saveCache, writeAutoState, readAutoState,
  OWN_NAME, STATE_NAME, DEFAULT_STATE,
  translationKey, listThirdPartyPlugins,
} from '../lib/autotranslate.mjs'

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-cn-auto-'))
after(() => { fs.rmSync(TMP, { recursive: true, force: true }) })

const PLUGIN_CODE = [
  '// fake third-party DSH plugin for tests',
  "export const name = 'fake-plugin'",
  "export const inject = ['tools', 'systemPrompt']",
  'export function apply(ctx) {',
  "  ctx.systemPrompt.section({ name: 'fake-guide', order: 9999, text: 'Always explain your reasoning step by step before answering the question.' })",
  '  ctx.tools.register({',
  "    name: 'fake_demo',",
  "    description: 'Run a demo command in the workspace to show the current status.',",
  "    parameters: { type: 'object', properties: { path: { type: 'string', description: 'The path to inspect in the workspace.' } } },",
  '  })',
  '}',
  '',
].join('\n')

function makeSandbox() {
  const root = fs.mkdtempSync(path.join(TMP, 'sandbox-'))
  const profileDir = path.join(root, 'profile')
  const dataDir = path.join(root, 'data')
  const stateDir = path.join(root, 'state')
  const pluginDir = path.join(profileDir, 'node_modules', 'fake-plugin')
  fs.mkdirSync(pluginDir, { recursive: true })
  fs.mkdirSync(dataDir, { recursive: true })
  fs.mkdirSync(stateDir, { recursive: true })
  fs.writeFileSync(path.join(profileDir, 'package.json'), JSON.stringify({
    name: 'dsh-profile-test', private: true,
    dsh: { profile: { bundles: ['@deepseek-ai/dsh-base', 'fake-plugin', 'dsh-cot-cn-constraint', 'not-a-dsh-plugin'] } },
  }, null, 2))
  fs.writeFileSync(path.join(pluginDir, 'package.json'), JSON.stringify({
    name: 'fake-plugin', version: '1.2.3', main: './index.js', exports: { '.': './index.js' },
    dsh: { bundle: { patch: './cordis.patch.yml' } },
  }, null, 2))
  fs.writeFileSync(path.join(pluginDir, 'cordis.patch.yml'), '- insert:\n    - id: fake-plugin\n      name: fake-plugin\n')
  fs.writeFileSync(path.join(pluginDir, 'index.js'), PLUGIN_CODE)
  fs.writeFileSync(path.join(dataDir, 'manifest.json'), JSON.stringify({ formatVersion: 2, files: [] }, null, 2))
  return { root, profileDir, dataDir, stateDir, pluginDir, entry: path.join(pluginDir, 'index.js') }
}

test('isNaturalEnglish：英文自然语言通过，中文、路径、占位符、短标识符不通过', () => {
  assert.equal(isNaturalEnglish('Run a demo command in the workspace to show the current status.'), true)
  assert.equal(isNaturalEnglish('The command to run'), true)
  assert.equal(isNaturalEnglish('这是一个中文句子。'), false)
  assert.equal(isNaturalEnglish('C:\\Program Files\\nodejs\\node.exe'), false)
  assert.equal(isNaturalEnglish('/usr/local/bin/node'), false)
  assert.equal(isNaturalEnglish('Run a command with {{name}} and ${value}.'), false)
  assert.equal(isNaturalEnglish('Timeout: %s seconds for request.'), false)
  assert.equal(isNaturalEnglish('src/lib/index.js'), false)
  assert.equal(isNaturalEnglish('ok'), false)
  assert.equal(isNaturalEnglish(''), false)
})

test('正式包名称排除自身，并继续沿用同名状态目录保留既有设置与缓存', () => {
  assert.equal(OWN_NAME, 'dsh-cot-cn-constraint')
  assert.equal(STATE_NAME, 'dsh-cot-cn-constraint')
  assert.equal(DEFAULT_STATE, path.join(os.homedir(), '.dsh', 'dsh-cot-cn-constraint'))
  assert.equal(OWN_NAME, 'dsh-cot-cn-constraint')
})

test('splitForTranslation：拼接后等于原文，保留空白；Markdown 代码围栏不翻译', () => {
  const text = 'Line one explains the first behavior in detail.\n\n  Line two explains the second behavior in detail.\n'
  const parts = splitForTranslation(text, 'js')
  assert.equal(parts.map((p) => p.text).join(''), text)
  const translated = parts.filter((p) => p.type === 'tr')
  assert.equal(translated.length, 2)
  assert.equal(translated[0].text, 'Line one explains the first behavior in detail.')
  assert.equal(translated[1].text, 'Line two explains the second behavior in detail.')
  for (const p of parts) if (p.type === 'tr') assert.equal(p.key, translationKey(p.text))

  const md = '# Heading\n\nUse this tool to inspect the project before changes are made.\n\n```js\nconst demo = "this code sentence must stay exactly the same";\n```\n'
  const mp = splitForTranslation(md, 'md')
  assert.equal(mp.map((p) => p.text).join(''), md)
  const tr = mp.filter((p) => p.type === 'tr').map((p) => p.text)
  assert.ok(tr.some((s) => s.includes('Use this tool to inspect')))
  assert.ok(!tr.some((s) => s.includes('const demo')), '代码围栏内的行不应进入翻译')
})

test('splitLongCore：超长文本分块后严格还原原文', () => {
  const sentence = 'This sentence explains a thoughtful behavior in plain English. '
  const long = sentence.repeat(90).trim()
  const chunks = splitLongCore(long, 300)
  assert.ok(chunks.length > 1)
  assert.ok(chunks.every((c) => c.length <= 300))
  assert.equal(chunks.join(''), long)
})

test('extractJsCandidates：识别 description 字面量与拼接、systemPrompt 的 text，跳过中文和占位符', () => {
  const src = [
    "const a = { description: 'Run a demo command ' + 'to show the current status.', parameters: {} }",
    'const b = { description: `Explain in detail why this method is preferred for large inputs.` }',
    "const c = { description: '已经是中文的说明文本，不需要自动翻译。' }",
    "const d = { description: 'Use {{placeholder}} to format the output nicely.' }",
    "// systemPrompt registration below",
    "const e = { name: 'guide', order: 10, text: 'Always verify assumptions before making a change to the project.' }",
    "const f = { description: 'escaped \\'quote\\' inside a normal English sentence works.' }",
  ].join('\n')
  const list = extractJsCandidates(src)
  const values = list.map((c) => c.original)
  assert.ok(values.includes('Run a demo command to show the current status.'))
  assert.ok(values.includes('Explain in detail why this method is preferred for large inputs.'))
  assert.ok(values.includes('Always verify assumptions before making a change to the project.'))
  assert.ok(values.includes("escaped 'quote' inside a normal English sentence works."))
  assert.ok(!values.some((v) => v.includes('已经是中文')))
  assert.ok(!values.some((v) => v.includes('{{placeholder}}')))
  const first = list.find((c) => c.original.startsWith('Run a demo'))
  assert.equal(src.slice(first.start, first.end), "'Run a demo command ' + 'to show the current status.'")
})

test('扫描只读取第三方 DSH 插件实际入口，识别工具说明、参数说明与 systemPrompt 文本', () => {
  const s = makeSandbox()
  const plugins = listThirdPartyPlugins(s.profileDir)
  assert.deepEqual(plugins.map((p) => p.name), ['fake-plugin'])
  const scan = scanCandidates({ profileDir: s.profileDir, dataDir: s.dataDir })
  assert.equal(scan.candidates.length, 3)
  const origs = scan.candidates.map((c) => c.original)
  assert.ok(origs.includes('Run a demo command in the workspace to show the current status.'))
  assert.ok(origs.includes('The path to inspect in the workspace.'))
  assert.ok(origs.includes('Always explain your reasoning step by step before answering the question.'))
  for (const c of scan.candidates) {
    assert.equal(c.rel, 'node_modules/fake-plugin/index.js')
    assert.equal(c.plugin, 'fake-plugin')
    assert.equal(c.parts.map((p) => p.text).join(''), c.original)
  }
  // 候选位置精确对应源码中的字面量
  for (const c of scan.candidates) assert.equal(PLUGIN_CODE.slice(c.start, c.end), "'" + c.original + "'")
})

test('缓存片段 → 组装译文 → 改写源码 → 自动应用 → 再次应用无变更 → 完整还原', () => {
  const s = makeSandbox()
  const scan = scanCandidates({ profileDir: s.profileDir, dataDir: s.dataDir })
  const cache = loadCache(s.stateDir)
  const pending = pendingSegments(scan.candidates, cache)
  assert.equal(pending.length, 3)
  for (let i = 0; i < pending.length; i++) {
    cache.segments[pending[i].key] = { source: pending[i].text, zh: '中文自动译文' + (i + 1), provider: 'test', at: new Date().toISOString() }
  }
  saveCache(s.stateDir, cache)
  assert.equal(pendingSegments(scan.candidates, loadCache(s.stateDir)).length, 0)
  for (const c of scan.candidates) {
    const out = composeCandidate(c, cache)
    assert.match(out, /中文自动译文/u)
  }
  assert.equal(acceptableTranslation('English source text.', '中文译文'), true)
  assert.equal(acceptableTranslation('English source text.', 'English source text.'), false)
  assert.equal(acceptableTranslation('English source text.', 'still English'), false)

  const original = fs.readFileSync(s.entry, 'utf8')
  const applied = autoApply({ profileDir: s.profileDir, dataDir: s.dataDir, stateDir: s.stateDir })
  assert.equal(applied.changed, 1)
  assert.equal(applied.files.length, 1)
  assert.equal(applied.files[0].items, 3)
  const rewritten = fs.readFileSync(s.entry, 'utf8')
  for (const n of [1, 2, 3]) assert.ok(rewritten.includes('"中文自动译文' + n + '"'), '应写入 JSON 安全的中文字符串字面量')
  assert.ok(!rewritten.includes('Run a demo command in the workspace to show the current status.'))
  assert.ok(rewritten.includes("name: 'fake_demo'"), '非说明代码保持原样')
  assert.ok(rewritten.includes("inject = ['tools', 'systemPrompt']"), '代码标识符保持原样')

  const appliedState = loadApplied(s.stateDir)
  assert.equal(Object.keys(appliedState.files).length, 1)
  assert.equal(appliedState.files['node_modules/fake-plugin/index.js'].items, 3)
  const summary = autoSummary(s.stateDir)
  assert.equal(summary.appliedFiles, 1)
  assert.equal(summary.appliedItems, 3)
  assert.equal(summary.translatedSegments, 3)
  assert.equal(summary.enabled, false)

  // 再次扫描：已翻成中文的说明不再是候选；再次应用没有新变更
  const scanAfter = scanCandidates({ profileDir: s.profileDir, dataDir: s.dataDir })
  assert.equal(scanAfter.candidates.length, 0)
  const again = autoApply({ profileDir: s.profileDir, dataDir: s.dataDir, stateDir: s.stateDir })
  assert.equal(again.changed, 0)

  // 还原：文件字节完全回到原文，译文缓存与设置摘要仍保留
  const restored = autoRestore({ profileDir: s.profileDir, stateDir: s.stateDir })
  assert.equal(restored.restored, 1)
  assert.equal(fs.readFileSync(s.entry, 'utf8'), original)
  assert.equal(Object.keys(loadApplied(s.stateDir).files).length, 0)
  assert.equal(Object.keys(loadCache(s.stateDir).segments).length, 3)
  const restoredAgain = autoRestore({ profileDir: s.profileDir, stateDir: s.stateDir })
  assert.equal(restoredAgain.restored, 0)
})

test('自动译文被插件更新/外部修改后，还原不会覆盖新内容（标记 stale 并放弃记录）', () => {
  const s = makeSandbox()
  const scan = scanCandidates({ profileDir: s.profileDir, dataDir: s.dataDir })
  const cache = loadCache(s.stateDir)
  pendingSegments(scan.candidates, cache).forEach((p, i) => { cache.segments[p.key] = { source: p.text, zh: '译文' + i, provider: 'test', at: new Date().toISOString() } })
  saveCache(s.stateDir, cache)
  autoApply({ profileDir: s.profileDir, dataDir: s.dataDir, stateDir: s.stateDir })
  fs.appendFileSync(s.entry, '\n// plugin updated after auto apply\n')
  const updated = fs.readFileSync(s.entry, 'utf8')
  const res = autoRestore({ profileDir: s.profileDir, stateDir: s.stateDir })
  assert.equal(res.restored, 0)
  assert.equal(res.stale, 1)
  assert.equal(fs.readFileSync(s.entry, 'utf8'), updated, '外部更新后的文件必须保持原样')
  assert.equal(Object.keys(loadApplied(s.stateDir).files).length, 0)
})

test('旧硬编码第三方精翻已移除：自动扫描不再跳过任何第三方插件说明', () => {
  const s = makeSandbox()
  const dataDir = path.join(s.root, 'data-covered')
  fs.mkdirSync(dataDir, { recursive: true })
  fs.writeFileSync(path.join(dataDir, 'manifest.json'), JSON.stringify({ formatVersion: 2, files: [{ group: 'third-party', location: 'profile', path: 'node_modules/fake-plugin/index.js' }] }))
  const scan = scanCandidates({ profileDir: s.profileDir, dataDir })
  assert.ok(scan.candidates.length > 0, '即使旧清单曾声明覆盖，也要由自动翻译统一接管')
  assert.ok(scan.candidates.every((c) => c.rel === 'node_modules/fake-plugin/index.js'))
})

test('设置与状态文件：默认关闭、持久化开关、自动状态阶段', () => {
  const s = makeSandbox()
  assert.deepEqual(loadSettings(s.stateDir), { autoTranslate: false })
  saveSettings(s.stateDir, { autoTranslate: true })
  assert.equal(loadSettings(s.stateDir).autoTranslate, true)
  assert.equal(autoSummary(s.stateDir).enabled, true)
  writeAutoState(s.stateDir, { phase: 'translating', message: '正在翻译', totalSegments: 3, translatedSegments: 1 })
  const sum = autoSummary(s.stateDir)
  assert.equal(sum.state.phase, 'translating')
  assert.equal(sum.state.message, '正在翻译')
  assert.equal(readAutoState(s.stateDir).translatedSegments, 1)
  saveSettings(s.stateDir, { autoTranslate: false })
  assert.equal(autoSummary(s.stateDir).enabled, false)
})
