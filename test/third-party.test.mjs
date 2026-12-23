// 动态第三方插件清单：按当前实际安装的插件与存在的文件列出内置精翻和自动翻译条目；
// 卸载后条目、计数、自动记录、孤立缓存与备份自动清理。
import test, { after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import crypto from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import {
  autoApply, autoRestore, autoSummary, loadApplied, loadCache, saveCache, loadSettings, saveSettings,
  scanCandidates, autoDir, readAutoState, writeAutoState,
} from '../lib/autotranslate.mjs'
import { AUTO_CATEGORY, AUTO_CATEGORY_LABEL, autoEntryContent, buildThirdPartyCatalog, buildThirdPartyView } from '../lib/third-party.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const APPLY = path.join(ROOT, 'lib', 'apply.mjs')
const sha256 = (buf) => crypto.createHash('sha256').update(buf).digest('hex')
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-cn-third-party-'))
after(() => { fs.rmSync(TMP, { recursive: true, force: true }) })

const BETA_CODE = [
  '// fake beta third-party DSH plugin for tests',
  "export const name = 'mock-beta'",
  "export { name as pluginName }",
  'export function apply(ctx) {',
  "  ctx.systemPrompt.section({ name: 'beta-guide', order: 10, text: 'Always explain your reasoning step by step before answering the question.' })",
  "  ctx.tools.register({ name: 'beta_demo', description: 'Run a demo command in the workspace to show the current status.' })",
  '}',
  '',
].join('\n')
const DELTA_CODE = [
  '// fake delta third-party DSH plugin for tests',
  "export const name = 'mock-delta'",
  "export const tool = { name: 'delta_demo', description: 'Inspect the archived lines of the current project for debugging.' }",
  '',
].join('\n')

function runEngine(args) {
  const r = spawnSync(process.execPath, [APPLY, ...args], { encoding: 'utf8' })
  return { status: r.status, stdout: r.stdout || '', stderr: r.stderr || '' }
}

function writeProfilePkg(s) {
  fs.writeFileSync(path.join(s.profileDir, 'package.json'), JSON.stringify({
    name: 'dsh-profile-test', private: true, dsh: { profile: { bundles: s.bundles } },
  }, null, 2))
}

function setupDynamic() {
  const root = fs.mkdtempSync(path.join(TMP, 'case-'))
  const s = {
    root,
    resources: path.join(root, 'resources'),
    profileDir: path.join(root, 'profile'),
    dataDir: path.join(root, 'data'),
    stateDir: path.join(root, 'state'),
    bundles: ['@deepseek-ai/dsh-base'],
    items: [],
  }
  for (const d of [s.resources, s.profileDir, s.dataDir, s.stateDir]) fs.mkdirSync(d, { recursive: true })
  s.common = ['--data', s.dataDir, '--resources', s.resources, '--profile', s.profileDir, '--state-dir', s.stateDir]
  return s
}

function addPlugin(s, name, options = {}) {
  const dir = path.join(s.profileDir, 'node_modules', ...name.split('/'))
  fs.mkdirSync(dir, { recursive: true })
  fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({
    name, version: options.version || '1.0.0', main: './index.js', exports: { '.': './index.js' },
    dsh: { bundle: { patch: './cordis.patch.yml' } },
  }, null, 2))
  fs.writeFileSync(path.join(dir, 'cordis.patch.yml'), `- insert:\n    - id: ${name}\n      name: ${name}\n`)
  fs.writeFileSync(path.join(dir, 'index.js'), options.code || `export const name = ${JSON.stringify(name)};\n`)
  if (options.bundled !== false) {
    s.bundles.push(name)
    writeProfilePkg(s)
  }
  return dir
}

function addBuiltin(s, rel, options = {}) {
  const id = options.id || rel.split('/').pop().replace(/\W/g, '_')
  const srcBuf = Buffer.from(`export const ${id} = 'Original English source for ${id} in tests.';\n`)
  const zhBuf = Buffer.from(`export const ${id} = '用于测试的中文译文：${id}。';\n`)
  for (const [side, buf] of [['source', srcBuf], ['files', zhBuf]]) {
    const file = path.join(s.dataDir, side, 'profile', ...rel.split('/'))
    fs.mkdirSync(path.dirname(file), { recursive: true })
    fs.writeFileSync(file, buf)
  }
  const category = options.category || 'dynamic-context'
  const label = options.label || id + ' 提示词（第三方）'
  s.items.push({ group: 'third-party', location: 'profile', path: rel, category, label, sourceSha256: sha256(srcBuf), sha256: sha256(zhBuf) })
  const state = options.state || 'source'
  if (options.exists !== false) {
    const target = path.join(s.profileDir, ...rel.split('/'))
    fs.mkdirSync(path.dirname(target), { recursive: true })
    if (state === 'source') fs.writeFileSync(target, srcBuf)
    else if (state === 'zh') fs.writeFileSync(target, zhBuf)
    else if (state === 'changed') fs.writeFileSync(target, Buffer.from(`// changed after update ${id}\n`))
  }
  return { rel, source: srcBuf.toString('utf8'), zh: zhBuf.toString('utf8'), label, category }
}

function finalizeData(s) {
  fs.writeFileSync(path.join(s.dataDir, 'manifest.json'), JSON.stringify({ formatVersion: 2, files: s.items }, null, 2))
}

/** 用测试译文填满指定插件的全部候选并自动应用。 */
function applyFakeAuto(s, pluginName) {
  const scan = scanCandidates({ profileDir: s.profileDir, dataDir: s.dataDir, stateDir: s.stateDir })
  const mine = scan.candidates.filter((c) => c.plugin === pluginName)
  assert.ok(mine.length > 0, `${pluginName} 应扫描到候选`)
  const cache = loadCache(s.stateDir)
  const keys = []
  let n = 0
  for (const c of mine) {
    for (const p of c.parts) {
      if (p.type !== 'tr') continue
      keys.push(p.key)
      if (!cache.segments[p.key]) cache.segments[p.key] = { source: p.text, zh: `自动译文${++n}：${p.text.slice(0, 16)}`, provider: 'test', at: new Date().toISOString() }
    }
  }
  saveCache(s.stateDir, cache)
  const result = autoApply({ profileDir: s.profileDir, dataDir: s.dataDir, stateDir: s.stateDir })
  return { result, candidates: mine, keys }
}

function makeCatalog(s) {
  return {
    formatVersion: 1,
    groups: [
      { id: 'official', label: '官方提示词', categories: [] },
      {
        id: 'third-party', label: '第三方插件',
        categories: [{
          id: 'dynamic-context', label: '动态上下文',
          files: s.items.map((it) => ({
            location: it.location, path: it.path, label: it.label, category: it.category,
            sourceSize: 10, zhSize: 12, segments: [{ label: '示例', old: 'old', new: '新' }],
          })),
        }],
      },
    ],
  }
}

function thirdPartyFiles(catalog) {
  return catalog.groups.filter((g) => g.id === 'third-party').flatMap((g) => g.categories.flatMap((c) => c.files))
}

test('动态第三方清单：只列已安装插件中实际存在的条目，自动翻译片段可查看原文与译文', () => {
  const s = setupDynamic()
  addPlugin(s, 'mock-alpha')
  addPlugin(s, 'mock-gone', { bundled: false }) // 已不在 bundles 中：视为未安装
  addPlugin(s, 'mock-beta', { code: BETA_CODE })
  const A = addBuiltin(s, 'node_modules/mock-alpha/dist/a.js', { id: 'alphaA', state: 'source', category: 'dynamic-context' })
  const B = addBuiltin(s, 'node_modules/mock-alpha/dist/b.js', { id: 'alphaB', state: 'zh', category: 'dynamic-context' })
  const C = addBuiltin(s, 'node_modules/mock-alpha/dist/c.js', { id: 'alphaC', state: 'zh', exists: false }) // 清单有、磁盘没有
  const D = addBuiltin(s, 'node_modules/mock-gone/dist/x.js', { id: 'goneD', state: 'zh', exists: true }) // 插件未安装
  finalizeData(s)

  const betaOriginal = fs.readFileSync(path.join(s.profileDir, 'node_modules', 'mock-beta', 'index.js'), 'utf8')
  const beta = applyFakeAuto(s, 'mock-beta')
  assert.equal(beta.result.changed, 1)
  assert.equal(beta.candidates.length, 2)
  const betaRel = 'node_modules/mock-beta/index.js'
  const betaDir = path.join(s.profileDir, 'node_modules', 'mock-beta')
  const betaCurrent = fs.readFileSync(path.join(betaDir, 'index.js'), 'utf8')
  assert.notEqual(betaCurrent, betaOriginal)

  const opts = { profileDir: s.profileDir, dataDir: s.dataDir, stateDir: s.stateDir }
  const view = buildThirdPartyView(opts)
  assert.deepEqual(view.counts, { zh: 2, source: 1, previous: 0, changed: 0, missing: 0 })
  assert.deepEqual(view.entries.map((e) => e.path).sort(), [A.rel, B.rel, betaRel].sort())
  assert.ok(!view.entries.some((e) => e.path === C.rel || e.path === D.rel), '不存在的文件或未安装插件的条目必须消失')
  assert.equal(view.entries.find((e) => e.path === A.rel).state, 'source')
  assert.equal(view.entries.find((e) => e.path === A.rel).origin, 'builtin')
  assert.equal(view.entries.find((e) => e.path === A.rel).toggleable, true)
  assert.equal(view.entries.find((e) => e.path === B.rel).state, 'zh')
  const auto = view.entries.find((e) => e.origin === 'auto')
  assert.equal(auto.path, betaRel)
  assert.equal(auto.state, 'zh')
  assert.equal(auto.toggleable, false)
  assert.equal(auto.category, AUTO_CATEGORY)
  assert.equal(auto.plugin, 'mock-beta')
  assert.equal(view.categories['dynamic-context'].counts.missing, 0)
  assert.deepEqual(view.categories[AUTO_CATEGORY].counts, { zh: 1, source: 0, previous: 0, changed: 0, missing: 0 })
  assert.ok(view.plugins.some((p) => p.name === 'mock-beta'))
  assert.ok(!view.plugins.some((p) => p.name === 'mock-gone'))

  // 动态内容清单：内置分类只保留存在的 A、B；自动翻译作为独立分类列出。
  const built = buildThirdPartyCatalog({ ...opts, catalog: makeCatalog(s) })
  const files = thirdPartyFiles({ groups: [built.group] })
  assert.deepEqual(files.map((f) => f.path).sort(), [A.rel, B.rel, betaRel].sort())
  assert.ok(!files.some((f) => f.path === C.rel || f.path === D.rel))
  const autoCat = built.group.categories.find((c) => c.id === AUTO_CATEGORY)
  assert.equal(autoCat.label, AUTO_CATEGORY_LABEL)
  assert.equal(autoCat.files.length, 1)
  const autoFile = autoCat.files[0]
  assert.equal(autoFile.origin, 'auto')
  assert.equal(autoFile.sourceSize, Buffer.byteLength(betaOriginal, 'utf8'))
  assert.equal(autoFile.zhSize, fs.statSync(path.join(betaDir, 'index.js')).size)
  assert.equal(autoFile.segments.length, 2)
  assert.ok(autoFile.segments.some((seg) => seg.old.includes('Always explain your reasoning step by step') && seg.new.includes('自动译文')))
  assert.ok(autoFile.segments.some((seg) => seg.old.includes('Run a demo command in the workspace') && seg.new.includes('自动译文')))

  // 自动条目的完整原文/译文：原文来自备份，译文来自当前插件文件。
  const src = autoEntryContent({ ...opts, path: betaRel, side: 'source' })
  const zh = autoEntryContent({ ...opts, path: betaRel, side: 'zh' })
  assert.equal(src.text, betaOriginal)
  assert.equal(zh.text, betaCurrent)
  assert.equal(autoEntryContent({ ...opts, path: 'node_modules/mock-beta/not-there.js', side: 'source' }), null)
  assert.equal(autoEntryContent({ ...opts, path: betaRel, side: 'other' }), null)

  // 状态接口：第三方 2 项已中文化 + 1 项原版，缺失 0；不再把未安装/不存在的静态条目算进来。
  let r = runEngine(['--mode', 'status', '--json', ...s.common])
  assert.equal(r.status, 0, r.stderr)
  let status = JSON.parse(r.stdout)
  assert.deepEqual(status.groups['third-party'].counts, { zh: 2, source: 1, previous: 0, changed: 0, missing: 0 })
  assert.equal(status.auto.appliedFiles, 1)
  assert.equal(status.auto.appliedItems, 2)
  assert.equal(status.thirdParty.plugins.some((p) => p.name === 'mock-gone'), false)

  // 卸载自动翻译过的 mock-beta：目录、bundles 记录一并移除。
  fs.rmSync(betaDir, { recursive: true, force: true })
  s.bundles = s.bundles.filter((n) => n !== 'mock-beta')
  writeProfilePkg(s)
  r = runEngine(['--mode', 'status', '--json', ...s.common])
  assert.equal(r.status, 0, r.stderr)
  status = JSON.parse(r.stdout)
  assert.deepEqual(status.groups['third-party'].counts, { zh: 1, source: 1, previous: 0, changed: 0, missing: 0 })
  assert.deepEqual(status.groups['third-party'].files.map((f) => f.path).sort(), [A.rel, B.rel].sort())
  assert.equal(status.auto.appliedFiles, 0, '已卸载插件的自动应用记录必须清理')
  assert.equal(status.auto.appliedItems, 0)
  assert.equal(status.auto.translatedSegments, 0, '已卸载插件的孤立缓存必须清理')
  assert.deepEqual(Object.keys(loadApplied(s.stateDir).files), [])
  assert.deepEqual(Object.keys(loadCache(s.stateDir).segments), [])
  assert.deepEqual(fs.readdirSync(path.join(autoDir(s.stateDir), 'originals')), [])
  assert.equal(autoEntryContent({ ...opts, path: betaRel, side: 'source' }), null)

  // 已安装插件更新后少了一个文件：该文件条目同样直接消失，不计缺失。
  fs.rmSync(path.join(s.profileDir, ...B.rel.split('/')))
  r = runEngine(['--mode', 'status', '--json', ...s.common])
  assert.equal(r.status, 0, r.stderr)
  status = JSON.parse(r.stdout)
  assert.deepEqual(status.groups['third-party'].counts, { zh: 0, source: 1, previous: 0, changed: 0, missing: 0 })
  assert.deepEqual(status.groups['third-party'].files.map((f) => f.path), [A.rel])

  // 第三方总开关：存在缺失/已卸载条目时不再报“缺失”，直接中文化剩余的实际条目。
  r = runEngine(['--mode', 'set', '--group', 'third-party', '--target', 'zh', '--skip-changed', '--json', ...s.common])
  assert.equal(r.status, 0, r.stderr)
  let res = JSON.parse(r.stdout)
  assert.equal(res.changed, 1)
  assert.equal(res.skippedMissing, 0)
  assert.deepEqual(res.counts, { zh: 1, source: 0, previous: 0, changed: 0, missing: 0 })
  assert.equal(fs.readFileSync(path.join(s.profileDir, ...A.rel.split('/')), 'utf8'), A.zh)

  r = runEngine(['--mode', 'set', '--group', 'third-party', '--target', 'source', '--skip-changed', '--json', ...s.common])
  assert.equal(r.status, 0, r.stderr)
  res = JSON.parse(r.stdout)
  assert.equal(res.changed, 1)
  assert.deepEqual(res.counts, { zh: 0, source: 1, previous: 0, changed: 0, missing: 0 })
  assert.equal(fs.readFileSync(path.join(s.profileDir, ...A.rel.split('/')), 'utf8'), A.source)

  // 已不存在的内置条目不能再逐项切换（包括仍安装的插件更新后消失的文件，以及已卸载插件的条目）。
  for (const rel of [C.rel, D.rel]) {
    r = runEngine(['--mode', 'set-one', '--location', 'profile', '--path', rel, '--target', 'zh', '--json', ...s.common])
    assert.notEqual(r.status, 0)
    assert.match(r.stderr, /不存在或插件已卸载/u)
  }
  // 仍然存在的内置条目可继续逐项切换，计数含动态条目且没有缺失。
  r = runEngine(['--mode', 'set-one', '--location', 'profile', '--path', A.rel, '--target', 'zh', '--json', ...s.common])
  assert.equal(r.status, 0, r.stderr)
  res = JSON.parse(r.stdout)
  assert.equal(res.changed, 1)
  assert.deepEqual(res.counts, { zh: 1, source: 0, previous: 0, changed: 0, missing: 0 })
})

test('卸载自动翻译插件：对应条目、已应用计数、孤立缓存和备份自动清理；仍安装插件的缓存保留', () => {
  const s = setupDynamic()
  const betaDir = addPlugin(s, 'mock-beta', { code: BETA_CODE })
  addPlugin(s, 'mock-delta', { code: DELTA_CODE })
  finalizeData(s)
  const opts = { profileDir: s.profileDir, dataDir: s.dataDir, stateDir: s.stateDir }
  const betaEntry = path.join(betaDir, 'index.js')
  const deltaEntry = path.join(s.profileDir, 'node_modules', 'mock-delta', 'index.js')
  const betaOriginal = fs.readFileSync(betaEntry, 'utf8')
  const deltaOriginal = fs.readFileSync(deltaEntry, 'utf8')
  const betaAuto = applyFakeAuto(s, 'mock-beta')
  const deltaAuto = applyFakeAuto(s, 'mock-delta')
  assert.equal(betaAuto.result.changed, 1)
  assert.equal(deltaAuto.result.changed, 1)
  const originalsDir = path.join(autoDir(s.stateDir), 'originals')
  assert.equal(fs.readdirSync(originalsDir).length, 2)
  let summary = autoSummary(s.stateDir)
  assert.equal(summary.appliedFiles, 2)
  assert.equal(summary.appliedItems, betaAuto.candidates.length + deltaAuto.candidates.length)
  const deltaKeys = [...new Set(deltaAuto.keys)]

  // 预置已卸载插件遗留的孤立译文、失败记录与备份文件。
  const cache = loadCache(s.stateDir)
  const orphanKey = 'f'.repeat(64)
  cache.segments[orphanKey] = { source: 'Orphaned description from an uninstalled plugin.', zh: '孤立译文', provider: 'test', at: new Date().toISOString() }
  cache.failures['e'.repeat(64)] = { source: 'orphaned failure', error: 'x', at: new Date().toISOString() }
  saveCache(s.stateDir, cache)
  fs.writeFileSync(path.join(originalsDir, 'orphan-backup.orig'), 'orphan original')
  // 模拟旧版本在卸载前写下的空闲摘要：还带着已卸载文件的旧计数。
  writeAutoState(s.stateDir, {
    phase: 'idle', reason: 'startup',
    message: `当前已安装的第三方插件中，可自动翻译的说明均已处理（已应用 ${betaAuto.candidates.length + deltaAuto.candidates.length} 条译文，2 个文件）。`,
  })

  let view = buildThirdPartyView(opts)
  assert.equal(view.entries.length, 2)
  assert.ok(view.entries.every((e) => e.origin === 'auto' && e.state === 'zh' && e.toggleable === false))
  assert.deepEqual(view.autoEntries.map((a) => a.rel).sort(), ['node_modules/mock-beta/index.js', 'node_modules/mock-delta/index.js'].sort())
  assert.ok(view.autoEntries.every((a) => a.segments.length > 0))
  assert.equal(loadCache(s.stateDir).segments[orphanKey], undefined)
  assert.equal(Object.keys(loadCache(s.stateDir).failures).length, 0)

  // 只卸载 mock-beta：它的条目立即消失，mock-delta 的自动译文、缓存和备份保留。
  fs.rmSync(betaDir, { recursive: true, force: true })
  s.bundles = s.bundles.filter((n) => n !== 'mock-beta')
  writeProfilePkg(s)
  view = buildThirdPartyView(opts)
  assert.deepEqual(view.entries.map((e) => e.path), ['node_modules/mock-delta/index.js'])
  assert.deepEqual(view.counts, { zh: 1, source: 0, previous: 0, changed: 0, missing: 0 })
  assert.deepEqual(view.reconcile.removedApplied.map((x) => x.rel), ['node_modules/mock-beta/index.js'])
  assert.equal(view.reconcile.removedApplied[0].reason, 'missing')
  assert.deepEqual(Object.keys(loadApplied(s.stateDir).files), ['node_modules/mock-delta/index.js'])
  assert.deepEqual(Object.keys(loadCache(s.stateDir).segments).sort(), deltaKeys.sort())
  summary = autoSummary(s.stateDir)
  assert.equal(summary.appliedFiles, 1)
  assert.equal(summary.appliedItems, deltaAuto.result.files[0].items)
  assert.equal(summary.translatedSegments, deltaKeys.length)
  assert.equal(summary.failedSegments, 0)
  assert.equal(summary.state.message, `当前已安装的第三方插件中，可自动翻译的说明均已处理（已应用 ${deltaAuto.result.files[0].items} 条译文，1 个文件）。`)
  assert.equal(readAutoState(s.stateDir).message, summary.state.message, '清理后磁盘上的空闲摘要也必须同步')
  assert.equal(fs.readdirSync(originalsDir).length, 1)
  assert.ok(!fs.readdirSync(originalsDir).includes('orphan-backup.orig'))
  assert.equal(autoEntryContent({ ...opts, path: 'node_modules/mock-beta/index.js', side: 'source' }), null)
  assert.equal(autoEntryContent({ ...opts, path: 'node_modules/mock-delta/index.js', side: 'source' }).text, deltaOriginal)
  assert.equal(autoEntryContent({ ...opts, path: 'node_modules/mock-delta/index.js', side: 'zh' }).text, fs.readFileSync(deltaEntry, 'utf8'))

  // 关闭自动翻译/还原后：mock-delta 仍是已安装插件，英文重新出现，缓存保留供再次开启复用。
  const restored = autoRestore(opts)
  assert.equal(restored.restored, 1)
  assert.equal(fs.readFileSync(deltaEntry, 'utf8'), deltaOriginal)
  view = buildThirdPartyView(opts)
  assert.deepEqual(view.entries, [])
  assert.deepEqual(view.counts, { zh: 0, source: 0, previous: 0, changed: 0, missing: 0 })
  assert.deepEqual(Object.keys(loadCache(s.stateDir).segments).sort(), deltaKeys.sort(), '仍安装插件已还原的片段缓存要保留')
  assert.equal(autoSummary(s.stateDir).appliedFiles, 0)
  assert.equal(autoSummary(s.stateDir).translatedSegments, deltaKeys.length)

  // 使用保留的缓存可直接再次应用，无需重新翻译。
  const again = autoApply(opts)
  assert.equal(again.changed, 1)
  view = buildThirdPartyView(opts)
  assert.deepEqual(view.entries.map((e) => e.path), ['node_modules/mock-delta/index.js'])
  assert.equal(view.autoEntries[0].segments.length, deltaAuto.candidates.length)
  assert.equal(betaOriginal.includes('Always explain your reasoning'), true)

  // 插件更新覆盖了自动译文：记录失效并消失，不再把修改后的文件当作自动译文展示。
  fs.appendFileSync(deltaEntry, '\n// plugin updated after auto apply\n')
  view = buildThirdPartyView(opts)
  assert.deepEqual(view.entries, [])
  assert.deepEqual(view.reconcile.removedApplied, [{ rel: 'node_modules/mock-delta/index.js', plugin: 'mock-delta', reason: 'changed' }])
  assert.deepEqual(Object.keys(loadApplied(s.stateDir).files), [])
  assert.deepEqual(Object.keys(loadCache(s.stateDir).segments), [])
  assert.equal(autoEntryContent({ ...opts, path: 'node_modules/mock-delta/index.js', side: 'zh' }), null)
})

test('第三方总开关同时覆盖内置精翻与自动译文：关闭时一起还原，再开启复用缓存；已卸载条目不会阻塞', () => {
  const s = setupDynamic()
  addPlugin(s, 'mock-alpha')
  const betaDir = addPlugin(s, 'mock-beta', { code: BETA_CODE })
  const A = addBuiltin(s, 'node_modules/mock-alpha/dist/a.js', { id: 'alphaA', state: 'zh', category: 'plugin-info', label: 'alpha 插件工具说明（第三方）' })
  const missing = addBuiltin(s, 'node_modules/mock-alpha/dist/renamed.js', { id: 'alphaOld', state: 'source', exists: false })
  addBuiltin(s, 'node_modules/mock-gone/dist/x.js', { id: 'gone', state: 'zh', exists: true })
  finalizeData(s)
  const opts = { profileDir: s.profileDir, dataDir: s.dataDir, stateDir: s.stateDir }
  const betaEntry = path.join(betaDir, 'index.js')
  const betaOriginal = fs.readFileSync(betaEntry, 'utf8')
  const betaAuto = applyFakeAuto(s, 'mock-beta')
  saveSettings(s.stateDir, { autoTranslate: true })
  const betaKeys = [...new Set(betaAuto.keys)].sort()
  const aPath = path.join(s.profileDir, ...A.rel.split('/'))

  let view = buildThirdPartyView(opts)
  assert.deepEqual(view.entries.map((e) => e.origin).sort(), ['auto', 'builtin'])
  assert.deepEqual(view.counts, { zh: 2, source: 0, previous: 0, changed: 0, missing: 0 })
  assert.ok(!view.entries.some((e) => e.path === missing.rel || e.path === 'node_modules/mock-gone/dist/x.js'))

  // 关闭总开关：内置精翻还原为原版；自动译文也还原，自动开关关闭，但缓存保留。
  let r = runEngine(['--mode', 'set', '--group', 'third-party', '--target', 'source', '--skip-changed', '--disable-auto', '--json', ...s.common])
  assert.equal(r.status, 0, r.stderr)
  let res = JSON.parse(r.stdout)
  assert.equal(res.changed, 1)
  assert.equal(res.changedProfile, 1)
  assert.equal(res.skippedMissing, 0)
  assert.equal(res.skippedChanged, 0)
  assert.equal(res.auto.mode, 'auto-restore')
  assert.equal(res.auto.restored, 1)
  assert.deepEqual(res.counts, { zh: 0, source: 1, previous: 0, changed: 0, missing: 0 })
  assert.equal(fs.readFileSync(aPath, 'utf8'), A.source)
  assert.equal(fs.readFileSync(betaEntry, 'utf8'), betaOriginal)
  assert.equal(loadSettings(s.stateDir).autoTranslate, false)
  assert.deepEqual(Object.keys(loadApplied(s.stateDir).files), [])
  assert.deepEqual(Object.keys(loadCache(s.stateDir).segments).sort(), betaKeys)

  r = runEngine(['--mode', 'status', '--json', ...s.common])
  assert.equal(r.status, 0, r.stderr)
  let status = JSON.parse(r.stdout)
  assert.deepEqual(status.groups['third-party'].counts, { zh: 0, source: 1, previous: 0, changed: 0, missing: 0 })
  assert.deepEqual(status.groups['third-party'].files.map((f) => f.origin), ['builtin'])
  assert.equal(status.auto.enabled, false)
  assert.equal(status.auto.appliedFiles, 0)
  assert.equal(status.auto.translatedSegments, betaKeys.length)
  assert.equal(status.auto.cached, true)

  // 自动关闭时开启总开关：只中文化内置精翻，不擅自开启自动翻译；之后开启自动翻译可复用缓存应用。
  r = runEngine(['--mode', 'set', '--group', 'third-party', '--target', 'zh', '--skip-changed', '--json', ...s.common])
  assert.equal(r.status, 0, r.stderr)
  res = JSON.parse(r.stdout)
  assert.equal(res.changed, 1)
  assert.deepEqual(res.counts, { zh: 1, source: 0, previous: 0, changed: 0, missing: 0 })
  assert.equal(fs.readFileSync(aPath, 'utf8'), A.zh)
  assert.equal(loadSettings(s.stateDir).autoTranslate, false)
  status = JSON.parse(runEngine(['--mode', 'status', '--json', ...s.common]).stdout)
  assert.deepEqual(status.groups['third-party'].files.map((f) => f.origin), ['builtin'])
  assert.deepEqual(Object.keys(loadCache(s.stateDir).segments).sort(), betaKeys)

  saveSettings(s.stateDir, { autoTranslate: true })
  const again = autoApply(opts)
  assert.equal(again.changed, 1)
  status = JSON.parse(runEngine(['--mode', 'status', '--json', ...s.common]).stdout)
  assert.deepEqual(status.groups['third-party'].counts, { zh: 2, source: 0, previous: 0, changed: 0, missing: 0 })
  assert.deepEqual(status.groups['third-party'].files.map((f) => f.origin).sort(), ['auto', 'builtin'])
  assert.deepEqual(status.auto, {
    enabled: true,
    appliedFiles: 1,
    appliedItems: betaAuto.candidates.length,
    translatedSegments: betaKeys.length,
    failedSegments: 0,
    cached: true,
    state: status.auto.state,
  })
  assert.deepEqual(view.autoEntries.map((a) => a.rel), ['node_modules/mock-beta/index.js'])
})
