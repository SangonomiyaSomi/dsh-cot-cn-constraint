/**
 * dsh-cot-cn-constraint — Host 半部分。
 *
 * 对外暴露本机 HTTP API（仅同源）：
 *   GET  /api/dsh-cot-cn-constraint/status
 *   GET  /api/dsh-cot-cn-constraint/catalog
 *   GET  /api/dsh-cot-cn-constraint/content?location=..&path=..&side=source|zh
 *   GET  /api/dsh-cot-cn-constraint/log
 *   POST /api/dsh-cot-cn-constraint/apply   { group, target }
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

export const name = 'dsh-cot-cn-constraint'
export const inject = ['connection']

const HERE = dirname(fileURLToPath(import.meta.url))
const ROOT = dirname(HERE)
const APPLY = join(HERE, 'apply.mjs')
const PS1 = join(HERE, 'apply.ps1')
const HELPER = join(HERE, 'helper.cjs')
const BASE = '/api/dsh-cot-cn-constraint'
const DATA = join(ROOT, 'data')
const STATE_DIR = join(homedir(), '.dsh', 'dsh-cot-cn-constraint')
const LOG_PATH = join(STATE_DIR, 'apply.log')
const RESULT_PATH = join(STATE_DIR, 'last-result.json')

/** 至多一次：一次交接必然结束本进程。 */
let pending = null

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
  const r = await runApply(['--mode', 'status', '--json'])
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

function schedule(group, target, ctx) {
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
  pending = `${group}:${target}`
  try {
    mkdirSync(STATE_DIR, { recursive: true })
    const stamp = new Date().toISOString().replace(/[:.]/gu, '-').slice(0, 23)
    const handoffPath = join(STATE_DIR, `handoff-${stamp}.json`)
    const handoff = {
      mode: 'apply',
      group,
      target,
      pluginRoot: ROOT,
      applyScript: APPLY,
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
    note(`scheduled group=${group} target=${target} main=${String(t.mainPid)} host=${String(t.hostPid)} exe=${t.exe} port=${String(handoff.port)}`)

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
      message: '即将退出 DSH，并由 PowerShell 校验、替换文件；完成后会自动重新启动 DSH。',
      logPath: LOG_PATH,
    }
  } catch (error) {
    pending = null
    const message = error instanceof Error ? error.message : String(error)
    note(`schedule failed: ${message}`)
    return { ok: false, status: 500, error: message }
  }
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
    const group = body?.group
    const target = body?.target
    if (group !== 'official' && group !== 'third-party') {
      return jsonResponse({ ok: false, error: 'group 只能是 official 或 third-party。' }, 400)
    }
    if (target !== 'zh' && target !== 'source') {
      return jsonResponse({ ok: false, error: 'target 只能是 zh 或 source。' }, 400)
    }
    if (pending !== null) {
      return jsonResponse({ ok: false, error: `已有切换操作正在进行：${pending}` }, 409)
    }

    // 预检：在退出 DSH 之前确认可以安全替换，避免白白退出。
    const status = await computeStatus()
    if (!status.ok) {
      return jsonResponse({ ok: false, error: `无法读取当前状态：${status.error}` }, 500)
    }
    const g = status.groups?.[group]
    if (!g) return jsonResponse({ ok: false, error: `状态中没有分组 ${group}。` }, 500)
    const counts = g.counts || {}
    if (counts.missing > 0) {
      return jsonResponse({ ok: false, error: `有 ${counts.missing} 个目标文件缺失，无法替换。请查看状态清单。` }, 409)
    }
    if (counts.changed > 0) {
      return jsonResponse({ ok: false, error: `有 ${counts.changed} 个文件已被外部修改（或 DSH 已更新），无法安全替换。请查看状态清单。` }, 409)
    }
    const total = counts.zh + counts.source + counts.previous + counts.changed + counts.missing
    if (total > 0 && counts[target] === total) {
      return jsonResponse({ ok: true, already: true, message: target === 'zh' ? '该分组已经全部中文化，无需更改。' : '该分组已经全部是原版，无需更改。' })
    }

    const result = schedule(group, target, ctx)
    return jsonResponse(result, result.status ?? 500)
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
  if (!item) return { ok: false, status: 404, error: '清单中没有这个文件。' }
  const filePath = join(DATA, side === 'zh' ? 'files' : 'source', location, ...p.split('/'))
  if (!existsSync(filePath)) return { ok: false, status: 404, error: `内容文件不存在：${filePath}` }
  try {
    const text = readFileSync(filePath, 'utf8')
    return { ok: true, text, side, label: item.label }
  } catch (error) {
    return { ok: false, status: 500, error: `读取内容失败：${String(error?.message ?? error)}` }
  }
}

export function apply(ctx) {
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

  route('catalog', ['GET'], async () => {
    try {
      const catalog = JSON.parse(readFileSync(join(DATA, 'catalog.json'), 'utf8'))
      return jsonResponse({ ok: true, catalog })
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

  note(`routes ready; desktop=${desktopTarget() !== null}; data=${DATA}`)
}

export default { name, inject, apply }
