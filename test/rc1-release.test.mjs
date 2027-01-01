// 逐版本官方数据路由与 rc.1 清单：原件/译文哈希、分类覆盖、rc.1 变更文案；0.3.0-alpha.1–0.4.0-alpha.1 与后续 rc 均独立路由。
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { DATASET_VERSIONS, RC1_RUNTIME, RC1_RELEASE, PRERELEASE_RUNTIME, PRERELEASE_RELEASE, RELEASE_DATASETS, detectRuntimeVersion, detectRuntimeLayout, findNpmRuntimePackagesRoot, resolveDataset, resolveNpmPackagesRoot, resolveResources } from '../lib/dataset.mjs'
import { DATA_FORMAT_VERSION, isContentAddressedManifest, readBlob } from '../lib/storage.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const DATA = path.join(ROOT, 'data')
const RELEASE = path.join(DATA, 'releases', '0.4.0-rc.1')
const RELEASE_ALPHA = path.join(DATA, 'releases', '0.4.1-alpha.1')
const PREVIOUS = path.join(DATA, 'releases', '0.4.0-alpha.1')
const sha256 = (buf) => crypto.createHash('sha256').update(buf).digest('hex')
const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'))
const manifest = readJson(path.join(RELEASE, 'manifest.json'))
const catalog = readJson(path.join(RELEASE, 'catalog.json'))
const official = manifest.files.filter((f) => f.group === 'official')
const optionalOfficial = official.filter((f) => f.category === 'subagent-connectors')
const coreOfficial = official.filter((f) => f.category !== 'subagent-connectors')
const byPath = (suffix) => official.find((f) => f.path.endsWith(suffix))
const releaseBlob = (digest) => readBlob(RELEASE, manifest, digest)
const zhOf = (suffix) => {
  const f = byPath(suffix)
  assert.ok(f, '缺少官方条目: ' + suffix)
  return releaseBlob(f.sha256).toString('utf8')
}

test('每个受支持官方 DSH 版本路由到自己的完整清单：0.3.0-alpha.1 至 0.4.0-alpha.1、旧 rc 根清单与后续 rc 全部保留', () => {
  assert.equal(RC1_RUNTIME, '0.4.0-rc.1')
  assert.equal(RC1_RELEASE, '0.4.0-rc.1')
  assert.equal(PRERELEASE_RUNTIME, '0.4.1-alpha.1')
  assert.equal(PRERELEASE_RELEASE, '0.4.1-alpha.1')
  assert.deepEqual(RELEASE_DATASETS, {
    '0.3.0-alpha.1': '0.3.0-alpha.1', '0.3.0-rc.1': '0.3.0-rc.1', '0.3.0-rc.2': '0.3.0-rc.2',
    '0.3.0-rc.3': '0.3.0-rc.3', '0.3.0-rc.4': '0.3.0-rc.4', '0.4.0-alpha.1': '0.4.0-alpha.1',
    '0.4.0-rc.1': '0.4.0-rc.1', '0.4.0-rc.2': '0.4.0-rc.1', '0.4.1-alpha.1': '0.4.1-alpha.1',
  })
  assert.deepEqual([...DATASET_VERSIONS], ['0.3.0-alpha.1', '0.3.0-rc.1', '0.3.0-rc.2', '0.3.0-rc.3', '0.3.0-rc.4', '0.3.0-rc.5', '0.4.0-alpha.1', '0.4.0-rc.1', '0.4.0-rc.2', '0.4.1-alpha.1'])
  assert.equal(fs.existsSync(PREVIOUS), true, '0.4.0-alpha.1 的官方逐版本清单应恢复')
  assert.equal(readJson(path.join(PREVIOUS, 'manifest.json')).builtFor, '0.4.0-alpha.1')
  assert.equal(fs.existsSync(RELEASE_ALPHA), true, '测试版 0.4.1-alpha.1 应使用独立冻结目录')
  assert.equal(manifest.formatVersion, DATA_FORMAT_VERSION)
  assert.equal(manifest.formatVersion, 3)
  assert.ok(isContentAddressedManifest(manifest))
  assert.deepEqual(manifest.storage, { kind: 'content-addressed', algorithm: 'sha256', blobRoot: '../../blobs' })
  assert.equal(manifest.builtFor, '0.4.0-rc.1')
  assert.equal(coreOfficial.length, 92, '核心官方提示保持 92 项')
  assert.equal(optionalOfficial.length, 6, '官方选装分类恢复 6 项')
  assert.equal(official.length, 98)
  assert.equal(manifest.files.length, 98, 'rc.1 全量清单 = 92 核心 + 6 官方选装（不再含第三方静态模板）')
  assert.equal(manifest.files.filter((f) => f.group === 'third-party').length, 0)
  assert.deepEqual(Object.keys(manifest.groups), ['official'])
  assert.deepEqual(catalog.groups.map((g) => g.id), ['official'])
  assert.equal(resolveDataset(DATA, '0.4.0-rc.1'), RELEASE)
  assert.equal(resolveDataset(DATA, '0.4.1-alpha.1'), RELEASE_ALPHA)
  for (const v of ['0.3.0-alpha.1', '0.3.0-rc.1', '0.3.0-rc.2', '0.3.0-rc.3', '0.3.0-rc.4', '0.4.0-alpha.1']) {
    assert.equal(resolveDataset(DATA, v), path.join(DATA, 'releases', v), v + ' 应使用自己的完整清单')
    assert.equal(readJson(path.join(DATA, 'releases', v, 'manifest.json')).builtFor, v)
  }
  assert.equal(resolveDataset(DATA, '0.3.0-rc.5'), DATA)
  assert.equal(resolveDataset(DATA, '0.4.0-rc.2'), RELEASE, 'rc.2 官方原件与 rc.1 逐项相同，共用已验证的 rc.1 清单')
  assert.equal(resolveDataset(DATA, '0.4.0'), DATA)
  assert.equal(resolveDataset(DATA, '0.4.0-alpha.2'), DATA, '范围外的 alpha 不路由到已冻结清单')
  assert.equal(resolveDataset(DATA, null), DATA)
  assert.equal(resolveDataset(DATA, '__proto__'), DATA)
  const legacy = readJson(path.join(DATA, 'manifest.json'))
  assert.equal(legacy.builtFor, '0.3.0-rc.5')
  assert.equal(legacy.files.length, 99)
  assert.equal(legacy.files.filter((f) => f.group === 'third-party').length, 0)
  assert.equal(typeof resolveResources, 'function')
  assert.equal(typeof detectRuntimeVersion, 'function')
  assert.equal(typeof detectRuntimeLayout, 'function')
  assert.equal(typeof resolveNpmPackagesRoot, 'function')
  assert.equal(typeof findNpmRuntimePackagesRoot, 'function')
})

test('rc.1 核心官方清单分类稳定，并保留带独立开关标记的官方选装分类', () => {
  const counts = {}
  for (const f of official) counts[f.category] = (counts[f.category] || 0) + 1
  assert.deepEqual(counts, { 'initial-system': 17, 'dynamic-context': 27, 'tool-info': 36, 'skill-guide': 12, 'subagent-connectors': 6 })
  assert.equal(new Set(coreOfficial.map((f) => f.path)).size, 92)
  assert.ok(optionalOfficial.every((f) => f.location === 'profile'), '官方选装分类应全部是 profile 位置')
  assert.deepEqual(optionalOfficial.map((f) => f.label), [
    '子智能体工具（官方 profile）', 'Linear 连接器（官方）', 'Notion 连接器（官方）',
    '腾讯文档连接器（官方）', '飞书连接器（官方）', '飞书连接器技能说明（官方）',
  ])
  const cats = catalog.groups.find((g) => g.id === 'official').categories
  assert.deepEqual(cats.map((c) => [c.id, c.files.length]), [['initial-system', 17], ['dynamic-context', 27], ['tool-info', 36], ['skill-guide', 12], ['subagent-connectors', 6]])
  const optionalCat = cats.find((c) => c.id === 'subagent-connectors')
  assert.equal(optionalCat.label, '子智能体工具与连接器')
  assert.equal(optionalCat.optional, true)
  assert.equal(optionalCat.excludeFromAll, true)
  assert.ok(catalog.groups.every((g) => g.categories.every((c) => c.files.every((f) => Array.isArray(f.segments)))))
  for (const id of ['initial-system', 'dynamic-context', 'tool-info', 'skill-guide', 'subagent-connectors']) {
    const list = catalog.groups.find((g) => g.id === 'official').categories.find((c) => c.id === id).files
    for (const f of list) assert.ok(f.segments.length > 0 && f.segments.some((s) => s.old !== s.new), `catalog 缺少中文分段: ${f.path}`)
  }
})

test('rc.1 每个官方条目绑定冻结原件与译文哈希；第三方插件说明不再作为静态条目存在', () => {
  for (const f of coreOfficial) assert.equal(f.location, 'asar')
  for (const f of manifest.files) {
    assert.ok(f.group === 'official')
    assert.match(f.sourceSha256, /^[0-9a-f]{64}$/)
    assert.match(f.sha256, /^[0-9a-f]{64}$/)
    const source = releaseBlob(f.sourceSha256)
    const zh = releaseBlob(f.sha256)
    assert.equal(sha256(source), f.sourceSha256, 'rc.1 原件哈希: ' + f.path)
    assert.equal(sha256(zh), f.sha256, 'rc.1 译文哈希: ' + f.path)
    assert.notEqual(f.sha256, f.sourceSha256, '译文不得等于英文原版: ' + f.path)
    const text = zh.toString('utf8')
    assert.ok(!/\uFFFD/u.test(text), '译文含损坏字符: ' + f.path)
    assert.ok(!/^(?:<<<<<<<|=======|>>>>>>>|\|\|\|\|\|\|\|)/mu.test(text), '译文残留三方合并标记: ' + f.path)
  }
  assert.equal(manifest.files.filter((x) => x.group === 'third-party').length, 0)
  for (const plugin of ['billion-context', 'dsh-pet', 'dsh-win-pwsh7']) {
    assert.equal(fs.existsSync(path.join(RELEASE, 'files', 'profile', 'node_modules', plugin)), false, '第三方静态译文文件应已移除: ' + plugin)
  }
})

test('rc.1 官方选装分类已恢复：profile 位置、同版本官方包原件、中文译文与独立开关标记', () => {
  const legacyByPath = new Map(readJson(path.join(DATA, 'manifest.json')).files.map((f) => [f.location + '/' + f.path, f]))
  assert.deepEqual(optionalOfficial.map((f) => f.path), [
    'node_modules/@deepseek-ai/dsh-tool-subagent/lib/index.js',
    'node_modules/@deepseek-ai/dsh-linear/lib/index.js',
    'node_modules/@deepseek-ai/dsh-notion/lib/index.js',
    'node_modules/@deepseek-ai/dsh-tencent-docs/lib/index.js',
    'node_modules/@deepseek-ai/dsh-feishu/lib/index.js',
    'node_modules/@deepseek-ai/dsh-feishu/skills/feishu/SKILL.md',
  ])
  for (const f of optionalOfficial) {
    assert.equal(f.location, 'profile')
    assert.equal(f.category, 'subagent-connectors')
    const src = releaseBlob(f.sourceSha256)
    const zh = releaseBlob(f.sha256)
    assert.equal(sha256(src), f.sourceSha256)
    assert.equal(sha256(zh), f.sha256)
    assert.notEqual(f.sha256, f.sourceSha256)
    const text = zh.toString('utf8')
    assert.ok(!/\uFFFD/u.test(text))
    assert.ok(!/^(?:<<<<<<<|=======|>>>>>>>|\|\|\|\|\|\|\|)/mu.test(text))
    const old = legacyByPath.get('profile/' + f.path)
    assert.ok(old, '旧根数据应保留同路径官方选装条目: ' + f.path)
    if (f.path.endsWith('skills/feishu/SKILL.md')) {
      assert.equal(f.sourceSha256, old.sourceSha256, '飞书技能原件未变')
      assert.equal(f.sha256, old.sha256, '飞书技能译文不变')
    } else {
      assert.notEqual(f.sourceSha256, old.sourceSha256, '官方选装原件应使用对应 rc.1 官方包而非旧版: ' + f.path)
    }
  }
  const coreSubagent = coreOfficial.find((f) => f.path.endsWith('/dsh-tool-subagent/lib/index.js'))
  const optionalSubagent = optionalOfficial.find((f) => f.path.endsWith('/dsh-tool-subagent/lib/index.js'))
  assert.ok(coreSubagent && optionalSubagent)
  assert.equal(optionalSubagent.sourceSha256, coreSubagent.sourceSha256, '选装的子智能体工具应与 asar 内置的 rc.1 官方包文件一致')
  assert.equal(optionalSubagent.sha256, coreSubagent.sha256, '同一官方文件复用 rc.1 核心译文')
  const profileZh = (suffix) => {
    const item = optionalOfficial.find((f) => f.path.endsWith(suffix))
    assert.ok(item, '缺少官方选装条目: ' + suffix)
    return releaseBlob(item.sha256).toString('utf8')
  }
  const feishu = profileZh('/dsh-feishu/lib/index.js')
  assert.ok(feishu.includes('内嵌的 lark-cli 指南'))
  assert.ok(feishu.includes('в диалогах'), '飞书连接器译文应基于 rc.1 原件（新版俄语界面文案）')
  assert.ok(!feishu.includes('в беседах'))
  assert.ok(profileZh('/dsh-linear/lib/index.js').includes('名为 `mcp__linear__*` 的工具来自 Linear 插件'))
  assert.ok(profileZh('/dsh-notion/lib/index.js').includes('名为 `mcp__notion__*` 的工具来自 Notion 插件'))
  assert.ok(profileZh('/dsh-tencent-docs/lib/index.js').includes('名为 `mcp__tencent-docs__*` 的工具来自腾讯文档插件'))
  assert.ok(profileZh('/skills/feishu/SKILL.md').includes('飞书'))
  assert.ok(profileZh('/dsh-tool-subagent/lib/index.js').includes('将任务委派给一个继承此对话的子智能体'))
})

test('rc.1 变更的模型可见文案已中文化：会话搜索新字段、子代理继承描述、CUA 渐进披露', () => {
  const search = zhOf('/dsh-tool-session-query/lib/index.js')
  assert.ok(search.includes('要搜索的字段：会话标题、用户提示词、助手回复、助手思考、工具调用或工具结果。'))
  assert.ok(search.includes('对先前会话历史的全文查询。每个词都必须出现在文本中，忽略大小写'))
  assert.ok(search.includes('对目标会话的全文查询。每个词都必须出现在文本中，忽略大小写'))
  assert.ok(search.includes('搜索索引只覆盖已存储历史的一部分'))
  assert.ok(search.includes('会话搜索结果（${collected.items.length}）：'))
  assert.ok(search.includes('在调用者工作区的先前会话中搜索标题、提示词、回复、思考内容和工具活动'))
  assert.ok(search.includes('此部署未索引所请求的任何字段；已索引字段：${indexed.join(", ")}'))
  assert.ok(search.includes('使用 session_search 查找先前会话中的相关工作'))
  assert.ok(!search.includes('Fields to search: session titles'))
  assert.ok(!search.includes('Full-text query over prior session history.'))

  const subagent = zhOf('/dsh-tool-subagent/lib/index.js')
  assert.ok(subagent.includes('将任务委派给一个继承此对话的子智能体：它会看到截至最近一个已完成步骤的上下文，包括本轮中较早的工具结果。'))
  assert.ok(subagent.includes('交给子智能体的任务。请包含它需要的、来自当前步骤的新指令或新上下文。'))
  assert.ok(subagent.includes('子智能体委派工具不再可用，相关指令不再适用。'))
  assert.ok(!subagent.includes('Delegate a task to a subagent that inherits this conversation through the last completed step'))

  const cua = zhOf('/dsh-cua/lib/index.js')
  assert.ok(cua.includes('const COMPUTER_USE_SKILL_DESCRIPTION'))
  assert.ok(cua.includes('const COMPUTER_USE_API_ONLY_DESCRIPTION'))
  assert.ok(cua.includes('本技能提供 CUA API 参考、初始化说明与平台规则。'))
  assert.ok(cua.includes('# CUA API 参考与平台规则'))
  assert.ok(cua.includes('使用 cua 观察并操作原生应用程序。本提示词不包含 cua API 参考与平台规则'))
  assert.ok(cua.includes('使用 cua_run_code（已预装全局 cua）观察并操作原生应用程序。'))
  assert.ok(cua.includes('本技能规定了尽量减少干扰、处理失败、取得用户批准和保护隐私的规则。'))
  assert.ok(!cua.includes('MUST read and follow this entire skill before any cua tool call'))
  assert.ok(!cua.includes('Use cua to observe and operate native applications.'))
})

test('rc.1 变更的配置、技能与代码均以新版原件为骨架，旧译文未把旧代码带回', () => {
  const base = zhOf('/dsh-base/cordis.patch.yml')
  assert.ok(base.includes('session-search-sqlite') && base.includes("'@deepseek-ai/dsh-session-search-sqlite'") && base.includes('warmup: false'))
  assert.ok(base.includes('Shortens oversized tool results during context-overflow recovery'))
  assert.ok(!base.includes('Full-text session search is opt-in.'))
  const web = zhOf('/dsh-web-app/cordis.patch.yml')
  assert.ok(web.includes('session-search-sqlite') && web.includes('warmup: true'))
  assert.ok(web.includes("'@deepseek-ai/dsh-client-input-trigger'") && web.includes("'@deepseek-ai/dsh-client-commands'"))
  assert.ok(web.includes('你是一个由 {{model}} 模型驱动的编程智能体。'))

  const cuaWin = zhOf('/dsh-cua-windows/lib/index.js')
  assert.ok(cuaWin.includes('## 平台规则'))
  assert.ok(cuaWin.includes('Windows：辅助功能树操作仅可在窗口级别使用。'))
  assert.ok(cuaWin.includes('Windows 通过 PostMessage 投递后台键盘和鼠标输入。'))
  assert.ok(cuaWin.includes('const catalog = `${COMMON_GUIDANCE.replace('))
  assert.ok(!cuaWin.includes('const catalog = `${PLATFORM_GUIDANCE}'))

  const computerUse = zhOf('/dsh-cua/assets/computer-use.md')
  assert.ok(computerUse.startsWith('# 在用户的计算机上执行操作'))
  assert.ok(!computerUse.includes('强制前提') && !computerUse.includes('Mandatory prerequisite'))

  const loop = zhOf('/dsh-agent-loop/lib/index.js')
  assert.ok(!loop.includes('async create(id, options = {}, meta = {})'), 'rc.1 已移除 agentLoop.create，译文不应保留旧方法')
  assert.ok(loop.includes('当前运行时上下文：无。较早的运行时上下文快照不再适用。'))

  const schedule = zhOf('/dsh-schedule/lib/index.js')
  assert.ok(schedule.includes('async stopSessionTasks(sessionIds)'))
  assert.ok(schedule.includes('这是用户发来的一条定时消息'))
  assert.ok(!schedule.includes('async stopSessionTasks(sessionId)'))

  const approval = zhOf('/dsh-user-approval/lib/types/index.js')
  assert.ok(approval.includes('本会话已禁用审批提示'))
  const ptcIndex = zhOf('/dsh-tool-registry-ptc/lib/types/index.js')
  assert.ok(ptcIndex.includes("from './ptc.js'"))
  assert.ok(ptcIndex.includes('是唯一可直接调用的工具——直接调用任何其他工具都会失败。'))
})

test('时间线可自定义的「任务编写提示词」与「所有层级报告要求」保留英文默认值，不纳入内置翻译', () => {
  const timeline = zhOf('/dsh-timeline/lib/index.js')
  // 两项默认文案可在时间线设置中自定义，内置译文刻意保留原文。
  assert.ok(timeline.includes('"taskPrompt": "Use short, outcome-based titles. Break deliverables into checkable child actions.'))
  assert.ok(timeline.includes('"summaryPrompt": "Focus on what changed and why it matters to the user\'s goal.'))
  assert.ok(timeline.includes('taskPrompt: Schema.string().max(PROMPT_LIMIT).role("textarea")'))
  assert.ok(timeline.includes('title: "Update Timeline tasks"'))
  // 其余已精翻的时间线系统提示仍保留中文。
  assert.ok(timeline.includes('## 使用 Timeline 进行任务规划'))
  assert.ok(timeline.includes('在进行实质性的多步工作之前，复用目标的任务树，或使用 timeline_tree 启动一个任务树。'))
})

test('v1.4.9 宿主声明覆盖逐版本目标且不再绑定单一 dsh-session；不含内嵌 dsh-context', () => {
  const pkg = readJson(path.join(ROOT, 'package.json'))
  assert.equal(pkg.version, '1.4.9')
  assert.equal(pkg.engines.dsh, '>=0.3.0-alpha.1 <0.4.0-0 || 0.4.0-alpha.1 || 0.4.0-rc.1 || 0.4.0-rc.2 || 0.4.1-alpha.1')
  assert.equal(pkg.engines.node, '^24.22.3 || >=26.13.1')
  assert.equal(pkg.dependencies['@deepseek-ai/dsh-session'], undefined)
  assert.equal(pkg.dsh.compatibility.dshReleases['0.3.0-alpha.1'], 'compatible')
  assert.equal(pkg.dsh.compatibility.dshReleases['0.3.0-rc.1+'], 'compatible')
  assert.equal(pkg.dsh.compatibility.dshReleases['0.4.0-alpha.1'], 'compatible')
  assert.equal(pkg.dsh.compatibility.dshReleases['0.4.0-rc.1+'], 'compatible')
  assert.equal(pkg.dsh.compatibility.dshReleases['0.4.0-rc.2+'], 'compatible')
  assert.equal(pkg.dsh.compatibility.dshReleases['0.4.1-alpha.1'], 'compatible')
  assert.equal(pkg.dsh.compatibility.dshReleases['0.4.0-alpha.1+'], undefined)
  // v1.4.8 已正式移除 dsh-context：不再携带实验源码、编译后的宿主或旧原生环境依赖。
  assert.equal(fs.existsSync(path.join(ROOT, 'experimental')), false)
  assert.equal(fs.existsSync(path.join(ROOT, 'lib', 'context')), false)
  const host = fs.readFileSync(path.join(ROOT, 'lib', 'host.js'), 'utf8')
  assert.equal(host.includes('ContextFeature'), false)
  assert.equal(host.includes("from './context/"), false)
  assert.ok(host.includes("export const inject = ['connection', 'systemPrompt', 'llm']"))
  assert.ok(host.includes("'systemPrompt'") && host.includes('ctx.inject([\'systemPrompt\']'))
  const dataset = fs.readFileSync(path.join(ROOT, 'lib', 'dataset.mjs'), 'utf8')
  assert.ok(dataset.includes("'0.3.0-alpha.1'") && dataset.includes("'0.4.0-alpha.1'"))
  assert.ok(dataset.includes("'0.4.0-rc.1'"))
  assert.ok(dataset.includes("'0.4.0-rc.2': RC1_RELEASE"))
  assert.ok(dataset.includes("'0.4.1-alpha.1'"))
})
