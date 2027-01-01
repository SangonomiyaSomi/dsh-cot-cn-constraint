// 实验版自有热设置：保存在已有状态目录，避免把新字段塞进 DSH 的 volatile schema 造成热重载冲突。
import fs from 'node:fs'
import path from 'node:path'

export const SETTINGS_FILE_NAME = 'ui-settings.json'

export const DEFAULT_EXPERIMENTAL_SETTINGS = Object.freeze({
  contextTab: 'show',
  languageStatsTab: 'show',
  // 提示词注入的全部设置（含总开关）默认关闭；用户需在「提示词注入」中按需开启。
  promptInjection: 'off',
  trailingReminder: 'off',
  trailingNeutral: 'off',
  correctionBudget: '0',
  tailGuard: 'off',
  adaptiveBudget: 'off',
})

const ALLOWED = {
  contextTab: ['show', 'hide'],
  languageStatsTab: ['show', 'hide'],
  promptInjection: ['on', 'off'],
  trailingReminder: ['stream', 'off'],
  trailingNeutral: ['short', 'full', 'off'],
  tailGuard: ['on', 'off'],
  adaptiveBudget: ['on', 'off'],
}

export const EXPERIMENTAL_SETTING_FIELDS = Object.freeze([...Object.keys(ALLOWED), 'correctionBudget'])

function normalizeBudget(value, fallback = 0) {
  const n = Number(value)
  if (!Number.isFinite(n)) return String(fallback)
  return String(Math.max(0, Math.min(50, Math.round(n))))
}

/** 将不可信输入归一化为白名单设置；未知字段忽略，不接收文本或对象。 */
export function normalizeExperimentalSettings(raw) {
  const src = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}
  const out = { ...DEFAULT_EXPERIMENTAL_SETTINGS }
  for (const [field, allowed] of Object.entries(ALLOWED)) {
    if (typeof src[field] === 'string' && allowed.includes(src[field])) out[field] = src[field]
  }
  out.correctionBudget = normalizeBudget(src.correctionBudget, Number(DEFAULT_EXPERIMENTAL_SETTINGS.correctionBudget))
  return out
}

/** 校验一次单字段热更新；返回归一化值，非法输入抛错。 */
export function normalizeExperimentalSetting(field, value) {
  if (!EXPERIMENTAL_SETTING_FIELDS.includes(field)) throw new Error(`未知的实验设置字段：${String(field)}`)
  if (field === 'correctionBudget') {
    if (typeof value === 'number' && Number.isFinite(value)) return normalizeBudget(value)
    if (typeof value === 'string' && value.trim() !== '' && Number.isFinite(Number(value))) return normalizeBudget(value)
    throw new Error('纠正预算必须是 0–50 的整数')
  }
  if (typeof value !== 'string' || !ALLOWED[field].includes(value)) throw new Error(`字段 ${field} 的值无效`)
  return value
}

export function createExperimentalSettings(stateDir) {
  const file = path.join(stateDir, SETTINGS_FILE_NAME)
  let current = DEFAULT_EXPERIMENTAL_SETTINGS
  try {
    current = normalizeExperimentalSettings(JSON.parse(fs.readFileSync(file, 'utf8')))
  } catch { /* 首次启动、文件不存在或损坏时回退安全默认 */ }
  return {
    file,
    get: () => ({ ...current }),
    /** 合并并原子写回；只写入白名单的短枚举/数字字符串，不保存任何会话文本。 */
    set(field, value) {
      const normalized = normalizeExperimentalSetting(field, value)
      const next = { ...current, [field]: normalized }
      fs.mkdirSync(stateDir, { recursive: true })
      const tmp = `${file}.tmp-${process.pid}-${Date.now()}`
      fs.writeFileSync(tmp, JSON.stringify(next, null, 2) + '\n', 'utf8')
      fs.renameSync(tmp, file)
      current = next
      return { ...current }
    },
  }
}
