// v1.1.0 替换引擎集成测试：用合成的 app.asar + 临时 profile/data/state 目录验证
// ① 跳过已变化文件部分应用并保持“部分开启”；② 每个提示词单独开关；③ 关闭第三方开关时还原自动译文并关闭自动设置。
import test, { after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import crypto from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { saveSettings, loadSettings, autoApply, loadCache, loadApplied, saveCache, pendingSegments, scanCandidates } from '../lib/autotranslate.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const APPLY = path.join(ROOT, 'lib', 'apply.mjs')
const sha256 = (buf) => crypto.createHash('sha256').update(buf).digest('hex')
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-cn-engine-'))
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
    const leaf = parts[parts.length - 1]
    node.files[leaf] = { size: buf.length, offset: String(offset) }
    chunks.push(buf)
    offset += buf.length
  }
  return Buffer.concat([buildHeader(tree), ...chunks])
}
function readAsarEntry(buf, p) {
  const headerPickleSize = buf.readUInt32LE(4)
  const jsonLen = buf.readUInt32LE(12)
  const header = JSON.parse(buf.subarray(16, 16 + jsonLen).toString('utf8'))
  let node = header
  for (const part of p.split('/')) node = node.files[part]
  const base = 8 + headerPickleSize
  return Buffer.from(buf.subarray(base + Number(node.offset), base + Number(node.offset) + node.size))
}
function runEngine(args) {
  const r = spawnSync(process.execPath, [APPLY, ...args], { encoding: 'utf8' })
  return { status: r.status, stdout: r.stdout || '', stderr: r.stderr || '' }
}

function setupEngine() {
  const root = fs.mkdtempSync(path.join(TMP, 'case-'))
  const resources = path.join(root, 'resources')
  const profileDir = path.join(root, 'profile')
  const dataDir = path.join(root, 'data')
  const stateDir = path.join(root, 'state')
  for (const d of [resources, profileDir, dataDir, stateDir]) fs.mkdirSync(d, { recursive: true })

  const A = 'dsh/node_modules/@deepseek-ai/dsh-demo/a.js'
  const B = 'dsh/node_modules/@deepseek-ai/dsh-demo/bash.js'
  const C = 'dsh/node_modules/@deepseek-ai/dsh-demo/plan.js'
  const src = {
    a: Buffer.from("export const A = 'source original alpha';\n"),
    b: Buffer.from("export const B = 'source original bash';\n"),
    c: Buffer.from("export const C = 'source original plan';\n"),
  }
  const zh = {
    a: Buffer.from("export const A = '中文译文甲';\n"),
    b: Buffer.from("export const B = '中文译文乙';\n"),
    c: Buffer.from("export const C = '中文译文丙';\n"),
  }
  // 模拟另一台 DSH rc.3：a 仍是原版、b 已被官方更新成不同内容（changed）、c 已经是中文。
  const changedB = Buffer.from("export const B = 'rc3 official text that differs from both';\n")
  const asar = buildAsar([[A, src.a], [B, changedB], [C, zh.c]])
  fs.writeFileSync(path.join(resources, 'app.asar'), asar)
  const items = []
  const addItem = (key, p) => {
    for (const [dir, buf] of [['source', src], ['files', zh]]) {
      const f = path.join(dataDir, dir, 'asar', ...p.split('/'))
      fs.mkdirSync(path.dirname(f), { recursive: true })
      fs.writeFileSync(f, buf[key])
    }
    items.push({ location: 'asar', path: p, group: 'official', category: 'tool-info', label: key.toUpperCase() + ' 演示', sourceSha256: sha256(src[key]), sha256: sha256(zh[key]) })
  }
  addItem('a', A)
  addItem('b', B)
  addItem('c', C)
  fs.writeFileSync(path.join(dataDir, 'manifest.json'), JSON.stringify({ formatVersion: 2, files: items }, null, 2))
  return { root, resources, profileDir, dataDir, stateDir, asarPath: path.join(resources, 'app.asar'), A, B, C, src, zh, changedB, originalAsar: asar, common: ['--data', dataDir, '--resources', resources, '--profile', profileDir, '--state-dir', stateDir] }
}
function countsOf(status, group) { return status.groups[group].counts }

test('合成沙盒初始状态：a 原版、b 已变化、c 已中文化；旧版严格模式仍拒绝覆盖已变化文件', () => {
  const s = setupEngine()
  let r = runEngine(['--mode', 'status', '--json', ...s.common])
  assert.equal(r.status, 0, r.stderr)
  const status = JSON.parse(r.stdout)
  assert.deepEqual(countsOf(status, 'official'), { zh: 1, source: 1, previous: 0, changed: 1, missing: 0 })
  assert.equal(status.auto.enabled, false)
  assert.equal(status.files, undefined)
  const bStatus = status.groups.official.files.find((f) => f.path === s.B)
  assert.equal(bStatus.state, 'changed')
  assert.equal(typeof bStatus.identical, 'boolean')

  // 不带 --skip-changed：必须拒绝，且文件一个字节都不改。
  r = runEngine(['--mode', 'set', '--group', 'official', '--target', 'zh', '--json', ...s.common])
  assert.notEqual(r.status, 0)
  assert.match(r.stderr, /已变化/u)
  assert.equal(sha256(fs.readFileSync(s.asarPath)), sha256(s.originalAsar))
})

test('全局开关确认跳过：--skip-changed 只应用中文化其余文件，b 保留原样，结果为部分开启', () => {
  const s = setupEngine()
  const r = runEngine(['--mode', 'set', '--group', 'official', '--target', 'zh', '--skip-changed', '--json', ...s.common])
  assert.equal(r.status, 0, r.stderr)
  const res = JSON.parse(r.stdout)
  assert.equal(res.changed, 1)
  assert.equal(res.changedAsar, 1)
  assert.equal(res.skippedChanged, 1)
  assert.equal(res.skippedMissing, 0)
  assert.equal(res.skipped[0].path, s.B)
  assert.equal(res.partial, true)
  assert.deepEqual(res.counts, { zh: 2, source: 0, previous: 0, changed: 1, missing: 0 })
  assert.ok(res.message.includes('已跳过 1 个已变化'))
  assert.ok(fs.existsSync(path.join(res.backup, 'app.asar')))
  assert.ok(fs.existsSync(path.join(res.backup, 'backup.json')))

  const after = fs.readFileSync(s.asarPath)
  assert.deepEqual(readAsarEntry(after, s.A), s.zh.a)
  assert.deepEqual(readAsarEntry(after, s.B), s.changedB, '已变化的 bash 工具必须保持原样，不能覆盖')
  assert.deepEqual(readAsarEntry(after, s.C), s.zh.c)

  const st = JSON.parse(runEngine(['--mode', 'status', '--json', ...s.common]).stdout)
  assert.deepEqual(countsOf(st, 'official'), { zh: 2, source: 0, previous: 0, changed: 1, missing: 0 })
  assert.equal(st.groups.official.files.find((f) => f.path === s.A).state, 'zh')
})

test('已变化时还原：--skip-changed 还原可识别的中文项，仍跳过 changed；之后可逐项开关', () => {
  const s = setupEngine()
  // 先部分中文化（a→zh），此时 a zh、b changed、c zh。
  let r = runEngine(['--mode', 'set', '--group', 'official', '--target', 'zh', '--skip-changed', '--json', ...s.common])
  assert.equal(r.status, 0, r.stderr)
  // 反向：还原为原版，跳过 changed 的 b。
  r = runEngine(['--mode', 'set', '--group', 'official', '--target', 'source', '--skip-changed', '--json', ...s.common])
  assert.equal(r.status, 0, r.stderr)
  let res = JSON.parse(r.stdout)
  assert.equal(res.changed, 2)
  assert.equal(res.skippedChanged, 1)
  assert.equal(res.partial, false)
  assert.deepEqual(res.counts, { zh: 0, source: 2, previous: 0, changed: 1, missing: 0 })
  let buf = fs.readFileSync(s.asarPath)
  assert.deepEqual(readAsarEntry(buf, s.A), s.src.a)
  assert.deepEqual(readAsarEntry(buf, s.B), s.changedB)
  assert.deepEqual(readAsarEntry(buf, s.C), s.src.c)

  // 逐项开关：把 a 单独中文化，b、c 不受影响。
  r = runEngine(['--mode', 'set-one', '--location', 'asar', '--path', s.A, '--target', 'zh', '--json', ...s.common])
  assert.equal(r.status, 0, r.stderr)
  res = JSON.parse(r.stdout)
  assert.equal(res.changed, 1)
  assert.equal(res.mode, 'set-one')
  assert.equal(res.label, 'A 演示')
  assert.deepEqual(res.counts, { zh: 1, source: 1, previous: 0, changed: 1, missing: 0 })
  assert.equal(res.partial, true)
  buf = fs.readFileSync(s.asarPath)
  assert.deepEqual(readAsarEntry(buf, s.A), s.zh.a)
  assert.deepEqual(readAsarEntry(buf, s.B), s.changedB)
  assert.deepEqual(readAsarEntry(buf, s.C), s.src.c)

  // 逐项开启 c（c 是原版），a 保持中文。
  r = runEngine(['--mode', 'set-one', '--location', 'asar', '--path', s.C, '--target', 'zh', '--json', ...s.common])
  assert.equal(r.status, 0, r.stderr)
  res = JSON.parse(r.stdout)
  assert.equal(res.changed, 1)
  assert.deepEqual(res.counts, { zh: 2, source: 0, previous: 0, changed: 1, missing: 0 })
  buf = fs.readFileSync(s.asarPath)
  assert.deepEqual(readAsarEntry(buf, s.C), s.zh.c)
  assert.deepEqual(readAsarEntry(buf, s.A), s.zh.a)

  // 逐项关闭 a：只还原 a，c 仍为中文。
  r = runEngine(['--mode', 'set-one', '--location', 'asar', '--path', s.A, '--target', 'source', '--json', ...s.common])
  assert.equal(r.status, 0, r.stderr)
  res = JSON.parse(r.stdout)
  assert.equal(res.changed, 1)
  assert.deepEqual(res.counts, { zh: 1, source: 1, previous: 0, changed: 1, missing: 0 })
  buf = fs.readFileSync(s.asarPath)
  assert.deepEqual(readAsarEntry(buf, s.A), s.src.a)
  assert.deepEqual(readAsarEntry(buf, s.C), s.zh.c)

  // 已是目标状态：明确返回 alreadyTarget，不重建 asar。
  r = runEngine(['--mode', 'set-one', '--location', 'asar', '--path', s.A, '--target', 'source', '--json', ...s.common])
  assert.equal(r.status, 0, r.stderr)
  res = JSON.parse(r.stdout)
  assert.equal(res.changed, 0)
  assert.equal(res.alreadyTarget, true)

  // 单独的已变化文件不能切换：报错且不改动任何字节。
  const before = sha256(fs.readFileSync(s.asarPath))
  r = runEngine(['--mode', 'set-one', '--location', 'asar', '--path', s.B, '--target', 'zh', '--json', ...s.common])
  assert.notEqual(r.status, 0)
  assert.match(r.stderr, /已变化/u)
  assert.equal(sha256(fs.readFileSync(s.asarPath)), before)
  // 清单外的文件也不能切换。
  r = runEngine(['--mode', 'set-one', '--location', 'asar', '--path', 'dsh/not-in-manifest.js', '--target', 'zh', '--json', ...s.common])
  assert.notEqual(r.status, 0)
  assert.match(r.stderr, /清单中没有这个文件/u)
})

test('关闭第三方总开关（target=source + --disable-auto）会还原自动译文并关闭自动开关，同时保留译文缓存', () => {
  const s = setupEngine()
  const profileDir = s.profileDir
  const pluginDir = path.join(profileDir, 'node_modules', 'fake-plugin')
  fs.mkdirSync(pluginDir, { recursive: true })
  fs.writeFileSync(path.join(profileDir, 'package.json'), JSON.stringify({ name: 'p', private: true, dsh: { profile: { bundles: ['fake-plugin'] } } }))
  fs.writeFileSync(path.join(pluginDir, 'package.json'), JSON.stringify({ name: 'fake-plugin', version: '1.0.0', exports: { '.': './index.js' }, dsh: { bundle: { patch: './cordis.patch.yml' } } }))
  fs.writeFileSync(path.join(pluginDir, 'cordis.patch.yml'), '- insert:\n    - id: fake-plugin\n      name: fake-plugin\n')
  const code = "export const tool = { name: 'fake', description: 'Inspect the current workspace for unexpected files.', execute() {} }\n"
  fs.writeFileSync(path.join(pluginDir, 'index.js'), code)

  const scan = scanCandidates({ profileDir, dataDir: s.dataDir })
  assert.equal(scan.candidates.length, 1)
  const cache = loadCache(s.stateDir)
  for (const seg of pendingSegments(scan.candidates, cache)) cache.segments[seg.key] = { source: seg.text, zh: '检查当前工作区里是否有意外文件。', provider: 'test', at: new Date().toISOString() }
  saveCache(s.stateDir, cache)
  const applied = autoApply({ profileDir, dataDir: s.dataDir, stateDir: s.stateDir })
  assert.equal(applied.changed, 1)
  saveSettings(s.stateDir, { autoTranslate: true })
  const autoText = fs.readFileSync(path.join(pluginDir, 'index.js'), 'utf8')
  assert.ok(autoText.includes('检查当前工作区里是否有意外文件。'))

  // 调用引擎模拟“第三方插件说明中文化”总开关关闭：内置数据没有第三方项，但仍要结算自动译文。
  const r = runEngine(['--mode', 'set', '--group', 'third-party', '--target', 'source', '--skip-changed', '--disable-auto', '--json', ...s.common])
  assert.equal(r.status, 0, r.stderr)
  const res = JSON.parse(r.stdout)
  assert.equal(res.changed, 0)
  assert.equal(res.auto.mode, 'auto-restore')
  assert.equal(res.auto.restored, 1)
  assert.equal(fs.readFileSync(path.join(pluginDir, 'index.js'), 'utf8'), code)
  assert.equal(loadSettings(s.stateDir).autoTranslate, false)
  assert.equal(Object.keys(loadApplied(s.stateDir).files).length, 0)
  assert.equal(Object.keys(loadCache(s.stateDir).segments).length, 1, '译文缓存要保留，重新开启时无需再联网')
  assert.ok(!fs.existsSync(path.join(s.profileDir, 'node_modules', 'fake-plugin', 'index.js.tmp')))
})

test('原版变体识别与按机还原：另一台 rc.4 的本地部分中文化原版不再被判为已变化，还原时恢复该机原始变体', () => {
  const s = setupEngine()
  const D = 'dsh/node_modules/@deepseek-ai/dsh-demo/variant.js'
  const canonical = Buffer.from("export const D = 'canonical upstream original';\n")
  const altVariant = Buffer.from("// 该机早期本地中文化：仅这一行说明是中文\nexport const D = 'canonical upstream original';\n")
  const zh = Buffer.from("// 该机早期本地中文化：仅这一行说明是中文\nexport const D = '统一译文丁';\n")
  const variantSha = sha256(altVariant)
  const variantRel = ['source-variants', variantSha, 'asar', ...D.split('/')].join('/')

  // 数据：主原版、译文、原版变体
  for (const [dir, buf] of [['source', canonical], ['files', zh]]) {
    const f = path.join(s.dataDir, dir, 'asar', ...D.split('/'))
    fs.mkdirSync(path.dirname(f), { recursive: true })
    fs.writeFileSync(f, buf)
  }
  const variantPath = path.join(s.dataDir, ...variantRel.split('/'))
  fs.mkdirSync(path.dirname(variantPath), { recursive: true })
  fs.writeFileSync(variantPath, altVariant)

  // manifest 新增一项，声明 sourceVariants；该机 asar 中放的是变体内容，其余文件沿用 setupEngine 的状态。
  const manifestPath = path.join(s.dataDir, 'manifest.json')
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'))
  manifest.files.push({
    location: 'asar', path: D, group: 'official', category: 'tool-info', label: 'D 变体演示',
    sourceSha256: sha256(canonical), sha256: sha256(zh),
    sourceVariants: [{ sha256: variantSha, file: variantRel }],
  })
  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2))
  fs.writeFileSync(s.asarPath, buildAsar([[s.A, s.src.a], [s.B, s.changedB], [s.C, s.zh.c], [D, altVariant]]))

  // 同包主原版仍是 source；变体也必须识别为 source（而非 changed）。
  let r = runEngine(['--mode', 'status', '--json', ...s.common])
  assert.equal(r.status, 0, r.stderr)
  let status = JSON.parse(r.stdout)
  assert.deepEqual(countsOf(status, 'official'), { zh: 1, source: 2, previous: 0, changed: 1, missing: 0 })
  const dState = status.groups.official.files.find((f) => f.path === D)
  assert.equal(dState.state, 'source')
  assert.equal(dState.sourceVariant, variantSha)
  const mainVariantState = status.groups.official.files.find((f) => f.path === s.A)
  assert.equal(mainVariantState.state, 'source')
  assert.equal(mainVariantState.sourceVariant, null)

  // 不跳过 changed 的严格 set 仍会因 b 失败，但 D 不在问题列表中（不是 changed）。
  r = runEngine(['--mode', 'set', '--group', 'official', '--target', 'zh', '--skip-changed', '--json', ...s.common])
  assert.equal(r.status, 0, r.stderr)
  let res = JSON.parse(r.stdout)
  assert.equal(res.changed, 2, '应切换原版 a 与变体 D，跳过 changed 的 b，c 已中文')
  assert.equal(res.skippedChanged, 1)
  assert.deepEqual(res.counts, { zh: 3, source: 0, previous: 0, changed: 1, missing: 0 })
  let buf = fs.readFileSync(s.asarPath)
  assert.deepEqual(readAsarEntry(buf, D), zh)
  assert.deepEqual(readAsarEntry(buf, s.A), s.zh.a)

  // 应用中文时记住 D 来自哪个原版变体；主原版 a 的记录被清除/不设置。
  const prefs = JSON.parse(fs.readFileSync(path.join(s.stateDir, 'source-variants.json'), 'utf8'))
  assert.equal(prefs.items['asar|' + D], variantSha)
  assert.ok(!('asar|' + s.A in prefs.items))

  // 还原为原版：D 必须恢复成该机原先的变体字节（不是另一台电脑的主原版），a 恢复主原版。
  r = runEngine(['--mode', 'set', '--group', 'official', '--target', 'source', '--skip-changed', '--json', ...s.common])
  assert.equal(r.status, 0, r.stderr)
  res = JSON.parse(r.stdout)
  assert.equal(res.changed, 3)
  assert.equal(res.skippedChanged, 1)
  buf = fs.readFileSync(s.asarPath)
  assert.deepEqual(readAsarEntry(buf, D), altVariant, '还原应恢复原版变体而不是另一台电脑的主原版')
  assert.notDeepEqual(readAsarEntry(buf, D), canonical)
  assert.deepEqual(readAsarEntry(buf, s.A), s.src.a)
  status = JSON.parse(runEngine(['--mode', 'status', '--json', ...s.common]).stdout)
  assert.equal(status.groups.official.files.find((f) => f.path === D).state, 'source')
  assert.equal(status.groups.official.files.find((f) => f.path === D).sourceVariant, variantSha)

  // 单独开关同样遵循变体偏好：D 再开启→中文，再关闭→仍回到变体。
  r = runEngine(['--mode', 'set-one', '--location', 'asar', '--path', D, '--target', 'zh', '--json', ...s.common])
  assert.equal(r.status, 0, r.stderr)
  assert.deepEqual(readAsarEntry(fs.readFileSync(s.asarPath), D), zh)
  r = runEngine(['--mode', 'set-one', '--location', 'asar', '--path', D, '--target', 'source', '--json', ...s.common])
  assert.equal(r.status, 0, r.stderr)
  assert.deepEqual(readAsarEntry(fs.readFileSync(s.asarPath), D), altVariant)
})

test('分类作用域：官方主开关用 --exclude-category 排除选装分类，选装分类用 --category 独立全部开启/还原', () => {
  const s = setupEngine()
  // 把 C 标成官方选装分类“子智能体工具与连接器”，并把 asar 中的 C 设为原版（A 原版、B 已变化、C 选装原版）。
  const manifestPath = path.join(s.dataDir, 'manifest.json')
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'))
  const cItem = manifest.files.find((f) => f.path === s.C)
  cItem.category = 'subagent-connectors'
  cItem.label = 'C 选装连接器'
  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2))
  fs.writeFileSync(s.asarPath, buildAsar([[s.A, s.src.a], [s.B, s.changedB], [s.C, s.src.c]]))

  // 状态按分类细分：tool-info = A 原版 + B 已变化；subagent-connectors = C 原版。
  let r = runEngine(['--mode', 'status', '--json', ...s.common])
  assert.equal(r.status, 0, r.stderr)
  let status = JSON.parse(r.stdout)
  assert.deepEqual(status.groups.official.categories['tool-info'].counts, { zh: 0, source: 1, previous: 0, changed: 1, missing: 0 })
  assert.deepEqual(status.groups.official.categories['subagent-connectors'].counts, { zh: 0, source: 1, previous: 0, changed: 0, missing: 0 })
  assert.equal(status.groups.official.counts.source, 2)
  assert.equal(status.groups.official.categories['subagent-connectors'].files[0].label, 'C 选装连接器')

  // 官方主开关（--exclude-category）：只切换核心 A，跳过 changed 的 B，绝不碰选装 C。
  r = runEngine(['--mode', 'set', '--group', 'official', '--target', 'zh', '--skip-changed', '--exclude-category', 'subagent-connectors', '--json', ...s.common])
  assert.equal(r.status, 0, r.stderr)
  let res = JSON.parse(r.stdout)
  assert.equal(res.changed, 1)
  assert.equal(res.excludeCategory, 'subagent-connectors')
  assert.equal(res.skippedChanged, 1)
  assert.deepEqual(res.skipped.map((x) => x.path), [s.B])
  assert.deepEqual(res.counts, { zh: 1, source: 0, previous: 0, changed: 1, missing: 0 }, '主开关返回的计数只含核心官方文件，不含选装 C')
  assert.equal(res.partial, true)
  let buf = fs.readFileSync(s.asarPath)
  assert.deepEqual(readAsarEntry(buf, s.A), s.zh.a)
  assert.deepEqual(readAsarEntry(buf, s.B), s.changedB)
  assert.deepEqual(readAsarEntry(buf, s.C), s.src.c, '选装 C 不应被官方主开关中文化')
  status = JSON.parse(runEngine(['--mode', 'status', '--json', ...s.common]).stdout)
  assert.deepEqual(status.groups.official.categories['tool-info'].counts, { zh: 1, source: 0, previous: 0, changed: 1, missing: 0 })
  assert.deepEqual(status.groups.official.categories['subagent-connectors'].counts, { zh: 0, source: 1, previous: 0, changed: 0, missing: 0 })

  // 选装分类自己的“全部开启”开关（--category）：只切换 C → 中文，核心 A 仍中文、B 仍原样。
  r = runEngine(['--mode', 'set', '--group', 'official', '--target', 'zh', '--category', 'subagent-connectors', '--json', ...s.common])
  assert.equal(r.status, 0, r.stderr)
  res = JSON.parse(r.stdout)
  assert.equal(res.changed, 1)
  assert.equal(res.category, 'subagent-connectors')
  assert.deepEqual(res.counts, { zh: 1, source: 0, previous: 0, changed: 0, missing: 0 }, '分类开关返回的计数只含该分类')
  assert.equal(res.partial, false)
  buf = fs.readFileSync(s.asarPath)
  assert.deepEqual(readAsarEntry(buf, s.C), s.zh.c)
  assert.deepEqual(readAsarEntry(buf, s.A), s.zh.a)
  assert.deepEqual(readAsarEntry(buf, s.B), s.changedB)

  // 再次开启选装开关（已全部中文）→ alreadyTarget，不重建。
  r = runEngine(['--mode', 'set', '--group', 'official', '--target', 'zh', '--category', 'subagent-connectors', '--json', ...s.common])
  assert.equal(r.status, 0, r.stderr)
  res = JSON.parse(r.stdout)
  assert.equal(res.changed, 0)
  assert.equal(res.alreadyTarget, 1)

  // 选装分类关闭（还原）：只还原 C，核心 A 保持中文，B 仍原样。
  r = runEngine(['--mode', 'set', '--group', 'official', '--target', 'source', '--category', 'subagent-connectors', '--json', ...s.common])
  assert.equal(r.status, 0, r.stderr)
  res = JSON.parse(r.stdout)
  assert.equal(res.changed, 1)
  assert.deepEqual(res.counts, { zh: 0, source: 1, previous: 0, changed: 0, missing: 0 })
  buf = fs.readFileSync(s.asarPath)
  assert.deepEqual(readAsarEntry(buf, s.C), s.src.c)
  assert.deepEqual(readAsarEntry(buf, s.A), s.zh.a)
  assert.deepEqual(readAsarEntry(buf, s.B), s.changedB)

  // 官方主开关还原（--exclude-category）：只还原核心 A，B 仍因 changed 跳过，选装 C 保持原版不动。
  r = runEngine(['--mode', 'set', '--group', 'official', '--target', 'source', '--skip-changed', '--exclude-category', 'subagent-connectors', '--json', ...s.common])
  assert.equal(r.status, 0, r.stderr)
  res = JSON.parse(r.stdout)
  assert.equal(res.changed, 1)
  assert.deepEqual(res.counts, { zh: 0, source: 1, previous: 0, changed: 1, missing: 0 })
  buf = fs.readFileSync(s.asarPath)
  assert.deepEqual(readAsarEntry(buf, s.A), s.src.a)
  assert.deepEqual(readAsarEntry(buf, s.B), s.changedB)
  assert.deepEqual(readAsarEntry(buf, s.C), s.src.c)

  // 分类名不存在时明确报错，不误切其它分类。
  r = runEngine(['--mode', 'set', '--group', 'official', '--target', 'zh', '--category', 'no-such-category', '--json', ...s.common])
  assert.notEqual(r.status, 0)
  assert.match(r.stderr, /没有文件/u)
})

test('分版本专属译文：rc.4 原件只切换到 rc.4 译文并可还原，rc.5 上的旧译文识别为 previous 后升级为 rc.5 译文', () => {
  const s = setupEngine()
  const D = 'dsh/node_modules/@deepseek-ai/dsh-demo/versioned.js'
  const VERSION_ENTRY = 'dsh/node_modules/@deepseek-ai/dsh/package.json'
  const mainSrc = Buffer.from("export const code = 'rc5 newer code';\nexport const prompt = 'rc5 official prompt';\n")
  const mainZh = Buffer.from("export const code = 'rc5 newer code';\nexport const prompt = 'rc5 中文提示';\n")
  const legacySrc = Buffer.from("export const code = 'rc4 legacy code';\nexport const prompt = 'rc4 official prompt';\n")
  const legacyZh = Buffer.from("export const code = 'rc4 legacy code';\nexport const prompt = 'rc4 中文提示';\n")
  const rel = (dir, sha) => path.join(s.dataDir, dir, sha, 'asar', ...D.split('/'))
  for (const [dir, buf] of [['source', mainSrc], ['files', mainZh]]) {
    const f = path.join(s.dataDir, dir, 'asar', ...D.split('/'))
    fs.mkdirSync(path.dirname(f), { recursive: true })
    fs.writeFileSync(f, buf)
  }
  for (const [dir, sha, buf] of [['source-variants', sha256(legacySrc), legacySrc], ['localized-variants', sha256(legacyZh), legacyZh]]) {
    const f = rel(dir, sha)
    fs.mkdirSync(path.dirname(f), { recursive: true })
    fs.writeFileSync(f, buf)
  }
  const manifestPath = path.join(s.dataDir, 'manifest.json')
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'))
  manifest.files.push({
    location: 'asar', path: D, group: 'official', category: 'tool-info', label: 'D 分版本演示',
    sourceSha256: sha256(mainSrc), sha256: sha256(mainZh), previousSha256: sha256(legacyZh),
    sourceVariants: [{ sha256: sha256(legacySrc), file: `source-variants/${sha256(legacySrc)}/asar/${D}` }],
    localizedVariants: [{ sourceSha256: sha256(legacySrc), sha256: sha256(legacyZh), file: `localized-variants/${sha256(legacyZh)}/asar/${D}`, versions: ['0.3.0-rc.4'] }],
  })
  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2))
  const writeAsar = (version, dBuf) => fs.writeFileSync(s.asarPath, buildAsar([[s.A, s.src.a], [s.B, s.changedB], [s.C, s.zh.c], [D, dBuf], [VERSION_ENTRY, Buffer.from(JSON.stringify({ name: '@deepseek-ai/dsh', version }))]]))
  const statusD = () => JSON.parse(runEngine(['--mode', 'status', '--json', ...s.common]).stdout).groups.official.files.find((f) => f.path === D)
  const entryD = () => readAsarEntry(fs.readFileSync(s.asarPath), D)

  // rc.4 官方原件：识别为原版变体，应用专属 rc.4 译文（保留 rc.4 的旧代码，不升级成 rc.5 代码）。
  writeAsar('0.3.0-rc.4', legacySrc)
  assert.equal(statusD().state, 'source')
  assert.equal(statusD().sourceVariant, sha256(legacySrc))
  let r = runEngine(['--mode', 'set-one', '--location', 'asar', '--path', D, '--target', 'zh', '--json', ...s.common])
  assert.equal(r.status, 0, r.stderr)
  assert.deepEqual(entryD(), legacyZh)
  assert.equal(statusD().state, 'zh')
  // 还原到同一版本的原件，而不是 rc.5 主原版。
  r = runEngine(['--mode', 'set-one', '--location', 'asar', '--path', D, '--target', 'source', '--json', ...s.common])
  assert.equal(r.status, 0, r.stderr)
  assert.deepEqual(entryD(), legacySrc)

  // rc.4 上已是旧版本插件写入的同一份中文：识别为中文，即使没有偏好文件，还原也只回到 rc.4 原件。
  fs.rmSync(path.join(s.stateDir, 'source-variants.json'), { force: true })
  writeAsar('0.3.0-rc.4', legacyZh)
  assert.equal(statusD().state, 'zh')
  r = runEngine(['--mode', 'set-one', '--location', 'asar', '--path', D, '--target', 'source', '--json', ...s.common])
  assert.equal(r.status, 0, r.stderr)
  assert.deepEqual(entryD(), legacySrc)

  // 同一份旧中文出现在 rc.5 安装里：不能冒充 rc.5 专属译文，应显示 previous；更新时写 rc.5 译文和新代码。
  writeAsar('0.3.0-rc.5', legacyZh)
  assert.equal(statusD().state, 'previous')
  r = runEngine(['--mode', 'set-one', '--location', 'asar', '--path', D, '--target', 'zh', '--json', ...s.common])
  assert.equal(r.status, 0, r.stderr)
  assert.deepEqual(entryD(), mainZh)
  assert.equal(statusD().state, 'zh')
  r = runEngine(['--mode', 'set-one', '--location', 'asar', '--path', D, '--target', 'source', '--json', ...s.common])
  assert.equal(r.status, 0, r.stderr)
  assert.deepEqual(entryD(), mainSrc)

  // rc.5 官方原件直接中文化使用主译文；rc.3 在该变体声明的版本范围之外，不被误认成专属译文或 rc.4 原版。
  writeAsar('0.3.0-rc.5', mainSrc)
  assert.equal(statusD().state, 'source')
  assert.equal(statusD().sourceVariant, null)
  writeAsar('0.3.0-rc.3', legacyZh)
  assert.equal(statusD().state, 'previous')
})

test('内容寻址清单（formatVersion 3）：应用与还原从共享 blob 读取并校验哈希，不依赖旧 source/files 目录', () => {
  const s = setupEngine()
  const manifestPath = path.join(s.dataDir, 'manifest.json')
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'))
  const blobs = path.join(s.dataDir, 'blobs')
  fs.mkdirSync(blobs, { recursive: true })
  for (const item of manifest.files) {
    for (const [dir, expected] of [['source', item.sourceSha256], ['files', item.sha256]]) {
      const buf = fs.readFileSync(path.join(s.dataDir, dir, 'asar', ...item.path.split('/')))
      assert.equal(sha256(buf), expected)
      fs.writeFileSync(path.join(blobs, expected), buf)
    }
  }
  fs.rmSync(path.join(s.dataDir, 'source'), { recursive: true, force: true })
  fs.rmSync(path.join(s.dataDir, 'files'), { recursive: true, force: true })
  manifest.formatVersion = 3
  manifest.storage = { kind: 'content-addressed', algorithm: 'sha256', blobRoot: 'blobs' }
  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2))
  assert.equal(fs.existsSync(path.join(s.dataDir, 'source')), false)
  assert.equal(fs.existsSync(path.join(s.dataDir, 'files')), false)

  // 只存在 blob 仓库时，应用应从 blob 读取译文、写回 asar 并生成备份。
  let r = runEngine(['--mode', 'set-one', '--location', 'asar', '--path', s.A, '--target', 'zh', '--json', ...s.common])
  assert.equal(r.status, 0, r.stderr)
  const res = JSON.parse(r.stdout)
  assert.equal(res.changed, 1)
  assert.deepEqual(readAsarEntry(fs.readFileSync(s.asarPath), s.A), s.zh.a)
  assert.ok(fs.existsSync(path.join(res.backup, 'app.asar')))
  // 还原同样只从 blob 按 sourceSha256 读取原件。
  r = runEngine(['--mode', 'set-one', '--location', 'asar', '--path', s.A, '--target', 'source', '--json', ...s.common])
  assert.equal(r.status, 0, r.stderr)
  assert.deepEqual(readAsarEntry(fs.readFileSync(s.asarPath), s.A), s.src.a)
  // blob 内容与清单哈希不一致时必须拒绝写入，不能把损坏内容写进 asar。
  const before = fs.readFileSync(s.asarPath)
  fs.writeFileSync(path.join(blobs, manifest.files.find((f) => f.path === s.A).sha256), Buffer.from('corrupted blob'))
  r = runEngine(['--mode', 'set-one', '--location', 'asar', '--path', s.A, '--target', 'zh', '--json', ...s.common])
  assert.notEqual(r.status, 0)
  assert.match(r.stderr, /哈希不一致/u)
  assert.deepEqual(fs.readFileSync(s.asarPath), before, '读取 blob 校验失败时不得写入 asar')
})
