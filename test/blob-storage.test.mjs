// 内容寻址存储（formatVersion 3）：共享 blob 仓库、完整逻辑清单、零重复文件与面向未来版本的增量追加。
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  DATA_FORMAT_VERSION, BLOB_DIR_NAME, sha256, isContentAddressedManifest,
  makeBlobStorage, blobStoreDir, blobPath, readBlob, writeBlob, inspectBlobStore,
} from '../lib/storage.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const DATA = path.join(ROOT, 'data')
const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'))
const DATASETS = [
  { name: '根清单（0.3.0-rc.5）', dir: DATA, blobRoot: 'blobs', entries: 99, refs: 198 },
  { name: '0.3.0-alpha.1', dir: path.join(DATA, 'releases', '0.3.0-alpha.1'), blobRoot: '../../blobs', entries: 93, refs: 186 },
  { name: '0.3.0-rc.1', dir: path.join(DATA, 'releases', '0.3.0-rc.1'), blobRoot: '../../blobs', entries: 99, refs: 198 },
  { name: '0.3.0-rc.2', dir: path.join(DATA, 'releases', '0.3.0-rc.2'), blobRoot: '../../blobs', entries: 99, refs: 198 },
  { name: '0.3.0-rc.3', dir: path.join(DATA, 'releases', '0.3.0-rc.3'), blobRoot: '../../blobs', entries: 99, refs: 198 },
  { name: '0.3.0-rc.4', dir: path.join(DATA, 'releases', '0.3.0-rc.4'), blobRoot: '../../blobs', entries: 99, refs: 198 },
  { name: '0.4.0-alpha.1', dir: path.join(DATA, 'releases', '0.4.0-alpha.1'), blobRoot: '../../blobs', entries: 92, refs: 184 },
  { name: '0.4.0-rc.1', dir: path.join(DATA, 'releases', '0.4.0-rc.1'), blobRoot: '../../blobs', entries: 98, refs: 196 },
  { name: '0.4.1-alpha.1', dir: path.join(DATA, 'releases', '0.4.1-alpha.1'), blobRoot: '../../blobs', entries: 96, refs: 192 },
]

test('所有随包提示词清单均使用内容寻址存储：共享 blob 精确覆盖全部引用、无旧按路径目录、无重复或孤立 blob', () => {
  const sharedBlobDir = path.join(DATA, BLOB_DIR_NAME)
  const referenced = new Set()
  let logicalRefs = 0
  for (const ds of DATASETS) {
    const manifest = readJson(path.join(ds.dir, 'manifest.json'))
    assert.equal(manifest.formatVersion, DATA_FORMAT_VERSION, ds.name + ' formatVersion')
    assert.equal(manifest.formatVersion, 3)
    assert.ok(isContentAddressedManifest(manifest), ds.name + ' 应声明内容寻址存储')
    assert.deepEqual(manifest.storage, makeBlobStorage(ds.blobRoot), ds.name + ' storage')
    assert.equal(blobStoreDir(ds.dir, manifest), sharedBlobDir, ds.name + ' 应指向共享 data/blobs')
    assert.equal(manifest.files.length, ds.entries, ds.name + ' 条目数')
    let dsRefs = 0
    for (const f of manifest.files) {
      for (const digest of [f.sourceSha256, f.sha256]) {
        const buf = readBlob(ds.dir, manifest, digest)
        assert.equal(sha256(buf), digest, `${ds.name} blob 内容哈希不一致: ${f.path}`)
        assert.ok(fs.existsSync(blobPath(ds.dir, manifest, digest)))
        assert.equal(blobPath(ds.dir, manifest, digest), path.join(sharedBlobDir, digest), 'blob 路径必须是共享仓库内的 <sha256>')
        referenced.add(digest)
        dsRefs++
      }
      assert.equal(Object.hasOwn(f, 'sourceVariants'), false, '不得再保留跨版本原件变体: ' + f.path)
      assert.equal(Object.hasOwn(f, 'localizedVariants'), false, '不得再保留跨版本译文变体: ' + f.path)
      assert.equal(Object.hasOwn(f, 'editions'), false, ds.name + ' 不得再保留旧 editions 字段')
      assert.equal(Object.hasOwn(f, 'file'), false, '清单不允许按路径复制内容: ' + f.path)
    }
    assert.equal(dsRefs, ds.refs, ds.name + ' 逻辑内容引用数')
    logicalRefs += dsRefs
  }
  // 十个 DSH 版本（rc.2 与 rc.1 原件逐项相同、共用清单）共 874 条逻辑条目、1748 次原文/译文引用，
  // 在共享仓库中只有 421 份不同字节；跨版本重复原件、未变译文只物理存储一份。
  assert.equal(logicalRefs, 1748)
  assert.equal(referenced.size, 421)
  const store = inspectBlobStore(sharedBlobDir)
  assert.deepEqual(store.problems, [])
  assert.equal(store.blobs.length, 421, 'blob 仓库只应包含被引用的唯一内容')
  assert.deepEqual(store.blobs, [...referenced].sort(), 'blob 仓库与全部清单引用应一一对应（无重复、无孤立 blob）')
  for (const dir of ['source', 'files', 'source-variants', 'localized-variants']) {
    assert.equal(fs.existsSync(path.join(DATA, dir)), false, '根数据旧目录应已移除: ' + dir)
  }
  for (const rel of ['0.3.0-alpha.1', '0.3.0-rc.1', '0.3.0-rc.2', '0.3.0-rc.3', '0.3.0-rc.4', '0.4.0-alpha.1', '0.4.0-rc.1', '0.4.1-alpha.1']) {
    for (const dir of ['source', 'files']) {
      assert.equal(fs.existsSync(path.join(DATA, 'releases', rel, dir)), false, '发布数据代不应再按路径存文件: ' + rel + '/' + dir)
    }
  }
  // 旧 editions.json 与旧变体体系一并删除：每个 DSH 版本只读取自己的完整官方清单。
  assert.equal(fs.existsSync(path.join(DATA, 'editions.json')), false, '旧 editions.json 应已删除')
  const rootText = fs.readFileSync(path.join(DATA, 'manifest.json'), 'utf8')
  for (const stale of ['sourceVariants', 'localizedVariants', 'editions.json', 'editions']) assert.equal(rootText.includes(stale), false, '根清单不应残留变体元数据: ' + stale)
  // 非提示词数据的运行时字典与迁移素材保留在原位，不属于冻结提示词内容。
  assert.ok(fs.existsSync(path.join(DATA, 'runtime', 'injected.json')))
  assert.ok(fs.existsSync(path.join(DATA, 'legacy-thirdparty', 'manifest.json')))
  // 内容详情 API 也必须从共享 blob 读取，不能继续访问已移除的 source/files 目录。
  const host = fs.readFileSync(path.join(ROOT, 'lib', 'host.js'), 'utf8')
  assert.ok(host.includes("import { isContentAddressedManifest, readBlob } from './storage.mjs'"))
  assert.ok(host.includes('isContentAddressedManifest(manifest)') && host.includes('readBlob(DATA, manifest, digest)'))
})

test('内容寻址增量追加模型：模拟未来 0.4.1-rc.1，仅新增变化的译文 blob，未变内容与旧版本共享', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-cot-blobs-'))
  try {
    const blobs = path.join(tmp, 'blobs')
    const rootDir = path.join(tmp, 'releases', '0.4.0-rc.1')
    const futureDir = path.join(tmp, 'releases', '0.4.1-rc.1')
    fs.mkdirSync(rootDir, { recursive: true })
    fs.mkdirSync(futureDir, { recursive: true })
    const srcA = Buffer.from('export const A = "original A";\n')
    const zhA = Buffer.from('export const A = "中文甲";\n')
    const srcB = Buffer.from('export const B = "original B";\n')
    const zhB = Buffer.from('export const B = "中文乙";\n')
    const zhBV2 = Buffer.from('export const B = "中文乙（新版）";\n')
    const hSrcA = writeBlob(blobs, srcA); const hZhA = writeBlob(blobs, zhA)
    const hSrcB = writeBlob(blobs, srcB); const hZhB = writeBlob(blobs, zhB)
    assert.equal(hSrcA, sha256(srcA)); assert.equal(hZhA, sha256(zhA)); assert.equal(hSrcB, sha256(srcB)); assert.equal(hZhB, sha256(zhB))
    const rootManifest = {
      formatVersion: DATA_FORMAT_VERSION, builtFor: '0.4.0-rc.1', storage: makeBlobStorage('../../blobs'), groups: { official: { label: '官方提示词' } },
      files: [
        { location: 'asar', path: 'dsh/node_modules/@deepseek-ai/demo/a.js', group: 'official', category: 'tool-info', label: 'A', sourceSha256: hSrcA, sha256: hZhA },
        { location: 'asar', path: 'dsh/node_modules/@deepseek-ai/demo/b.js', group: 'official', category: 'tool-info', label: 'B', sourceSha256: hSrcB, sha256: hZhB },
      ],
    }
    fs.writeFileSync(path.join(rootDir, 'manifest.json'), JSON.stringify(rootManifest, null, 2))
    const before = inspectBlobStore(blobs)
    assert.equal(before.blobs.length, 4)
    assert.deepEqual(readBlob(rootDir, rootManifest, hSrcA), srcA)
    assert.deepEqual(readBlob(rootDir, rootManifest, hZhB), zhB)

    // 模拟未来的 0.4.1-rc.1：a.js 原版与译文均未变化（复用 hSrcA/hZhA）；b.js 原文未变、译文变化（只新增 zhBV2）。
    // 新版本需要完整的逻辑清单（2 项），但物理上只新增 1 个 blob；旧版本目录不被修改。
    const hZhBV2 = writeBlob(blobs, zhBV2)
    assert.equal(hZhBV2, sha256(zhBV2))
    const futureManifest = {
      formatVersion: DATA_FORMAT_VERSION, builtFor: '0.4.1-rc.1', storage: makeBlobStorage('../../blobs'), groups: { official: { label: '官方提示词' } },
      files: [
        { location: 'asar', path: 'dsh/node_modules/@deepseek-ai/demo/a.js', group: 'official', category: 'tool-info', label: 'A', sourceSha256: hSrcA, sha256: hZhA },
        { location: 'asar', path: 'dsh/node_modules/@deepseek-ai/demo/b.js', group: 'official', category: 'tool-info', label: 'B', sourceSha256: hSrcB, sha256: hZhBV2 },
      ],
    }
    fs.writeFileSync(path.join(futureDir, 'manifest.json'), JSON.stringify(futureManifest, null, 2))
    const after = inspectBlobStore(blobs)
    assert.deepEqual(after.problems, [])
    assert.equal(after.blobs.length, 5, '新增版本只应多出 1 个变化后的 blob')
    assert.deepEqual(after.blobs, [...new Set([...before.blobs, hZhBV2])].sort())
    assert.equal(blobStoreDir(futureDir, futureManifest), blobs, '两个版本的清单共享同一 blob 仓库')
    assert.equal(futureManifest.files.length, 2, '新版本清单仍是完整的逻辑映射')
    assert.deepEqual(readBlob(futureDir, futureManifest, hZhA), zhA, '未变化的 a 译文直接复用')
    assert.deepEqual(readBlob(futureDir, futureManifest, hZhBV2), zhBV2)
    assert.deepEqual(readBlob(rootDir, rootManifest, hZhB), zhB, '旧版本仍读到自己的译文')
    for (const dir of [rootDir, futureDir]) {
      assert.equal(fs.existsSync(path.join(dir, 'source')), false)
      assert.equal(fs.existsSync(path.join(dir, 'files')), false)
    }
  } finally { fs.rmSync(tmp, { recursive: true, force: true }) }
})
