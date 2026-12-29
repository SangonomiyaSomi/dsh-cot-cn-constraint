// 按已安装的官方 DSH 代际选择提示词数据代。
// 0.3.0-rc.1–rc.5 继续使用包根的 data/（1.4.0 的已验证数据不动）；
// 0.4.0-rc.1 使用独立冻结的 data/releases/0.4.0-rc.1/，避免把旧版整文件译文套到新版原件。
// 0.4.0-rc.2 的官方提示原件与 rc.1 逐字节相同（92 项核心 + 6 项官方选装均同哈希），复用同一冻结数据代。
// 更早的预发布冻结数据代已移除，不再作为受支持代际；未知版本不会被误套冻结数据。
import fs from 'node:fs'
import path from 'node:path'

export const LEGACY_RUNTIME = '0.3.0-rc.5'
export const RC1_RUNTIME = '0.4.0-rc.1'
export const RC2_RUNTIME = '0.4.0-rc.2'
export const RC1_RELEASE = '0.4.0-rc.1'
/** 只承认随包发布并有校验的精确代际；其它版本（含未知预发布）回退到旧 rc 根数据。 */
export const RELEASE_DATASETS = Object.freeze({
  [RC1_RUNTIME]: RC1_RELEASE,
  [RC2_RUNTIME]: RC1_RELEASE,
})

/** 与 apply.mjs 的资源解析保持一致：显式参数 > DSH_RESOURCES > 当前 Electron 的同级 resources > LocalAppData。 */
export function resolveResources(explicit) {
  if (explicit) return path.resolve(explicit)
  if (process.env.DSH_RESOURCES) return path.resolve(process.env.DSH_RESOURCES)
  const adjacent = path.join(path.dirname(process.execPath), 'resources')
  if (fs.existsSync(path.join(adjacent, 'app.asar'))) return adjacent
  return path.join(process.env.LOCALAPPDATA || '', 'Programs', 'DeepSeek Harness', 'resources')
}

function readAsarEntryText(file, entryPath) {
  const oldNoAsar = process.noAsar
  let fd = null
  try {
    // Electron-as-Node 默认把 app.asar 当虚拟目录；这里必须按普通二进制读取。
    if (process.versions && process.versions.electron) process.noAsar = true
    fd = fs.openSync(file, 'r')
    const lead = Buffer.alloc(16)
    if (fs.readSync(fd, lead, 0, 16, 0) !== 16 || lead.readUInt32LE(0) !== 4) return null
    const headerPickleSize = lead.readUInt32LE(4)
    const jsonLen = lead.readUInt32LE(12)
    const base = 8 + headerPickleSize
    if (!Number.isFinite(base) || base <= 16 || base > 8 * 1024 ** 3 || jsonLen <= 0 || jsonLen > 512 * 1024 ** 2) return null
    const raw = Buffer.alloc(jsonLen)
    if (fs.readSync(fd, raw, 0, jsonLen, 16) !== jsonLen) return null
    let node = JSON.parse(raw.toString('utf8'))
    for (const part of entryPath.split('/')) {
      if (!node || !node.files || !(part in node.files)) return null
      node = node.files[part]
    }
    if (!node || node.files || node.unpacked === true || node.link !== undefined || node.offset === undefined) return null
    const size = Number(node.size)
    if (!Number.isSafeInteger(size) || size <= 0 || size > 8 * 1024 ** 2) return null
    const buf = Buffer.alloc(size)
    if (fs.readSync(fd, buf, 0, size, base + Number(node.offset)) !== size) return null
    return buf.toString('utf8')
  } catch {
    return null
  } finally {
    if (fd !== null) try { fs.closeSync(fd) } catch { /* ignore */ }
    if (process.versions && process.versions.electron) process.noAsar = oldNoAsar
  }
}

/** 从 app.asar 自报的 @deepseek-ai/dsh/package.json 读取真实代际；不可判定时返回 null。 */
export function detectRuntimeVersion(resources) {
  try {
    const text = readAsarEntryText(path.join(resources, 'app.asar'), 'dsh/node_modules/@deepseek-ai/dsh/package.json')
    if (!text) return null
    const version = JSON.parse(text).version
    return typeof version === 'string' && version.length > 0 ? version : null
  } catch {
    return null
  }
}

/** 选择当前运行代的提示词数据目录；只承认已随包发布并有校验的精确代际。 */
export function resolveDataset(dataRoot, runtimeVersion) {
  if (typeof runtimeVersion !== 'string' || !Object.hasOwn(RELEASE_DATASETS, runtimeVersion)) return dataRoot
  const release = path.join(dataRoot, 'releases', RELEASE_DATASETS[runtimeVersion])
  if (fs.existsSync(path.join(release, 'manifest.json'))) return release
  return dataRoot
}
