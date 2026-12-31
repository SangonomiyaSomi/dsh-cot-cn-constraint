// v1.4.7：嵌入 dsh-context 升级至 0.101.3；稳定线新增 DSH 0.4.0-rc.2 宿主声明并复用 rc.1 冻结数据代。
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { RC1_RUNTIME, RC2_RUNTIME, RC1_RELEASE, RELEASE_DATASETS, resolveDataset } from '../lib/dataset.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const EMBEDDED = path.join(ROOT, 'experimental', 'dsh-context')
const DATA = path.join(ROOT, 'data')
const RELEASE = path.join(DATA, 'releases', '0.4.0-rc.1')
const read = (...parts) => fs.readFileSync(path.join(...parts), 'utf8')
const readJson = (...parts) => JSON.parse(read(...parts))
const sha256 = (buf) => crypto.createHash('sha256').update(buf).digest('hex')

test('v1.4.7 宿主声明包含 DSH 0.4.0-rc.2，rc.2 复用 rc.1 冻结数据代，旧 rc 与 alpha 排除保持', () => {
  const pkg = readJson(ROOT, 'package.json')
  assert.equal(pkg.version, '1.4.7')
  assert.equal(pkg.engines.dsh, '>=0.3.0-rc.1 <0.4.0-0 || 0.4.0-rc.1 || 0.4.0-rc.2')
  assert.equal(pkg.engines.node, '>=22')
  assert.equal(pkg.dependencies['@deepseek-ai/dsh-session'], '0.4.0-rc.2')
  assert.equal(pkg.dsh.compatibility.dshReleases['0.4.0-rc.1+'], 'compatible')
  assert.equal(pkg.dsh.compatibility.dshReleases['0.4.0-rc.2+'], 'compatible')
  assert.equal(Object.keys(pkg.dsh.compatibility.dshReleases).some((k) => k.includes('alpha')), false)
  assert.equal(RC1_RUNTIME, '0.4.0-rc.1')
  assert.equal(RC2_RUNTIME, '0.4.0-rc.2')
  assert.equal(RC1_RELEASE, '0.4.0-rc.1')
  assert.deepEqual(RELEASE_DATASETS, { '0.4.0-rc.1': '0.4.0-rc.1', '0.4.0-rc.2': '0.4.0-rc.1' })
  assert.equal(resolveDataset(DATA, '0.4.0-rc.1'), RELEASE)
  assert.equal(resolveDataset(DATA, '0.4.0-rc.2'), RELEASE, 'rc.2 复用 rc.1 冻结数据代')
  assert.equal(resolveDataset(DATA, '0.4.0-rc.3'), DATA, '未冻结的后续 rc 不得套用冻结数据')
  assert.equal(resolveDataset(DATA, '0.4.0'), DATA)
  assert.equal(resolveDataset(DATA, '0.4.0-alpha.1'), DATA)
  assert.equal(resolveDataset(DATA, '0.4.1-alpha.1'), DATA)
  assert.deepEqual(fs.readdirSync(path.join(DATA, 'releases')), ['0.4.0-rc.1'], '只保留一个可复用的 rc 正式版冻结目录')
  const manifest = readJson(path.join(RELEASE, 'manifest.json'))
  assert.equal(manifest.builtFor, '0.4.0-rc.1')
  assert.equal(manifest.files.length, 98, 'rc.1/rc.2 共用清单：92 核心 + 6 官方选装')
  assert.equal(manifest.files.filter((f) => f.category === 'subagent-connectors').length, 6)
})

test('v1.4.7 嵌入 dsh-context 0.101.3：新上游行为与本地定制同时保留在源码与构建产物', () => {
  const embedded = readJson(EMBEDDED, 'package.json')
  assert.equal(embedded.name, 'dsh-cot-cn-constraint')
  assert.equal(embedded.version, '0.101.3')
  assert.ok(embedded.engines.dsh.includes('>=0.4.0-rc.1'))
  assert.ok(!embedded.engines.dsh.includes('alpha'))
  for (const file of ['cotPromptManager.ts', 'components/charStatsView.tsx', 'components/pluginSettingsDialog.tsx', 'components/promptInjectionView.tsx']) {
    assert.ok(fs.existsSync(path.join(EMBEDDED, 'src', 'client', ...file.split('/'))), '缺少本地定制文件: ' + file)
    assert.ok(!read(EMBEDDED, 'src', 'client', ...file.split('/')).match(/^(?:<<<<<<<|>>>>>>>|\|\|\|\|\|\|\|)/mu))
  }
  // 0.101.3 上游：apply_patch 纳入文件活动，并传递嵌套 PTC 文件操作结果 meta。
  const fileActivity = read(EMBEDDED, 'src', 'client', 'fileActivity.ts')
  assert.ok(fileActivity.includes("call.name === 'apply_patch'") && fileActivity.includes("tool === 'apply_patch'"))
  const fileOps = read(EMBEDDED, 'src', 'shared', 'fileOps.ts')
  assert.ok(fileOps.includes("apply_patch: 'write'") && fileOps.includes("if (input.tool === 'apply_patch')"))
  const fold = read(EMBEDDED, 'src', 'host', 'fold.ts')
  assert.ok(fold.includes("toolName === 'apply_patch'") && fold.includes('meta: data?.meta'))
  const host = read(ROOT, 'lib', 'context', 'index.js')
  assert.ok(host.startsWith('/**'))
  assert.ok(host.includes('dsh-cot-cn-constraint v0.101.3'))
  // 双方均改动的界面文件：上游跨卡片统计悬停联动 + 本地设置弹层。
  const overview = read(EMBEDDED, 'src', 'client', 'components', 'overviewPanel.tsx')
  assert.ok(overview.includes("import {useStatsCardLink} from './statsLink'"))
  assert.ok(overview.includes('linkKey={cardLink.tokenLink} onLink={cardLink.onTokenHover}'))
  assert.ok(overview.includes('linkKey={cardLink.timingLink} onLink={cardLink.onTimingHover}'))
  assert.ok(overview.includes('makeContextSettingsDialog') && overview.includes('setSettingsOpen(true)'))
  assert.ok(!overview.includes('openPluginSettings(ctx)'))
  assert.ok(overview.includes("'var(--color-slate-400)'"))
  const contextView = read(EMBEDDED, 'src', 'client', 'components', 'contextView.tsx')
  assert.ok(contextView.includes("setKindFilter(cur => (cur === k ? 'all' : k))"), '应保留 0.101.3 事件类型筛选重复点击清除')
  assert.ok(contextView.includes("const hasFamilyView = settings.fleetTab() === 'show'"), '应保留本地编队标签独立显示定制')
  // 8 个语言包可解析；各语言保留本地新增的仪表板键，en/zh 另含两项标签页设置键；zh 保留上游块数措辞更新。
  const locales = ['de', 'en', 'es', 'fr', 'ja', 'pt', 'ru', 'zh']
  for (const locale of locales) {
    const json = readJson(EMBEDDED, 'src', 'client', 'i18n', locale + '.json')
    assert.equal(typeof json['tab.dashboard'], 'string', `${locale} 缺少本地键 tab.dashboard`)
    if (locale === 'en' || locale === 'zh') {
      for (const key of ['settings.contextTab', 'settings.languageStatsTab']) assert.equal(typeof json[key], 'string', `${locale} 缺少本地键 ${key}`)
    }
  }
  const zh = readJson(EMBEDDED, 'src', 'client', 'i18n', 'zh.json')
  assert.equal(zh['timing.blockTimes'], '{n}块')
  assert.equal(zh['tab.dashboard'], '仪表板')
  assert.equal(zh['settings.contextTab'], '上下文标签页')
  assert.equal(zh['settings.languageStatsTab'], '语言统计标签页')
  assert.equal(readJson(EMBEDDED, 'src', 'client', 'i18n', 'en.json')['settings.contextTab'], 'Context tab')
  // 发布产物来自 0.101.3 重建并保留本地功能标记。
  const client = read(ROOT, 'lib', 'client.js')
  assert.ok(client.startsWith('/**'))
  assert.ok(client.includes('dsh-cot-cn-constraint v0.101.3'))
  for (const marker of ['生成文本语言统计', '提示词注入', '统一管理提示词中文化', 'dsfct-draftbar', '自动管理', '上下文洞察', 'lc-stat-pop']) assert.ok(client.includes(marker), '客户端缺少标记: ' + marker)
  for (const bundle of [client, host]) assert.ok(!/^(?:<<<<<<<|>>>>>>>|\|\|\|\|\|\|\|)/mu.test(bundle), '构建产物不得含冲突标记')
  // 构建产物尺寸与 SHA-256 作为本次提交的冻结指纹（与 CHANGELOG 记录一致）。
  assert.equal(sha256(fs.readFileSync(path.join(ROOT, 'lib', 'client.js'))), '011b91c281766fcc536ab9f4d8592e7929b334714813edb4ce8a8209f839a6e9')
  assert.equal(sha256(fs.readFileSync(path.join(ROOT, 'lib', 'context', 'index.js'))), '4f7a92a31d2c0e4c5079f410e6586622a64875a6cd909a6331eee05d4b760dc6')
})

test('v1.4.7 文档记录 0.101.3 上游更新、rc.2 宿主范围与数据代复用', () => {
  const pkg = readJson(ROOT, 'package.json')
  const desc = pkg.description
  assert.ok(desc.includes('dsh-context@0.101.3') && desc.includes('dsh-context 0.101.3'))
  const changelog = read(ROOT, 'docs', 'CHANGELOG.md')
  assert.match(changelog, /^# Changelog\s+> \*\*dsh-context 移除计划\*\*[^\n]*\n\n## 1\.4\.7 — 2026-12-30/)
  const head = changelog.slice(changelog.indexOf('## 1.4.7'), changelog.indexOf('## 1.4.6'))
  for (const phrase of ['0.101.3', 'apply_patch', '跨卡片', '0.4.0-rc.2', '0.4.0-rc.1', 'dsh-session', 'data/releases/0.4.0-rc.1', 'alpha']) {
    assert.ok(head.includes(phrase), 'CHANGELOG 1.4.7 应说明：' + phrase)
  }
  const readme = read(ROOT, 'README.md')
  assert.ok(/当前版本[：:]\s*\*\*`?1\.4\.7`?\*\*/.test(readme), 'README 应标注当前版本 1.4.7')
  assert.ok(readme.includes('dsh-context@0.101.3') && readme.includes('0.4.0-rc.2'))
  assert.ok(readme.includes('>=0.3.0-rc.1 <0.4.0-0 || 0.4.0-rc.1 || 0.4.0-rc.2'))
  assert.ok(readme.includes('复用同一冻结数据代'))
  assert.ok(!readme.includes('dsh-cot-cn-constraint@1.4.6'), 'README 安装版本不应仍写旧版')
  const notices = read(ROOT, 'docs', 'THIRD-PARTY-NOTICES.md')
  assert.ok(notices.includes('bowenliang123/dsh-context 0.101.3'))
  assert.ok(notices.includes('e2bcb390af34a375c0e459e5aa499907748b6977'))
  assert.ok(notices.includes('3bcd8d22ed7d44ad414a4b57d9df924fb3037873') || notices.includes('0.101.3'))
  for (const [file, text] of Object.entries({ 'README.md': readme, 'docs/CHANGELOG.md': changelog, 'docs/THIRD-PARTY-NOTICES.md': notices })) {
    assert.ok(!/(?<![A-Za-z0-9])[A-Za-z]:[\\/]/.test(text), file + ' 不应包含 Windows 盘符绝对路径')
    for (const forbidden of ['Kokom', 'Github Library', 'prerelease/dsh', 'D:\\DeepSeek Harness', 'D:\\DSH-alpha', 'VENV', '%LOCALAPPDATA%', '%APPDATA%', '%USERPROFILE%', '账户 `sango`']) {
      assert.ok(!text.includes(forbidden), file + ' 不应包含本机目录、个人账户名或测试分支标识：' + forbidden)
    }
  }
  // 维护文档统一迁入 docs/，README 保留在根目录并说明 dsh-context 正式移除计划。
  const pkgFull = readJson(ROOT, 'package.json')
  for (const name of ['CHANGELOG.md', 'THIRD-PARTY-NOTICES.md']) {
    assert.equal(fs.existsSync(path.join(ROOT, name)), false, '根目录不应再有 ' + name)
    assert.equal(fs.existsSync(path.join(ROOT, 'docs', name)), true, 'docs/ 缺少 ' + name)
    assert.ok(pkgFull.files.includes('docs/' + name), 'package.json files 应包含 docs/' + name)
  }
  assert.ok(readme.includes('正式版中的 dsh-context 将在下个正式版发布后正式移除'))
  assert.ok(changelog.includes('正式版中的 dsh-context 将在下个正式版发布后正式移除'))
  assert.ok(notices.includes('正式版中的 dsh-context 将在下个正式版发布后正式移除'))
  for (const link of ['docs/CHANGELOG.md', 'docs/THIRD-PARTY-NOTICES.md']) assert.ok(readme.includes('](' + link + ')'), 'README 缺少文档链接: ' + link)
  for (const m of notices.matchAll(/\]\(([^)]+)\)/g)) {
    const target = m[1]
    if (/^(https?:|#)/.test(target)) continue
    const file = target.split('#')[0]
    assert.equal(fs.existsSync(path.resolve(ROOT, 'docs', file)), true, '第三方声明相对链接目标不存在: ' + target)
  }
})
