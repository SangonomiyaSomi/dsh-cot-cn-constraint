/**
 * 运行时注入翻译：在 systemPrompt 组装完成后、进入模型之前，翻译第三方插件 / MCP 服务
 * 动态注入的系统提示词段落。与静态文件补丁互补：
 *   - 内置目录（data/runtime/injected.json）里的精确条目（如 REA MCP instructions）离线直译；
 *   - 其它已部署的第三方 MCP 服务 / 插件命名空间，在“自动检测并翻译”开启时按需机器翻译并缓存。
 * 只改本次装配返回的文本，不写 app.asar、不改第三方包文件；注入源不存在时没有任何副作用。
 */
import crypto from 'node:crypto'
import { join } from 'node:path'
import {
  DEFAULT_DATA, DEFAULT_STATE, FAILURE_COOLDOWN_MS, acceptableTranslation, failureMessage,
  hasChinese, readJson, splitForTranslation, writeJsonAtomic,
} from './autotranslate.mjs'

const sha256 = (text) => crypto.createHash('sha256').update(text, 'utf8').digest('hex')
export const DEFAULT_RUNTIME_TRANSLATE_TIMEOUT_MS = 9000

/** 读取内置运行时注入译文目录；缺失或损坏时返回空目录（不影响其它功能）。 */
export function loadBundledRuntimeTranslations(dataDir = DEFAULT_DATA) {
  const doc = readJson(join(dataDir, 'runtime', 'injected.json'), null)
  if (!doc || !Array.isArray(doc.entries)) return []
  return doc.entries.filter((e) => e && typeof e.sectionName === 'string' && typeof e.zh === 'string' && e.zh.trim() && typeof e.sourceSha256 === 'string')
}

/**
 * 是否属于第三方注入到初始系统提示词的命名空间：
 *   - 所有 MCP 服务说明（DSH 官方 MCP 客户端注册为 `mcp:<serverName>`）；
 *   - 名称等于 / 以 `<第三方插件包名>:`、`<第三方插件包名>/` 开头的段落（Cordis 插件通常以包名注册 section）。
 * 官方内置段落与我们的静态清单不走这里，避免重复翻译或误伤动态官方上下文。
 */
export function isThirdPartyInjectedName(name, thirdPartyNames = []) {
  if (typeof name !== 'string' || !name) return false
  if (name.startsWith('mcp:') && name.length > 4) return true
  for (const plugin of thirdPartyNames) {
    if (typeof plugin !== 'string' || !plugin) continue
    if (name === plugin || name.startsWith(plugin + ':') || name.startsWith(plugin + '/')) return true
  }
  return false
}

/** 根据 profile 中的第三方 bundle 名生成可识别的命名空间（含 scoped 包的短名）。 */
export function thirdPartyNamesFromPlugins(plugins) {
  const names = new Set()
  for (const p of plugins || []) {
    const name = typeof p === 'string' ? p : p && p.name
    if (typeof name !== 'string' || !name || name.startsWith('@deepseek-ai/')) continue
    names.add(name)
    if (name.startsWith('@') && name.includes('/')) names.add(name.slice(name.indexOf('/') + 1))
  }
  return [...names]
}

/**
 * 精确匹配内置条目：
 * MCP 段落的文本由 DSH 拼成 `### MCP server: <name>\n\n<server instructions>`，保留该标题，只替换正文。
 * 用去掉首尾空白后的原文 SHA-256 识别版本；REA 升级后文字变化时自动回退到通用机器翻译，不会误套旧译文。
 */
export function curatedRuntimeText(name, text, entries = []) {
  for (const e of entries) {
    if (e.sectionName !== name) continue
    if (e.server) {
      const prefix = `### MCP server: ${e.server}\n\n`
      if (!text.startsWith(prefix)) continue
      const body = text.slice(prefix.length).trimEnd()
      if (sha256(body) !== e.sourceSha256) continue
      return { text: prefix + e.zh, entry: e }
    }
    if (text.trim() === e.source) return { text: e.zh, entry: e }
  }
  return null
}

/** DSH 给每个 MCP 服务说明加的标题保持原样（协议标记，不送机器翻译），只翻后面的正文。 */
export function splitRuntimeInjectedText(text) {
  const heading = /^### MCP server: [^\n]+\n\n/.exec(text)
  if (!heading) return splitForTranslation(text, 'md')
  return [{ type: 'keep', text: heading[0] }, ...splitForTranslation(text.slice(heading[0].length), 'md')]
}

function normalizeCache(raw) {
  if (!raw || typeof raw !== 'object') return { version: 1, segments: {}, failures: {} }
  return {
    version: 1,
    ...(raw.updatedAt ? { updatedAt: raw.updatedAt } : {}),
    segments: raw.segments && typeof raw.segments === 'object' ? raw.segments : {},
    failures: raw.failures && typeof raw.failures === 'object' ? raw.failures : {},
  }
}

/**
 * @param {object} options
 * @param {string} [options.dataDir]
 * @param {string} [options.stateDir]
 * @param {() => boolean} [options.autoEnabled]   现有“自动检测并翻译”开关；关闭时不做机器翻译（内置精确条目仍生效）
 * @param {() => string[]} [options.getThirdPartyNames]
 * @param {(text: string) => Promise<{text: string, provider?: string}>} options.translate
 * @param {number} [options.timeoutMs] 首次等待机器翻译的最长时间；超时后本次保留英文，后台继续翻并写入缓存
 * @param {number} [options.cooldownMs]
 * @param {() => number} [options.now]
 */
export function createRuntimeTranslator(options) {
  const dataDir = options.dataDir || DEFAULT_DATA
  const stateDir = options.stateDir || DEFAULT_STATE
  const entries = loadBundledRuntimeTranslations(dataDir)
  const cacheFile = join(stateDir, 'auto', 'runtime-cache.json')
  const stateFile = join(stateDir, 'runtime-state.json')
  const cache = normalizeCache(readJson(cacheFile, null))
  const inflight = new Map()
  const timeoutMs = Number.isFinite(options.timeoutMs) ? options.timeoutMs : DEFAULT_RUNTIME_TRANSLATE_TIMEOUT_MS
  const cooldownMs = Number.isFinite(options.cooldownMs) ? options.cooldownMs : FAILURE_COOLDOWN_MS
  const now = options.now || (() => Date.now())
  const autoEnabled = options.autoEnabled || (() => false)
  const getNames = options.getThirdPartyNames || (() => [])
  const translate = options.translate
  let lastSignature = ''

  const saveCache = () => {
    cache.updatedAt = new Date(now()).toISOString()
    try { writeJsonAtomic(cacheFile, cache) } catch { /* 运行时缓存写失败不影响本次会话使用 */ }
  }

  /** 翻译一个片段；同一 key 的并发请求共享一次网络调用。 */
  function translatePart(part) {
    const hit = cache.segments[part.key]
    if (hit && typeof hit.zh === 'string' && hit.zh && hit.source === part.text) return Promise.resolve(hit.zh)
    const failure = cache.failures[part.key]
    // key 本身就是原文哈希；失败记录只保存截断预览，不能拿 preview 与完整原文比较。
    if (failure && failure.at && now() - Date.parse(failure.at) < cooldownMs) return Promise.resolve(null)
    if (inflight.has(part.key)) return inflight.get(part.key)
    const job = (async () => {
      try {
        const out = await translate(part.text)
        const zh = String(out && out.text || '').trim()
        if (!acceptableTranslation(part.text, zh)) throw new Error('运行时译文未通过中文校验')
        cache.segments[part.key] = { source: part.text, zh, provider: (out && out.provider) || 'unknown', at: new Date(now()).toISOString() }
        delete cache.failures[part.key]
        saveCache()
        return zh
      } catch (error) {
        cache.failures[part.key] = { source: part.text.slice(0, 200), error: failureMessage(error), at: new Date(now()).toISOString() }
        saveCache()
        return null
      } finally {
        inflight.delete(part.key)
      }
    })()
    inflight.set(part.key, job)
    return job
  }

  function delay(ms) {
    return new Promise((resolve) => { const t = setTimeout(resolve, ms); if (typeof t.unref === 'function') t.unref() })
  }

  /** 只改第三方注入的段落；遇到任何未缓存文本，最多等待 timeoutMs。 */
  async function consider(entry, kind) {
    const base = { kind, name: entry.name, chars: typeof entry.text === 'string' ? entry.text.length : 0 }
    if (!entry || typeof entry.name !== 'string' || typeof entry.text !== 'string' || !entry.text.trim() || entry.retire === true || entry.complete === true) {
      return { entry, info: { ...base, action: 'skip' } }
    }
    const curated = curatedRuntimeText(entry.name, entry.text, entries)
    if (curated) return { entry: { ...entry, text: curated.text }, info: { ...base, action: 'bundled', entryId: curated.entry.id, changed: curated.text !== entry.text } }
    if (!isThirdPartyInjectedName(entry.name, getNames())) return { entry, info: { ...base, action: 'official-or-unknown' } }
    const parts = splitRuntimeInjectedText(entry.text)
    const wanted = parts.filter((p) => p.type === 'tr')
    if (wanted.length === 0) return { entry, info: { ...base, action: 'not-natural-english', parts: 0 } }
    if (!autoEnabled()) return { entry, info: { ...base, action: 'auto-disabled', parts: wanted.length } }
    const missing = []
    const seen = new Set()
    for (const p of wanted) {
      if (seen.has(p.key) || (cache.segments[p.key] && cache.segments[p.key].source === p.text)) continue
      seen.add(p.key)
      const failure = cache.failures[p.key]
      if (failure && failure.at && now() - Date.parse(failure.at) < cooldownMs) continue
      missing.push(p)
    }
    if (missing.length > 0) {
      let cursor = 0
      const worker = async () => { while (cursor < missing.length) { const item = missing[cursor++]; await translatePart(item) } }
      const all = Promise.all([worker(), worker()])
      await Promise.race([all, delay(timeoutMs)])
    }
    const out = []
    let complete = true
    for (const p of parts) {
      if (p.type === 'keep') { out.push(p.text); continue }
      const hit = cache.segments[p.key]
      if (!hit || typeof hit.zh !== 'string' || !hit.zh || hit.source !== p.text) { complete = false; break }
      out.push(hit.zh)
    }
    if (!complete) {
      const failed = missing.some((p) => cache.failures[p.key] && cache.failures[p.key].at && now() - Date.parse(cache.failures[p.key].at) < cooldownMs)
      return { entry, info: { ...base, action: failed ? 'machine-failed' : 'machine-timeout', parts: wanted.length, missing: missing.length } }
    }
    const text = out.join('')
    return { entry: { ...entry, text }, info: { ...base, action: missing.length ? 'machine' : 'cache', changed: text !== entry.text, parts: wanted.length } }
  }

  function writeState(sections, contexts) {
    const summary = {
      version: 1,
      autoEnabled: Boolean(autoEnabled()),
      thirdPartyNames: getNames(),
      bundled: entries.map((e) => ({ id: e.id, sectionName: e.sectionName, sourceVersion: e.sourceVersion, sourceSha256: e.sourceSha256 })),
      sections, contexts,
      cache: { segments: Object.keys(cache.segments).length, failures: Object.keys(cache.failures).length },
    }
    const signature = JSON.stringify({ autoEnabled: summary.autoEnabled, thirdPartyNames: summary.thirdPartyNames, sections, contexts, segments: summary.cache.segments, failures: summary.cache.failures })
    if (signature === lastSignature) return
    lastSignature = signature
    try { writeJsonAtomic(stateFile, { ...summary, updatedAt: new Date(now()).toISOString() }) } catch { /* 诊断写入失败不影响提示词 */ }
  }

  /**
   * 转换一次 systemPrompt 装配结果。始终调用 next 得到完整装配，再只替换第三方注入了英文的段落文本。
   * 其它字段（name/order/interpolate/replacement/retire 等）原样保留。
   */
  async function rewritePresentation(presentation, next) {
    const base = next ? await next() : presentation
    if (!base || typeof base !== 'object') return base
    const sectionsIn = Array.isArray(base.sections) ? base.sections : []
    const contextsIn = Array.isArray(base.contexts) ? base.contexts : []
    const s = await Promise.all(sectionsIn.map((x) => consider(x, 'section')))
    const c = await Promise.all(contextsIn.map((x) => consider(x, 'context')))
    writeState(s.map((x) => x.info), c.map((x) => x.info))
    return { ...base, sections: s.map((x) => x.entry), contexts: c.map((x) => x.entry) }
  }

  return { rewritePresentation, cacheFile, stateFile, timeoutMs }
}
