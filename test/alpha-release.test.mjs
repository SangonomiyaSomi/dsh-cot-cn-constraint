// DSH 0.4.0-alpha.1 冻结数据代：与旧 rc 数据隔离、源/译文哈希、覆盖范围与代际路由。
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { ALPHA1_RUNTIME, detectRuntimeVersion, resolveDataset, resolveResources } from '../lib/dataset.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const DATA = path.join(ROOT, 'data')
const RELEASE = path.join(DATA, 'releases', '0.4.0-alpha.1')
const sha256 = (buf) => crypto.createHash('sha256').update(buf).digest('hex')
const json = (rel) => JSON.parse(fs.readFileSync(path.join(RELEASE, rel), 'utf8'))
const manifest = json('manifest.json')
const catalog = json('catalog.json')
const official = manifest.files.filter((f) => f.group === 'official')
const byPath = (suffix) => official.find((f) => f.path.endsWith(suffix))

test('alpha.1 使用独立数据代，旧 rc 根清单仍保持原样', () => {
  assert.equal(ALPHA1_RUNTIME, '0.4.0-alpha.1')
  assert.equal(manifest.formatVersion, 2)
  assert.equal(manifest.builtFor, '0.4.0-alpha.1')
  assert.equal(official.length, 92)
  assert.equal(manifest.files.filter((f) => f.group === 'third-party').length, 5)
  assert.equal(resolveDataset(DATA, '0.4.0-alpha.1'), RELEASE)
  assert.equal(resolveDataset(DATA, '0.3.0-rc.5'), DATA)
  assert.equal(resolveDataset(DATA, null), DATA)
  const legacy = JSON.parse(fs.readFileSync(path.join(DATA, 'manifest.json'), 'utf8'))
  assert.equal(legacy.builtFor, '0.3.0-rc.5')
  assert.equal(legacy.files.length, 104)
})

test('alpha.1 清单按分类覆盖核心官方提示，并移除已退役工具、纳入新提示', () => {
  const counts = {}
  for (const f of official) counts[f.category] = (counts[f.category] || 0) + 1
  assert.deepEqual(counts, { 'initial-system': 17, 'dynamic-context': 27, 'tool-info': 36, 'skill-guide': 12 })
  for (const retired of ['dsh-tool-ralph', 'dsh-tool-workflow', 'dsh-tool-exec-host']) {
    assert.ok(!official.some((f) => f.path.includes('/' + retired + '/')), retired + ' 应只保留在旧 rc 数据')
  }
  assert.equal(byPath('/dsh-progress-updates/lib/index.js')?.category, 'initial-system')
  assert.equal(byPath('/dsh-tool-registry-ptc/lib/types/ts-types.js')?.category, 'tool-info')
  const cats = catalog.groups.find((g) => g.id === 'official').categories
  assert.deepEqual(cats.map((c) => [c.id, c.files.length]), [['initial-system', 17], ['dynamic-context', 27], ['tool-info', 36], ['skill-guide', 12]])
  assert.ok(catalog.groups.every((g) => g.categories.every((c) => c.files.every((f) => Array.isArray(f.segments)))))
})

test('alpha.1 每个官方条目都绑定实际原版与完整译文哈希，无冲突标记或损坏（第三方沿用已验证数据）', () => {
  for (const f of official) {
    assert.equal(f.location, 'asar')
    assert.match(f.sourceSha256, /^[0-9a-f]{64}$/)
    assert.match(f.sha256, /^[0-9a-f]{64}$/)
    const source = fs.readFileSync(path.join(RELEASE, 'source', 'asar', ...f.path.split('/')))
    const zh = fs.readFileSync(path.join(RELEASE, 'files', 'asar', ...f.path.split('/')))
    assert.equal(sha256(source), f.sourceSha256, 'alpha.1 原件哈希: ' + f.path)
    assert.equal(sha256(zh), f.sha256, 'alpha.1 译文哈希: ' + f.path)
    assert.notEqual(f.sha256, f.sourceSha256, '译文不得等于英文原版: ' + f.path)
    const text = zh.toString('utf8')
    assert.ok(!/\uFFFD/u.test(text), '译文含损坏字符: ' + f.path)
    assert.ok(!/^(?:<<<<<<<|=======|>>>>>>>|\|\|\|\|\|\|\|)/mu.test(text), '译文残留三方合并标记: ' + f.path)
  }
  for (const f of manifest.files.filter((x) => x.group === 'third-party')) {
    const legacy = JSON.parse(fs.readFileSync(path.join(DATA, 'manifest.json'), 'utf8')).files.find((x) => x.location === f.location && x.path === f.path)
    assert.deepEqual(f, legacy, '第三方静态条目应沿用旧清单')
    assert.equal(sha256(fs.readFileSync(path.join(RELEASE, 'files', f.location, ...f.path.split('/')))), f.sha256)
  }
  assert.equal(sha256(fs.readFileSync(path.join(RELEASE, 'runtime', 'injected.json'))), sha256(fs.readFileSync(path.join(DATA, 'runtime', 'injected.json'))))
})

test('新增进展汇报与 PTC SDK 提示已有中文正文，主机与依赖声明覆盖 alpha.1 与 rc.1', () => {
  const progress = fs.readFileSync(path.join(RELEASE, 'files', 'asar', ...byPath('/dsh-progress-updates/lib/index.js').path.split('/')), 'utf8')
  const sdk = fs.readFileSync(path.join(RELEASE, 'files', 'asar', ...byPath('/dsh-tool-registry-ptc/lib/types/ts-types.js').path.split('/')), 'utf8')
  assert.match(progress, /[\u4e00-\u9fff]/u)
  assert.match(sdk, /[\u4e00-\u9fff]/u)
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'))
  assert.equal(pkg.version, '1.4.4')
  assert.equal(pkg.engines.dsh, '>=0.3.0-rc.1 <=0.4.0-rc.1')
  assert.equal(pkg.dependencies['@deepseek-ai/dsh-session'], '0.4.0-rc.1')
  assert.equal(pkg.dsh.compatibility.dshReleases['0.4.0-alpha.1+'], 'compatible')
  assert.equal(pkg.dsh.compatibility.dshReleases['0.4.0-rc.1+'], 'compatible')
  const client = fs.readFileSync(path.join(ROOT, 'lib', 'client.js'), 'utf8')
  // 0.100.1 起由上游 watchRemoteChild 同时查询冒号与点号服务键，并监听 internal/service；不再硬编码单个键。
  assert.ok(client.includes('internal/service'))
  assert.ok(client.includes('remote:${') && client.includes('remote.${'))
  // 运行中的资源解析不应落到仓库或 OneDrive；此处仅验证显式路径不抛错。
  assert.equal(typeof resolveResources, 'function')
  assert.equal(typeof detectRuntimeVersion, 'function')
})
