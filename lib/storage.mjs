// 提示词数据的存储层：CAS（内容寻址）blob 仓库 + 每版本完整逻辑清单。
// 新格式（formatVersion 3）的 manifest 带有 storage 元数据：
//   storage = { kind: 'content-addressed', algorithm: 'sha256', blobRoot: '相对 manifest 所在目录的 blob 根' }
// 所有原文、译文及历史变体文件按内容 SHA-256 存放在共享 blob 根下的 <sha256> 文件中；
// manifest 仍逐条记录完整逻辑映射（路径 -> sourceSha256 / sha256 及变体哈希），便于精确校验与增量追加。
// 为兼容旧测试夹具与旧数据，缺 storage 的 formatVersion <= 2 清单仍可使用传统目录布局（由调用方回落）。
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'

export const DATA_FORMAT_VERSION = 3
export const BLOB_DIR_NAME = 'blobs'
export const BLOB_STORAGE_KIND = 'content-addressed'
export const BLOB_ALGORITHM = 'sha256'
const DIGEST_RE = /^[0-9a-f]{64}$/u

export function sha256(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex')
}

export function isDigest(value) {
  return typeof value === 'string' && DIGEST_RE.test(value)
}

export function assertDigest(value, label = 'SHA-256') {
  if (!isDigest(value)) throw new Error(`${label} 必须是 64 位小写十六进制哈希: ${String(value)}`)
  return value
}

/** 生成清单里的 storage 字段；blobRoot 为相对 manifest 所在目录的路径。 */
export function makeBlobStorage(blobRoot = BLOB_DIR_NAME) {
  if (typeof blobRoot !== 'string' || !blobRoot || blobRoot.includes('\\')) throw new Error('blobRoot 必须是 POSIX 相对路径')
  return { kind: BLOB_STORAGE_KIND, algorithm: BLOB_ALGORITHM, blobRoot }
}

export function isContentAddressedManifest(manifest) {
  const s = manifest && manifest.storage
  return Boolean(manifest && manifest.formatVersion === DATA_FORMAT_VERSION && s && s.kind === BLOB_STORAGE_KIND && s.algorithm === BLOB_ALGORITHM && typeof s.blobRoot === 'string' && s.blobRoot.length > 0 && !s.blobRoot.includes('\\'))
}

/** 解析某个数据目录所用 manifest 的 blob 根目录。 */
export function blobStoreDir(dataDir, manifest) {
  if (!isContentAddressedManifest(manifest)) throw new Error('清单未声明内容寻址存储（formatVersion 3 + storage）')
  return path.resolve(dataDir, ...manifest.storage.blobRoot.split('/'))
}

/** 校验哈希后返回该内容的 blob 文件路径。 */
export function blobPath(dataDir, manifest, digest) {
  assertDigest(digest)
  return path.join(blobStoreDir(dataDir, manifest), digest)
}

export function blobExists(dataDir, manifest, digest) {
  try { return fs.existsSync(blobPath(dataDir, manifest, digest)) && fs.statSync(blobPath(dataDir, manifest, digest)).isFile() } catch { return false }
}

/** 读取 blob 并核对内容哈希；缺失或损坏时抛错。 */
export function readBlob(dataDir, manifest, digest) {
  const p = blobPath(dataDir, manifest, digest)
  let buf
  try { buf = fs.readFileSync(p) } catch { throw new Error('缺少内容寻址 blob: ' + p) }
  const actual = sha256(buf)
  if (actual !== digest) throw new Error(`内容寻址 blob 哈希不一致（期望 ${digest}，实际 ${actual}）: ${p}`)
  return buf
}

/** 写入一个 blob：已存在时核对内容，不存在时原子写入；返回其 SHA-256。 */
export function writeBlob(blobDir, buf) {
  if (!Buffer.isBuffer(buf)) buf = Buffer.from(buf)
  const digest = sha256(buf)
  const p = path.join(blobDir, digest)
  if (fs.existsSync(p)) {
    const existing = fs.readFileSync(p)
    if (sha256(existing) !== digest) throw new Error('已有 blob 内容损坏，拒绝覆盖: ' + p)
    return digest
  }
  fs.mkdirSync(blobDir, { recursive: true })
  const tmp = p + '.tmp-' + process.pid + '-' + crypto.randomBytes(4).toString('hex')
  fs.writeFileSync(tmp, buf)
  try { fs.renameSync(tmp, p) } catch (e) { try { fs.rmSync(tmp, { force: true }) } catch { /* ignore */ } throw e }
  return digest
}

/** 清点 blob 仓库：返回按文件名排序的哈希数组，并检查是否有非法文件名或内容损坏。 */
export function inspectBlobStore(blobDir) {
  const problems = []
  const blobs = []
  if (!fs.existsSync(blobDir)) return { blobs, problems: ['缺少 blob 目录: ' + blobDir] }
  for (const name of fs.readdirSync(blobDir).sort()) {
    const p = path.join(blobDir, name)
    const st = fs.statSync(p)
    if (!st.isFile()) continue
    if (!isDigest(name)) { problems.push('blob 文件名不是 SHA-256: ' + name); continue }
    const actual = sha256(fs.readFileSync(p))
    if (actual !== name) { problems.push(`blob 内容损坏（文件名 ${name}，实际 ${actual}）`); continue }
    blobs.push(name)
  }
  return { blobs, problems }
}
