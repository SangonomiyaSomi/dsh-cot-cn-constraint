// 生成已冻结的 DSH 0.4.0-alpha.1 提示词数据代（data/releases/0.4.0-alpha.1）。
// 旧 rc.1–rc.5 的包根 data/ 保持不变。此脚本只校验并生成新数据代的 manifest/catalog，不联网、不改安装。
// 用法：node tools/build-alpha-release.mjs
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { fileURLToPath } from 'node:url'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(HERE, '..')
const DATA = path.join(ROOT, 'data')
const RELEASE = path.join(DATA, 'releases', '0.4.0-alpha.1')
const SOURCE = path.join(RELEASE, 'source')
const FILES = path.join(RELEASE, 'files')
const sha256 = (buf) => crypto.createHash('sha256').update(buf).digest('hex')
const exists = (p) => fs.existsSync(p)

// 0.4.0-alpha.1 中已移除的旧工具不再属于新数据代。
const RETIRED = new Set([
  'dsh/node_modules/@deepseek-ai/dsh-tool-ralph/lib/index.js',
  'dsh/node_modules/@deepseek-ai/dsh-tool-workflow/lib/types/index.js',
  'dsh/node_modules/@deepseek-ai/dsh-tool-exec-host/lib/index.js',
])
// 旧清单未收录（旧版译文与原版相同被过滤）或全新出现的官方提示承载。
const ADDED = [
  { path: 'dsh/node_modules/@deepseek-ai/dsh-progress-updates/lib/index.js', category: 'initial-system', label: '进展汇报提示（官方）' },
  { path: 'dsh/node_modules/@deepseek-ai/dsh-tool-registry-ptc/lib/types/ts-types.js', category: 'tool-info', label: 'PTC SDK 工具说明（官方）' },
]

function makeLineSegments(aStr, bStr) {
  const a = aStr.replace(/\r\n/g, '\n').split('\n')
  const b = bStr.replace(/\r\n/g, '\n').split('\n')
  if (a.length !== b.length) {
    let p = 0
    while (p < a.length && p < b.length && a[p] === b[p]) p++
    let s = 0
    while (s < a.length - p && s < b.length - p && a[a.length - 1 - s] === b[b.length - 1 - s]) s++
    const oldMid = a.slice(p, a.length - s).join('\n')
    const newMid = b.slice(p, b.length - s).join('\n')
    if (oldMid === newMid) return []
    return [{ label: `L${p + 1}-L${a.length - s}`, old: oldMid, new: newMid }]
  }
  const segs = []
  let i = 0
  while (i < a.length) {
    if (a[i] === b[i]) { i++; continue }
    let j = i
    while (j < a.length && a[j] !== b[j]) j++
    segs.push({ label: `L${i + 1}-L${j}`, old: a.slice(i, j).join('\n'), new: b.slice(i, j).join('\n') })
    i = j
  }
  return segs
}

function main() {
  const legacy = JSON.parse(fs.readFileSync(path.join(DATA, 'manifest.json'), 'utf8'))
  const legacyCatalog = JSON.parse(fs.readFileSync(path.join(DATA, 'catalog.json'), 'utf8'))
  const legacyLabels = Object.fromEntries(legacyCatalog.groups.find((g) => g.id === 'official').categories.map((c) => [c.id, c.label]))
  const oldOfficial = legacy.files.filter((f) => f.group === 'official' && f.location === 'asar' && !RETIRED.has(f.path))
  // 旧插件说明条目（profile）沿用已验证的第三方静态译文；unused 文件保留在旧根数据，不复制。
  const thirdParty = legacy.files.filter((f) => f.group === 'third-party')
  const descriptors = [
    ...oldOfficial.map((f) => ({ location: 'asar', path: f.path, group: 'official', category: f.category, label: f.label })),
    ...ADDED.map((f) => ({ location: 'asar', group: 'official', ...f })),
    ...thirdParty,
  ]
  for (const f of thirdParty) {
    for (const side of ['source', 'files']) {
      const src = path.join(DATA, side, f.location, ...f.path.split('/'))
      const dst = path.join(RELEASE, side, f.location, ...f.path.split('/'))
      if (!exists(src)) throw new Error(`旧第三方条目缺少 ${side}: ${f.path}`)
      fs.mkdirSync(path.dirname(dst), { recursive: true })
      fs.copyFileSync(src, dst)
    }
  }
  const runtimeSrc = path.join(DATA, 'runtime', 'injected.json')
  if (exists(runtimeSrc)) {
    fs.mkdirSync(path.join(RELEASE, 'runtime'), { recursive: true })
    fs.copyFileSync(runtimeSrc, path.join(RELEASE, 'runtime', 'injected.json'))
  }

  const files = []
  const catalog = []
  for (const f of descriptors) {
    if (f.group === 'official') {
      const src = path.join(SOURCE, 'asar', ...f.path.split('/'))
      const zh = path.join(FILES, 'asar', ...f.path.split('/'))
      if (!exists(src) || !exists(zh)) throw new Error(`缺少 alpha.1 原版或译文: ${f.path}`)
      const sb = fs.readFileSync(src)
      const zb = fs.readFileSync(zh)
      if (sha256(sb) === sha256(zb)) throw new Error(`alpha.1 条目仍是未翻译的英文原文: ${f.path}`)
      const segments = makeLineSegments(sb.toString('utf8'), zb.toString('utf8')).filter((s) => s.old !== s.new)
      catalog.push({ ...f, sourceSize: sb.length, zhSize: zb.length, segments })
      files.push({ ...f, sourceSha256: sha256(sb), sha256: sha256(zb) })
    } else {
      // 第三方不变条目沿用旧清单哈希，已在上方从旧根数据复制原件/译文。
      files.push(f)
      catalog.push({ ...f, sourceSize: 0, zhSize: 0, segments: [] })
    }
  }
  // 保留旧目录里的第三方分段与标签供 UI 展示；文件内容仍由上面的复制保证可选。
  const oldCat = legacyCatalog.groups.find((g) => g.id === 'official')
  const thirdCat = legacyCatalog.groups.find((g) => g.id === 'third-party')
  for (const c of catalog) {
    if (c.group === 'third-party') {
      const old = thirdCat?.categories.flatMap((x) => x.files).find((x) => x.location === c.location && x.path === c.path)
      if (old) { c.sourceSize = old.sourceSize; c.zhSize = old.zhSize; c.segments = old.segments }
    }
  }
  const generatedAt = new Date().toISOString()
  const manifest = {
    formatVersion: 2,
    builtFor: '0.4.0-alpha.1',
    generatedAt,
    groups: { official: { label: '官方提示词' }, 'third-party': { label: '第三方插件' } },
    files,
  }
  fs.writeFileSync(path.join(RELEASE, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n', 'utf8')
  const categories = []
  for (const [id, label] of Object.entries(legacyLabels)) {
    const gone = id === 'subagent-connectors'
    const list = catalog.filter((c) => c.group === 'official' && c.category === id)
    if (gone) continue
    if (list.length) categories.push({ id, label, files: list })
  }
  const unknownIds = [...new Set(catalog.filter((c) => c.group === 'official' && !Object.hasOwn(legacyLabels, c.category)).map((c) => c.category))]
  for (const id of unknownIds) categories.push({ id, label: id, files: catalog.filter((c) => c.group === 'official' && c.category === id) })
  const catalogDoc = {
    formatVersion: 1,
    generatedAt,
    groups: [
      { id: 'official', label: '官方提示词', categories },
      { id: 'third-party', label: '第三方插件', categories: [{ id: 'plugin-info', label: '插件说明', files: catalog.filter((c) => c.group === 'third-party') }] },
    ],
  }
  fs.writeFileSync(path.join(RELEASE, 'catalog.json'), JSON.stringify(catalogDoc, null, 2) + '\n', 'utf8')
  console.log(`alpha.1 release data ok: official=${descriptors.length}, thirdparty=${thirdParty.length}`)
  for (const c of categories) console.log(`  ${c.label}: ${c.files.length}`)
}

main()
