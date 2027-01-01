// 按已安装的官方 DSH 代际选择该版本自己的完整逻辑清单。
// 每个受支持版本都有独立清单（同一 DSH 官方原件 + 对应中文译文）；所有清单共享 data/blobs/<sha256>。
// 根 data/manifest.json 固定为 0.3.0-rc.5；其余版本在 data/releases/<版本>/。
// 0.4.0-rc.2 的官方提示词与 0.4.0-rc.1 逐项相同，共用同一清单；不保留任何跨版本变体字段。
// 未知版本保持旧行为回退到根数据，但不会被视为受支持宿主（由 engines / dshReleases 约束）。
import fs from 'node:fs'
import path from 'node:path'

export const LEGACY_RUNTIME = '0.3.0-rc.5'
export const RC1_RUNTIME = '0.4.0-rc.1'
export const RC1_RELEASE = '0.4.0-rc.1'
export const PRERELEASE_RUNTIME = '0.4.1-alpha.1'
export const PRERELEASE_RELEASE = '0.4.1-alpha.1'
/** 随包冻结并逐版本校验的精确 DSH 版本（根目录承载 0.3.0-rc.5，其余映射到独立清单目录）。 */
export const DATASET_VERSIONS = Object.freeze([
  '0.3.0-alpha.1',
  '0.3.0-rc.1',
  '0.3.0-rc.2',
  '0.3.0-rc.3',
  '0.3.0-rc.4',
  LEGACY_RUNTIME,
  '0.4.0-alpha.1',
  RC1_RUNTIME,
  '0.4.0-rc.2',
  PRERELEASE_RUNTIME,
])
/** 只承认随包发布并有校验的精确代际；0.3.0-rc.5 使用根清单，其余独立映射。 */
export const RELEASE_DATASETS = Object.freeze({
  '0.3.0-alpha.1': '0.3.0-alpha.1',
  '0.3.0-rc.1': '0.3.0-rc.1',
  '0.3.0-rc.2': '0.3.0-rc.2',
  '0.3.0-rc.3': '0.3.0-rc.3',
  '0.3.0-rc.4': '0.3.0-rc.4',
  '0.4.0-alpha.1': '0.4.0-alpha.1',
  [RC1_RUNTIME]: RC1_RELEASE,
  '0.4.0-rc.2': RC1_RELEASE,
  [PRERELEASE_RUNTIME]: PRERELEASE_RELEASE,
})

/** 与 apply.mjs 的资源解析保持一致：显式参数 > DSH_RESOURCES > 当前 Electron 的同级 resources > LocalAppData。 */
export function resolveResources(explicit) {
  if (explicit) return path.resolve(explicit)
  if (process.env.DSH_RESOURCES) return path.resolve(process.env.DSH_RESOURCES)
  const adjacent = path.join(path.dirname(process.execPath), 'resources')
  if (fs.existsSync(path.join(adjacent, 'app.asar'))) return adjacent
  // DSH 0.4.1-alpha.1 没有桌面安装程序：若当前进程由 npm 安装的官方 dsh CLI 启动，
  // 返回其 node_modules 根；随后 detectRuntimeVersion 从 @deepseek-ai/dsh/package.json 自报版本判定。
  const npmRoot = findNpmRuntimePackagesRoot()
  if (npmRoot !== null) return npmRoot
  return path.join(process.env.LOCALAPPDATA || '', 'Programs', 'DeepSeek Harness', 'resources')
}

function readDshPackage(dir) {
  try {
    const j = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8'))
    if (j && j.name === '@deepseek-ai/dsh' && typeof j.version === 'string' && j.version.length > 0) return j
  } catch { /* 非官方 dsh 包或不可读 */ }
  return null
}

/** 返回包含 @deepseek-ai/dsh 的 node_modules 根；resources 可以是 node_modules 根或其上级目录。 */
export function resolveNpmPackagesRoot(resources) {
  if (typeof resources !== 'string' || resources === '') return null
  for (const root of [resources, path.join(resources, 'node_modules')]) {
    if (readDshPackage(path.join(root, '@deepseek-ai', 'dsh')) !== null) return root
  }
  return null
}

/**
 * 从 npm 安装的官方 dsh CLI 入口向上定位运行时包根（只读；供 npm 分发形态的测试版使用）。
 * 默认检查 process.argv[1] 与 DSH_INSTALL_DIR；显式传入候选路径便于测试。
 * 桌面 Electron 宿主不会走到这里（同级 resources/app.asar 优先）。
 */
export function findNpmRuntimePackagesRoot(candidates = [process.argv[1], process.env.DSH_INSTALL_DIR]) {
  for (const candidate of candidates) {
    if (typeof candidate !== 'string' || candidate === '') continue
    let p
    try {
      if (!fs.existsSync(candidate)) continue
      p = path.resolve(candidate)
      if (fs.statSync(p).isFile()) p = path.dirname(p)
    } catch { continue }
    for (let depth = 0; depth < 16; depth++) {
      if (readDshPackage(path.join(p, '@deepseek-ai', 'dsh')) !== null) return p
      if (readDshPackage(p) !== null) {
        const root = path.dirname(path.dirname(p))
        if (readDshPackage(path.join(root, '@deepseek-ai', 'dsh')) !== null) return root
      }
      const parent = path.dirname(p)
      if (parent === p) break
      p = parent
    }
  }
  return null
}

/** 当前官方运行时布局：'asar'（桌面安装包）| 'npm'（npm 官方包树，0.4.1-alpha.1 测试版）| null。 */
export function detectRuntimeLayout(resources) {
  if (typeof resources !== 'string' || resources === '') return null
  try {
    const asarVersion = readAsarEntryText(path.join(resources, 'app.asar'), 'dsh/node_modules/@deepseek-ai/dsh/package.json')
    if (asarVersion !== null) return 'asar'
  } catch { /* 继续检查 npm 布局 */ }
  return resolveNpmPackagesRoot(resources) === null ? null : 'npm'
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

/** 从 app.asar 或 npm 包树自报的 @deepseek-ai/dsh/package.json 读取真实代际；不可判定时返回 null。 */
export function detectRuntimeVersion(resources) {
  try {
    const text = readAsarEntryText(path.join(resources, 'app.asar'), 'dsh/node_modules/@deepseek-ai/dsh/package.json')
    if (text) {
      const version = JSON.parse(text).version
      if (typeof version === 'string' && version.length > 0) return version
    }
  } catch {
    /* 继续检查 npm 布局 */
  }
  const npmRoot = resolveNpmPackagesRoot(resources)
  if (npmRoot === null) return null
  const pkg = readDshPackage(path.join(npmRoot, '@deepseek-ai', 'dsh'))
  return pkg === null ? null : pkg.version
}

/** 选择当前运行代的提示词数据目录；只承认已随包发布并有校验的精确代际。 */
export function resolveDataset(dataRoot, runtimeVersion) {
  if (typeof runtimeVersion !== 'string') return dataRoot
  if (runtimeVersion === LEGACY_RUNTIME) return dataRoot
  if (!Object.hasOwn(RELEASE_DATASETS, runtimeVersion)) return dataRoot
  const release = path.join(dataRoot, 'releases', RELEASE_DATASETS[runtimeVersion])
  if (fs.existsSync(path.join(release, 'manifest.json'))) return release
  return dataRoot
}
