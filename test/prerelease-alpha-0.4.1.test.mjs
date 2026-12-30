// 测试版（与 DSH 0.4.1-alpha.1 同步版本号）：数据代、npm 运行时识别、只读状态与写入拒绝、文档与版本元数据。
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import crypto from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import {
  PRERELEASE_RUNTIME, PRERELEASE_RELEASE, RELEASE_DATASETS,
  detectRuntimeLayout, detectRuntimeVersion, findNpmRuntimePackagesRoot,
  resolveDataset, resolveNpmPackagesRoot,
} from '../lib/dataset.mjs'
import { DATA_FORMAT_VERSION, isContentAddressedManifest, readBlob } from '../lib/storage.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const DATA = path.join(ROOT, 'data')
const ALPHA = path.join(DATA, 'releases', '0.4.1-alpha.1')
const sha256 = (buf) => crypto.createHash('sha256').update(buf).digest('hex')
const read = (...parts) => fs.readFileSync(path.join(ROOT, ...parts), 'utf8')
const readJson = (...parts) => JSON.parse(read(...parts))
const manifest = readJson('data', 'releases', '0.4.1-alpha.1', 'manifest.json')
const catalog = readJson('data', 'releases', '0.4.1-alpha.1', 'catalog.json')
const official = manifest.files.filter((f) => f.group === 'official')
const optional = official.filter((f) => f.category === 'subagent-connectors')
const core = official.filter((f) => f.category !== 'subagent-connectors')
const bySuffix = (suffix) => official.find((f) => f.path.endsWith(suffix))
const sourceOf = (suffix) => {
  const f = bySuffix(suffix)
  assert.ok(f, '缺少条目: ' + suffix)
  return readBlob(ALPHA, manifest, f.sourceSha256).toString('utf8')
}
const zhOf = (suffix) => {
  const f = bySuffix(suffix)
  assert.ok(f, '缺少条目: ' + suffix)
  return readBlob(ALPHA, manifest, f.sha256).toString('utf8')
}

function makeSyntheticRuntime() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-cot-prerelease-'))
  const resources = path.join(tmp, 'runtime', 'node_modules')
  const dshDir = path.join(resources, '@deepseek-ai', 'dsh')
  fs.mkdirSync(path.join(dshDir, 'lib'), { recursive: true })
  fs.writeFileSync(path.join(dshDir, 'package.json'), JSON.stringify({ name: '@deepseek-ai/dsh', version: '0.4.1-alpha.1' }))
  fs.writeFileSync(path.join(dshDir, 'lib', 'bin.js'), '// synthetic official cli entry\n')
  return { tmp, resources, bin: path.join(dshDir, 'lib', 'bin.js') }
}

test('测试分支版本号与 DSH 0.4.1-alpha.1 同步，仅声明该宿主且不发布为稳定版', () => {
  const pkg = readJson('package.json')
  assert.equal(pkg.name, 'dsh-cot-cn-constraint')
  assert.equal(pkg.version, '0.4.1-alpha.1')
  assert.equal(pkg.engines.dsh, '0.4.1-alpha.1')
  assert.equal(pkg.engines.node, '^24.22.3 || >=26.13.1')
  assert.equal(pkg.dependencies['@deepseek-ai/dsh-session'], '0.4.1-alpha.1')
  assert.deepEqual(pkg.dsh.compatibility.dshReleases, { '0.4.1-alpha.1': 'compatible' })
  assert.ok(pkg.files.includes('PRERELEASE.md') && pkg.files.includes('CHANGELOG-PRERELEASE.md'))
  assert.equal(pkg.repository.url, 'git+https://github.com/SangonomiyaSomi/dsh-cot-cn-constraint.git')
  assert.equal(readJson('experimental', 'dsh-context', 'package.json').version, '0.101.2')
  assert.equal(PRERELEASE_RUNTIME, '0.4.1-alpha.1')
  assert.equal(PRERELEASE_RELEASE, '0.4.1-alpha.1')
  assert.deepEqual(RELEASE_DATASETS, { '0.4.0-rc.1': '0.4.0-rc.1', '0.4.1-alpha.1': '0.4.1-alpha.1' })
  assert.equal(resolveDataset(DATA, '0.4.1-alpha.1'), ALPHA)
  assert.equal(resolveDataset(DATA, '0.4.0-rc.1'), path.join(DATA, 'releases', '0.4.0-rc.1'))
  assert.equal(resolveDataset(DATA, '0.4.0-alpha.1'), DATA, '旧 0.4.0-alpha.1 仍不受支持')
  assert.equal(resolveDataset(DATA, '0.4.1-alpha.2'), DATA, '未冻结的其它 alpha 版本不套用测试版数据')
  assert.equal(resolveDataset(DATA, '0.4.0-rc.2'), DATA)
  const host = read('lib', 'host.js')
  assert.ok(host.includes("RUNTIME_LAYOUT !== 'asar'") && host.includes("'--resources', RUNTIME_RESOURCES"), 'Host 应只在 asar 布局开放桌面交接并向状态子进程传递运行时资源')
  const apply = read('lib', 'apply.mjs')
  assert.ok(apply.includes('readOnlyOfficial: NPM_RUNTIME') && apply.includes('assertOfficialWriteAllowed'))
  const client = read('lib', 'client.js')
  assert.ok(client.includes('当前以 DSH 0.4.1-alpha.1 的 npm 运行时启动（测试版只读模式）'), '构建产物应包含 npm 运行时只读说明')
  assert.ok(client.includes('官方提示词开关与需要重启的自动翻译暂不可用'))
})

test('测试版提示词管理：四个区块并排在同一行，旧的开关两列容器已移除', () => {
  const source = read('experimental', 'dsh-context', 'src', 'client', 'cotPromptManager.ts')
  assert.ok(source.includes("'.dsfct-topgrid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px;align-items:stretch}'"))
  assert.ok(source.includes("'.dsfct-topgrid > .dsfct-card{min-width:0;box-sizing:border-box}'"))
  assert.ok(source.includes('@media (max-width:1180px){.dsfct-topgrid{grid-template-columns:repeat(2,minmax(0,1fr))}}'))
  assert.ok(source.includes('@media (max-width:720px){.dsfct-topgrid{grid-template-columns:1fr}}'))
  assert.ok(source.includes("className: 'dsfct-topgrid'") && source.includes("'data-dsfct-topgrid': 'true'"))
  assert.ok(source.includes('officialCard, optionalCard, autoCard, infoCard'), '四个区块必须同时作为同一网格的直接子项渲染')
  assert.ok(!source.includes('dsfct-switches'), '不应保留旧的两列开关容器')
  assert.ok(source.includes("'.dsfct-browser{display:grid;grid-template-columns:minmax(240px,300px) minmax(0,1fr);gap:14px;align-items:stretch;flex:1 1 auto;min-height:360px}'"))
  assert.ok(source.includes("'.dsfct-page[data-dsfct-tab=\"prompts\"]{display:flex;flex-direction:column;padding-bottom:18px}'"))
  assert.ok(source.includes("'.dsfct-detail-body{flex:1 1 auto;min-height:0;display:flex;flex-direction:column;gap:12px;overflow:auto}'"))
  assert.ok(source.includes("'.dsfct-fulltext > .dsfct-pre{flex:1 1 auto;min-height:0;max-height:none}'"))
  assert.ok(source.includes("h('div', { className: 'dsfct-detail-body' }, detailBody)"), '原文/译文内容需要独立的弹性容器')
  assert.ok(source.includes("return h('div', { className: 'dsfct-fulltext' },"), '完整原文与完整译文需要填入详情面板剩余高度')
  const client = read('lib', 'client.js')
  assert.ok(client.includes('dsfct-topgrid') && client.includes('data-dsfct-topgrid') && client.includes('repeat(4,minmax(0,1fr))'), '构建产物应包含四栏并排布局')
  assert.ok(client.includes('dsfct-detail-body') && client.includes('dsfct-fulltext'), '构建产物应包含撑满高度的详情与全文容器')
  assert.ok(!client.includes('dsfct-switches'))
  for (const title of ['官方提示词中文化', '子智能体工具与连接器', '自动检测并翻译', '应用并重启']) {
    assert.ok(client.includes(title), '构建产物缺少预期提示词卡片内容: ' + title)
  }
})

test('测试版桌面版应用交接：后台替换引擎沿用 Host 解析的隔离路径，不回落默认安装目录', () => {
  const host = read('lib', 'host.js')
  for (const fragment of [
    'resourcesDir: RUNTIME_RESOURCES',
    'dataDir: DATA',
    'profileDir: PROFILE',
    'stateDir: STATE_DIR',
    "backupRoot: join(STATE_DIR, 'backups')",
  ]) assert.ok(host.includes(fragment), '桌面交接 handoff 应包含解析后的路径: ' + fragment)
  const ps1 = read('lib', 'apply.ps1')
  for (const fragment of [
    'if ($null -ne $handoff.resourcesDir) { $resourcesDir = [string]$handoff.resourcesDir }',
    'if ($null -ne $handoff.dataDir) { $dataDir = [string]$handoff.dataDir }',
    'if ($null -ne $handoff.profileDir) { $profileDir = [string]$handoff.profileDir }',
    'if ($null -ne $handoff.stateDir) { $stateDir = [string]$handoff.stateDir }',
    'if ($null -ne $handoff.backupRoot) { $backupRoot = [string]$handoff.backupRoot }',
    "if ($resourcesDir) { $applyArgs += @('--resources', $resourcesDir) }",
    "if ($dataDir) { $applyArgs += @('--data', $dataDir) }",
    "if ($profileDir) { $applyArgs += @('--profile', $profileDir) }",
    "if ($stateDir) { $applyArgs += @('--state-dir', $stateDir) }",
    "if ($backupRoot) { $applyArgs += @('--backup-root', $backupRoot) }",
  ]) assert.ok(ps1.includes(fragment), 'apply.ps1 应透传隔离路径参数: ' + fragment)
  assert.equal(/[^\x00-\x7F]/.test(ps1), false, 'apply.ps1 必须保持纯 ASCII 以兼容 Windows PowerShell 5.1')
})

test('0.4.1-alpha.1 冻结数据：96 项（90 核心 + 6 官方选装）、npm 布局、Creator 预设退役且不恢复旧 alpha/静态第三方', () => {
  assert.equal(fs.existsSync(path.join(DATA, 'releases', '0.4.0-alpha.1')), false)
  assert.deepEqual(Object.keys(manifest.groups), ['official'])
  assert.equal(manifest.formatVersion, DATA_FORMAT_VERSION)
  assert.equal(manifest.formatVersion, 3)
  assert.ok(isContentAddressedManifest(manifest))
  assert.deepEqual(manifest.storage, { kind: 'content-addressed', algorithm: 'sha256', blobRoot: '../../blobs' })
  assert.equal(manifest.builtFor, '0.4.1-alpha.1')
  assert.equal(manifest.runtimeLayout, 'npm')
  assert.equal(official.length, manifest.files.length)
  assert.equal(core.length, 90)
  assert.equal(optional.length, 6)
  assert.equal(manifest.files.length, 96)
  const counts = {}
  for (const f of core) counts[f.category] = (counts[f.category] || 0) + 1
  assert.deepEqual(counts, { 'initial-system': 15, 'dynamic-context': 27, 'tool-info': 36, 'skill-guide': 12 })
  assert.ok(optional.every((f) => f.category === 'subagent-connectors' && f.location === 'profile'))
  assert.ok(bySuffix('dsh-tool-subagent/lib/index.js'), '官方选装子智能体工具仍在')
  for (const retired of ['dsh-web-app/presets/cordis.patch.yml', 'dsh-sdk-preset/presets/cordis.patch.yml']) {
    assert.equal(manifest.files.some((f) => f.path.endsWith(retired)), false, '官方移除的 Creator 预设不应留在数据代: ' + retired)
  }
  assert.deepEqual(catalog.groups.map((g) => g.id), ['official'])
  const category = Object.fromEntries(catalog.groups[0].categories.map((c) => [c.id, c]))
  assert.equal(category['subagent-connectors']?.optional, true)
  assert.equal(category['subagent-connectors']?.excludeFromAll, true)
  assert.equal(category['subagent-connectors'].files.length, 6)
  assert.equal(manifest.files.some((f) => f.group === 'third-party' || f.category === 'plugin-info'), false)
  assert.equal(readJson('data', 'manifest.json').files.length, 99, '旧 rc 根数据保持 99 项')
  assert.equal(readJson('data', 'releases', '0.4.0-rc.1', 'manifest.json').builtFor, '0.4.0-rc.1')
})

test('0.4.1-alpha.1 条目逐项哈希绑定官方 npm 原件与译文，关键变更文案已中文化且译文保留', () => {
  for (const f of manifest.files) {
    const sb = readBlob(ALPHA, manifest, f.sourceSha256)
    const zb = readBlob(ALPHA, manifest, f.sha256)
    assert.equal(sha256(sb), f.sourceSha256, '原件哈希不一致: ' + f.path)
    assert.equal(sha256(zb), f.sha256, '译文哈希不一致: ' + f.path)
    assert.notEqual(f.sourceSha256, f.sha256, '译文不能与原件同哈希: ' + f.path)
    assert.equal(/^(?:<<<<<<<|=======|>>>>>>>|\|\|\|\|\|\|\|)/mu.test(zb.toString('utf8')), false, '译文含冲突标记: ' + f.path)
  }
  const cuaZh = zhOf('dsh-cua/lib/index.js')
  const cuaSrc = sourceOf('dsh-cua/lib/index.js')
  assert.ok(cuaSrc.includes('const COMPUTER_USE_SKILL_DESCRIPTION = "MUST read and follow this entire skill'))
  assert.ok(cuaZh.includes('const COMPUTER_USE_SKILL_DESCRIPTION = "调用任何 cua 工具之前'))
  assert.ok(cuaZh.includes('const COMPUTER_USE_API_ONLY_DESCRIPTION = "调用任何 cua 工具之前'))
  assert.ok(cuaZh.includes('const COMPUTER_USE_DISCLOSURE_DESCRIPTION = "调用任何 cua 工具之前'))
  assert.ok(cuaZh.includes('# CUA API 参考与平台规则') && cuaZh.includes('本提示词不包含 cua API 参考与平台规则'))
  const subSrc = sourceOf('dsh-tool-subagent/lib/index.js')
  const subZh = zhOf('dsh-tool-subagent/lib/index.js')
  assert.ok(subSrc.includes('inherits this conversation through the last completed step'))
  assert.ok(subZh.includes('将任务委派给一个继承此对话的子智能体：它会看到截至最近一个已完成步骤的上下文'))
  assert.ok(zhOf('dsh-tool-session-query/lib/index.js').includes('对先前会话历史的全文查询'))
  const timeline = zhOf('dsh-timeline/lib/index.js')
  assert.ok(timeline.includes('"taskPrompt": "Use short, outcome-based titles.'), '时间线可自定义提示保留英文默认')
  assert.ok(timeline.includes('## 使用 Timeline 进行任务规划'), '其余时间线提示保留中文')
})

test('npm 运行时识别：从官方包树读取 0.4.1-alpha.1 版本并支持根目录/入口两种起点', () => {
  const { tmp, resources, bin } = makeSyntheticRuntime()
  try {
    assert.equal(resolveNpmPackagesRoot(resources), resources)
    assert.equal(resolveNpmPackagesRoot(path.join(tmp, 'runtime')), resources)
    assert.equal(detectRuntimeLayout(resources), 'npm')
    assert.equal(detectRuntimeVersion(resources), '0.4.1-alpha.1')
    assert.equal(findNpmRuntimePackagesRoot([bin]), resources)
    assert.equal(findNpmRuntimePackagesRoot([path.join(resources, '@deepseek-ai', 'dsh')]), resources)
    assert.equal(findNpmRuntimePackagesRoot([path.join(tmp, 'not-present')]), null)
    const junk = path.join(tmp, 'junk')
    fs.mkdirSync(junk)
    assert.equal(resolveNpmPackagesRoot(junk), null)
    assert.equal(detectRuntimeVersion(junk), null)
    assert.equal(detectRuntimeLayout(junk), null)
  } finally { fs.rmSync(tmp, { recursive: true, force: true }) }
})

test('npm 运行时下状态逐文件只读校验官方包（source → zh → changed → missing），不改写安装文件', () => {
  const { tmp, resources } = makeSyntheticRuntime()
  try {
    const dataDir = path.join(tmp, 'data')
    const itemPath = 'dsh/node_modules/@deepseek-ai/dsh-foo/lib/index.js'
    const source = 'export const message = "hello";\n'
    const zh = 'export const message = "你好";\n'
    for (const [side, body] of [['source', source], ['files', zh]]) {
      const p = path.join(dataDir, side, 'asar', ...itemPath.split('/'))
      fs.mkdirSync(path.dirname(p), { recursive: true })
      fs.writeFileSync(p, body)
    }
    fs.writeFileSync(path.join(dataDir, 'manifest.json'), JSON.stringify({
      formatVersion: 2, builtFor: '0.4.1-alpha.1', runtimeLayout: 'npm',
      groups: { official: { label: '官方提示词' } },
      files: [{ location: 'asar', path: itemPath, group: 'official', category: 'initial-system', label: '合成条目', sourceSha256: sha256(Buffer.from(source)), sha256: sha256(Buffer.from(zh)) }],
    }))
    const installed = path.join(resources, '@deepseek-ai', 'dsh-foo', 'lib', 'index.js')
    fs.mkdirSync(path.dirname(installed), { recursive: true })
    fs.writeFileSync(installed, source)
    const profile = path.join(tmp, 'profile'); const stateDir = path.join(tmp, 'state'); const backupRoot = path.join(stateDir, 'backups')
    const baseArgs = [path.join(ROOT, 'lib', 'apply.mjs'), '--json', '--resources', resources, '--data', dataDir, '--profile', profile, '--state-dir', stateDir, '--backup-root', backupRoot]
    const run = (extra) => spawnSync(process.execPath, [...baseArgs, ...extra], { encoding: 'utf8', cwd: ROOT })
    const status = () => {
      const r = run(['--mode', 'status'])
      assert.equal(r.status, 0, r.stderr)
      return JSON.parse(r.stdout)
    }
    const s1 = status()
    assert.equal(s1.runtimeVersion, '0.4.1-alpha.1')
    assert.equal(s1.runtimeLayout, 'npm')
    assert.equal(s1.readOnlyOfficial, true)
    assert.equal(s1.groups.official.counts.source, 1)
    assert.equal(s1.groups.official.counts.zh, 0)
    // 安装包中替换为译文：识别为已中文化，且状态检查只读。
    fs.writeFileSync(installed, zh)
    const s2 = status()
    assert.equal(s2.groups.official.counts.zh, 1)
    assert.equal(fs.readFileSync(installed, 'utf8'), zh, '状态检查不得改写官方包')
    fs.writeFileSync(installed, 'export const message = "local edit";\n')
    assert.equal(status().groups.official.counts.changed, 1)
    fs.rmSync(installed)
    assert.equal(status().groups.official.counts.missing, 1)
    fs.writeFileSync(installed, source)
    // 写入路径全部拒绝，且不产生备份或临时文件。
    const plan = path.join(tmp, 'plan.json')
    fs.writeFileSync(plan, JSON.stringify({ changes: [{ location: 'asar', path: itemPath, target: 'zh' }] }))
    const batch = run(['--mode', 'batch', '--plan-file', plan])
    assert.notEqual(batch.status, 0)
    assert.match(batch.stderr, /npm 包运行时/)
    const one = run(['--mode', 'set-one', '--location', 'asar', '--path', itemPath, '--target', 'zh'])
    assert.notEqual(one.status, 0)
    assert.match(one.stderr, /npm 包运行时/)
    const restore = run(['--mode', 'restore'])
    assert.notEqual(restore.status, 0)
    assert.match(restore.stderr, /npm 包运行时/)
    assert.equal(fs.readFileSync(installed, 'utf8'), source, '拒绝写入后官方包应保持原版')
    assert.equal(fs.existsSync(backupRoot), false, '拒绝写入不应创建备份目录')
    assert.equal(fs.existsSync(path.join(resources, '@deepseek-ai', 'dsh-foo', 'lib', 'index.js.dsh-cot-cn-constraint.tmp')), false)
  } finally { fs.rmSync(tmp, { recursive: true, force: true }) }
})

test('测试版文档：PRERELEASE.md 与 CHANGELOG-PRERELEASE.md 记录定位、手动安装、版本规则与本次更新', () => {
  const guide = read('PRERELEASE.md')
  for (const phrase of ['版本号与 DSH 同步', '只发布 GitHub Pre-release', '不发布 npm', '不提交插件市场', '仅两条长期分支', 'alpha', '0.4.1-alpha.1', '96 项', '手动安装', '没有桌面安装程序', '只读', 'CHANGELOG-PRERELEASE.md', '未来新测试版']) {
    assert.ok(guide.includes(phrase), 'PRERELEASE.md 应说明：' + phrase)
  }
  const changelog = read('CHANGELOG-PRERELEASE.md')
  assert.match(changelog, /^# 测试版更新记录/)
  assert.match(changelog, /## v0\.4\.1-alpha\.1 — 2026-12-29/)
  for (const phrase of ['DSH 0.4.1-alpha.1', '96 项', '90 项核心官方 + 6 项官方选装', '只读', '正式版 1.4.x', 'GitHub Pre-release']) {
    assert.ok(changelog.includes(phrase), 'CHANGELOG-PRERELEASE.md 应说明：' + phrase)
  }
  const readme = read('README.md')
  assert.ok(readme.includes('v0.4.1-alpha.1') && readme.includes('PRERELEASE.md') && readme.includes('CHANGELOG-PRERELEASE.md'))
  assert.ok(readme.includes('默认全部关闭') && readme.includes('按需开启') && readme.includes('统一接管') && readme.includes('应用并重启') && readme.includes('取消'))
  const stable = read('CHANGELOG.md')
  assert.match(stable, /^# Changelog\s+## 1\.4\.6 — 2026-12-29/, '稳定版 CHANGELOG 不应写入测试版条目')
})

test('测试分支的 Markdown 不包含本机目录、个人账户名或旧测试分支名', () => {
  const docs = { 'README.md': read('README.md'), 'PRERELEASE.md': read('PRERELEASE.md'), 'CHANGELOG-PRERELEASE.md': read('CHANGELOG-PRERELEASE.md'), 'CHANGELOG.md': read('CHANGELOG.md'), 'THIRD-PARTY-NOTICES.md': read('THIRD-PARTY-NOTICES.md') }
  for (const [file, text] of Object.entries(docs)) {
    assert.ok(!/(?<![A-Za-z0-9])[A-Za-z]:[\\/]/.test(text), file + ' 不应包含 Windows 盘符绝对路径')
    for (const forbidden of ['Kokom', 'Github Library', 'prerelease/dsh', 'D:\\DeepSeek Harness', 'D:\\DSH-alpha', 'VENV', '%LOCALAPPDATA%', '%USERPROFILE%', '%APPDATA%', '账户 `sango`', 'dsh-cot-v041']) {
      assert.ok(!text.includes(forbidden), file + ' 不应包含本机目录或旧标识：' + forbidden)
    }
  }
  assert.ok(docs['PRERELEASE.md'].includes('`main` 只承载正式版，`alpha` 只承载测试版'))
})
