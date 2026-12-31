// v1.4.6：第三方插件说明改由自动翻译统一接管；批量暂存后一次应用并重启或取消；移除全部 alpha 冻结数据。
import test, { after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import crypto from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { autoApply, autoRestore, loadCache, saveCache, scanCandidates, loadSettings, saveSettings } from '../lib/autotranslate.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const DATA = path.join(ROOT, 'data')
const APPLY = path.join(ROOT, 'lib', 'apply.mjs')
const sha256 = (buf) => crypto.createHash('sha256').update(buf).digest('hex')
const read = (...p) => fs.readFileSync(path.join(ROOT, ...p), 'utf8')
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-cn-v146-'))
after(() => { fs.rmSync(TMP, { recursive: true, force: true }) })

function buildHeader(header) {
  const json = Buffer.from(JSON.stringify(header))
  const pad = (4 - (json.length % 4)) % 4
  const payloadSize = 4 + json.length + pad
  const headerPickleSize = 4 + payloadSize
  const out = Buffer.alloc(16 + json.length + pad)
  out.writeUInt32LE(4, 0)
  out.writeUInt32LE(headerPickleSize, 4)
  out.writeUInt32LE(payloadSize, 8)
  out.writeUInt32LE(json.length, 12)
  json.copy(out, 16)
  return out
}
function buildAsar(files) {
  const tree = { files: {} }
  const chunks = []
  let offset = 0
  for (const [p, buf] of files) {
    const parts = p.split('/')
    let node = tree
    for (let i = 0; i < parts.length - 1; i++) {
      if (!node.files[parts[i]]) node.files[parts[i]] = { files: {} }
      node = node.files[parts[i]]
    }
    node.files[parts.at(-1)] = { size: buf.length, offset: String(offset) }
    chunks.push(buf)
    offset += buf.length
  }
  return Buffer.concat([buildHeader(tree), ...chunks])
}
function readAsarEntry(buf, p) {
  const headerPickleSize = buf.readUInt32LE(4)
  const jsonLen = buf.readUInt32LE(12)
  let node = JSON.parse(buf.subarray(16, 16 + jsonLen).toString('utf8'))
  for (const part of p.split('/')) node = node.files[part]
  const base = 8 + headerPickleSize
  return Buffer.from(buf.subarray(base + Number(node.offset), base + Number(node.offset) + node.size))
}
function runEngine(args) {
  const r = spawnSync(process.execPath, [APPLY, ...args], { encoding: 'utf8' })
  return { status: r.status, stdout: r.stdout || '', stderr: r.stderr || '' }
}

const AUTO_CODE = [
  '// fake third-party plugin controlled by the unified automatic translation',
  "export const name = 'mock-auto'",
  'export function apply(ctx) {',
  "  ctx.systemPrompt.section({ name: 'auto-guide', order: 10, text: 'Always explain your reasoning step by step before answering the question.' })",
  "  ctx.tools.register({ name: 'auto_demo', description: 'Run a demo command in the workspace to show the current status.' })",
  '}',
  '',
].join('\n')
const AUTO_REL = 'node_modules/mock-auto/index.js'

function setupBatch({ autoApplied = false, autoEnabled = false } = {}) {
  const root = fs.mkdtempSync(path.join(TMP, 'batch-'))
  const resources = path.join(root, 'resources')
  const profileDir = path.join(root, 'profile')
  const dataDir = path.join(root, 'data')
  const stateDir = path.join(root, 'state')
  const backupRoot = path.join(root, 'backups')
  for (const d of [resources, profileDir, dataDir, stateDir]) fs.mkdirSync(d, { recursive: true })

  const A = 'dsh/node_modules/@deepseek-ai/dsh-demo/a.js'
  const B = 'dsh/node_modules/@deepseek-ai/dsh-demo/bash.js'
  const C = 'dsh/node_modules/@deepseek-ai/dsh-demo/plan.js'
  const P = 'node_modules/@deepseek-ai/dsh-demo-opt/index.js'
  const src = {
    a: Buffer.from("export const A = 'source original alpha';\n"),
    b: Buffer.from("export const B = 'source original bash';\n"),
    c: Buffer.from("export const C = 'source original plan';\n"),
    p: Buffer.from("export const P = 'source optional connector';\n"),
  }
  const zh = {
    a: Buffer.from("export const A = '中文译文甲';\n"),
    b: Buffer.from("export const B = '中文译文乙';\n"),
    c: Buffer.from("export const C = '中文译文丙';\n"),
    p: Buffer.from("export const P = '中文译文·选装连接器';\n"),
  }
  // 初始：A 原版、B 已变化、C 已中文化；选装 P 位于 profile 中且为原版。
  const changedB = Buffer.from("export const B = 'changed official text that differs from both';\n")
  const asar = buildAsar([[A, src.a], [B, changedB], [C, zh.c]])
  const asarPath = path.join(resources, 'app.asar')
  fs.writeFileSync(asarPath, asar)
  fs.mkdirSync(path.dirname(path.join(profileDir, ...P.split('/'))), { recursive: true })
  fs.writeFileSync(path.join(profileDir, ...P.split('/')), src.p)

  const items = []
  const addItem = (key, p, location, category) => {
    for (const [dir, buf] of [['source', src], ['files', zh]]) {
      const f = path.join(dataDir, dir, location, ...p.split('/'))
      fs.mkdirSync(path.dirname(f), { recursive: true })
      fs.writeFileSync(f, buf[key])
    }
    items.push({ location, path: p, group: 'official', category, label: key.toUpperCase() + ' 演示', sourceSha256: sha256(src[key]), sha256: sha256(zh[key]) })
  }
  addItem('a', A, 'asar', 'tool-info')
  addItem('b', B, 'asar', 'tool-info')
  addItem('c', C, 'asar', 'dynamic-context')
  addItem('p', P, 'profile', 'subagent-connectors')
  fs.writeFileSync(path.join(dataDir, 'manifest.json'), JSON.stringify({ formatVersion: 2, files: items }, null, 2))

  // 自动翻译插件 mock-auto。
  const autoDir = path.join(profileDir, 'node_modules', 'mock-auto')
  fs.mkdirSync(autoDir, { recursive: true })
  fs.writeFileSync(path.join(autoDir, 'package.json'), JSON.stringify({ name: 'mock-auto', version: '1.0.0', main: './index.js', dsh: { bundle: { patch: './cordis.patch.yml' } } }))
  fs.writeFileSync(path.join(autoDir, 'cordis.patch.yml'), '- insert:\n    - id: mock-auto\n      name: mock-auto\n')
  fs.writeFileSync(path.join(autoDir, 'index.js'), AUTO_CODE)
  const bundles = ['@deepseek-ai/dsh-base', 'mock-auto']
  fs.writeFileSync(path.join(profileDir, 'package.json'), JSON.stringify({ name: 'dsh-profile-test', private: true, dsh: { profile: { bundles } } }, null, 2))
  const common = ['--data', dataDir, '--resources', resources, '--profile', profileDir, '--state-dir', stateDir, '--backup-root', backupRoot]
  if (autoApplied) {
    const scan = scanCandidates({ profileDir, dataDir, stateDir })
    const mine = scan.candidates.filter((c) => c.plugin === 'mock-auto')
    assert.ok(mine.length > 0)
    const cache = loadCache(stateDir)
    for (const c of mine) for (const part of c.parts) if (part.type === 'tr') cache.segments[part.key] = { source: part.text, zh: `自动译文：${part.text.slice(0, 20)}`, provider: 'test', at: new Date().toISOString() }
    saveCache(stateDir, cache)
    const res = autoApply({ profileDir, dataDir, stateDir })
    assert.equal(res.changed, 1)
    assert.notEqual(fs.readFileSync(path.join(autoDir, 'index.js'), 'utf8'), AUTO_CODE)
  }
  saveSettings(stateDir, { autoTranslate: autoEnabled })
  return { root, resources, profileDir, dataDir, stateDir, backupRoot, asarPath, A, B, C, P, AUTO_REL, src, zh, changedB, originalAsar: asar, autoEntry: path.join(autoDir, 'index.js'), common, planPath: path.join(root, 'plan.json') }
}

test('批量开关：多个官方提示词混合中文化/还原（asar 与 profile）共用一次备份与一次写入；同批关闭自动翻译会还原自动译文', () => {
  const s = setupBatch({ autoApplied: true, autoEnabled: true })
  assert.equal(loadSettings(s.stateDir).autoTranslate, true)
  assert.ok(fs.existsSync(s.autoEntry))
  assert.notEqual(fs.readFileSync(s.autoEntry, 'utf8'), AUTO_CODE)
  const cachedBefore = Object.keys(loadCache(s.stateDir).segments).length
  assert.ok(cachedBefore > 0)
  const plan = {
    changes: [
      { location: 'asar', path: s.A, target: 'zh' },
      { location: 'asar', path: s.C, target: 'source' },
      { location: 'profile', path: s.P, target: 'zh' },
    ],
    autoTranslate: false,
  }
  fs.writeFileSync(s.planPath, JSON.stringify(plan), 'utf8')
  const r = runEngine(['--mode', 'batch', '--plan-file', s.planPath, '--json', ...s.common])
  assert.equal(r.status, 0, r.stderr)
  const res = JSON.parse(r.stdout)
  assert.equal(res.mode, 'batch')
  assert.equal(res.changed, 3)
  assert.equal(res.changedAsar, 2)
  assert.equal(res.changedProfile, 1)
  assert.equal(res.autoChanged, true)
  assert.equal(res.autoEnabled, false)
  assert.equal(res.auto.restored, 1)
  assert.ok(res.backup && fs.existsSync(path.join(res.backup, 'backup.json')))

  const nowAsar = fs.readFileSync(s.asarPath)
  assert.equal(sha256(readAsarEntry(nowAsar, s.A)), sha256(s.zh.a))
  assert.equal(sha256(readAsarEntry(nowAsar, s.C)), sha256(s.src.c))
  assert.equal(sha256(readAsarEntry(nowAsar, s.B)), sha256(s.changedB), '已变化文件未被触碰')
  assert.equal(fs.readFileSync(path.join(s.profileDir, ...s.P.split('/')), 'utf8'), s.zh.p.toString('utf8'))
  assert.equal(fs.readFileSync(s.autoEntry, 'utf8'), AUTO_CODE, '同批关闭自动翻译应还原自动译文')
  assert.equal(loadSettings(s.stateDir).autoTranslate, false)
  assert.ok(Object.keys(loadCache(s.stateDir).segments).length > 0, '自动译文缓存保留')

  // 单次退出只产生一个备份目录、一份 app.asar 备份与一个 profile 文件备份。
  const backupDirs = fs.readdirSync(s.backupRoot).filter((n) => fs.statSync(path.join(s.backupRoot, n)).isDirectory())
  assert.equal(backupDirs.length, 1)
  assert.equal(backupDirs[0], path.basename(res.backup))
  const meta = JSON.parse(fs.readFileSync(path.join(res.backup, 'backup.json'), 'utf8'))
  assert.equal(meta.action, 'batch')
  assert.equal(meta.target, 'mixed')
  assert.equal(meta.appAsar.originalSha256, sha256(s.originalAsar))
  assert.deepEqual(meta.profileFiles.map((x) => x.path), [s.P])
  assert.equal(meta.profileFiles[0].originalSha256, sha256(s.src.p))

  const st = runEngine(['--mode', 'status', '--json', ...s.common])
  assert.equal(st.status, 0, st.stderr)
  const status = JSON.parse(st.stdout)
  assert.deepEqual(status.groups.official.counts, { zh: 2, source: 1, previous: 0, changed: 1, missing: 0 })
  assert.equal(status.auto.enabled, false)
  assert.deepEqual(status.groups['third-party'].counts, { zh: 0, source: 0, previous: 0, changed: 0, missing: 0 })
  const restored = autoRestore({ profileDir: s.profileDir, stateDir: s.stateDir, dataDir: s.dataDir })
  assert.equal(restored.restored, 0, '自动译文已在批量操作中还原，不会重复还原')

  // 还原备份后，三个文件与自动译文都回到操作前状态（备份内容确实可用于回滚）。
  fs.copyFileSync(path.join(res.backup, 'app.asar'), s.asarPath)
  fs.copyFileSync(path.join(res.backup, 'profile', ...s.P.split('/')), path.join(s.profileDir, ...s.P.split('/')))
  assert.equal(sha256(fs.readFileSync(s.asarPath)), sha256(s.originalAsar))
  assert.equal(fs.readFileSync(path.join(s.profileDir, ...s.P.split('/')), 'utf8'), s.src.p.toString('utf8'))
})

test('批量预检保持原子性：任一文件已变化、重复项或未知条目都拒绝整批，不写入任何文件也不产生备份', () => {
  const s = setupBatch()
  const originalHash = sha256(fs.readFileSync(s.asarPath))
  const cases = [
    { plan: { changes: [{ location: 'asar', path: s.A, target: 'zh' }, { location: 'asar', path: s.B, target: 'zh' }] }, error: /已变化/u },
    { plan: { changes: [{ location: 'asar', path: s.A, target: 'zh' }, { location: 'asar', path: s.A, target: 'source' }] }, error: /重复/u },
    { plan: { changes: [{ location: 'profile', path: s.AUTO_REL, target: 'source' }] }, error: /清单中没有这个文件/u },
    { plan: { changes: [{ location: 'asar', path: s.A, target: 'zh' }], autoTranslate: 'yes' }, error: /autoTranslate 必须是布尔值/u },
  ]
  for (const [i, c] of cases.entries()) {
    fs.writeFileSync(s.planPath, JSON.stringify(c.plan), 'utf8')
    const r = runEngine(['--mode', 'batch', '--plan-file', s.planPath, '--json', ...s.common])
    assert.notEqual(r.status, 0, `用例 ${i} 应失败`)
    assert.match(r.stderr, c.error, `用例 ${i} 错误文案`)
    assert.equal(sha256(fs.readFileSync(s.asarPath)), originalHash, `用例 ${i} 不得修改 asar`)
    assert.equal(fs.readFileSync(path.join(s.profileDir, ...s.P.split('/')), 'utf8'), s.src.p.toString('utf8'))
  }
  assert.equal(fs.existsSync(s.backupRoot), false, '被拒绝的批次不产生备份目录')
  const st = runEngine(['--mode', 'status', '--json', ...s.common])
  assert.equal(st.status, 0, st.stderr)
  const status = JSON.parse(st.stdout)
  assert.deepEqual(status.groups.official.counts, { zh: 1, source: 2, previous: 0, changed: 1, missing: 0 })
})

test('仅切换自动翻译（无官方开关修改）：不触碰 app.asar，不产生备份；开启仅保存设置，关闭会还原自动译文', () => {
  const s = setupBatch()
  fs.writeFileSync(s.planPath, JSON.stringify({ changes: [], autoTranslate: true }), 'utf8')
  let r = runEngine(['--mode', 'batch', '--plan-file', s.planPath, '--json', ...s.common])
  assert.equal(r.status, 0, r.stderr)
  let res = JSON.parse(r.stdout)
  assert.equal(res.changed, 0)
  assert.equal(res.autoChanged, true)
  assert.equal(res.autoEnabled, true)
  assert.equal(res.backup, null)
  assert.match(res.message, /已开启自动检测并翻译/u)
  assert.equal(loadSettings(s.stateDir).autoTranslate, true)
  assert.equal(sha256(fs.readFileSync(s.asarPath)), sha256(s.originalAsar))
  assert.equal(fs.existsSync(s.backupRoot), false)

  // 模拟自动翻译已经写入文件，再在同一次批量操作中关闭；应还原自动译文且保存关闭状态。
  const scan = scanCandidates({ profileDir: s.profileDir, dataDir: s.dataDir, stateDir: s.stateDir })
  const mine = scan.candidates.filter((c) => c.plugin === 'mock-auto')
  const cache = loadCache(s.stateDir)
  for (const c of mine) for (const part of c.parts) if (part.type === 'tr') cache.segments[part.key] = { source: part.text, zh: `自动译文：${part.text.slice(0, 20)}`, provider: 'test', at: new Date().toISOString() }
  saveCache(s.stateDir, cache)
  assert.equal(autoApply({ profileDir: s.profileDir, dataDir: s.dataDir, stateDir: s.stateDir }).changed, 1)
  assert.notEqual(fs.readFileSync(s.autoEntry, 'utf8'), AUTO_CODE)
  fs.writeFileSync(s.planPath, JSON.stringify({ changes: [], autoTranslate: false }), 'utf8')
  r = runEngine(['--mode', 'batch', '--plan-file', s.planPath, '--json', ...s.common])
  assert.equal(r.status, 0, r.stderr)
  res = JSON.parse(r.stdout)
  assert.equal(res.changed, 0)
  assert.equal(res.autoChanged, true)
  assert.equal(res.autoEnabled, false)
  assert.equal(res.backup, null)
  assert.equal(res.auto.restored, 1)
  assert.match(res.message, /已关闭自动检测并翻译/u)
  assert.equal(loadSettings(s.stateDir).autoTranslate, false)
  assert.equal(fs.readFileSync(s.autoEntry, 'utf8'), AUTO_CODE)
  assert.equal(sha256(fs.readFileSync(s.asarPath)), sha256(s.originalAsar))
  assert.equal(fs.existsSync(s.backupRoot), false)
})

test('v1.4.6 版本、数据代、合并的 dsh-context 与迁移素材：仅保留 rc.1 冻结与非 alpha 数据', () => {
  const pkg = JSON.parse(read('package.json'))
  assert.equal(pkg.version, '1.4.7')
  assert.equal(pkg.engines.dsh, '>=0.3.0-rc.1 <0.4.0-0 || 0.4.0-rc.1 || 0.4.0-rc.2')
  assert.equal(pkg.engines.node, '>=22')
  assert.equal(pkg.dependencies['@deepseek-ai/dsh-session'], '0.4.0-rc.2')
  assert.equal(pkg.dsh.compatibility.dshReleases['0.4.0-rc.1+'], 'compatible')
  assert.equal(Object.keys(pkg.dsh.compatibility.dshReleases).some((k) => k.includes('alpha')), false)
  const embedded = JSON.parse(read('experimental', 'dsh-context', 'package.json'))
  assert.equal(embedded.name, 'dsh-cot-cn-constraint')
  assert.equal(embedded.version, '0.101.3')
  assert.ok(embedded.engines.dsh.includes('>=0.4.0-rc.1'))
  assert.equal(fs.existsSync(path.join(DATA, 'releases', '0.4.0-alpha.1')), false)
  assert.equal(fs.existsSync(path.join(ROOT, 'tools', 'build-alpha-release.mjs')), false)
  assert.equal(fs.existsSync(path.join(ROOT, 'test', 'alpha-release.test.mjs')), false)
  assert.deepEqual(fs.readdirSync(path.join(DATA, 'releases')), ['0.4.0-rc.1'])
  const leg = new Set((pkg.files || []).map((x) => x))
  assert.ok(leg.has('data') && leg.has('lib'))
  assert.equal(fs.readFileSync(path.join(DATA, 'manifest.json'), 'utf8').includes('0.4.0-alpha'), false)
  const rc1 = JSON.parse(read('data', 'releases', '0.4.0-rc.1', 'manifest.json'))
  assert.equal(rc1.builtFor, '0.4.0-rc.1')
  assert.equal(rc1.files.length, 98)
  assert.deepEqual([...new Set(rc1.files.map((f) => f.group))], ['official'])
  const legacy = JSON.parse(read('data', 'legacy-thirdparty', 'manifest.json'))
  assert.equal(legacy.entries.length, 5)
  assert.deepEqual([...new Set(legacy.entries.map((e) => e.plugin))].sort(), ['billion-context', 'dsh-pet', 'dsh-win-pwsh7'])
  // 静态第三方译文/原件目录与旧补丁都已删除，迁移素材保留原文。
  for (const p of ['source/profile/node_modules/billion-context', 'files/profile/node_modules/billion-context', 'source/profile/node_modules/dsh-pet', 'files/profile/node_modules/dsh-pet', 'source/profile/node_modules/dsh-win-pwsh7', 'files/profile/node_modules/dsh-win-pwsh7']) {
    assert.equal(fs.existsSync(path.join(DATA, ...p.split('/'))), false)
  }
  for (const patch of ['thirdparty-billion.json', 'thirdparty-pet.json', 'thirdparty-pwsh7.json']) assert.equal(fs.existsSync(path.join(ROOT, 'tools', 'patches', patch)), false)
  const client = read('lib', 'client.js')
  assert.ok(client.startsWith('/**'))
  assert.ok(client.includes('dsh-cot-cn-constraint v0.101.3'))
  const ds = read('lib', 'dataset.mjs')
  assert.equal(ds.includes('alpha'), false, 'dataset.mjs 不再包含 alpha 数据代')
  const ctxHost = read('lib', 'context', 'index.js')
  assert.ok(ctxHost.includes('dsh-cot-cn-constraint v0.101.3'))
})

test('v1.4.6 提示词管理界面：不再有第三方静态总开关，多选暂存、应用并重启、取消与只读自动管理标记进入构建产物', () => {
  const src = read('experimental', 'dsh-context', 'src', 'client', 'cotPromptManager.ts')
  const client = read('lib', 'client.js')
  assert.ok(src.includes("aria-label': '自动检测并翻译'"))
  assert.ok(src.includes('统一接管所有第三方插件说明'))
  assert.ok(src.includes('旧的分插件硬编码开关已全部移除'))
  assert.ok(src.includes('自动管理'))
  assert.ok(src.includes('dsfct-readonly-tag'))
  assert.ok(src.includes('dsfct-draftbar'))
  assert.ok(src.includes('有 ') && src.includes(' 项修改尚未应用'))
  assert.ok(src.includes('取消') && src.includes('应用并重启'))
  assert.ok(src.includes('正在退出 DSH 并应用 ') && src.includes('overlayInfo.kind === \'batch\''))
  assert.ok(src.includes('buildDraftChanges') && src.includes('handleAutoDraftToggle') && src.includes('cancelDraft') && src.includes('applyDraft'))
  assert.ok(src.includes('applyAutoOnly') && src.includes('handleAutoDraftToggle'))
  assert.ok(!src.includes('handleAutoToggle'))
  assert.ok(!src.includes("title: '第三方插件说明中文化'"))
  assert.ok(!src.includes('切换任一开关后，DSH 会退出'))
  assert.ok(!src.includes('extraControl: autoControl'))
  assert.ok(client.includes('dsfct-draftbar'))
  assert.ok(client.includes('dsfct-readonly-tag'))
  assert.ok(client.includes('自动管理'))
  assert.ok(client.includes('应用并重启'))
  assert.ok(client.includes('取消未应用的修改'))
  assert.ok(client.includes('正在退出 DSH 并应用'))
  assert.ok(client.includes('自动检测并翻译'))
  assert.ok(client.includes('旧的分插件硬编码开关已全部移除'))
  assert.ok(!client.includes('第三方插件说明中文化'))
  assert.ok(!client.includes('切换任一开关后，DSH 会退出'))
  assert.ok(src.includes('.dsfct-draftbar{') && src.includes('.dsfct-readonly-tag{'))
  const host = read('lib', 'host.js')
  assert.ok(host.includes('handleBatchApply') && host.includes('Array.isArray(body.changes)'))
  assert.ok(host.includes("operation: 'batch'") && host.includes('applyAutoSetting(desiredAuto, ctx, \'batch\')'))
  assert.ok(read('lib', 'apply.mjs').includes("args.mode === 'batch'"))
  const applyPs1 = read('lib', 'apply.ps1')
  assert.ok(applyPs1.includes("$operation -eq 'batch'") && applyPs1.includes("'--mode', 'batch', '--plan-file', $HandoffPath"))
})

test('v1.4.6 文档：README、CHANGELOG 说明统一自动翻译、批量应用/取消与 alpha 清理', () => {
  const changelog = read('docs', 'CHANGELOG.md')
  const start = changelog.indexOf('## 1.4.6')
  assert.ok(start > 0, 'CHANGELOG 应保留 1.4.6 历史记录')
  const head = changelog.slice(start, changelog.indexOf('## 1.4.5'))
  assert.match(head, /^## 1\.4\.6 — 2026-12-29/)
  for (const phrase of ['第三方插件说明中文化', '自动检测并翻译', '统一接管', '硬编码', 'dsh-pet', '应用并重启', '取消', '暂存', 'alpha.1', 'data/releases/0.4.0-alpha.1', '0.4.0-rc.1', 'legacy-thirdparty']) {
    assert.ok(head.includes(phrase), 'CHANGELOG 1.4.6 应说明：' + phrase)
  }
  const readme = read('README.md')
  assert.ok(/版本[：:]?\s*\*?\*?1\.4\.7|v1\.4\.7/.test(readme), 'README 应标注 1.4.7')
  for (const phrase of ['统一接管', '应用并重启', '取消', '默认全部关闭', '按需开启', 'alpha.1', 'legacy-thirdparty']) {
    assert.ok(readme.includes(phrase), 'README 应说明：' + phrase)
  }
  assert.ok(read('docs', 'THIRD-PARTY-NOTICES.md').includes('0.101.3'))
})
