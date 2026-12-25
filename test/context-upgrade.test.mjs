// v1.4.2：嵌入的 dsh-context 升级到 0.100.0，同时验证本地整合标记没有在重建中丢失。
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

test('嵌入的 dsh-context 源码、包元数据与构建工具均升级至 0.100.0', () => {
  assert.equal(embeddedPkg.name, 'dsh-cot-cn-constraint')
  assert.equal(embeddedPkg.version, '0.100.0')
  assert.equal(embeddedPkg.author, 'bowenliang123')
  assert.equal(embeddedPkg.license, 'Apache-2.0')
  assert.equal(embeddedPkg.scripts.build, 'bun scripts/build.ts')
  assert.equal(embeddedPkg.dependencies.zod, '^4.6.6')
  for (const versioned of ['@tailwindcss/node', '@tailwindcss/oxide']) assert.equal(embeddedPkg.devDependencies[versioned], '4.3.5')
  assert.ok(fs.existsSync(path.join(EMBEDDED, 'scripts', 'build.ts')))
  assert.ok(!fs.existsSync(path.join(EMBEDDED, 'tsdown.config.ts')), '上游 0.100.0 已用 Bun 构建替换 tsdown')
  assert.equal(rootPkg.version, '1.4.2')
  assert.ok(rootPkg.dependencies['@deepseek-ai/dsh-session'])
})

test('上游 0.100.0 新能力已纳入源码：技能详情、Fleet 批处理与增量时间线', () => {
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
})

test('本地整合定制在 0.100.0 合并后保留：三主标签、语言统计、设置弹层与提示词注入', () => {
  for (const rel of [
    'src/client/cotPromptManager.ts',
    'src/client/components/charStatsView.tsx',
    'src/client/components/pluginSettingsDialog.tsx',
    'src/client/components/promptInjectionView.tsx',
  ]) assert.ok(fs.existsSync(path.join(EMBEDDED, ...rel.split('/'))), '缺少本地定制文件: ' + rel)
  const index = read(EMBEDDED, 'src', 'client', 'index.ts')
  assert.ok(index.includes('BUNDLE_NS = \'dsh-cot-cn-constraint\''))
  assert.ok(index.includes('watchContextTab') && index.includes('watchLanguageStatsTab'))
  assert.ok(index.includes('installFallbackStyles(ctx)'), '应保留上游 0.100.0 的样式回退注册')
  assert.ok(!index.includes('watchSidebarContextTab'), '本地定制不注册上游原生侧栏入口')
  const faces = read(EMBEDDED, 'src', 'client', 'dshFaces.ts')
  assert.ok(faces.includes('\'remote:desktopFiles\''), '保留 v1.4.1 的冒号关联键迁移')
  const history = read(EMBEDDED, 'src', 'client', 'historyPage.ts')
  assert.ok(history.includes('\'remote:session\''))
})

test('同步到发布物的客户端与上下文宿主来自 0.100.0 构建并保留本地标记', () => {
  const client = read(ROOT, 'lib', 'client.js')
  const host = read(ROOT, 'lib', 'context', 'index.js')
  assert.match(client, /dsh-cot-cn-constraint v0\.100\.0/)
  assert.match(host, /dsh-cot-cn-constraint v0\.100\.0/)
  for (const marker of ['生成文本语言统计', '提示词注入', '统一管理提示词中文化', '上下文洞察']) assert.ok(client.includes(marker), '客户端缺少本地定制标记: ' + marker)
  assert.match(client, /["`]remote:desktopFiles["`]/)
  assert.match(client, /["`]remote:session["`]/)
  assert.ok(client.includes('fleet-series'), '客户端应包含上游 Fleet 批处理能力')
  assert.ok(host.includes('fleet-series'), '宿主应包含上游 Fleet 批处理路由')
  assert.ok(!client.includes('<<<<<<<') && !host.includes('<<<<<<<'), '构建产物不得包含冲突标记')
  assert.ok(!fs.existsSync(path.join(ROOT, 'lib', 'context', 'index.d.ts')), '0.100.0 上游不再发布旧版 index.d.ts')
})

test('嵌入源码和构建脚本中没有残留的三方合并标记', () => {
  const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)])
  for (const file of [...walk(path.join(EMBEDDED, 'src')), ...walk(path.join(EMBEDDED, 'scripts'))]) {
    const text = fs.readFileSync(file, 'utf8')
    assert.ok(!/^(?:<<<<<<<|>>>>>>>|\|\|\|\|\|\|\|)/mu.test(text), '残留冲突标记: ' + path.relative(EMBEDDED, file))
  }
})
