/**
 * dsh-cot-cn-constraint — 脱离 DSH 的启动助手（Electron node 模式）。
 *
 * 为什么需要它：在无控制台的 Host 进程里以 detached 方式启动
 * powershell.exe 时，Windows PowerShell 5.1 会立即静默退出（连脚本都没执行）。
 * 所以改为：Host 以 detached 方式启动本脚本（Electron 可执行文件的
 * ELECTRON_RUN_AS_NODE 模式），再由本脚本以非 detached 方式启动 PowerShell，
 * 执行 apply.ps1（优雅关闭 DSH → 校验替换 → 重新拉起 DSH）。
 *
 * 用法：node helper.cjs <handoff.json>
 */
'use strict'

const { spawnSync } = require('node:child_process')
const { appendFileSync, existsSync, mkdirSync } = require('node:fs')
const { homedir } = require('node:os')
const { join } = require('node:path')

const HERE = __dirname
const PS1 = join(HERE, 'apply.ps1')
const STATE_DIR = join(homedir(), '.dsh', 'dsh-cot-cn-constraint')
const LOG_PATH = join(STATE_DIR, 'apply.log')

function note(line) {
  try {
    mkdirSync(STATE_DIR, { recursive: true })
    appendFileSync(LOG_PATH, `[${new Date().toISOString()}] helper: ${line}\n`, 'utf8')
  } catch {
    /* 诊断日志不应破坏操作 */
  }
}

const handoffPath = process.argv[2]
if (!handoffPath) {
  note('missing handoff path')
  process.exit(2)
}
if (!existsSync(PS1)) {
  note(`apply.ps1 not found: ${PS1}`)
  process.exit(2)
}

try {
  note(`starting apply.ps1 for ${handoffPath}`)
  const r = spawnSync('powershell.exe', [
    '-NoProfile',
    '-NonInteractive',
    '-ExecutionPolicy', 'Bypass',
    '-WindowStyle', 'Hidden',
    '-File', PS1,
    handoffPath,
  ], {
    cwd: HERE,
    stdio: 'ignore',
    windowsHide: true,
    timeout: 15 * 60 * 1000,
  })
  note(`apply.ps1 finished status=${String(r.status)} signal=${String(r.signal)} error=${r.error ? r.error.message : ''}`)
  process.exit(0)
} catch (error) {
  note(`helper error: ${String(error?.message ?? error)}`)
  process.exit(1)
}
