// 数据一致性测试：manifest / catalog / data 文件 / 补丁。
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { verifyPatchFile } from '../tools/verify-patch.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const DATA = path.join(ROOT, 'data')
const sha256 = (buf) => crypto.createHash('sha256').update(buf).digest('hex')

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8'))
}

const manifest = readJson(path.join(DATA, 'manifest.json'))
const catalog = readJson(path.join(DATA, 'catalog.json'))

test('manifest 格式与分组', () => {
  assert.equal(manifest.formatVersion, 2)
  assert.ok(Array.isArray(manifest.files))
  assert.ok(manifest.files.length > 0)
  for (const item of manifest.files) {
    assert.ok(item.location === 'asar' || item.location === 'profile', item.location)
    assert.ok(item.group === 'official' || item.group === 'third-party', item.group)
    assert.match(item.sourceSha256, /^[0-9a-f]{64}$/u)
    assert.match(item.sha256, /^[0-9a-f]{64}$/u)
  }
})

test('manifest 中每个文件的原版与中文版存在且哈希一致', () => {
  for (const item of manifest.files) {
    for (const side of ['source', 'files']) {
      const filePath = path.join(DATA, side, item.location, ...item.path.split('/'))
      assert.ok(fs.existsSync(filePath), `缺少文件：${filePath}`)
      const expected = side === 'source' ? item.sourceSha256 : item.sha256
      assert.equal(sha256(fs.readFileSync(filePath)), expected, `哈希不一致：${filePath}`)
    }
  }
})

test('catalog 与 manifest 的文件清单一致', () => {
  const manifestKeys = new Set(manifest.files.map((i) => i.location + '\0' + i.path))
  const catalogKeys = new Set()
  for (const group of catalog.groups) {
    for (const category of group.categories) {
      for (const file of category.files) {
        const key = file.location + '\0' + file.path
        assert.ok(!catalogKeys.has(key), `catalog 重复：${key}`)
        catalogKeys.add(key)
        assert.ok(manifestKeys.has(key), `catalog 中存在 manifest 没有的文件：${key}`)
        assert.ok(Array.isArray(file.segments), `缺少 segments：${key}`)
        for (const seg of file.segments) {
          assert.ok(typeof seg.old === 'string' && typeof seg.new === 'string', `片段类型错误：${key}`)
          assert.notEqual(seg.old, seg.new, `片段未改动：${key}`)
        }
      }
    }
  }
  for (const key of manifestKeys) {
    assert.ok(catalogKeys.has(key), `catalog 缺少文件：${key}`)
  }
})

test('补丁文件全部通过校验', () => {
  const dir = path.join(ROOT, 'tools', 'patches')
  const files = fs.existsSync(dir) ? fs.readdirSync(dir).filter((n) => n.endsWith('.json')) : []
  assert.ok(files.length > 0, '没有任何补丁文件')
  for (const name of files) {
    const result = verifyPatchFile(path.join(dir, name))
    assert.equal(result.errors.length, 0, `${name}: ${result.errors.join('; ')}`)
  }
})

test('PTC 运行时 bundle（Agent 预设 PTC 模式）已完整纳入内置译文', () => {
  const rel = 'dsh/node_modules/@deepseek-ai/dsh-tool-registry-ptc/lib/index.js'
  const item = manifest.files.find((f) => f.location === 'asar' && f.path === rel)
  assert.ok(item, 'manifest 缺少 PTC 运行时 bundle')
  assert.equal(item.group, 'official')
  const src = fs.readFileSync(path.join(DATA, 'source', 'asar', ...rel.split('/')), 'utf8')
  const zh = fs.readFileSync(path.join(DATA, 'files', 'asar', ...rel.split('/')), 'utf8')

  // 原版快照必须是纯英文运行时原文，不能再被部分中文污染。
  assert.ok(src.includes('This session has a fresh persistent PTC environment for'), '原版应包含英文状态重置提示')
  assert.ok(!src.includes('全新的持久化 PTC 环境'), 'data/source 不应包含译文')
  assert.ok(src.includes('## Writing code for run_code'), '原版应包含英文 SDK 编写指令')

  // 截图里出现在上下文面板的持久 PTC 环境提醒，以及同 bundle 的主要模型可见提示都应为中文。
  assert.ok(zh.includes('全新的持久化 PTC 环境'), '缺少 PTC 环境重置提示译文')
  assert.ok(zh.includes('父会话有它自己的环境。'), '缺少父会话环境提示译文')
  assert.ok(!zh.includes('fresh persistent PTC environment'), '英文状态重置提示仍有残留')
  assert.ok(!zh.includes('The parent session has its own environment'), '英文父会话提示仍有残留')
  assert.ok(zh.includes('针对可用工具执行一个 ${language} 程序'), '缺少 PTC 工具描述译文')
  assert.ok(zh.includes('每个程序从会话的当前目录启动'), '缺少工具描述目录后缀译文')
  assert.ok(zh.includes('为 run_code 编写代码'), '缺少 SDK 指令译文')
  assert.ok(zh.includes('仅限程序的 SDK 绑定'), '缺少 SDK 绑定标题译文')
  assert.ok(zh.includes('是你唯一可以直接调用的工具'), '缺少 PTC 唯一工具指令译文')
  assert.ok(zh.includes('以毫秒为单位的正数耗时预算'), '缺少 timeoutMs 参数说明译文')
  assert.ok(!zh.includes('Execute a ${language} program against'), '工具描述英文残留')

  // 另一台电脑的 rc.4 安装已有早期本地中文化的 SDK 指令（11 行），它是合法的原版变体而非“已变化”。
  assert.equal(Array.isArray(item.sourceVariants) && item.sourceVariants.length, 1, '应声明 1 个原版变体')
  const alt = item.sourceVariants[0]
  assert.equal(alt.sha256, 'edcbbdcf2db189d0acfc4b23ed67acf646ed85747e1ad521d7ada2aa19f20416')
  assert.notEqual(alt.sha256, item.sourceSha256)
  assert.notEqual(alt.sha256, item.sha256)
  const altBuf = fs.readFileSync(path.join(DATA, ...alt.file.split('/')))
  assert.equal(sha256(altBuf), alt.sha256, '原版变体文件哈希不一致')
  const altText = altBuf.toString('utf8')
  assert.ok(altText.includes('## 为 run_code 编写代码'), '变体应包含已中文化的 SDK 指令')
  assert.ok(altText.includes('fresh persistent PTC environment'), '变体的状态重置提示仍是英文')
  assert.ok(!altText.includes('此会话已获得全新的持久化 PTC 环境'), '变体不应已包含 v1.1.1 才加入的状态重置译文')
})

test('官方选装插件单独归入「子智能体工具与连接器」分类，核心官方为 84 项', () => {
  const official = manifest.files.filter((f) => f.group === 'official')
  const optional = official.filter((f) => f.category === 'subagent-connectors')
  assert.equal(optional.length, 6)
  assert.ok(optional.every((f) => f.location === 'profile'), '选装分类应全部是 profile 内安装的官方插件')
  assert.deepEqual(optional.map((f) => f.path).sort(), [
    'node_modules/@deepseek-ai/dsh-feishu/lib/index.js',
    'node_modules/@deepseek-ai/dsh-feishu/skills/feishu/SKILL.md',
    'node_modules/@deepseek-ai/dsh-linear/lib/index.js',
    'node_modules/@deepseek-ai/dsh-notion/lib/index.js',
    'node_modules/@deepseek-ai/dsh-tencent-docs/lib/index.js',
    'node_modules/@deepseek-ai/dsh-tool-subagent/lib/index.js',
  ].sort())
  const core = official.filter((f) => f.category !== 'subagent-connectors')
  assert.equal(core.length, 84, '核心官方提示词应为 84 项（16+22+38+8）')
  assert.deepEqual([...new Set(core.map((f) => f.category))].sort(), ['dynamic-context', 'initial-system', 'skill-guide', 'tool-info'])
  const coreCounts = {}
  for (const f of core) coreCounts[f.category] = (coreCounts[f.category] || 0) + 1
  assert.deepEqual(coreCounts, { 'initial-system': 16, 'dynamic-context': 22, 'tool-info': 38, 'skill-guide': 8 })

  const officialCatalog = catalog.groups.find((g) => g.id === 'official')
  const optionalCatalog = officialCatalog.categories.find((c) => c.id === 'subagent-connectors')
  assert.ok(optionalCatalog, 'catalog 缺少子智能体工具与连接器分类')
  assert.equal(optionalCatalog.label, '子智能体工具与连接器')
  assert.equal(optionalCatalog.optional, true)
  assert.equal(optionalCatalog.excludeFromAll, true)
  assert.equal(optionalCatalog.files.length, 6)
  // 新分类位于 official 分组内、官方主开关会按 category 排除它；其它核心分类不带 optional 标记。
  for (const c of officialCatalog.categories) {
    if (c.id === 'subagent-connectors') continue
    assert.ok(!c.optional && !c.excludeFromAll, `${c.id} 不应被标记为选装`)
  }
})

test('插件安装显示元数据：中文 locale 标题为「模型思维链中文约束」且随包导出', () => {
  const pkg = readJson(path.join(ROOT, 'package.json'))
  assert.equal(pkg.version, '1.1.3')
  assert.equal(pkg.exports['./locale/*.json'], './locale/*.json')
  assert.ok(pkg.files.includes('locale'))
  const zh = readJson(path.join(ROOT, 'locale', 'zh.json'))
  const en = readJson(path.join(ROOT, 'locale', 'en.json'))
  assert.equal(zh.meta.title, '模型思维链中文约束')
  assert.ok(zh.meta.title !== pkg.name, '显示标题不能是包名')
  assert.ok(typeof zh.meta.description === 'string' && zh.meta.description.includes('概率'))
  assert.ok(typeof en.meta.title === 'string' && en.meta.title.length > 0)
  assert.ok(typeof en.meta.description === 'string' && en.meta.description.includes('cannot guarantee'))
  // 演示文案不应把不能保证的事写成保证
  assert.ok(!/保证.*(全程|不会).*中文/u.test(zh.meta.description.replace('不能保证中途不会跳到英文', '')))
})
