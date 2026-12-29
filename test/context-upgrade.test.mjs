// v1.4.7 起嵌入的 dsh-context 升级至 0.101.3（含 0.101.0 的 DSH 0.4.0-rc.1 基线、0.101.1/0.101.2 修复与 0.101.3 文件活动/界面更新），同时验证本地整合标记保留。
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const EMBEDDED = path.join(ROOT, 'experimental', 'dsh-context')
const read = (...parts) => fs.readFileSync(path.join(...parts), 'utf8')
const embeddedPkg = JSON.parse(read(EMBEDDED, 'package.json'))
const rootPkg = JSON.parse(read(ROOT, 'package.json'))

test('嵌入的 dsh-context 源码、包元数据与构建工具均升级至 0.101.3', () => {
  assert.equal(embeddedPkg.name, 'dsh-cot-cn-constraint')
  assert.equal(embeddedPkg.version, '0.101.3')
  assert.equal(embeddedPkg.author, 'bowenliang123')
  assert.equal(embeddedPkg.license, 'Apache-2.0')
  assert.equal(embeddedPkg.scripts.build, 'bun scripts/build.ts')
  assert.equal(embeddedPkg.dependencies.zod, '^4.6.6')
  assert.ok(embeddedPkg.engines.dsh.includes('>=0.4.0-rc.1'))
  assert.ok(embeddedPkg.peerDependencies['@deepseek-ai/dsh-session'].includes('>=0.4.0-rc.1'))
  assert.ok(!embeddedPkg.engines.dsh.includes('alpha'), '上游 0.101.x 已从引擎声明中移除 alpha 标签')
  assert.ok(embeddedPkg.peerDependencies['@deepseek-ai/cordis'].includes('^4.0.4'))
  for (const versioned of ['@tailwindcss/node', '@tailwindcss/oxide']) assert.equal(embeddedPkg.devDependencies[versioned], '4.3.5')
  assert.ok(fs.existsSync(path.join(EMBEDDED, 'scripts', 'build.ts')))
  assert.ok(fs.existsSync(path.join(EMBEDDED, 'scripts', 'watchLog.mjs')))
  assert.ok(read(EMBEDDED, 'scripts', 'build.ts').includes("from './watchLog.mjs'"))
  assert.ok(!fs.existsSync(path.join(EMBEDDED, 'tsdown.config.ts')), '上游 0.100.0 已用 Bun 构建替换 tsdown')
  assert.equal(rootPkg.version, '1.4.7')
  assert.ok(rootPkg.dependencies['@deepseek-ai/dsh-session'])
})

test('上游 0.100.0 与 0.100.1 的语义改动已纳入源码：技能详情、Fleet 批处理、历史修复与统计防御', () => {
  for (const rel of [
    'src/client/components/browserSkill.tsx',
    'src/client/skillView.ts',
    'src/client/fleetTimelineController.ts',
    'src/host/fleetSeries.ts',
    'src/client/styleSheets.ts',
    'src/client/styles/stats.css',
  ]) assert.ok(fs.existsSync(path.join(EMBEDDED, ...rel.split('/'))), '缺少上游 0.100.0 文件: ' + rel)
  assert.ok(read(EMBEDDED, 'src', 'host', 'fleetSeries.ts').includes('buildBatchValue'))
  assert.ok(read(EMBEDDED, 'src', 'client', 'styleSheets.ts').includes('installFallbackStyles'))
  // 0.100.1 的 alpha.1 历史/远程服务适配与健壮性修复必须来自上游新实现。
  const services = read(EMBEDDED, 'src', 'client', 'services.ts')
  assert.ok(services.includes("export * from './dshFaces'"))
  const facesModule = read(EMBEDDED, 'src', 'client', 'dshFaces.ts')
  assert.ok(facesModule.includes('export function watchRemoteChild'))
  assert.ok(facesModule.includes('internal/service') && facesModule.includes('remote:${child}') && facesModule.includes('remote.${child}'))
  const history = read(EMBEDDED, 'src', 'client', 'historyPage.ts')
  assert.ok(history.includes("watchRemoteChild(ctx, 'session'"))
  assert.ok(history.includes('.events') && history.includes('.page'), '历史读取应兼容 remote.session.events 与旧 page')
  assert.ok(history.includes('pageNodesOf'))
  assert.ok(read(EMBEDDED, 'src', 'client', 'dshFaces.ts').includes('watchRemoteChild'))
  assert.ok(read(EMBEDDED, 'src', 'host', 'fleetSeries.ts').includes('sessionPersistence'), 'Fleet 路由应按读取解析 sessionPersistence')
  assert.ok(read(EMBEDDED, 'src', 'host', 'pricing.ts').includes('typeof'), '计费估算应检查非字符串块字段')
  assert.ok(read(EMBEDDED, 'src', 'client', 'components', 'recomCardView.tsx').includes('export function RecomCardView'))
  // 0.101.0–0.101.3：DSH 0.4.0-rc.1 基线、压缩预留策略、按步骤拆分色块、令牌环颜色修复，以及 0.101.3 的 apply_patch 文件活动与统计联动。
  assert.ok(fs.existsSync(path.join(EMBEDDED, 'src', 'host', 'reservePolicy.ts')), '缺少上游 0.101.0 的压缩预留策略')
  assert.ok(!fs.existsSync(path.join(EMBEDDED, 'src', 'host', 'sweep.ts')), '上游 0.101.0 已移除旧缓存 sweep')
  const reserve = read(EMBEDDED, 'src', 'host', 'reservePolicy.ts')
  assert.ok(reserve.includes('createReserveSource') && reserve.includes('CompactReservePolicy'))
  const types = read(EMBEDDED, 'src', 'shared', 'types.ts')
  assert.ok(types.includes('CompactReservePolicy') && types.includes('PanelBlock'), '上游 0.101.x 新类型应保留')
  const overview = read(EMBEDDED, 'src', 'client', 'components', 'overviewPanel.tsx')
  assert.ok(overview.includes("'var(--color-slate-400)'"), '0.101.2 的令牌环未归属分段颜色修复应保留')
  assert.ok(overview.includes('makeContextSettingsDialog'), '本地设置弹层应叠加在 0.101.3 概览面板上')
  assert.ok(overview.includes('useStatsCardLink') && overview.includes('linkKey={cardLink.tokenLink}') && overview.includes('linkKey={cardLink.timingLink}'), '0.101.3 的 Context Insights 跨卡片统计悬停联动应保留')
  const fileActivity = read(EMBEDDED, 'src', 'client', 'fileActivity.ts')
  assert.ok(fileActivity.includes("call.name === 'apply_patch'") && fileActivity.includes("tool === 'apply_patch'"), '0.101.3 的文件活动应跟踪 apply_patch')
  const fileOps = read(EMBEDDED, 'src', 'shared', 'fileOps.ts')
  assert.ok(fileOps.includes("apply_patch: 'write'") && fileOps.includes("if (input.tool === 'apply_patch')"), '0.101.3 应将 apply_patch 解析为写入文件操作')
  assert.ok(read(EMBEDDED, 'src', 'host', 'fold.ts').includes("toolName === 'apply_patch'"), '0.101.3 宿主折叠应传递 apply_patch 结果文本')
  const zh = JSON.parse(read(EMBEDDED, 'src', 'client', 'i18n', 'zh.json'))
  assert.equal(zh['timing.blockTimes'], '{n}块', '0.101.3 的中文块数措辞更新应保留')
  assert.equal(zh['tab.dashboard'], '仪表板', '本地新增的仪表板标签译文应保留')
  assert.equal(zh['settings.languageStatsTab'], '语言统计标签页', '本地新增的语言统计标签译文应保留')
})

test('本地整合定制在 0.101.3 合并后保留：三主标签、语言统计、设置弹层与提示词注入', () => {
  for (const rel of [
    'src/client/cotPromptManager.ts',
    'src/client/components/charStatsView.tsx',
    'src/client/components/pluginSettingsDialog.tsx',
    'src/client/components/promptInjectionView.tsx',
  ]) assert.ok(fs.existsSync(path.join(EMBEDDED, ...rel.split('/'))), '缺少本地定制文件: ' + rel)
  const index = read(EMBEDDED, 'src', 'client', 'index.ts')
  assert.ok(index.includes('BUNDLE_NS = \'dsh-cot-cn-constraint\''))
  assert.ok(index.includes('watchContextTab') && index.includes('watchLanguageStatsTab'))
  assert.ok(index.includes('installFallbackStyles(ctx)'), '应保留上游的样式回退注册')
  assert.ok(!index.includes('watchSidebarContextTab'), '本地定制不注册上游原生侧栏入口')
  // 上游 0.100.1 的 dot-free 注入同时兼容新旧关联键，取代了此前手写的冒号键注入。
  const faces = read(EMBEDDED, 'src', 'client', 'dshFaces.ts')
  assert.ok(faces.includes("watchRemoteChild(ctx, 'desktopFiles'"))
  assert.ok(!faces.includes("ctx.inject(['remote', 'remote:desktopFiles']"))
  const history = read(EMBEDDED, 'src', 'client', 'historyPage.ts')
  assert.ok(history.includes("watchRemoteChild(ctx, 'session'"))
  assert.ok(!history.includes("ctx.inject(['remote', 'remote:session']"))
  const contextView = read(EMBEDDED, 'src', 'client', 'components', 'contextView.tsx')
  assert.ok(contextView.includes("const hasFamilyView = settings.fleetTab() === 'show'"), '保留本地编队标签独立显示逻辑')
})

test('同步到发布物的客户端与上下文宿主来自 0.101.3 构建并保留本地标记', () => {
  const client = read(ROOT, 'lib', 'client.js')
  const host = read(ROOT, 'lib', 'context', 'index.js')
  assert.match(client, /dsh-cot-cn-constraint v0\.101\.3/)
  assert.match(host, /dsh-cot-cn-constraint v0\.101\.3/)
  for (const marker of ['生成文本语言统计', '提示词注入', '统一管理提示词中文化', '上下文洞察']) assert.ok(client.includes(marker), '客户端缺少本地定制标记: ' + marker)
  assert.ok(client.includes('internal/service'))
  assert.ok(client.includes('remote:${') && client.includes('remote.${'))
  assert.ok(client.includes('fleet-series'), '客户端应包含上游 Fleet 批处理能力')
  assert.ok(host.includes('fleet-series'), '宿主应包含上游 Fleet 批处理路由')
  assert.ok(!client.includes('<<<<<<<') && !host.includes('<<<<<<<'), '构建产物不得包含冲突标记')
  assert.ok(!fs.existsSync(path.join(ROOT, 'lib', 'context', 'index.d.ts')), '0.10x 上游不再发布旧版 index.d.ts')
})

test('嵌入源码和构建脚本中没有残留的三方合并标记', () => {
  const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)])
  for (const file of [...walk(path.join(EMBEDDED, 'src')), ...walk(path.join(EMBEDDED, 'scripts'))]) {
    const text = fs.readFileSync(file, 'utf8')
    assert.ok(!/^(?:<<<<<<<|>>>>>>>|\|\|\|\|\|\|\|)/mu.test(text), '残留冲突标记: ' + path.relative(EMBEDDED, file))
  }
})
