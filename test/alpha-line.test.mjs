// v1.4.9 测试预览：纯 SemVer + GitHub Pre-release；独立于正式版，覆盖多版本 DSH 官方数据。
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import crypto from 'node:crypto'
import { fileURLToPath, pathToFileURL } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const read = (...p) => fs.readFileSync(path.join(ROOT, ...p), 'utf8')
const readJson = (...p) => JSON.parse(read(...p))
const exists = (...p) => fs.existsSync(path.join(ROOT, ...p))
const sha256 = (p) => crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex')

test('v1.4.9 元数据与目录：纯 SemVer 测试预览、多宿主声明、不含内嵌 dsh-context 与旧变体', () => {
  const pkg = readJson('package.json')
  assert.equal(pkg.name, 'dsh-cot-cn-constraint')
  assert.equal(pkg.version, '1.4.9')
  assert.equal(/-(alpha|beta|rc)/i.test(pkg.version), false, '测试预览不再使用预发布后缀')
  assert.equal(pkg.engines.dsh, '>=0.3.0-alpha.1 <0.4.0-0 || 0.4.0-alpha.1 || 0.4.0-rc.1 || 0.4.0-rc.2 || 0.4.1-alpha.1')
  assert.equal(pkg.engines.node, '^24.22.3 || >=26.13.1')
  assert.equal(pkg.private, false)
  assert.equal(pkg.dependencies['@deepseek-ai/dsh-session'], undefined)
  assert.equal(pkg.scripts['build:context-experiment'], undefined)
  assert.equal(pkg.scripts['build:client'], 'node tools/build-client.mjs')
  assert.ok(pkg.files.includes('src/client') && pkg.files.includes('src/prompt-injection'))
  assert.ok(pkg.files.every((f) => !f.includes('experimental') && !f.includes('context')))
  assert.ok(pkg.description.includes('移除') && pkg.description.includes('dsh-context') && pkg.description.includes('dsh-zh-yayan@1.2.4') && pkg.description.includes('推荐默认设置') && !pkg.description.includes('默认关闭'))
  assert.ok(pkg.keywords.includes('prerelease') && pkg.keywords.includes('测试版'))
  assert.equal(pkg.dsh.compatibility.dshReleases['0.4.1-alpha.1'], 'compatible')
  assert.deepEqual(Object.keys(pkg.dsh.compatibility.dshReleases), ['0.3.0-alpha.1', '0.3.0-rc.1+', '0.4.0-alpha.1', '0.4.0-rc.1+', '0.4.0-rc.2+', '0.4.1-alpha.1'])
  assert.ok(pkg.files.includes('docs/CHANGELOG.md') && pkg.files.includes('docs/THIRD-PARTY-NOTICES.md'))
  assert.ok(pkg.files.includes('docs/PRERELEASE.md') && pkg.files.includes('docs/CHANGELOG-PRERELEASE.md'))
  for (const gone of ['experimental', 'lib/context', 'tools/build-context-experiment.mjs', 'src/context', 'lib/plugin-injection-old.mjs']) assert.equal(exists(...gone.split('/')), false, '不应再存在: ' + gone)
  for (const present of ['src/client/index.tsx', 'src/client/cotPromptManager.ts', 'src/client/promptInjectionView.tsx', 'src/client/charStatsView.tsx', 'src/prompt-injection/dsh-zh-yayan/index.js', 'src/prompt-injection/dsh-zh-yayan/client.js', 'src/prompt-injection/dsh-zh-yayan/LICENSE', 'tools/build-client.mjs', 'lib/client.js']) assert.equal(exists(...present.split('/')), true, '缺少新源码/产物: ' + present)
  assert.equal(read('index.js').includes('Config'), false, '不再导出 dsh-context 的 Config')
})

test('独立客户端 bundle：只外置 React，含提示词管理/提示词注入/语言统计，完全不含 dsh-context 或旧洞察界面', () => {
  const client = read('lib', 'client.js')
  assert.ok(client.startsWith('/**\n * dsh-cot-cn-constraint v1.4.9\n'), '构建头应为纯 SemVer v1.4.9')
  assert.ok(!client.includes(' test build:'), '构建头不应再标注旧 test build 措辞')
  assert.ok(!client.includes('dsh-context'), '客户端产物不得含 dsh-context 字面或代码')
  assert.ok(!client.includes('上下文洞察') && !client.includes('fleetTab') && !client.includes('makeContextView') && !client.includes('dsfct-worktab-insights'))
  assert.ok(client.includes('window.__ModuleLoader__.load({ id: "dsh-cot-cn-constraint"'), '缺少 DSH 客户端模块加载标记')
  for (const marker of ['cot-lang-stats', 'conversation.view', 'languageStatsOrder', '/placement', '提示词管理', '提示词注入', '语言统计', '注入控制', '三层机制', '默认采用推荐设置。', '恢复默认', '已恢复默认值（推荐设置，尚未保存）', 'dcs-top', 'dcs-bar', 'dcs-legend', 'dsfct-topgrid', 'dsfct-detail-body', 'dsfct-fulltext', 'dsfct-draftbar']) {
    assert.ok(client.includes(marker), '构建产物缺少标记: ' + marker)
  }
  // 提示词注入界面面向用户只说明机制与设置，不直接写明基于第三方引擎；来源仅在 README/第三方声明中说明。
  for (const internal of ['dsh-zh-yayan', 'zh-yayan:strong', 'ArthurZhu1992', '上游默认', '上游估算', '上游 1.2.4']) assert.ok(!client.includes(internal), '提示词注入界面不应显示内部来源标识: ' + internal)
  for (const staleDefault of ['默认全部关闭', '默认全部为关闭', '恢复默认（全部关闭）', '全部关闭，请按需开启', '全部设置（包括总开关）默认均为关闭']) assert.ok(!client.includes(staleDefault), '不应残留旧默认全关文案: ' + staleDefault)
  for (const shared of ['固定强段 · system prompt 尾部', '尾部临时提醒 · 追加到本次请求克隆的 messages 末尾', '按需纠正 · 由每会话语言轨迹决定，不是每次都喊']) assert.ok(client.includes(shared), '三层机制界面缺少: ' + shared)
  // 旧实验版注入文案不得残留。
  for (const stale of ['尾部守卫', '长任务滚动预算', 'dsh-zh-yayan@1.2.0', 'token 守卫', '上下文洞察']) assert.ok(!client.includes(stale), '构建产物残留旧文案: ' + stale)
  // 只允许 DSH 模块表提供的 React 运行时作为运行时 require。
  const reqs = [...client.matchAll(/require\("([^"]+)"\)/g)].map((m) => m[1])
  assert.ok(reqs.length >= 1)
  assert.deepEqual([...new Set(reqs)].sort(), ['react', 'react-dom', 'react/jsx-runtime'])
  const digest = sha256(path.join(ROOT, 'lib', 'client.js'))
  assert.match(digest, /^[0-9a-f]{64}$/)
  // 客户端源码结构与入口顺序逻辑（可读源码而非压缩产物）。
  const entry = read('src', 'client', 'index.tsx')
  assert.ok(entry.includes("ctx.slots.inject('conversation.view'"))
  assert.ok(entry.includes("order") && entry.includes('languageStatsOrder === 11 || data.languageStatsOrder === 19') && entry.includes('register(15)'))
  assert.ok(!entry.includes('ContextInsights') && !entry.includes('makeContextView'))
  const view = read('src', 'client', 'promptInjectionView.tsx')
  const left = view.indexOf('data-testid="injection-control"')
  const mechanism = view.indexOf('<Mechanism />')
  const preview = view.indexOf('<Preview state={draft} />')
  assert.ok(left > 0 && mechanism > left && preview > mechanism, '左列注入控制，右列三层机制/预览')
  const leftColumn = view.slice(view.indexOf('<div className="pi-stack">', left - 500), mechanism)
  assert.equal((leftColumn.match(/<section/g) || []).length, 1, '左列只允许一张「注入控制」卡片')
  assert.ok(!leftColumn.includes('三层机制') && !leftColumn.includes('<Preview'))
  assert.ok(!view.includes('UPSTREAM_VERSION') && !view.includes('基于 dsh-zh-yayan') && !view.includes('<div className="pi-credit">'))
  assert.ok(view.includes('通过三层输入侧提醒帮助模型保持中文推理'))
  // 源码注释/前端实现应显式复用上游 1.2.4 文案。
  for (const upstreamText of ['每轮首步 + 稳定期短锚', '尾部英文会更快发现', '漂移期每步', '锚点 18 / 纠正 44']) assert.ok(view.includes(upstreamText))
})

test('语言统计样式按 dsh-context 仪表板重做：紧凑卡片、构成条、图例、口径卡、范围/视图 chip 与细粒度表格', () => {
  const stats = read('src', 'client', 'charStatsView.tsx')
  for (const marker of ['语言统计', '生成文本字符构成', '统计口径', '本会话所选范围合计', '拉丁字母', '汉字', '其它字符', '不保存任何', 'className="dcs-top"', 'className="dcs-summary"', 'className="dcs-bar"', 'className="dcs-legend"', 'className="dcs-defs"', 'aria-pressed={scope === id}', 'aria-pressed={granularity === \'turns\'}', 'dcs-tablewrap', '按轮次', '按步骤', '每 8 秒自动刷新', 'lang-stats']) assert.ok(stats.includes(marker), '语言统计视图缺少: ' + marker)
  // 新样式的卡片与设计变量：紧凑圆角卡片、分段条、深色层变量。
  for (const css of ['.dcs-card{background:var(--dsw-alias-bg-layer-1)', 'border-radius:10px', '.dcs-bar{display:flex', 'height:7px', '.dcs-chip[aria-pressed="true"]', '.dcs-summary{display:grid;grid-template-columns:repeat(4']) assert.ok(stats.includes(css), '缺少 dsh-context 风格样式: ' + css)
  // 不再保留旧页面的大标题+朴素布局标记。
  assert.ok(!stats.includes('.dcs-title{font-size:20px'))
  // 自适应布局回归：按语言统计页实际容器宽度断点，而不是旧的固定 780px 横向滚动表格或按视口四列挤压。
  for (const responsive of [
    'container-type:inline-size;container-name:dcs', '@container dcs (max-width:1299px)', '@container dcs (max-width:1050px)',
    '@container dcs (max-width:820px)', '@container dcs (min-width:1600px)', '@container dcs (max-width:520px)',
    '.dcs-table{width:100%;table-layout:fixed', '.dcs-table th:nth-child(1),.dcs-table td:nth-child(1){width:260px}',
    '.dcs-table th:nth-child(2),.dcs-table td:nth-child(2){width:92px}', 'width:224px', 'width:84px', 'width:300px', 'width:104px',
    'content:attr(data-label)', '.dcs-table tr{display:grid;grid-template-columns:repeat(2,minmax(0,1fr))',
    '.dcs-table{display:block;width:100%}', '.dcs-tile-top{display:flex;align-items:flex-start', 'white-space:normal;overflow-wrap:anywhere',
  ]) assert.ok(stats.includes(responsive), '缺少语言统计响应式样式: ' + responsive)
  assert.ok(!stats.includes('min-width:780px'), '不应再依赖固定最小宽度 780px 导致窄窗横向溢出')
  assert.ok(!stats.includes('@media (max-width:1160px)') && !stats.includes('@media (max-width:920px)'), '旧的按视口断点应已由容器查询替代')
  for (const label of ['data-label="总字符"', 'data-label="拉丁字母"', 'data-label="汉字"', 'data-label="其它字符"']) assert.ok(stats.includes(label), '窄容器卡片模式缺少列标签: ' + label)
  // 数据接口路径与只读范围未变。
  for (const scope of ['reasoning', 'reply', 'toolArgs', 'all']) assert.ok(stats.includes(`['${scope}'`), '缺少统计范围: ' + scope)
})

test('宿主移除 dsh-context 注入与 Config，仅声明自有服务；placement 检测独立 dsh-context 并返回 19/11 顺序', async () => {
  const host = read('lib', 'host.js')
  assert.equal(host.includes('ContextFeature'), false)
  assert.equal(host.includes("from './context/"), false)
  assert.equal(host.includes('dsh-context: '), false)
  assert.ok(host.includes("export const inject = ['connection', 'systemPrompt', 'llm']"))
  assert.ok(!host.includes("'sessionProjections'"))
  assert.ok(!host.includes('export const Config'))
  assert.ok(host.includes("route('placement', ['GET']"))
  assert.ok(host.includes('languageStatsOrder: dshContextInstalled ? 19 : 11'))
  assert.ok(host.includes("join(profileDir, 'node_modules', 'dsh-context', 'package.json')"))
  const mod = await import(pathToFileURL(path.join(ROOT, 'lib', 'host.js')).href)
  assert.equal(typeof mod.isExternalDshContextInstalled, 'function')
  assert.deepEqual(mod.inject, ['connection', 'systemPrompt', 'llm'])
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cot-v2-placement-'))
  try {
    // 未安装
    assert.equal(mod.isExternalDshContextInstalled(tmp), false)
    // 只有无关包名或没有 dsh 入口的假包不算安装。
    fs.mkdirSync(path.join(tmp, 'node_modules', 'dsh-context'), { recursive: true })
    fs.writeFileSync(path.join(tmp, 'node_modules', 'dsh-context', 'package.json'), JSON.stringify({ name: 'not-dsh-context', dsh: { bundle: {} } }))
    assert.equal(mod.isExternalDshContextInstalled(tmp), false)
    fs.writeFileSync(path.join(tmp, 'node_modules', 'dsh-context', 'package.json'), JSON.stringify({ name: 'dsh-context', version: '0.101.3' }))
    assert.equal(mod.isExternalDshContextInstalled(tmp), false)
    // 真实官方 dsh-context 形态：包名 dsh-context 且带 dsh.bundle / dsh.client。
    fs.writeFileSync(path.join(tmp, 'node_modules', 'dsh-context', 'package.json'), JSON.stringify({ name: 'dsh-context', version: '0.101.3', dsh: { bundle: { patch: './cordis.patch.yml' }, client: { platform: 'web' } } }))
    assert.equal(mod.isExternalDshContextInstalled(tmp), true)
    // 损坏的 package.json 安全回退为未安装。
    fs.writeFileSync(path.join(tmp, 'node_modules', 'dsh-context', 'package.json'), '{broken')
    assert.equal(mod.isExternalDshContextInstalled(tmp), false)
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true })
  }
  // 当前隔离 desktop profile 里没有独立 dsh-context（仅本测试版插件）。
  const realDesktop = process.env.DSH_PROFILE_DIR && fs.existsSync(process.env.DSH_PROFILE_DIR) ? process.env.DSH_PROFILE_DIR : null
  if (realDesktop && fs.existsSync(path.join(realDesktop, 'node_modules', 'dsh-cot-cn-constraint'))) assert.equal(mod.isExternalDshContextInstalled(realDesktop), false)
})

test('测试预览文档与来源声明：纯 SemVer、多版本数据与撤回记录一致，仅 Pre-release 分发且 docs 链接正确不含本机目录', () => {
  const readme = read('README.md')
  const log = read('docs', 'CHANGELOG.md')
  const notices = read('docs', 'THIRD-PARTY-NOTICES.md')
  const pkg = readJson('package.json')
  // 测试线保留正式历史/第三方声明与测试版专属文档；根目录仅 README。
  for (const name of ['CHANGELOG.md', 'CHANGELOG-PRERELEASE.md', 'PRERELEASE.md', 'THIRD-PARTY-NOTICES.md']) assert.equal(exists(name), false, '根目录不应再有 ' + name)
  for (const name of ['CHANGELOG.md', 'THIRD-PARTY-NOTICES.md']) {
    assert.equal(exists('docs', name), true, 'docs/ 缺少 ' + name)
    assert.ok(pkg.files.includes('docs/' + name), 'package.json files 应包含 docs/' + name)
  }
  for (const name of ['PRERELEASE.md', 'CHANGELOG-PRERELEASE.md']) {
    assert.equal(exists('docs', name), true, 'alpha 测试线 docs/ 缺少 ' + name)
    assert.ok(pkg.files.includes('docs/' + name), 'alpha package.json files 应包含 docs/' + name)
  }
  const pre = read('docs', 'PRERELEASE.md')
  const logPre = read('docs', 'CHANGELOG-PRERELEASE.md')
  assert.ok(readme.includes('**v1.4.9 测试预览**') && readme.includes('不再使用 `alpha` 包版本后缀'))
  assert.ok(readme.includes('仅通过 GitHub Pre-release 手动分发，不发布 npm、不进入插件市场'))
  assert.ok(pre.includes('**`v1.4.9`**') && pre.includes('测试版不再使用 `alpha` 后缀') && pre.includes('只发 GitHub Pre-release'))
  assert.ok(pre.includes('误将') && pre.includes('v1.4.8') && pre.includes('撤回') && pre.includes('`main` 已恢复为 `v1.4.7`'))
  assert.ok(pre.includes('0.3.0-alpha.1') && pre.includes('0.4.0-alpha.1') && pre.includes('421 个唯一 blob') && pre.includes('1748 次'))
  assert.ok(logPre.includes('## v1.4.9 — 2027-01-01 纯 SemVer 测试预览'))
  assert.ok(logPre.includes('## v0.4.1-alpha.1 — 2026-12-31 第 2 版测试构建'))
  assert.ok(readme.includes('dsh-zh-yayan@1.2.4') && readme.includes('语言统计'))
  assert.ok(readme.includes('位于 dsh-context「上下文」页（`order = 20`）的左边') && readme.includes('位于系统内置「轨迹」页（`order = 10`）的右边'))
  assert.ok(readme.includes('默认与上游推荐一致') && readme.includes('src/prompt-injection/dsh-zh-yayan'))
  assert.ok(log.includes('正式移除内嵌 dsh-context') && log.includes('dsh-zh-yayan@1.2.4'))
  assert.ok(log.includes('## 1.4.8 — 2027-01-01') && log.includes('## 1.4.7 — 2026-12-30'))
  assert.ok(!log.includes('将在下个正式版发布后正式移除') && !readme.includes('将在下个正式版发布后正式移除'))
  assert.ok(notices.includes('ArthurZhu1992/dsh-zh-yayan 1.2.4') && notices.includes('2d23cc1f60eeab3706b7017731d686fc15dced39') && notices.includes('src/prompt-injection/dsh-zh-yayan/LICENSE'))
  assert.ok(notices.includes('误以 `v1.4.8` 发布的构建') && notices.includes('历史记录：bowenliang123/dsh-context'))
  assert.ok(notices.includes('`alpha` 分支测试预览 `dsh-cot-cn-constraint@1.4.9`'))
  assert.ok(notices.includes('测试预览不包含 dsh-context 的任何代码、构建产物、许可证文件或运行时依赖'))
  assert.ok(notices.includes('计划在下一个正式版发布后完成正式移除'))
  for (const link of ['docs/CHANGELOG.md', 'docs/THIRD-PARTY-NOTICES.md', 'docs/PRERELEASE.md', 'docs/CHANGELOG-PRERELEASE.md']) assert.ok(readme.includes('](' + link + ')'), 'README 缺少 docs 链接: ' + link)
  for (const [textFile, base] of [[notices, 'docs'], [readme, '']]) {
    for (const m of textFile.matchAll(/\]\(([^)]+)\)/g)) {
      const target = m[1]
      if (/^(https?:|#)/.test(target)) continue
      assert.equal(fs.existsSync(path.resolve(ROOT, base, target.split('#')[0])), true, textFile === notices ? '第三方声明' : 'README' + ' 相对链接目标不存在: ' + target)
    }
  }
  // MD 不得写入本机目录/账户名/临时任务目录名。
  const local = /(?<![A-Za-z0-9])[A-Za-z]:[\\/]|Kokom|OneDrive|D:\\Github|D:\\DeepSeek|dsh-cot-v041|dsh-cot-alpha-v2/iu
  for (const f of ['README.md', 'docs/PRERELEASE.md', 'docs/CHANGELOG-PRERELEASE.md', 'docs/THIRD-PARTY-NOTICES.md', 'docs/CHANGELOG.md']) assert.equal(local.test(read(...f.split('/'))), false, `${f} 含本机目录/账户信息`)
  assert.equal(exists('experimental'), false)
  assert.equal(exists('lib', 'context'), false)
})

test('随包保留的上游 yayan client.js 仅为原文对照；本插件客户端已改写为自有面板，第三方文件未误打包成入口', () => {
  const upstreamClient = read('src', 'prompt-injection', 'dsh-zh-yayan', 'client.js')
  assert.ok(upstreamClient.includes("id: 'dsh-zh-yayan'") && upstreamClient.includes('plugins.bundle.config'))
  const pkg = readJson('package.json')
  assert.deepEqual(pkg.exports, {
    '.': './index.js', './client': './lib/client.js', './locale/*.json': './locale/*.json', './package.json': './package.json',
  })
  assert.equal(pkg.dsh.client.platform, 'web')
  assert.ok(pkg.files.includes('src/prompt-injection'))
  assert.ok(pkg.files.includes('src/client'))
  // 自有源码中不出现对 dsh-context 的运行时 import/require。
  for (const rel of ['src/client/index.tsx', 'src/client/cotPromptManager.ts', 'src/client/promptInjectionView.tsx', 'src/client/charStatsView.tsx', 'lib/host.js', 'lib/experimental-settings.mjs', 'lib/prompt-injection.mjs']) {
    const src = read(...rel.split('/'))
    assert.ok(!/from\s+['"][^'"]*dsh-context|require\(\s*['"][^'"]*dsh-context/.test(src), '不应导入 dsh-context 运行时: ' + rel)
  }
})
