// 校验并重建已冻结的 DSH 0.4.0-rc.1 提示词数据代（data/releases/0.4.0-rc.1）。
// 当前 manifest.json 中的官方条目作为冻结描述清单（官方核心提示词 + 官方选装「子智能体工具与连接器」）；
// 本脚本只核对冻结原件/译文与哈希并重建 manifest.json 与 catalog.json，不联网、不改安装。
// 0.4.0-alpha.1 冻结数据代已移除；旧 rc.1–rc.5 继续使用包根 data/。
// 第三方插件说明不再提供静态精翻或独立开关，统一由运行时“自动检测并翻译”接管。
// 用法：node tools/build-rc1-release.mjs
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { fileURLToPath } from 'node:url'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(HERE, '..')
const DATA = path.join(ROOT, 'data')
const RELEASE = path.join(DATA, 'releases', '0.4.0-rc.1')
const SOURCE = path.join(RELEASE, 'source')
const FILES = path.join(RELEASE, 'files')
const MANIFEST = path.join(RELEASE, 'manifest.json')
const CATALOG = path.join(RELEASE, 'catalog.json')
const RUNTIME = '0.4.0-rc.1'
const sha256 = (buf) => crypto.createHash('sha256').update(buf).digest('hex')
const exists = (p) => fs.existsSync(p)
const readJson = (p) => JSON.parse(fs.readFileSync(p, 'utf8'))
const writeJson = (p, v) => fs.writeFileSync(p, JSON.stringify(v, null, 2) + '\n', 'utf8')
const OPTIONAL_OFFICIAL = [
  'node_modules/@deepseek-ai/dsh-tool-subagent/lib/index.js',
  'node_modules/@deepseek-ai/dsh-linear/lib/index.js',
  'node_modules/@deepseek-ai/dsh-notion/lib/index.js',
  'node_modules/@deepseek-ai/dsh-tencent-docs/lib/index.js',
  'node_modules/@deepseek-ai/dsh-feishu/lib/index.js',
  'node_modules/@deepseek-ai/dsh-feishu/skills/feishu/SKILL.md',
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
  if (!exists(MANIFEST)) throw new Error('缺少 rc.1 冻结描述清单 manifest.json')
  if (!exists(SOURCE) || !exists(FILES)) throw new Error('缺少 rc.1 冻结原件/译文')
  const frozen = readJson(MANIFEST)
  if (!Array.isArray(frozen.files)) throw new Error('rc.1 manifest.json 缺少 files')
  const descriptors = frozen.files
  if (descriptors.some((f) => f.group !== 'official')) throw new Error('rc.1 活动数据代只能包含官方条目；第三方说明由自动翻译运行时接管')
  for (const p of OPTIONAL_OFFICIAL) {
    if (!descriptors.some((f) => f.path === p)) throw new Error('缺少 rc.1 官方选装条目描述: ' + p)
  }
  const oldCatalog = exists(CATALOG) ? readJson(CATALOG) : { groups: [] }
  const officialGroup = oldCatalog.groups.find((g) => g.id === 'official') || { id: 'official', label: '官方提示词', categories: [] }
  if (oldCatalog.groups.some((g) => g.id === 'third-party')) throw new Error('rc.1 catalog.json 不应再包含静态第三方分组')

  const files = []
  const catalog = []
  for (const f of descriptors) {
    if (f.group !== 'official') continue
    const rel = path.join(f.location, ...f.path.split('/'))
    const srcPath = path.join(SOURCE, rel)
    const zhPath = path.join(FILES, rel)
    if (!exists(srcPath) || !exists(zhPath)) throw new Error(`缺少 rc.1 原版或译文: ${f.path}`)
    const sb = fs.readFileSync(srcPath)
    const zb = fs.readFileSync(zhPath)
    if (sha256(sb) === sha256(zb)) throw new Error(`rc.1 条目仍是未翻译的英文原文: ${f.path}`)
    const segments = makeLineSegments(sb.toString('utf8'), zb.toString('utf8')).filter((s) => s.old !== s.new)
    catalog.push({ location: f.location, path: f.path, label: f.label, category: f.category, sourceSize: sb.length, zhSize: zb.length, segments })
    files.push({ location: f.location, path: f.path, group: 'official', category: f.category, label: f.label, sourceSha256: sha256(sb), sha256: sha256(zb) })
  }

  const categories = []
  const known = new Set()
  for (const c of officialGroup.categories || []) {
    known.add(c.id)
    const list = catalog.filter((x) => x.category === c.id)
    if (list.length) {
      categories.push({
        id: c.id, label: c.label,
        ...(c.optional ? { optional: true } : {}),
        ...(c.excludeFromAll ? { excludeFromAll: true } : {}),
        files: list,
      })
    }
  }
  for (const id of [...new Set(catalog.map((x) => x.category))]) {
    if (known.has(id)) continue
    categories.push({ id, label: id, files: catalog.filter((x) => x.category === id) })
  }
  const manifest = {
    formatVersion: 2,
    builtFor: RUNTIME,
    generatedAt: new Date().toISOString(),
    groups: { official: frozen.groups?.official || { label: officialGroup.label || '官方提示词' } },
    files,
  }
  const catalogDoc = {
    formatVersion: 1,
    generatedAt: manifest.generatedAt,
    groups: [{ id: 'official', label: officialGroup.label || '官方提示词', categories }],
  }
  writeJson(MANIFEST, manifest)
  writeJson(CATALOG, catalogDoc)
  console.log(`rc.1 release data ok: official=${files.length}, thirdparty=0, total=${files.length}`)
  for (const c of categories) console.log(`  ${c.label}: ${c.files.length}${c.optional ? ' (optional)' : ''}${c.excludeFromAll ? ' (excludeFromAll)' : ''}`)
}

main()
