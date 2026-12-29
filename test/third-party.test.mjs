// 第三方插件说明完全由“自动检测并翻译”接管：不再有静态第三方开关；旧静态精翻迁移为自动翻译记录。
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

function legacyCatalog(s) {
  return {
    formatVersion: 1,
    groups: [
      { id: 'official', label: '官方提示词', categories: [] },
      {
        id: 'third-party', label: '第三方插件',
        categories: [{
          id: 'dynamic-context', label: '动态上下文',
          files: [{ location: 'profile', path: 'node_modules/old-static/index.js', label: '旧静态第三方条目', category: 'dynamic-context', sourceSize: 10, zhSize: 12, segments: [{ label: '旧', old: 'old', new: '旧' }] }],
        }],
      },
    ],
  }
}

test('自动翻译统一接管第三方说明：只列自动译文条目，不再列出任何静态第三方开关', () => {
  const s = setupDynamic()
  addPlugin(s, 'mock-beta', { code: BETA_CODE })
  // 即使旧清单里仍残留内置第三方条目，活动视图和目录也不再把它当作可切换的静态条目。
  s.items.push({ group: 'third-party', location: 'profile', path: 'node_modules/old-static/index.js', category: 'plugin-info', label: '旧静态第三方条目', sourceSha256: 'a'.repeat(64), sha256: 'b'.repeat(64) })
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
  assert.deepEqual(view.builtin, [], '不再存在内置第三方精翻条目')
  assert.deepEqual(view.builtinKeys, [])
  assert.deepEqual(view.counts, { zh: 1, source: 0, previous: 0, changed: 0, missing: 0 })
  assert.deepEqual(view.entries.map((e) => e.path), [betaRel])
  const auto = view.entries.find((e) => e.origin === 'auto')
  assert.equal(auto.path, betaRel)
  assert.equal(auto.state, 'zh')
  assert.equal(auto.toggleable, false, '自动译文条目只读，不提供单独开关')
  assert.equal(auto.category, AUTO_CATEGORY)
  assert.equal(auto.plugin, 'mock-beta')
  assert.deepEqual(view.categories[AUTO_CATEGORY].counts, { zh: 1, source: 0, previous: 0, changed: 0, missing: 0 })
  assert.ok(!view.entries.some((e) => e.path === 'node_modules/old-static/index.js'))

  const built = buildThirdPartyCatalog({ ...opts, catalog: legacyCatalog(s) })
  assert.deepEqual(built.group.categories.map((c) => c.id), [AUTO_CATEGORY])
  const autoCat = built.group.categories[0]
  assert.equal(autoCat.label, AUTO_CATEGORY_LABEL)
  assert.equal(autoCat.files.length, 1)
  assert.equal(autoCat.files[0].origin, 'auto')
  assert.equal(autoCat.files[0].sourceSize, Buffer.byteLength(betaOriginal, 'utf8'))
  assert.equal(autoCat.files[0].zhSize, fs.statSync(path.join(betaDir, 'index.js')).size)
  assert.equal(autoCat.files[0].segments.length, 2)
  assert.ok(autoCat.files[0].segments.some((seg) => seg.old.includes('Always explain your reasoning step by step') && seg.new.includes('自动译文')))
  assert.ok(autoCat.files[0].segments.some((seg) => seg.old.includes('Run a demo command in the workspace') && seg.new.includes('自动译文')))

  const src = autoEntryContent({ ...opts, path: betaRel, side: 'source' })
  const zh = autoEntryContent({ ...opts, path: betaRel, side: 'zh' })
  assert.equal(src.text, betaOriginal)
  assert.equal(zh.text, betaCurrent)
  assert.equal(autoEntryContent({ ...opts, path: 'node_modules/mock-beta/not-there.js', side: 'source' }), null)
  assert.equal(autoEntryContent({ ...opts, path: betaRel, side: 'other' }), null)

  let r = runEngine(['--mode', 'status', '--json', ...s.common])
  assert.equal(r.status, 0, r.stderr)
  let status = JSON.parse(r.stdout)
  assert.deepEqual(status.groups['third-party'].counts, { zh: 1, source: 0, previous: 0, changed: 0, missing: 0 })
  assert.deepEqual(status.groups['third-party'].files.map((f) => f.origin), ['auto'])
  assert.equal(status.auto.appliedFiles, 1)
  assert.equal(status.auto.appliedItems, 2)

  // 卸载自动翻译过的 mock-beta：目录、bundles 记录一并移除，缓存与原文备份自动清理。
  fs.rmSync(betaDir, { recursive: true, force: true })
  s.bundles = s.bundles.filter((n) => n !== 'mock-beta')
  writeProfilePkg(s)
  r = runEngine(['--mode', 'status', '--json', ...s.common])
  assert.equal(r.status, 0, r.stderr)
  status = JSON.parse(r.stdout)
  assert.deepEqual(status.groups['third-party'].counts, { zh: 0, source: 0, previous: 0, changed: 0, missing: 0 })
  assert.deepEqual(status.groups['third-party'].files, [])
  assert.equal(status.auto.appliedFiles, 0)
  assert.equal(status.auto.appliedItems, 0)
  assert.equal(status.auto.translatedSegments, 0, '已卸载插件的孤立缓存必须清理')
  assert.deepEqual(Object.keys(loadApplied(s.stateDir).files), [])
  assert.deepEqual(Object.keys(loadCache(s.stateDir).segments), [])
  assert.deepEqual(fs.readdirSync(path.join(autoDir(s.stateDir), 'originals')), [])
  assert.equal(autoEntryContent({ ...opts, path: betaRel, side: 'source' }), null)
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

  const cache = loadCache(s.stateDir)
  const orphanKey = 'f'.repeat(64)
  cache.segments[orphanKey] = { source: 'Orphaned description from an uninstalled plugin.', zh: '孤立译文', provider: 'test', at: new Date().toISOString() }
  cache.failures['e'.repeat(64)] = { source: 'orphaned failure', error: 'x', at: new Date().toISOString() }
  saveCache(s.stateDir, cache)
  fs.writeFileSync(path.join(originalsDir, 'orphan-backup.orig'), 'orphan original')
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

  const restored = autoRestore(opts)
  assert.equal(restored.restored, 1)
  assert.equal(fs.readFileSync(deltaEntry, 'utf8'), deltaOriginal)
  view = buildThirdPartyView(opts)
  assert.deepEqual(view.entries, [])
  assert.deepEqual(view.counts, { zh: 0, source: 0, previous: 0, changed: 0, missing: 0 })
  assert.deepEqual(Object.keys(loadCache(s.stateDir).segments).sort(), deltaKeys.sort(), '仍安装插件已还原的片段缓存要保留')
  assert.equal(autoSummary(s.stateDir).appliedFiles, 0)
  assert.equal(autoSummary(s.stateDir).translatedSegments, deltaKeys.length)

  const again = autoApply(opts)
  assert.equal(again.changed, 1)
  view = buildThirdPartyView(opts)
  assert.deepEqual(view.entries.map((e) => e.path), ['node_modules/mock-delta/index.js'])
  assert.equal(view.autoEntries[0].segments.length, deltaAuto.candidates.length)
  assert.equal(betaOriginal.includes('Always explain your reasoning'), true)

  fs.appendFileSync(deltaEntry, '\n// plugin updated after auto apply\n')
  view = buildThirdPartyView(opts)
  assert.deepEqual(view.entries, [])
  assert.deepEqual(view.reconcile.removedApplied, [{ rel: 'node_modules/mock-delta/index.js', plugin: 'mock-delta', reason: 'changed' }])
  assert.deepEqual(Object.keys(loadApplied(s.stateDir).files), [])
  assert.deepEqual(Object.keys(loadCache(s.stateDir).segments), [])
  assert.equal(autoEntryContent({ ...opts, path: 'node_modules/mock-delta/index.js', side: 'zh' }), null)
})

test('旧硬编码第三方精翻迁移为自动翻译托管：自动翻译关闭时还原英文，开启后统一重新检测并翻译', () => {
  const s = setupDynamic()
  const pluginDir = addPlugin(s, 'mock-pet', { code: DELTA_CODE })
  const entry = path.join(pluginDir, 'index.js')
  const original = "export const tool = { name: 'pet_say', description: 'Help the desktop pet answer the current question politely.' };\n"
  const legacyZh = "export const tool = { name: 'pet_say', description: '帮助桌面宠物礼貌地回答当前问题。' };\n"
  fs.writeFileSync(entry, legacyZh, 'utf8')
  const originalBuf = Buffer.from(original, 'utf8')
  const legacyDir = path.join(s.dataDir, 'legacy-thirdparty')
  fs.mkdirSync(path.join(legacyDir, 'source', 'node_modules', 'mock-pet'), { recursive: true })
  fs.writeFileSync(path.join(legacyDir, 'source', 'node_modules', 'mock-pet', 'index.js'), originalBuf)
  fs.writeFileSync(path.join(legacyDir, 'manifest.json'), JSON.stringify({
    formatVersion: 1,
    entries: [{ path: 'node_modules/mock-pet/index.js', label: 'mock-pet 工具说明', plugin: 'mock-pet', originalSha256: sha256(originalBuf), appliedSha256: sha256(Buffer.from(legacyZh, 'utf8')), originalFile: 'source/node_modules/mock-pet/index.js', items: 1 }],
  }, null, 2))
  finalizeData(s)
  const opts = { profileDir: s.profileDir, dataDir: s.dataDir, stateDir: s.stateDir }

  // 旧版已应用静态译文：首次构建视图时识别哈希并登记为自动翻译 applied 记录，原文备份取自迁移素材。
  let view = buildThirdPartyView(opts)
  assert.equal(view.entries.length, 1)
  assert.equal(view.entries[0].origin, 'auto')
  assert.equal(view.entries[0].state, 'zh')
  assert.equal(view.entries[0].toggleable, false)
  assert.equal(view.entries[0].plugin, 'mock-pet')
  assert.equal(fs.readFileSync(entry, 'utf8'), legacyZh)
  let rec = loadApplied(s.stateDir).files['node_modules/mock-pet/index.js']
  assert.ok(rec && rec.migratedFromLegacyBuiltin === true)
  assert.equal(rec.originalSha256, sha256(originalBuf))
  assert.equal(sha256(fs.readFileSync(path.join(autoDir(s.stateDir), rec.originalBackup))), sha256(originalBuf))

  // 自动翻译默认关闭：启动还原会把它恢复为英文原版，清理 applied 记录。
  const restored = autoRestore(opts)
  assert.equal(restored.restored, 1)
  assert.equal(fs.readFileSync(entry, 'utf8'), original)
  assert.deepEqual(Object.keys(loadApplied(s.stateDir).files), [])
  view = buildThirdPartyView(opts)
  assert.deepEqual(view.entries, [], '已还原为英文后不再作为自动译文条目显示')
  assert.equal(fs.readFileSync(entry, 'utf8'), original, '英文原版不会被再次迁移')

  // 开启自动翻译：自动扫描全部第三方插件（不再跳过旧静态清单覆盖过的文件），翻译缓存后重新应用。
  const auto = applyFakeAuto(s, 'mock-pet')
  assert.equal(auto.result.changed, 1)
  assert.ok(auto.candidates.every((c) => c.rel === 'node_modules/mock-pet/index.js'))
  const afterAuto = fs.readFileSync(entry, 'utf8')
  assert.notEqual(afterAuto, original)
  assert.ok(afterAuto.includes('自动译文'))
  view = buildThirdPartyView(opts)
  assert.deepEqual(view.entries.map((e) => e.path), ['node_modules/mock-pet/index.js'])
  assert.equal(view.entries[0].origin, 'auto')
  assert.ok(view.autoEntries[0].segments.length > 0)

  // 关闭自动翻译：自动还原为英文，缓存保留。
  assert.equal(autoRestore(opts).restored, 1)
  assert.equal(fs.readFileSync(entry, 'utf8'), original)
  assert.ok(Object.keys(loadCache(s.stateDir).segments).length > 0)

  // 旧静态译文若已被用户/插件更新成其它内容，则绝不自动迁移或改写。
  fs.writeFileSync(entry, "export const tool = { name: 'pet_say', description: 'User customized this file.' };\n", 'utf8')
  const changed = fs.readFileSync(entry, 'utf8')
  view = buildThirdPartyView(opts)
  assert.deepEqual(view.entries, [])
  assert.equal(fs.readFileSync(entry, 'utf8'), changed)
})
