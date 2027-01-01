// 本插件自有热设置：保存在状态目录，供提示词注入引擎实时读取；不保存任何会话文本。
// 提示词注入默认沿用上游 dsh-zh-yayan 1.2.4 的推荐设置；每个字段在写入前按白名单/范围归一化。
import fs from 'node:fs'
import path from 'node:path'

export const SETTINGS_FILE_NAME = 'ui-settings.json'

export const DEFAULT_EXPERIMENTAL_SETTINGS = Object.freeze({
  promptInjection: 'on',
  trailingReminder: 'stream',
  trailingNeutral: 'auto',
  maxPerTurn: 3,
  stableAnchorEvery: 3,
})

const ALLOWED = {
  promptInjection: ['on', 'off'],
  trailingReminder: ['stream', 'off'],
  trailingNeutral: ['auto', 'short', 'full', 'off'],
}
const NUMERIC = {
  maxPerTurn: [0, 50],
  stableAnchorEvery: [0, 20],
}

export const EXPERIMENTAL_SETTING_FIELDS = Object.freeze([...Object.keys(ALLOWED), ...Object.keys(NUMERIC)])

function clampInt(value, min, max) {
  return Math.max(min, Math.min(max, Math.round(value)))
}

function normalizeNumber(value, min, max, fallback) {
  if (typeof value === 'number' && Number.isFinite(value)) return clampInt(value, min, max)
  if (typeof value === 'string' && value.trim() !== '' && Number.isFinite(Number(value))) return clampInt(Number(value), min, max)
  return fallback
}

/** 将不可信输入归一化为白名单设置；未知字段忽略，不接收文本或对象。 */
export function normalizeExperimentalSettings(raw) {
  const src = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}
  const out = { ...DEFAULT_EXPERIMENTAL_SETTINGS }
  for (const [field, allowed] of Object.entries(ALLOWED)) {
    if (typeof src[field] === 'string' && allowed.includes(src[field])) out[field] = src[field]
  }
  // 旧版 state 把纠正预算保存为 correctionBudget 字符串；新版直接使用上游的 maxPerTurn。
  const legacyBudget = src.correctionBudget !== undefined && src.maxPerTurn === undefined ? src.correctionBudget : undefined
  out.maxPerTurn = normalizeNumber(src.maxPerTurn !== undefined ? src.maxPerTurn : legacyBudget, NUMERIC.maxPerTurn[0], NUMERIC.maxPerTurn[1], DEFAULT_EXPERIMENTAL_SETTINGS.maxPerTurn)
  out.stableAnchorEvery = normalizeNumber(src.stableAnchorEvery, NUMERIC.stableAnchorEvery[0], NUMERIC.stableAnchorEvery[1], DEFAULT_EXPERIMENTAL_SETTINGS.stableAnchorEvery)
  return out
}

/** 校验一次单字段热更新；返回归一化值，非法输入抛错。 */
export function normalizeExperimentalSetting(field, value) {
  if (!EXPERIMENTAL_SETTING_FIELDS.includes(field)) throw new Error(`未知的实验设置字段：${String(field)}`)
  if (field in NUMERIC) {
    const [min, max] = NUMERIC[field]
    if (typeof value === 'number' && Number.isFinite(value)) return clampInt(value, min, max)
    if (typeof value === 'string' && value.trim() !== '' && Number.isFinite(Number(value))) return clampInt(Number(value), min, max)
    throw new Error(`${field} 必须是 ${min}–${max} 的整数`)
  }
  if (typeof value !== 'string' || !ALLOWED[field].includes(value)) throw new Error(`字段 ${field} 的值无效`)
  return value
}

export function createExperimentalSettings(stateDir) {
  const file = path.join(stateDir, SETTINGS_FILE_NAME)
  let current = DEFAULT_EXPERIMENTAL_SETTINGS
  try {
    current = normalizeExperimentalSettings(JSON.parse(fs.readFileSync(file, 'utf8')))
  } catch { /* 首次启动、文件不存在或损坏时回退上游推荐默认 */ }
  return {
    file,
    get: () => ({ ...current }),
    /** 合并并原子写回；只写入白名单枚举与范围内的整数，不保存任何会话文本。 */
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
