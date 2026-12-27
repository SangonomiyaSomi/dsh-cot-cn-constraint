// 生成已冻结的 DSH 0.4.0-rc.1 提示词数据代（data/releases/0.4.0-rc.1）。
// 旧 rc.1–rc.5 的包根 data/ 与 0.4.0-alpha.1 数据代保持不变。
// 核心官方提示词原件取自官方 0.4.0-rc.1 安装程序的 app.asar，译文由 alpha.1 译文三方合并并补译变更文案得到；
// 官方选装「子智能体工具与连接器」为 profile 中的官方插件，原件取自 npm 上同版本的 @deepseek-ai/*@0.4.0-rc.1 官方包，
// 译文由旧 rc 译文与 rc.1 原件三方合并得到（飞书技能说明原件未变，直接复用译文；子智能体工具复用 rc.1 核心译文）。
// 此脚本只校验原件/译文并生成 manifest.json 与 catalog.json，不联网、不改安装。
// 用法：node tools/build-rc1-release.mjs
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { fileURLToPath } from 'node:url'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(HERE, '..')
const DATA = path.join(ROOT, 'data')
const RELEASES = path.join(DATA, 'releases')
const PREVIOUS = path.join(RELEASES, '0.4.0-alpha.1')
const RELEASE = path.join(RELEASES, '0.4.0-rc.1')
const SOURCE = path.join(RELEASE, 'source')
const FILES = path.join(RELEASE, 'files')
const RUNTIME = '0.4.0-rc.1'
const sha256 = (buf) => crypto.createHash('sha256').update(buf).digest('hex')
const exists = (p) => fs.existsSync(p)
// 官方选装分类沿用旧根数据已有的 6 个条目与顺序。rc.1 中 dsh-tool-subagent 已内置为核心，但官方仍发布同版本包，
// 保留该选装条目与旧行为一致（仅当 profile 实际安装了对应官方包时才会生效）。
const OPTIONAL_OFFICIAL = [
  { path: 'node_modules/@deepseek-ai/dsh-tool-subagent/lib/index.js', label: '子智能体工具（官方 profile）' },
  { path: 'node_modules/@deepseek-ai/dsh-linear/lib/index.js', label: 'Linear 连接器（官方）' },
  { path: 'node_modules/@deepseek-ai/dsh-notion/lib/index.js', label: 'Notion 连接器（官方）' },
  { path: 'node_modules/@deepseek-ai/dsh-tencent-docs/lib/index.js', label: '腾讯文档连接器（官方）' },
  { path: 'node_modules/@deepseek-ai/dsh-feishu/lib/index.js', label: '飞书连接器（官方）' },
  { path: 'node_modules/@deepseek-ai/dsh-feishu/skills/feishu/SKILL.md', label: '飞书连接器技能说明（官方）' },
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
  if (!exists(path.join(PREVIOUS, 'manifest.json'))) throw new Error('缺少 0.4.0-alpha.1 冻结清单')
  if (!exists(SOURCE) || !exists(FILES)) throw new Error('缺少 rc.1 冻结原件/译文')
  const previous = JSON.parse(fs.readFileSync(path.join(PREVIOUS, 'manifest.json'), 'utf8'))
  const previousCatalog = JSON.parse(fs.readFileSync(path.join(PREVIOUS, 'catalog.json'), 'utf8'))
  const previousOfficialGroup = previousCatalog.groups.find((g) => g.id === 'official')
  const previousThirdPartyGroup = previousCatalog.groups.find((g) => g.id === 'third-party')
  if (!previousOfficialGroup || !previousThirdPartyGroup) throw new Error('alpha.1 分类目录结构不符')
  // 选装分类模板（label、optional、excludeFromAll 等）沿用仍保留它的旧根数据目录；alpha.1 数据代本身不动。
  const legacyOfficialGroup = JSON.parse(fs.readFileSync(path.join(DATA, 'catalog.json'), 'utf8')).groups.find((g) => g.id === 'official')
  const legacyOptional = legacyOfficialGroup && legacyOfficialGroup.categories.find((c) => c.id === 'subagent-connectors')
  if (!legacyOptional) throw new Error('旧根 catalog 缺少官方选装分类模板: subagent-connectors')

  const files = []
  const catalog = []
  const counts = {}
  for (const f of previous.files) {
    if (f.group === 'official') {
      const rel = path.join(f.location, ...f.path.split('/'))
      const srcPath = path.join(SOURCE, rel)
      const zhPath = path.join(FILES, rel)
      if (!exists(srcPath) || !exists(zhPath)) throw new Error(`缺少 rc.1 原版或译文: ${f.path}`)
      const sb = fs.readFileSync(srcPath)
      const zb = fs.readFileSync(zhPath)
      if (sha256(sb) === sha256(zb)) throw new Error(`rc.1 条目仍是未翻译的英文原文: ${f.path}`)
      const segments = makeLineSegments(sb.toString('utf8'), zb.toString('utf8')).filter((s) => s.old !== s.new)
      catalog.push({ ...f, sourceSize: sb.length, zhSize: zb.length, segments })
      files.push({ ...f, sourceSha256: sha256(sb), sha256: sha256(zb) })
      counts[f.category] = (counts[f.category] || 0) + 1
    } else {
      // 第三方静态条目沿用已冻结的旧数据，原样复制到新数据代。
      files.push(f)
      const old = previousThirdPartyGroup.categories.flatMap((x) => x.files).find((x) => x.location === f.location && x.path === f.path)
      if (!old) throw new Error('alpha.1 目录缺少第三方条目: ' + f.path)
      catalog.push(JSON.parse(JSON.stringify(old)))
    }
  }
  // rc.1 恢复官方选装分类：profile 位置的官方插件原件与译文在 data/releases/0.4.0-rc.1/{source,files}/profile 下。
  for (const o of OPTIONAL_OFFICIAL) {
    const f = { location: 'profile', path: o.path, group: 'official', category: legacyOptional.id, label: o.label }
    const rel = path.join('profile', ...o.path.split('/'))
    const srcPath = path.join(SOURCE, rel)
    const zhPath = path.join(FILES, rel)
    if (!exists(srcPath) || !exists(zhPath)) throw new Error(`缺少 rc.1 官方选装原版或译文: ${o.path}`)
    const sb = fs.readFileSync(srcPath)
    const zb = fs.readFileSync(zhPath)
    if (sha256(sb) === sha256(zb)) throw new Error(`rc.1 官方选装条目仍是未翻译的原文: ${o.path}`)
    const segments = makeLineSegments(sb.toString('utf8'), zb.toString('utf8')).filter((s) => s.old !== s.new)
    if (segments.length === 0) throw new Error(`rc.1 官方选装条目缺少中文分段: ${o.path}`)
    catalog.push({ ...f, sourceSize: sb.length, zhSize: zb.length, segments })
    files.push({ ...f, sourceSha256: sha256(sb), sha256: sha256(zb) })
    counts[f.category] = (counts[f.category] || 0) + 1
  }
  const generatedAt = new Date().toISOString()
  const manifest = {
    formatVersion: 2,
    builtFor: RUNTIME,
    generatedAt,
    groups: previous.groups,
    files,
  }
  fs.writeFileSync(path.join(RELEASE, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n', 'utf8')
  const categories = []
  for (const c of previousOfficialGroup.categories) {
    const list = catalog.filter((x) => x.group === 'official' && x.category === c.id)
    if (list.length) categories.push({ id: c.id, label: c.label, files: list })
  }
  const optionalFiles = catalog.filter((x) => x.group === 'official' && x.category === legacyOptional.id)
  if (optionalFiles.length && !categories.some((c) => c.id === legacyOptional.id)) {
    categories.push({ ...legacyOptional, files: optionalFiles })
  }
  const catalogDoc = {
    formatVersion: 1,
    generatedAt,
    groups: [
      { id: 'official', label: previousOfficialGroup.label, categories },
      { id: 'third-party', label: previousThirdPartyGroup.label, categories: previousThirdPartyGroup.categories },
    ],
  }
  fs.writeFileSync(path.join(RELEASE, 'catalog.json'), JSON.stringify(catalogDoc, null, 2) + '\n', 'utf8')
  const official = files.filter((f) => f.group === 'official').length
  const thirdParty = files.filter((f) => f.group === 'third-party').length
  console.log(`rc.1 release data ok: official=${official}, thirdparty=${thirdParty}, total=${files.length}`)
  for (const c of categories) console.log(`  ${c.label}: ${c.files.length}`)
}

main()
