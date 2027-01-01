// v1.4.9 官方逐版本数据：0.3.0-alpha.1、0.4.0-alpha.1、rc.1–rc.4 完整清单与共享 blob 指纹。
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { DATA_FORMAT_VERSION, isContentAddressedManifest, makeBlobStorage, readBlob, sha256 } from '../lib/storage.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const DATA = path.join(ROOT, 'data')
const readJson = (rel) => JSON.parse(fs.readFileSync(path.join(DATA, ...rel.split('/')), 'utf8'))
const root = readJson('manifest.json')
const read = (m, digest) => readBlob(DATA, root, digest)
const zhOf = (m, item) => read(m, item.sha256).toString('utf8')
const srcOf = (m, item) => read(m, item.sourceSha256).toString('utf8')
const byPath = (m, rel) => m.files.find((f) => f.path === 'dsh/node_modules/@deepseek-ai/' + rel)
const hash = (s) => crypto.createHash('sha256').update(s).digest('hex')
const catalog = (v) => readJson(v === '0.3.0-rc.5' ? 'catalog.json' : `releases/${v}/catalog.json`)
const VERSIONS = ['0.3.0-alpha.1', '0.3.0-rc.1', '0.3.0-rc.2', '0.3.0-rc.3', '0.3.0-rc.4', '0.3.0-rc.5', '0.4.0-alpha.1', '0.4.0-rc.1', '0.4.1-alpha.1']
const manifestOf = (v) => readJson(v === '0.3.0-rc.5' ? 'manifest.json' : `releases/${v}/manifest.json`)

const FINGERPRINTS = {
  '0.3.0-rc.5': { files: 99, sha256: 'dc85da24eda4a9316efb464b39421993f008adc789bf4958b1537c17723d6632' },
  '0.3.0-alpha.1': { files: 93, sha256: '98c489c7239c7c1d66f6aae194befe5f11b6b2a713ecb0a27f84b9494cd6e933' },
  '0.3.0-rc.1': { files: 99, sha256: 'e291fce3f3a9bb5afe8ff65b8828bc1c88a90615aa02bfe92d1d7644d213ed54' },
  '0.3.0-rc.2': { files: 99, sha256: 'a864904403f2410bfac7fed42dd07d468a0be5a34a073b5a4dc944ac478caba1' },
  '0.3.0-rc.3': { files: 99, sha256: '2cef3bd32d19dc971717017be339531cd7839cf59f6fa3d2d6f01905a8bd6320' },
  '0.3.0-rc.4': { files: 99, sha256: '317b38d5976556a5a51a43066b7f8a379258afe747c8f9f0c0c3c50dd77f8f3b' },
  '0.4.0-alpha.1': { files: 92, sha256: '4e20b34a9592e2c71ab558cb62b445c132baa3efc26b2417a02ea976e28a7c00' },
  '0.4.0-rc.1': { files: 98, sha256: 'ac293ba147b64302837b45646b6692466d6941d4b7139dfe263def9365b11254' },
  '0.4.1-alpha.1': { files: 96, sha256: '2be6fea62cc2ce7f0331e4ce5cd37cd83f2d9be340dad26f360a6c487c43c73a' },
}

test('九份独立完整清单按版本固定官方原件/译文指纹，全部条目已中文且无变体字段', () => {
  assert.equal(fs.existsSync(path.join(DATA, 'editions.json')), false)
  for (const v of VERSIONS) {
    const m = manifestOf(v)
    const fp = FINGERPRINTS[v]
    assert.equal(m.formatVersion, DATA_FORMAT_VERSION)
    assert.ok(isContentAddressedManifest(m))
    assert.equal(m.storage.blobRoot, v === '0.3.0-rc.5' ? 'blobs' : '../../blobs')
    assert.deepEqual(m.groups, { official: { label: '官方提示词' } })
    assert.equal(m.builtFor, v)
    assert.equal(m.files.length, fp.files, v + ' 条目数')
    const logical = m.files.map((f) => [f.path, f.sourceSha256, f.sha256])
    assert.equal(hash(Buffer.from(JSON.stringify(logical))), fp.sha256, v + ' 完整逻辑清单指纹')
    const seen = new Set()
    for (const f of m.files) {
      assert.equal(f.group, 'official')
      assert.equal(seen.has(f.path), false, v + ' 重复路径: ' + f.path)
      seen.add(f.path)
      assert.equal(Object.hasOwn(f, 'sourceVariants'), false)
      assert.equal(Object.hasOwn(f, 'localizedVariants'), false)
      assert.equal(Object.hasOwn(f, 'file'), false)
      const src = read(m, f.sourceSha256); const zh = read(m, f.sha256)
      assert.equal(sha256(src), f.sourceSha256); assert.equal(sha256(zh), f.sha256)
      assert.notEqual(f.sourceSha256, f.sha256, `${v} 未翻译: ${f.path}`)
      const text = zh.toString('utf8')
      assert.ok(/[\u4e00-\u9fff]/u.test(text), `${v} 译文无中文: ${f.path}`)
      assert.ok(!/\uFFFD/u.test(text), `${v} 译文含损坏字符: ${f.path}`)
      assert.ok(!/^(<<<<<<< |\|\|\|\|\|\|\| |=======|>>>>>>> )/mu.test(text), `${v} 译文残留冲突标记: ${f.path}`)
    }
    // catalog 必须与清单逐项一致（只含官方分组，不含变体或第三方）。
    const c = catalog(v)
    assert.deepEqual(c.groups.map((g) => g.id), ['official'])
    const catFiles = c.groups.flatMap((g) => g.categories.flatMap((x) => x.files))
    assert.equal(catFiles.length, m.files.length, v + ' catalog 条目数')
    assert.deepEqual(new Set(catFiles.map((x) => x.location + '\0' + x.path)), new Set(m.files.map((f) => f.location + '\0' + f.path)))
    assert.ok(catFiles.every((x) => Array.isArray(x.segments) && x.segments.length > 0))
  }
})

test('0.3.0-alpha.1：93 项官方核心，三个差异 CUA 文件绑定官方原件哈希与新适配译文', () => {
  const m = manifestOf('0.3.0-alpha.1')
  const counts = {}
  for (const f of m.files) counts[f.category] = (counts[f.category] || 0) + 1
  assert.deepEqual(counts, { 'initial-system': 16, 'dynamic-context': 27, 'tool-info': 38, 'skill-guide': 12 })
  assert.equal(m.files.some((f) => f.category === 'subagent-connectors' || f.location === 'profile'), false, '0.3.0-alpha.1 没有随包官方选装条目')
  const expected = {
    'dsh-cua/lib/guidance.js': ['69f66f56a2263764b6ed8645dac3072b69b949b8660c79e4299bf7bc27ed016f', 'fb7e2b2200a26ea416c65ab31e9801905308c8fdab7286d71d8b3154fa0943b7'],
    'dsh-cua/lib/index.js': ['54c65d0882353833b8f44d77d11ad1c68e201ea1756bb730bb0ce7c5fbcb720f', '7f7bc7355f175ff1fdf284b2e9f2cad3483b694a75a82ddd01a4ec4554e915c5'],
    'dsh-cua-windows/lib/index.js': ['a1bdd7cd6331b9fe1c2aad75821b148fb89a5a4e6a2fe510ba898c7a12fbaaf7', '39bff6ef85e817470b75e97aeda81360eaf77047b82f2c244ad80cdbabfc884f'],
  }
  for (const [rel, [src, zh]] of Object.entries(expected)) {
    const f = byPath(m, rel)
    assert.ok(f, '缺少 0.3.0-alpha.1 官方条目: ' + rel)
    assert.equal(f.sourceSha256, src, rel + ' 官方原件 SHA-256')
    assert.equal(f.sha256, zh, rel + ' 适配译文 SHA-256')
  }
  // 文件级中文适配必须保留官方结构；不把新版独有段落带进旧版本，也不残留冲突标记。
  const guidance = zhOf(m, byPath(m, 'dsh-cua/lib/guidance.js'))
  assert.ok(srcOf(m, byPath(m, 'dsh-cua/lib/guidance.js')).includes('You cannot request system input.'))
  assert.ok(guidance.includes('你可以请求系统输入。') && guidance.includes('你无法请求系统输入。'))
  assert.ok(!guidance.includes('You cannot request system input.'))
  const cua = byPath(m, 'dsh-cua/lib/index.js')
  const cuaZh = zhOf(m, cua); const cuaSrc = srcOf(m, cua)
  assert.ok(cuaSrc.includes('Rules for acting on or reading the user’s apps'))
  const compactZh = cuaZh.replace(/\s+/g, '')
  assert.ok(compactZh.includes('通过cua、shell、脚本或应用API操作用户的应用') && cuaZh.includes('上下文被摘要后请再次加载'))
  assert.ok(!cuaZh.includes('Rules for acting on or reading the user’s apps'))
  assert.ok(!cuaZh.includes('MUST read and follow this entire skill before any cua tool call'))
  const win = byPath(m, 'dsh-cua-windows/lib/index.js')
  assert.ok(zhOf(m, win).includes('鼠标') && srcOf(m, win).includes('mouse'))
})

test('0.4.0-alpha.1：恢复 92 项纯官方核心，旧第三方静态精翻不混入；其余已有数据保持官方原件', () => {
  const m = manifestOf('0.4.0-alpha.1')
  const counts = {}
  for (const f of m.files) counts[f.category] = (counts[f.category] || 0) + 1
  assert.deepEqual(counts, { 'initial-system': 17, 'dynamic-context': 27, 'tool-info': 36, 'skill-guide': 12 })
  assert.equal(m.files.some((f) => /billion-context|dsh-pet|dsh-win-pwsh7/.test(f.path)), false)
  assert.ok(m.files.every((f) => f.location === 'asar' && f.group === 'official'))
  const expected = {
    'dsh-cua/lib/guidance.js': ['f7b429cc4fb8ae7193e058a853b8796ab13ef62b6975951a00276ed3e514c88c', 'b6bdf0a5d4e14bd776bf269d8636578b2014c09e9abe2886b4c254993ce8604b'],
    'dsh-cua/lib/index.js': ['77cf07aa26740fced4acdae0f51b3c15f7ee2da74377616cf8116093b5517117', '50fb3057e69148fbbb1807c59ae0edeff5af1906117f05f45438b85b7507795b'],
    'dsh-system-prompt/lib/index.js': ['556fe17b5079a1b2a4f69a6fc9fece7fb3b3ad4c7f9d7d1e4946bd4365aac600', '67b94f6b299667d267d7330517849fa311dcd549bb7967436ea893411a6821ec'],
  }
  for (const [rel, [src, zh]] of Object.entries(expected)) {
    const f = byPath(m, rel); assert.ok(f, '缺少 0.4.0-alpha.1 官方条目: ' + rel)
    assert.equal(f.sourceSha256, src); assert.equal(f.sha256, zh)
  }
  assert.ok(zhOf(m, byPath(m, 'dsh-system-prompt/lib/index.js')).includes('DeepSeek Harness') || /[\u4e00-\u9fff]/u.test(zhOf(m, byPath(m, 'dsh-system-prompt/lib/index.js'))))
  for (const [v, files, optional] of [['0.3.0-rc.2', 99, 6], ['0.3.0-rc.3', 99, 6], ['0.3.0-rc.4', 99, 6], ['0.4.0-rc.1', 98, 6], ['0.4.1-alpha.1', 96, 6]]) {
    const d = manifestOf(v)
    assert.equal(d.files.length, files)
    assert.equal(d.files.filter((f) => f.category === 'subagent-connectors').length, optional)
  }
})
