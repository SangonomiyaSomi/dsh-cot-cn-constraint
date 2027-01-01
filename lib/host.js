/**
 * dsh-cot-cn-constraint — Host 半部分（本地实验分支）。
 * HTTP /api/dsh-cot-cn-constraint 与 ~/.dsh/dsh-cot-cn-constraint 是沿用兼容的内部命名，不是 npm 包名。
 *
 * 对外暴露本机 HTTP API（仅同源）：
 *   GET  /api/dsh-cot-cn-constraint/status
 *   GET  /api/dsh-cot-cn-constraint/catalog
 *   GET  /api/dsh-cot-cn-constraint/content?location=..&path=..&side=source|zh
 *   GET  /api/dsh-cot-cn-constraint/log
 *   POST /api/dsh-cot-cn-constraint/apply   { changes:[{location,path,target}], autoTranslate? }（批量暂存开关）
 *                                           兼容旧请求：{ group, target, skipChanged? } 或 { location, path, target }
 *   POST /api/dsh-cot-cn-constraint/auto    { enabled }   自动检测并翻译开关
 *
 * apply 只负责预检与交接：Host 以 detached 方式启动 Electron-node 助手
 * （lib/helper.cjs），由它调用 PowerShell 脚本（lib/apply.ps1）优雅关闭
 * DSH 并执行 lib/apply.mjs 完成中文化/还原，最后重新拉起 DSH。
 */

import { spawn } from 'node:child_process'
import { appendFileSync, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { basename, dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  anonymousTranslate, acceptableTranslation, buildRewrites, failureMessage, listThirdPartyPlugins, loadApplied, loadCache, migrateLegacyThirdParty,
  loadSettings, MAX_SEGMENTS_PER_CYCLE, pendingSegments, saveCache, saveSettings, scanCandidates,
  writeAutoState, readAutoState,
} from './autotranslate.mjs'
import { createRuntimeTranslator, thirdPartyNamesFromPlugins } from './runtime-translate.mjs'
import { autoEntryContent, buildThirdPartyCatalog } from './third-party.mjs'
import { CHAR_SCOPES, computeLanguageStats } from './lang-stats.mjs'
import { applyPromptInjection } from './prompt-injection.mjs'
import { createExperimentalSettings } from './experimental-settings.mjs'
import { detectRuntimeLayout, detectRuntimeVersion, resolveDataset, resolveResources } from './dataset.mjs'
import { isContentAddressedManifest, readBlob } from './storage.mjs'

export const name = 'dsh-cot-cn-constraint'
// 本插件不再嵌入 dsh-context：只需自有路由、运行时翻译与提示词注入所依赖的宿主服务。
export const inject = ['connection', 'systemPrompt', 'llm']

const HERE = dirname(fileURLToPath(import.meta.url))
const ROOT = dirname(HERE)
const APPLY = join(HERE, 'apply.mjs')
const PS1 = join(HERE, 'apply.ps1')
const HELPER = join(HERE, 'helper.cjs')
const BASE = '/api/dsh-cot-cn-constraint'
// 提示词数据按实际安装的 DSH 代际选择：旧 rc 使用包根 data/，0.4.0-rc.1 与 0.4.1-alpha.1 测试版使用各自独立冻结数据代。
// 第三方插件说明一律由自动检测并翻译统一接管，不再存在静态第三方清单/开关。
const RUNTIME_RESOURCES = resolveResources()
const RUNTIME_LAYOUT = detectRuntimeLayout(RUNTIME_RESOURCES)
const RUNTIME_VERSION = detectRuntimeVersion(RUNTIME_RESOURCES)
const DATA = resolveDataset(join(ROOT, 'data'), RUNTIME_VERSION)
const STATE_DIR = join(homedir(), '.dsh', 'dsh-cot-cn-constraint')
const LOG_PATH = join(STATE_DIR, 'apply.log')
const RESULT_PATH = join(STATE_DIR, 'last-result.json')
const PROFILE = process.env.DSH_PROFILE_DIR || join(homedir(), '.dsh', 'profiles', 'desktop')
const AUTO_BOOT_DELAY_MS = 5000
// 官方选装插件（子智能体工具与连接器）单独成类：官方主开关默认排除它，它有独立的“全部开启”开关。
const OPTIONAL_OFFICIAL_CATEGORY = 'subagent-connectors'

/** 至多一次：一次交接必然结束本进程。 */
let pending = null
let autoRunning = false
let autoBootTimer = null
let disposed = false

/**
 * 检测当前 profile 是否安装了独立的 dsh-context 插件。
 * 语言统计页签据此决定排序：已安装时放在其「上下文」页（order 20）左边，否则放在内置「轨迹」页（order 10）右边。
 */
export function isExternalDshContextInstalled(profileDir = PROFILE) {
  try {
    const pkgPath = join(profileDir, 'node_modules', 'dsh-context', 'package.json')
    if (!existsSync(pkgPath)) return false
    const pkg = JSON.parse(readFileSync(pkgPath, 'utf8'))
    return Boolean(pkg && pkg.name === 'dsh-context' && (pkg.dsh?.bundle || pkg.dsh?.client))
  } catch {
    return false
  }
}

function note(line) {
  try {
    mkdirSync(STATE_DIR, { recursive: true })
    appendFileSync(LOG_PATH, `[${new Date().toISOString()}] ${line}\n`, 'utf8')
  } catch {
    /* 诊断日志不应破坏操作 */
  }
}

function jsonResponse(payload, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
    },
  })
}

function lookup(ctx, service) {
  try {
    if (typeof ctx.get === 'function') {
      const direct = ctx.get(service)
      if (direct !== undefined && direct !== null) return direct
    }
  } catch {
    /* 回退到根查找 */
  }
  try {
    const root = ctx.root
    return typeof root?.get === 'function' ? root.get(service) : undefined
  } catch {
    return undefined
  }
}

/** 是否运行在桌面版架构里（Electron 主进程的子 Host 进程）。 */
function desktopTarget() {
  if (RUNTIME_LAYOUT !== 'asar') return null
  if (process.env.ELECTRON_RUN_AS_NODE !== '1') return null
  const mainPid = process.ppid
  if (!Number.isInteger(mainPid) || mainPid <= 1) return null
  const exe = process.execPath
  if (typeof exe !== 'string' || exe === '') return null
  const base = basename(exe).toLowerCase()
  if (base === 'node.exe' || base === 'node') return null
  return { mainPid, exe, hostPid: process.pid }
}

function resolvePort(ctx) {
  const web = lookup(ctx, 'webServer')
  try {
    const origin = typeof web?.getOrigin === 'function' ? web.getOrigin() : null
    if (typeof origin === 'string') {
      const port = Number(new URL(origin).port)
      if (Number.isInteger(port) && port > 0) return port
    }
  } catch {
    /* 继续尝试 */
  }
  try {
    const port = web?.port
    if (Number.isInteger(port) && port > 0) return port
  } catch {
    /* 继续尝试 */
  }
  try {
    const address = web?.server?.address?.()
    if (address !== null && typeof address === 'object' && Number.isInteger(address.port) && address.port > 0) {
      return address.port
    }
  } catch {
    /* 继续尝试 */
  }
  return null
}

/**
 * 用当前可执行文件（Electron 的 node 模式）运行 lib/apply.mjs。
 * 不依赖系统 PATH 里的 node。
 */
function runApply(args, timeoutMs = 180000) {
  return new Promise((resolve) => {
    let out = ''
    let err = ''
    let settled = false
    let child
    try {
      child = spawn(process.execPath, [APPLY, ...args], {
        cwd: ROOT,
        env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' },
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'pipe'],
      })
    } catch (error) {
      resolve({ ok: false, code: -1, out, err: String(error?.message ?? error) })
      return
    }
    const timer = setTimeout(() => {
      try { child.kill() } catch { /* ignore */ }
      if (!settled) {
        settled = true
        resolve({ ok: false, code: -1, out, err: err + '\n[apply.mjs 执行超时]' })
      }
    }, timeoutMs)
    child.stdout.on('data', (chunk) => { out += chunk.toString('utf8') })
    child.stderr.on('data', (chunk) => { err += chunk.toString('utf8') })
    child.on('error', (error) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      resolve({ ok: false, code: -1, out, err: err + String(error?.message ?? error) })
    })
    child.on('close', (code) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      resolve({ ok: code === 0, code, out, err })
    })
  })
}

async function computeStatus() {
  // apply.mjs 由当前进程作为子进程启动；显式传入已解析的运行时资源、数据代与隔离状态目录，
  // 避免 npm 运行时（0.4.1-alpha.1 测试版）在子进程中丢失 DSH_INSTALL_DIR 后回退到 LOCALAPPDATA。
  const r = await runApply([
    '--mode', 'status', '--json',
    '--resources', RUNTIME_RESOURCES,
    '--data', DATA,
    '--profile', PROFILE,
    '--state-dir', STATE_DIR,
    '--backup-root', join(STATE_DIR, 'backups'),
  ])
  if (!r.ok) {
    const detail = (r.err || r.out || '').trim() || `apply.mjs 退出码 ${String(r.code)}`
    return { ok: false, error: detail }
  }
  try {
    const parsed = JSON.parse(r.out)
    return { ok: true, ...parsed }
  } catch {
    return { ok: false, error: '状态输出不是合法 JSON。' }
  }
}

function loadManifest() {
  return JSON.parse(readFileSync(join(DATA, 'manifest.json'), 'utf8'))
}

function readLogTail(maxChars = 12000) {
  try {
    if (!existsSync(LOG_PATH)) return ''
    const size = statSync(LOG_PATH).size
    const text = readFileSync(LOG_PATH, 'utf8')
    return text.length > maxChars ? text.slice(text.length - maxChars) : text
  } catch {
    return ''
  }
}

function readLastResult() {
  try {
    if (!existsSync(RESULT_PATH)) return null
    return JSON.parse(readFileSync(RESULT_PATH, 'utf8'))
  } catch {
    return null
  }
}

/**
 * 写 handoff 并启动 helper。options:
 *   operation: 'set'（默认）| 'set-one' | 'auto-apply' | 'auto-restore'
 *   group, target: 兼容旧字段与日志
 *   skipChanged / disableAuto / fileLocation / filePath: 可选
 */
function schedule(options, ctx) {
  if (pending !== null) {
    return { ok: false, status: 409, error: `已有切换操作正在进行：${pending}` }
  }
  const t = desktopTarget()
  if (t === null) {
    return {
      ok: false,
      status: 409,
      error: '仅支持 DeepSeek Harness 桌面版。当前环境不是桌面版 Host，无法自动退出 DSH。',
    }
  }
  if (!existsSync(PS1)) return { ok: false, status: 500, error: `缺少 PowerShell 脚本：${PS1}` }
  if (!existsSync(APPLY)) return { ok: false, status: 500, error: `缺少替换引擎：${APPLY}` }
  if (!existsSync(HELPER)) return { ok: false, status: 500, error: `缺少启动助手：${HELPER}` }
  const operation = options.operation || 'set'
  const group = options.group || ''
  const target = options.target || ''
  const label = operation === 'set-one'
    ? `file:${options.fileLocation}:${options.filePath}:${target}`
    : operation === 'set'
      ? `${group}${options.category ? `:${options.category}` : options.excludeCategory ? `:not-${options.excludeCategory}` : ''}:${target}`
      : operation === 'batch'
        ? `batch:${Array.isArray(options.changes) ? options.changes.length : 0}${typeof options.autoTranslate === 'boolean' ? `:auto=${options.autoTranslate ? 'on' : 'off'}` : ''}`
        : operation
  pending = label
  try {
    mkdirSync(STATE_DIR, { recursive: true })
    const stamp = new Date().toISOString().replace(/[:.]/gu, '-').slice(0, 23)
    const handoffPath = join(STATE_DIR, `handoff-${stamp}.json`)
    const handoff = {
      mode: 'apply',
      operation,
      group,
      target,
      ...(operation === 'set-one' ? { fileLocation: options.fileLocation, filePath: options.filePath } : {}),
      ...(operation === 'set' && options.category ? { category: options.category } : {}),
      ...(operation === 'set' && options.excludeCategory ? { excludeCategory: options.excludeCategory } : {}),
      ...(operation === 'batch' && Array.isArray(options.changes) ? { changes: options.changes } : {}),
      ...(operation === 'batch' && typeof options.autoTranslate === 'boolean' ? { autoTranslate: options.autoTranslate } : {}),
      ...(options.skipChanged ? { skipChanged: true } : {}),
      ...(options.disableAuto ? { disableAuto: true } : {}),
      pluginRoot: ROOT,
      applyScript: APPLY,
      // 让退出后由独立进程运行的替换引擎沿用本 Host 已解析的运行时、数据代与隔离目录，
      // 不能依赖默认的 %LOCALAPPDATA%\\Programs\\DeepSeek Harness 或日常 ~/.dsh：
      // 版本槽/自定义安装目录下 LOCALAPPDATA 已被隔离，默认路径会指向不存在的 app.asar。
      resourcesDir: RUNTIME_RESOURCES,
      dataDir: DATA,
      profileDir: PROFILE,
      stateDir: STATE_DIR,
      backupRoot: join(STATE_DIR, 'backups'),
      mainPid: t.mainPid,
      hostPid: t.hostPid,
      exe: t.exe,
      port: resolvePort(ctx),
      delayMs: 1500,
      relaunch: true,
      logPath: LOG_PATH,
      resultPath: RESULT_PATH,
      handoffPath,
      startedAt: new Date().toISOString(),
    }
    writeFileSync(handoffPath, JSON.stringify(handoff, null, 2), 'utf8')
    note(`scheduled operation=${operation} group=${group} target=${target}${options.category ? ` category=${options.category}` : ''}${options.excludeCategory ? ` excludeCategory=${options.excludeCategory}` : ''}${operation === 'set-one' ? ` file=${options.fileLocation}:${options.filePath}` : ''}${operation === 'batch' ? ` changes=${Array.isArray(options.changes) ? options.changes.length : 0}${typeof options.autoTranslate === 'boolean' ? ` autoTranslate=${options.autoTranslate ? 'on' : 'off'}` : ''}` : ''}${options.skipChanged ? ' skipChanged=true' : ''} main=${String(t.mainPid)} host=${String(t.hostPid)} exe=${t.exe} port=${String(handoff.port)}`)

    // 注意：不能直接 detached 启动 powershell.exe —— Windows PowerShell 5.1
    // 在无控制台父进程下会立即静默退出。改为 detached 启动 Electron-node 助手，
    // 由助手以非 detached 方式运行 PowerShell（做法与 dsh-desktop-power-menu 一致）。
    const ps = spawn(process.execPath, [HELPER, handoffPath], {
      detached: true,
      stdio: 'ignore',
      windowsHide: true,
      cwd: HERE,
      env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' },
    })
    ps.on('error', (error) => {
      note(`apply helper spawn error: ${String(error?.message ?? error)}`)
      pending = null
    })
    ps.unref()
    note(`apply helper pid=${String(ps.pid)} handoff=${handoffPath}`)
    return {
      ok: true,
      status: 202,
      operation,
      message: operation === 'set-one'
        ? '即将退出 DSH，由助手校验并切换该项；完成后会自动重新启动 DSH。'
        : operation === 'batch'
          ? `即将退出 DSH，由助手一次应用 ${Array.isArray(options.changes) ? options.changes.length : 0} 项开关修改${typeof options.autoTranslate === 'boolean' ? (options.autoTranslate ? '，并开启自动检测并翻译（重启后将接管所有第三方插件说明，翻译应用完成后可能需要再次重启）' : '，并关闭自动检测并翻译、还原自动译文') : ''}；完成后会自动重新启动 DSH。`
        : operation === 'auto-apply'
          ? '自动译文已准备好，即将退出 DSH 并应用；完成后会自动重新启动 DSH。'
          : operation === 'auto-restore'
            ? '即将退出 DSH 并还原自动译文；完成后会自动重新启动 DSH。'
            : '即将退出 DSH，并由 PowerShell 校验、替换文件；完成后会自动重新启动 DSH。',
      logPath: LOG_PATH,
    }
  } catch (error) {
    pending = null
    const message = error instanceof Error ? error.message : String(error)
    note(`schedule failed: ${message}`)
    return { ok: false, status: 500, error: message }
  }
}

/**
 * 批量暂存后的“应用并重启”：一次性校验官方提示词的多个开关修改（可混合开启/关闭），
 * 并可选地在同一次退出/重启中切换自动检测并翻译（关闭会还原自动译文；开启后由新 Host 接管所有第三方插件说明）。
 */
async function handleBatchApply(body, status, ctx) {
  const currentAuto = loadSettings(STATE_DIR).autoTranslate === true
  let desiredAuto = currentAuto
  if (Object.prototype.hasOwnProperty.call(body, 'autoTranslate')) {
    if (typeof body.autoTranslate !== 'boolean') return { status: 400, body: { ok: false, error: 'autoTranslate 必须是布尔值。' } }
    desiredAuto = body.autoTranslate
  }
  const autoChanged = desiredAuto !== currentAuto
  if (body.changes.length > 2000) return { status: 400, body: { ok: false, error: '单次最多批量提交 2000 项开关修改。' } }
  const normalized = []
  const seen = new Set()
  const officialFiles = Array.isArray(status.groups?.official?.files) ? status.groups.official.files : []
  for (const raw of body.changes) {
    if (!raw || typeof raw !== 'object') return { status: 400, body: { ok: false, error: 'changes 的每一项必须是对象。' } }
    const { location, path: itemPath, target } = raw
    if ((location !== 'asar' && location !== 'profile') || typeof itemPath !== 'string' || !itemPath || (target !== 'zh' && target !== 'source')) {
      return { status: 400, body: { ok: false, error: '每一项修改需要 location=asar|profile、path 与 target=zh|source。' } }
    }
    const key = location + '\0' + itemPath
    if (seen.has(key)) return { status: 400, body: { ok: false, error: `同一文件在本次提交中出现多次：${itemPath}` } }
    seen.add(key)
    const entry = officialFiles.find((f) => f.location === location && f.path === itemPath)
    if (!entry || entry.origin === 'auto' || entry.toggleable === false) {
      return { status: 409, body: { ok: false, error: `只能批量切换已列出的官方提示词；旧版第三方硬编码开关已移除：${itemPath}` } }
    }
    const label = entry.label || itemPath
    if (entry.state === 'missing') return { status: 409, body: { ok: false, error: `该文件缺失，无法切换：${label}` } }
    if (entry.state === 'changed') return { status: 409, body: { ok: false, error: `「${label}」已变化（与内置原版和译文都不一致），无法切换；可等待插件更新或在整组开关中跳过它。` } }
    if (entry.state === target || (target === 'zh' && entry.state === 'source' && entry.identical)) continue
    normalized.push({ location, path: itemPath, target })
  }
  if (normalized.length === 0 && !autoChanged) {
    return { status: 200, body: { ok: true, already: true, operation: 'batch', changed: 0, message: '没有需要应用的修改：所有开关已经是目标状态。' } }
  }
  if (normalized.length === 0) return applyAutoSetting(desiredAuto, ctx, 'batch')
  const result = schedule({
    operation: 'batch', group: 'official', target: 'mixed', changes: normalized,
    ...(autoChanged ? { autoTranslate: desiredAuto } : {}),
  }, ctx)
  return { status: result.status ?? 500, body: result }
}

function handleApply(ctx) {
  return async (request) => {
    let body
    try {
      const text = await request.text()
      body = text ? JSON.parse(text) : {}
    } catch {
      return jsonResponse({ ok: false, error: '请求体不是合法 JSON。' }, 400)
    }
    if (pending !== null) {
      return jsonResponse({ ok: false, error: `已有切换操作正在进行：${pending}` }, 409)
    }

    // 预检：在退出 DSH 之前确认可以安全替换，避免白白退出。
    const status = await computeStatus()
    if (!status.ok) {
      return jsonResponse({ ok: false, error: `无法读取当前状态：${status.error}` }, 500)
    }
    if (body && Array.isArray(body.changes)) {
      const result = await handleBatchApply(body, status, ctx)
      return jsonResponse(result.body, result.status ?? 500)
    }
    const target = body?.target
    if (target !== 'zh' && target !== 'source') {
      return jsonResponse({ ok: false, error: 'target 只能是 zh 或 source。' }, 400)
    }

    // ---- 单个提示词开关 ----
    if (body && (Object.prototype.hasOwnProperty.call(body, 'location') || Object.prototype.hasOwnProperty.call(body, 'path'))) {
      const location = body.location
      const itemPath = body.path
      if ((location !== 'asar' && location !== 'profile') || typeof itemPath !== 'string' || !itemPath) {
        return jsonResponse({ ok: false, error: '单独切换需要 location=asar|profile 与 path。' }, 400)
      }
      let entry = null
      let groupId = null
      for (const [gid, g] of Object.entries(status.groups || {})) {
        const found = (g.files || []).find((f) => f.location === location && f.path === itemPath)
        if (found) { entry = found; groupId = gid; break }
      }
      if (!entry) return jsonResponse({ ok: false, error: '清单中没有这个文件。' }, 404)
      const label = entry.label || entry.path
      if (entry.origin === 'auto' || entry.toggleable === false) {
        return jsonResponse({ ok: false, error: `「${label}」由“自动检测并翻译”自动管理，请使用该开关统一开启或关闭。` }, 409)
      }
      if (entry.state === 'missing') return jsonResponse({ ok: false, error: `该文件缺失，无法切换：${label}` }, 409)
      if (entry.state === 'changed') {
        return jsonResponse({ ok: false, error: `「${label}」已变化（与内置原版和译文都不一致），无法单独切换；可等待插件更新或在全局开关中跳过它。` }, 409)
      }
      if (entry.state === target || (target === 'zh' && entry.state === 'source' && entry.identical)) {
        return jsonResponse({ ok: true, already: true, message: target === 'zh' ? `「${label}」已经是中文，无需更改。` : `「${label}」已经是原版，无需更改。` })
      }
      const result = schedule({ operation: 'set-one', group: groupId, target, fileLocation: location, filePath: itemPath }, ctx)
      return jsonResponse(result, result.status ?? 500)
    }

    // ---- 分组全局开关 ----
    const group = body?.group
    if (group !== 'official' && group !== 'third-party') {
      return jsonResponse({ ok: false, error: 'group 只能是 official 或 third-party。' }, 400)
    }
    const g = status.groups?.[group]
    if (!g) return jsonResponse({ ok: false, error: `状态中没有分组 ${group}。` }, 500)
    const rawCategory = body?.category
    if (rawCategory !== undefined && rawCategory !== null && typeof rawCategory !== 'string') {
      return jsonResponse({ ok: false, error: 'category 必须是字符串。' }, 400)
    }
    const requestedCategory = typeof rawCategory === 'string' && rawCategory ? rawCategory : null
    // 官方主开关（“官方提示词中文化”）只覆盖核心官方提示词，排除选装的“子智能体工具与连接器”分类；
    // 该分类通过 { group:'official', category:'subagent-connectors' } 使用自己的“全部开启”开关。
    const excludeCategory = !requestedCategory && group === 'official' ? OPTIONAL_OFFICIAL_CATEGORY : null
    let files = Array.isArray(g.files) ? g.files : []
    if (requestedCategory) {
      if (!g.categories || !Object.prototype.hasOwnProperty.call(g.categories, requestedCategory)) {
        return jsonResponse({ ok: false, error: `状态中没有分类 ${requestedCategory}。` }, 400)
      }
      files = files.filter((f) => f.category === requestedCategory)
    } else if (excludeCategory) {
      files = files.filter((f) => f.category !== excludeCategory)
    }
    const counts = { zh: 0, source: 0, previous: 0, changed: 0, missing: 0 }
    for (const f of files) if (Object.prototype.hasOwnProperty.call(counts, f.state)) counts[f.state]++
    // 可应用：不是目标状态、不是 changed/missing，且不是「译文与原版相同」的源文件。
    const needChange = files.filter((f) => f.state !== target && f.state !== 'changed' && f.state !== 'missing' &&
      !(target === 'zh' && f.state === 'source' && f.identical))
    const skipFiles = files.filter((f) => f.state === 'changed' || f.state === 'missing')
    const changedCount = counts.changed || 0
    const missingCount = counts.missing || 0
    if (needChange.length === 0) {
      const message = skipFiles.length > 0
        ? `没有可应用的文件：${changedCount} 个已变化、${missingCount} 个缺失的文件保持不变。`
        : (target === 'zh' ? `该${requestedCategory ? '分类' : '分组'}已经全部中文化，无需更改。` : `该${requestedCategory ? '分类' : '分组'}已经全部是原版，无需更改。`)
      return jsonResponse({ ok: true, already: true, message, skippedChanged: changedCount, skippedMissing: missingCount })
    }
    if (skipFiles.length > 0 && body.skipChanged !== true) {
      // 不直接退出：把不一致的文件交给用户决定是否跳过。确认后客户端会带 skipChanged:true 再次请求。
      const verb = target === 'zh' ? '中文化' : '还原为原版'
      return jsonResponse({
        ok: true,
        needsConfirm: true,
        group,
        category: requestedCategory,
        excludeCategory,
        target,
        applyCount: needChange.length,
        skipCount: skipFiles.length,
        skippedChanged: changedCount,
        skippedMissing: missingCount,
        counts,
        skippedFiles: skipFiles.map((f) => ({ location: f.location, path: f.path, label: f.label || f.path, category: f.category, state: f.state })),
        message: `检测到 ${changedCount} 个已变化、${missingCount} 个缺失的文件与内置数据不一致。是否跳过这些文件，将其余 ${needChange.length} 个文件${verb}？`,
      })
    }
    const result = schedule({
      operation: 'set',
      group,
      ...(requestedCategory ? { category: requestedCategory } : {}),
      ...(excludeCategory ? { excludeCategory } : {}),
      target,
      skipChanged: body.skipChanged === true,
      disableAuto: group === 'third-party' && target === 'source',
    }, ctx)
    return jsonResponse(result, result.status ?? 500)
  }
}

// ---------- 自动检测并翻译（Host 后台任务） ----------

function translatableKeys(candidates) {
  const keys = new Map()
  for (const c of candidates || []) {
    for (const part of c.parts || []) {
      if (part.type === 'tr' && !keys.has(part.key)) keys.set(part.key, part.text)
    }
  }
  return keys
}

/** 优先使用 DSH 自带 translator（沿用它的代理/超时配置）；没有该服务时退回匿名端点。 */
function makeHostTranslator(ctx) {
  const svc = lookup(ctx, 'translator')
  if (svc && typeof svc.resolve === 'function' && typeof svc.translate === 'function') {
    return async (text) => {
      let lastError = null
      for (const provider of ['bing', 'google']) {
        try {
          const spec = svc.resolve({ text, targetLanguage: 'zh-CN', sourceLanguage: 'en', provider })
          const out = await svc.translate(spec, AbortSignal.timeout(16000))
          if (acceptableTranslation(text, out)) return { text: String(out).trim(), provider: 'dsh-translator:' + provider }
          lastError = new Error(provider + ' 返回的译文未通过校验')
        } catch (error) {
          lastError = error
        }
      }
      throw lastError || new Error('DSH 翻译服务不可用')
    }
  }
  return async (text) => {
    const r = await anonymousTranslate(text)
    return { text: r.text.trim(), provider: 'anonymous:' + r.provider }
  }
}

/**
 * 一个自动翻译周期：扫描 → 补翻缺失片段（写入缓存）→ 如有完整译文则自动应用并重启。
 * 关闭自动开关后若已有自动译文写入，则调度还原。任何失败只记录状态，不抛出到 Host。
 */
async function runAutoCycle(reason, ctx) {
  if (autoRunning || disposed) return
  autoRunning = true
  const startedAt = new Date().toISOString()
  try {
    // 旧版硬编码第三方精翻先迁移成自动翻译记录，统一由自动翻译决定还原或继续管理。
    migrateLegacyThirdParty({ profileDir: PROFILE, dataDir: DATA, stateDir: STATE_DIR })
    const enabled = loadSettings(STATE_DIR).autoTranslate
    if (!enabled) {
      const count = Object.keys(loadApplied(STATE_DIR).files || {}).length
      if (count > 0 && pending === null) {
        writeAutoState(STATE_DIR, {
          phase: 'restoring', reason, found: 0, totalSegments: 0, translatedSegments: 0, pendingSegments: 0,
          failedSegments: 0, appliedFiles: count, startedAt, lastError: '',
          message: '自动翻译已关闭，正在还原由自动翻译修改的第三方插件文件并重启 DSH…',
        })
        const res = schedule({ operation: 'auto-restore', group: 'third-party', target: 'source' }, ctx)
        if (!res.ok) {
          const message = res.error || '无法启动自动译文还原'
          note('auto-restore schedule failed: ' + message)
          writeAutoState(STATE_DIR, { phase: 'error', reason, message, lastError: message })
        }
      } else if (count === 0 && readAutoState(STATE_DIR).phase !== 'off') {
        writeAutoState(STATE_DIR, { phase: 'off', reason, found: 0, totalSegments: 0, translatedSegments: 0, pendingSegments: 0, failedSegments: 0, appliedFiles: 0, message: '', lastError: '' })
      }
      return
    }
    if (pending !== null) return
    writeAutoState(STATE_DIR, {
      phase: 'scanning', reason, found: 0, totalSegments: 0, translatedSegments: 0, pendingSegments: 0,
      failedSegments: 0, appliedFiles: 0, startedAt, lastError: '', message: '正在检测所有第三方插件说明…',
    })
    const scan = scanCandidates({ profileDir: PROFILE, dataDir: DATA })
    const cache = loadCache(STATE_DIR)
    const keys = translatableKeys(scan.candidates)
    const total = keys.size
    const pendingBefore = pendingSegments(scan.candidates, cache)
    if (total === 0) {
      const appliedState = loadApplied(STATE_DIR)
      const appliedFiles = Object.keys(appliedState.files || {}).length
      const appliedItems = Object.values(appliedState.files || {}).reduce((n, rec) => n + (Number(rec && rec.items) || 0), 0)
      writeAutoState(STATE_DIR, {
        phase: 'idle', reason, found: 0, totalSegments: 0, translatedSegments: 0, pendingSegments: 0,
        failedSegments: 0, appliedFiles: 0, startedAt, lastError: '',
        message: appliedFiles > 0
          ? `当前已安装的第三方插件中，可自动翻译的说明均已处理（已应用 ${appliedItems} 条译文，${appliedFiles} 个文件）。`
          : '未发现需要自动翻译的第三方插件说明。',
      })
      return
    }
    if (pendingBefore.length > 0) {
      let cachedNow = 0
      for (const key of keys.keys()) if (cache.segments[key]) cachedNow++
      writeAutoState(STATE_DIR, {
        phase: 'translating', reason, found: scan.candidates.length, totalSegments: total, translatedSegments: cachedNow,
        pendingSegments: pendingBefore.length, failedSegments: 0, appliedFiles: 0, startedAt, lastError: '',
        message: `正在自动翻译${scan.report.plugins.filter((p) => p.candidates > 0).map((p) => p.name).join('、') || '第三方插件'} 的说明（${cachedNow}/${total} 个片段已完成，${pendingBefore.length} 个待翻译）…`,
      })
      const translate = makeHostTranslator(ctx)
      const queue = pendingBefore.slice(0, MAX_SEGMENTS_PER_CYCLE)
      let cursor = 0
      let done = 0
      let failedNotes = 0
      const worker = async () => {
        while (true) {
          if (!loadSettings(STATE_DIR).autoTranslate) return
          if (cursor >= queue.length) return
          const item = queue[cursor++]
          try {
            const out = await translate(item.text)
            if (!acceptableTranslation(item.text, out.text)) throw new Error('返回的译文未通过中文校验')
            cache.segments[item.key] = { source: item.text, zh: out.text.trim(), provider: out.provider || 'unknown', at: new Date().toISOString() }
            delete cache.failures[item.key]
          } catch (error) {
            cache.failures[item.key] = { source: item.text.slice(0, 200), error: failureMessage(error), at: new Date().toISOString() }
            if (failedNotes < 8) { failedNotes++; note(`auto-translate failed key=${item.key.slice(0, 8)}: ${failureMessage(error)}`) }
          }
          done++
          if (done % 3 === 0) saveCache(STATE_DIR, cache)
        }
      }
      await Promise.all([worker(), worker()])
      saveCache(STATE_DIR, cache)
    }
    if (!loadSettings(STATE_DIR).autoTranslate) return
    const cached = [...keys.keys()].filter((key) => Boolean(cache.segments[key])).length
    const pendingAfter = pendingSegments(scan.candidates, cache)
    const failed = [...keys.keys()].filter((key) => !cache.segments[key] && cache.failures[key]).length
    const baseState = { reason, found: scan.candidates.length, totalSegments: total, translatedSegments: cached, pendingSegments: pendingAfter.length, failedSegments: failed, startedAt }
    const rewrites = buildRewrites(PROFILE, scan.candidates, cache)
    if (rewrites.length > 0 && !disposed) {
      const items = rewrites.reduce((n, rw) => n + rw.items.length, 0)
      writeAutoState(STATE_DIR, {
        ...baseState, phase: 'applying', appliedFiles: 0, lastError: '',
        message: `已翻译 ${cached}/${total} 个片段；已准备好 ${items} 条译文（${rewrites.length} 个文件），正在退出 DSH 自动应用并重启…`,
      })
      const res = schedule({ operation: 'auto-apply', group: 'third-party', target: 'zh' }, ctx)
      if (!res.ok) {
        const message = res.error || '无法启动自动应用'
        note('auto-apply schedule failed: ' + message)
        writeAutoState(STATE_DIR, { ...baseState, phase: 'error', message, lastError: message })
      }
      return
    }
    if (failed > 0 || pendingAfter.length > 0) {
      writeAutoState(STATE_DIR, {
        ...baseState, phase: 'error', appliedFiles: 0,
        message: `已翻译 ${cached}/${total} 个片段，仍有 ${pendingAfter.length} 个片段待处理（失败 ${failed} 个）。已缓存的译文会保留；请检查网络或翻译服务，稍后重试或重启 DSH。`,
        lastError: '部分片段未能翻译（网络或翻译服务不可用）',
      })
    } else {
      writeAutoState(STATE_DIR, {
        ...baseState, phase: 'idle', appliedFiles: 0, lastError: '',
        message: `自动检测完成：已检测 ${scan.candidates.length} 条说明并全部翻译缓存，当前没有待应用的变更。`,
      })
    }
  } catch (error) {
    const message = failureMessage(error)
    note(`auto-translate cycle error: ${message}`)
    try { writeAutoState(STATE_DIR, { phase: 'error', reason, message, lastError: message }) } catch { /* ignore */ }
  } finally {
    autoRunning = false
  }
}

/** 切换自动检测并翻译设置；启用/关闭及其还原语义统一在这里实现（/auto 与批量 /apply 共用）。 */
async function applyAutoSetting(enabled, ctx, reason = 'toggle') {
  if (enabled) {
    if (desktopTarget() === null) {
      return { status: 409, body: { ok: false, error: '仅支持 DeepSeek Harness 桌面版；无法自动退出并重启 DSH。' } }
    }
    saveSettings(STATE_DIR, { autoTranslate: true })
    note(`auto-translate enabled (${reason})`)
    if (!autoRunning) {
      setTimeout(() => { runAutoCycle(reason === 'batch' ? 'batch-enabled' : 'enabled', ctx).catch(() => {}) }, 200)
    }
    return {
      status: 200,
      body: {
        ok: true, enabled: true,
        message: '已开启“自动检测并翻译”：所有第三方插件说明（包括旧版内置精翻覆盖的插件）统一由自动检测、翻译并应用接管；同时，任意第三方 MCP 服务或第三方插件在运行时注入到系统提示词的内容会按需自动翻译并在内存中生效（无需重启或逐个适配）。',
      },
    }
  }
  saveSettings(STATE_DIR, { autoTranslate: false })
  note(`auto-translate disabled (${reason})`)
  const count = Object.keys(loadApplied(STATE_DIR).files || {}).length
  if (count > 0) {
    if (pending !== null) {
      return { status: 200, body: { ok: true, enabled: false, pending: true, message: '已关闭“自动检测并翻译”；已有操作正在进行，重启后会自动还原自动译文。' } }
    }
    writeAutoState(STATE_DIR, {
      phase: 'restoring', reason: 'disabled', found: 0, totalSegments: 0, translatedSegments: 0, pendingSegments: 0,
      failedSegments: 0, appliedFiles: count, startedAt: new Date().toISOString(), lastError: '',
      message: '自动翻译已关闭，正在退出 DSH 并还原自动译文…',
    })
    const res = schedule({ operation: 'auto-restore', group: 'third-party', target: 'source' }, ctx)
    if (res.ok) return { status: 200, body: { ok: true, enabled: false, applying: true, operation: 'auto-restore', message: '已关闭“自动检测并翻译”，正在退出 DSH 并还原由自动翻译修改的文件，完成后自动重启。' } }
    return { status: res.status || 500, body: { ok: false, error: res.error || '无法启动自动译文还原' } }
  }
  writeAutoState(STATE_DIR, { phase: 'off', reason: 'disabled', found: 0, totalSegments: 0, translatedSegments: 0, pendingSegments: 0, failedSegments: 0, appliedFiles: 0, message: '', lastError: '' })
  return { status: 200, body: { ok: true, enabled: false, message: '已关闭“自动检测并翻译”；已缓存的译文保留，重新开启后可直接复用，不会再次联网翻译。' } }
}

function handleAuto(ctx) {
  return async (request) => {
    let body
    try {
      const text = await request.text()
      body = text ? JSON.parse(text) : {}
    } catch {
      return jsonResponse({ ok: false, error: '请求体不是合法 JSON。' }, 400)
    }
    if (typeof body?.enabled !== 'boolean') return jsonResponse({ ok: false, error: '需要布尔值 enabled。' }, 400)
    const result = await applyAutoSetting(body.enabled, ctx)
    return jsonResponse(result.body, result.status ?? 500)
  }
}

function selectContent(request) {
  let url
  try {
    url = new URL(request.url, 'http://localhost')
  } catch {
    return { ok: false, status: 400, error: '无法解析请求 URL。' }
  }
  const location = url.searchParams.get('location')
  const p = url.searchParams.get('path')
  const side = url.searchParams.get('side')
  if ((location !== 'asar' && location !== 'profile') || !p || (side !== 'source' && side !== 'zh')) {
    return { ok: false, status: 400, error: '参数需要 location=asar|profile、path=...、side=source|zh。' }
  }
  let manifest
  try {
    manifest = loadManifest()
  } catch (error) {
    return { ok: false, status: 500, error: `读取 manifest 失败：${String(error?.message ?? error)}` }
  }
  const item = manifest.files.find((f) => f.location === location && f.path === p)
  if (!item) {
    // 自动检测并翻译写入的说明不在静态 manifest 中：原文来自自动备份，译文来自当前插件文件。
    if (location === 'profile') {
      const auto = autoEntryContent({ profileDir: PROFILE, stateDir: STATE_DIR, path: p, side })
      if (auto) return { ok: true, text: auto.text, side, label: auto.label }
    }
    return { ok: false, status: 404, error: '清单中没有这个文件。' }
  }
  if (item.group === 'third-party') {
    // 第三方内置条目必须是当前已安装插件里实际存在的文件；已卸载插件的打包数据不再对外展示。
    const pluginInstalled = listThirdPartyPlugins(PROFILE).some((plugin) => item.path.startsWith(plugin.rel + '/'))
    const existsInProfile = location === 'profile' && existsSync(join(PROFILE, ...p.split('/')))
    if (!pluginInstalled || !existsInProfile) return { ok: false, status: 404, error: '该第三方插件未安装，或对应说明文件已不存在。' }
  }
  try {
    if (isContentAddressedManifest(manifest)) {
      // 内容寻址存储：按清单哈希从共享 blob 读取原文/译文并校验，不访问旧的按路径目录。
      const digest = side === 'zh' ? item.sha256 : item.sourceSha256
      const text = readBlob(DATA, manifest, digest).toString('utf8')
      return { ok: true, text, side, label: item.label }
    }
    const filePath = join(DATA, side === 'zh' ? 'files' : 'source', location, ...p.split('/'))
    if (!existsSync(filePath)) return { ok: false, status: 404, error: `内容文件不存在：${filePath}` }
    const text = readFileSync(filePath, 'utf8')
    return { ok: true, text, side, label: item.label }
  } catch (error) {
    return { ok: false, status: 500, error: `读取内容失败：${String(error?.message ?? error)}` }
  }
}

export function apply(ctx, config) {
  const experimentalSettings = createExperimentalSettings(STATE_DIR)
  // 提示词注入直接使用 dsh-zh-yayan@1.2.4 源码（src/prompt-injection/dsh-zh-yayan/index.js）。
  // 引擎每次事件读取最新热设置；默认沿用上游推荐配置（总开关 on、auto、stream、3、3），用户关闭并保存后透传。
  try {
    applyPromptInjection(ctx, () => experimentalSettings.get())
  } catch (error) {
    note('prompt-injection install failed: ' + failureMessage(error))
  }
  // 运行时注入层：不依赖磁盘补丁，也不要求某个第三方插件/ MCP 服务已安装。
  // 只挂 systemPrompt 组装瀑布；没有第三方注入时每段都原样返回，对官方与无 REA 环境零影响。
  try {
    const runtimeTranslator = createRuntimeTranslator({
      dataDir: DATA,
      stateDir: STATE_DIR,
      autoEnabled: () => Boolean(loadSettings(STATE_DIR).autoTranslate),
      getThirdPartyNames: () => thirdPartyNamesFromPlugins(listThirdPartyPlugins(PROFILE)),
      translate: makeHostTranslator(ctx),
    })
    ctx.inject(['systemPrompt'], (inner) => {
      inner.on('system-prompt/assemble', async (_assembly, _context, next) => {
        const presentation = await next()
        try {
          return await runtimeTranslator.rewritePresentation(presentation)
        } catch (error) {
          note('runtime-translate failed: ' + failureMessage(error))
          return presentation
        }
      })
    })
  } catch (error) {
    note('runtime-translate install failed: ' + failureMessage(error))
  }

  const connection = ctx.connection
  if (connection === null || typeof connection !== 'object' || typeof connection.fetch?.register !== 'function') {
    note('connection.fetch.register 不可用，插件路由未安装')
    return
  }

  const route = (path, methods, handler) => {
    ctx.effect(() => connection.fetch.register({
      path: `${BASE}/${path}`,
      methods,
      ...(methods.includes('POST') ? { requestBody: 'buffered' } : {}),
      fetch: async (request) => {
        try {
          return await handler(request)
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error)
          note(`${path} failed: ${message}`)
          return jsonResponse({ ok: false, error: message }, 500)
        }
      },
    }), `dsh-cot-cn-constraint: ${path} route`)
  }

  route('status', ['GET'], async () => {
    const status = await computeStatus()
    if (!status.ok) return jsonResponse(status, 500)
    return jsonResponse({
      ...status,
      desktop: desktopTarget() !== null,
      pending,
    })
  })

  // 本插件自有热设置（保存在状态目录的 ui-settings.json），由设置面板读写，修改即时生效。
  route('settings', ['GET', 'POST'], async (request) => {
    if (request.method === 'GET') {
      note('experimental settings read')
      return jsonResponse({ ok: true, settings: experimentalSettings.get() })
    }
    let body
    try { body = await request.json() } catch { return jsonResponse({ ok: false, error: '请求体必须是 JSON。' }, 400) }
    if (!body || typeof body !== 'object' || typeof body.field !== 'string') return jsonResponse({ ok: false, error: '缺少设置字段。' }, 400)
    try {
      const settings = experimentalSettings.set(body.field, body.value)
      note(`experimental setting ${body.field}=${String(settings[body.field])}`)
      return jsonResponse({ ok: true, settings })
    } catch (error) {
      return jsonResponse({ ok: false, error: String(error?.message ?? error) }, 400)
    }
  })

  // 语言统计页签位置由宿主侧实际安装情况决定；客户端注册 conversation.view 前读取。
  route('placement', ['GET'], async () => {
    const dshContextInstalled = isExternalDshContextInstalled(PROFILE)
    return jsonResponse({
      ok: true,
      dshContextInstalled,
      languageStatsOrder: dshContextInstalled ? 19 : 11,
      referenceOrders: { chat: 0, trajectory: 10, dshContext: dshContextInstalled ? 20 : null },
    })
  })

  route('catalog', ['GET'], async () => {
    try {
      const catalog = JSON.parse(readFileSync(join(DATA, 'catalog.json'), 'utf8'))
      // 第三方分组是动态视图：只列当前已安装插件中实际存在的内置条目和自动翻译条目。
      const { group } = buildThirdPartyCatalog({ catalog, profileDir: PROFILE, dataDir: DATA, stateDir: STATE_DIR })
      const groups = (catalog.groups || []).map((g) => (g.id === 'third-party' ? group : g))
      if (!groups.some((g) => g.id === 'third-party')) groups.push(group)
      return jsonResponse({ ok: true, catalog: { ...catalog, groups } })
    } catch (error) {
      return jsonResponse({ ok: false, error: `读取内容清单失败：${String(error?.message ?? error)}` }, 500)
    }
  })

  route('content', ['GET'], async (request) => {
    const result = selectContent(request)
    if (!result.ok) return jsonResponse({ ok: false, error: result.error }, result.status ?? 500)
    return jsonResponse(result)
  })

  route('log', ['GET'], async () => {
    return jsonResponse({
      ok: true,
      log: readLogTail(),
      result: readLastResult(),
      stateDir: STATE_DIR,
    })
  })

  route('apply', ['POST'], handleApply(ctx))
  route('auto', ['POST'], handleAuto(ctx))

  // 字符语言统计：仅从原始会话事件计算每步/每轮的计数、占比和变化，不返回或保存正文。
  const langStatsCache = new Map()
  route('lang-stats', ['POST'], async (request) => {
    let body
    try { body = await request.json() } catch { return jsonResponse({ ok: false, error: '请求体必须是 JSON。' }, 400) }
    const sessionId = body && typeof body === 'object' ? body.sessionId : undefined
    const scope = body && typeof body === 'object' && body.scope !== undefined ? body.scope : 'reasoning'
    if (typeof sessionId !== 'string' || sessionId.trim() === '') return jsonResponse({ ok: false, error: '缺少 sessionId。' }, 400)
    if (!CHAR_SCOPES.includes(scope)) return jsonResponse({ ok: false, error: 'scope 必须是 reasoning、reply、toolArgs 或 all。' }, 400)
    const query = lookup(ctx, 'sessionQuery')
    const observe = typeof query?.observeSession === 'function' ? query.observeSession.bind(query) : null
    if (observe === null) return jsonResponse({ ok: false, error: '当前宿主未提供 sessionQuery.observeSession，无法读取会话事件。' }, 503)
    const observation = await observe(sessionId, { projectionMode: 'none' })
    try {
      const events = observation?.events
      if (!Array.isArray(events)) return jsonResponse({ ok: false, error: '无法读取该会话的事件。' }, 404)
      const lastSeq = events.length > 0 && typeof events.at(-1)?.seq === 'number' ? events.at(-1).seq : null
      const stamp = `${typeof observation.revision === 'string' ? observation.revision : ''}|${events.length}|${lastSeq}`
      const cacheKey = `${sessionId}|${scope}`
      let hit = langStatsCache.get(cacheKey)
      if (hit && hit.stamp === stamp) {
        langStatsCache.delete(cacheKey)
        langStatsCache.set(cacheKey, hit)
      } else {
        const stats = computeLanguageStats(events, { scope })
        hit = { stamp, stats }
        langStatsCache.set(cacheKey, hit)
        while (langStatsCache.size > 8) langStatsCache.delete(langStatsCache.keys().next().value)
      }
      return jsonResponse({ ok: true, stats: { ...hit.stats, generatedAt: new Date().toISOString() } })
    } finally {
      try { observation?.[Symbol.dispose]?.() } catch { /* 观察句柄释放失败不影响已完成的响应 */ }
    }
  })

  note(`routes ready; desktop=${desktopTarget() !== null}; data=${DATA}`)

  // 新进程启动：上一次进程在自动任务中途退出留下的过渡态不再代表正在运行。
  try {
    const previousAuto = readAutoState(STATE_DIR)
    if (['scanning', 'translating', 'applying', 'restoring'].includes(previousAuto.phase)) {
      writeAutoState(STATE_DIR, { phase: loadSettings(STATE_DIR).autoTranslate ? 'idle' : 'off', message: '', lastError: '' })
    }
  } catch { /* 状态文件不可读不影响启动 */ }

  // 每次 Host 启动后检查一次：自动开关打开时补翻新安装/更新的第三方插件；关闭时还原残留的自动译文。
  ctx.effect(() => {
    const timer = setTimeout(() => {
      if (autoBootTimer === timer) autoBootTimer = null
      runAutoCycle('startup', ctx).catch((error) => note(`auto boot error: ${String(error?.message ?? error)}`))
    }, AUTO_BOOT_DELAY_MS)
    if (typeof timer.unref === 'function') timer.unref()
    autoBootTimer = timer
    return () => {
      disposed = true
      if (autoBootTimer === timer) autoBootTimer = null
      clearTimeout(timer)
    }
  }, 'dsh-cot-cn-constraint: auto-translate boot check')
}

export default { name, inject, apply }
