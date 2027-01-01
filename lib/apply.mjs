#!/usr/bin/env node
// 提示词中文化/还原引擎（纯 Node，无依赖）。
// 用法:
//   node lib/apply.mjs --mode status  [--group official|third-party|all] [--json]
//   node lib/apply.mjs --mode set     --group <g> --target zh|source [--force] [--json]
//   node lib/apply.mjs --mode set-one --location <asar|profile> --path <p> --target zh|source [--json]
//   node lib/apply.mjs --mode batch   --plan-file <handoff.json> [--json]   （一次应用多个开关修改，可选切换自动翻译）
//   node lib/apply.mjs --mode auto-apply|auto-restore|auto-status [--json]
//   node lib/apply.mjs --mode restore [--backup <dir>] [--json]
//   node lib/apply.mjs --mode check   [--json]
//   node lib/apply.mjs --mode list
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { autoApply, autoRestore, autoSummary, loadSettings, saveSettings } from './autotranslate.mjs';
import { buildThirdPartyView } from './third-party.mjs';
import { detectRuntimeLayout, detectRuntimeVersion, resolveDataset, resolveNpmPackagesRoot, resolveResources } from './dataset.mjs';
import { isContentAddressedManifest, readBlob } from './storage.mjs';

// 若以 Electron（ELECTRON_RUN_AS_NODE=1）运行，禁用 asar 虚拟文件系统，
// 以便把 app.asar 当作普通二进制文件读写。
if (process.versions && process.versions.electron) process.noAsar = true;

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PLUGIN_ROOT = path.resolve(HERE, '..');
const sha256 = (buf) => crypto.createHash('sha256').update(buf).digest('hex');

function parseArgs(argv) {
  const out = { mode: 'status', group: 'all', target: 'zh', force: false, json: false, skipChanged: false, disableAuto: false, category: null, excludeCategory: null, planFile: null };
  const need = { '--mode': 'mode', '--group': 'group', '--target': 'target', '--data': 'data', '--resources': 'resources', '--profile': 'profile', '--backup-root': 'backupRoot', '--backup': 'backup', '--state-dir': 'stateDir', '--location': 'location', '--path': 'itemPath', '--category': 'category', '--exclude-category': 'excludeCategory', '--plan-file': 'planFile' };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--force') { out.force = true; continue; }
    if (a === '--json') { out.json = true; continue; }
    if (a === '--skip-changed') { out.skipChanged = true; continue; }
    if (a === '--disable-auto') { out.disableAuto = true; continue; }
    if (a === '-h' || a === '--help') { out.help = true; continue; }
    if (need[a]) { out[need[a]] = argv[++i]; continue; }
    throw new Error('未知参数: ' + a);
  }
  return out;
}

let args;
try { args = parseArgs(process.argv.slice(2)); }
catch (e) { console.error('错误: ' + e.message); process.exit(2); }
if (args.help) {
  console.log('用法: node lib/apply.mjs --mode status|set|set-one|batch|auto-apply|auto-restore|auto-status|restore|check|list [--group official|all] [--category <id>] [--exclude-category <id>] [--target zh|source] [--skip-changed] [--disable-auto] [--location asar|profile --path <p>] [--plan-file <handoff.json>] [--force] [--json] [--data <dir>] [--resources <dir>] [--profile <dir>] [--state-dir <dir>] [--backup-root <dir>] [--backup <dir>]');
  process.exit(0);
}

const DATA_ROOT = path.join(PLUGIN_ROOT, 'data');
const RESOURCES = resolveResources(args.resources);
const RUNTIME_LAYOUT = detectRuntimeLayout(RESOURCES);
const NPM_RUNTIME = RUNTIME_LAYOUT === 'npm';
const NPM_PACKAGES_ROOT = NPM_RUNTIME ? resolveNpmPackagesRoot(RESOURCES) : null;
const RUNTIME_VERSION = detectRuntimeVersion(RESOURCES);
const DATA = args.data ? path.resolve(args.data) : resolveDataset(DATA_ROOT, RUNTIME_VERSION);
const PROFILE = args.profile ? path.resolve(args.profile) : (process.env.DSH_PROFILE_DIR || path.join(os.homedir(), '.dsh', 'profiles', 'desktop'));
const STATE_DIR = args.stateDir ? path.resolve(args.stateDir) : path.join(os.homedir(), '.dsh', 'dsh-cot-cn-constraint');
const BACKUP_ROOT = args.backupRoot ? path.resolve(args.backupRoot) : path.join(STATE_DIR, 'backups');
const SOURCE_PREFS_PATH = path.join(STATE_DIR, 'source-variants.json');
const ASAR = path.join(RESOURCES, 'app.asar');

const log = (...a) => { if (!args.json) console.log(...a); };
const elog = (...a) => { if (args.json) console.error(...a); else console.log(...a); };

// ---------- asar 解析 ----------
function parseHeaderFromFile(fd) {
  const lead = Buffer.alloc(16);
  if (fs.readSync(fd, lead, 0, 16, 0) !== 16 || lead.readUInt32LE(0) !== 4) throw new Error('不是受支持的 asar 文件头。');
  const headerPickleSize = lead.readUInt32LE(4);
  const payloadSize = lead.readUInt32LE(8);
  const jsonLen = lead.readUInt32LE(12);
  const base = 8 + headerPickleSize;
  if (!Number.isFinite(base) || base <= 16 || base > 8 * 1024 ** 3) throw new Error('asar 头部尺寸不合理。');
  const raw = Buffer.alloc(jsonLen);
  if (fs.readSync(fd, raw, 0, jsonLen, 16) !== jsonLen) throw new Error('读取 asar 头部失败。');
  const header = JSON.parse(raw.toString('utf8'));
  if (!header || typeof header !== 'object' || !header.files) throw new Error('asar 头部缺少 files。');
  return { header, base, headerPickleSize, payloadSize, jsonLen };
}
function readEntry(fd, base, entry) {
  if (entry.unpacked) throw new Error('目标是 unpacked 条目，无法直接读取。');
  if (entry.link !== undefined) throw new Error('目标是 link 条目，无法直接读取。');
  if (entry.offset === undefined) throw new Error('条目缺少 offset。');
  const size = Number(entry.size);
  const buf = Buffer.alloc(size);
  const n = fs.readSync(fd, buf, 0, size, base + Number(entry.offset));
  if (n !== size) throw new Error('读取 asar 条目数据不足。');
  return buf;
}
function getEntry(header, p) {
  let node = header;
  for (const part of p.split('/')) {
    if (!node.files || !(part in node.files)) return null;
    node = node.files[part];
  }
  return node;
}
function collectLeaves(node, prefix, out) {
  for (const [name, child] of Object.entries(node.files || {})) {
    const p = prefix ? prefix + '/' + name : name;
    if (child.files) collectLeaves(child, p, out);
    else out.push({ node: child, path: p });
  }
  return out;
}
function makeIntegrity(buf) {
  const blockSize = 4 * 1024 * 1024;
  const blocks = [];
  for (let off = 0; off < buf.length; off += blockSize) blocks.push(sha256(buf.subarray(off, Math.min(off + blockSize, buf.length))));
  return { algorithm: 'SHA256', hash: sha256(buf), blockSize, blocks };
}
function buildHeader(header) {
  const json = Buffer.from(JSON.stringify(header));
  const pad = (4 - (json.length % 4)) % 4;
  const payloadSize = 4 + json.length + pad;
  const headerPickleSize = 4 + payloadSize;
  const out = Buffer.alloc(16 + json.length + pad);
  out.writeUInt32LE(4, 0);
  out.writeUInt32LE(headerPickleSize, 4);
  out.writeUInt32LE(payloadSize, 8);
  out.writeUInt32LE(json.length, 12);
  json.copy(out, 16);
  return out;
}
function hashOfEntry(fd, base, entry) {
  try { return sha256(readEntry(fd, base, entry)); } catch { return null; }
}

// ---------- manifest ----------
let MANIFEST = null;
function loadManifest() {
  const m = JSON.parse(fs.readFileSync(path.join(DATA, 'manifest.json'), 'utf8'));
  if (!Array.isArray(m.files)) throw new Error('manifest.json 缺少 files。');
  MANIFEST = m;
  return m;
}
function sourceVariantsOf(item) { return Array.isArray(item.sourceVariants) ? item.sourceVariants : []; }
function localizedVariantsOf(item) { return Array.isArray(item.localizedVariants) ? item.localizedVariants : []; }
/** 当前公开的 rc 版本中，该原版变体对应的专属译文；无专属译文时回退到主译文。 */
function localizedTranslationForSource(item, sourceSha) {
  if (!sourceSha) return undefined;
  return localizedVariantsOf(item).find((v) => v.sourceSha256 === sourceSha);
}
/** 当前中文内容是否为某个 rc 版本的专属译文；versions 防止把旧译文误认成新运行时的译文。 */
function localizedTranslationOf(cur, item, runtimeVersion) {
  const hits = localizedVariantsOf(item).filter((v) => v.sha256 === cur);
  if (hits.length === 0) return undefined;
  if (runtimeVersion) return hits.find((v) => Array.isArray(v.versions) && v.versions.includes(runtimeVersion));
  return hits[0];
}
/** 从 app.asar 自报的官方 CLI 版本识别当前原件代际；仅用于区分不同版本的专属译文。 */
function runtimeVersionOf(fd, header, base) {
  try {
    const entry = getEntry(header, 'dsh/node_modules/@deepseek-ai/dsh/package.json');
    if (!entry || entry.files || entry.unpacked === true) return null;
    const version = JSON.parse(readEntry(fd, base, entry).toString('utf8')).version;
    return typeof version === 'string' ? version : null;
  } catch { return null; }
}
/**
 * 当前哈希若匹配某个合法“原版”变体：返回 null 表示主原版 sourceSha256，返回哈希字符串表示该变体；
 * 不匹配任何原版时返回 undefined。
 */
function sourceVariantOf(cur, item) {
  if (cur === item.sourceSha256) return null;
  for (const v of sourceVariantsOf(item)) if (cur === v.sha256) return v.sha256;
  return undefined;
}
function classify(cur, item, runtimeVersion = null) {
  // 译文与原版完全一致时，当前内容就是“原版”，避免被误判为“已中文化”。
  if (cur === item.sha256 && cur !== item.sourceSha256) return 'zh';
  if (localizedTranslationOf(cur, item, runtimeVersion)) return 'zh';
  if (sourceVariantOf(cur, item) !== undefined) return 'source';
  if (item.previousSha256 && cur === item.previousSha256 && cur !== item.sourceSha256) return 'previous';
  if (cur === item.sha256) return 'zh';
  return 'changed';
}

// 每台电脑的原始变体可能不同：应用中文时记住该文件来自哪个原版变体，还原时恢复成同一变体。
function sourceKey(item) { return item.location + '|' + item.path; }
function loadSourcePrefs() {
  try {
    const j = JSON.parse(fs.readFileSync(SOURCE_PREFS_PATH, 'utf8'));
    if (j && typeof j === 'object' && j.items && typeof j.items === 'object' && !Array.isArray(j.items)) return { version: 1, items: j.items };
  } catch { /* 尚无记录或文件损坏时按主原版处理 */ }
  return { version: 1, items: {} };
}
function saveSourcePrefs(prefs) {
  try {
    fs.mkdirSync(STATE_DIR, { recursive: true });
    const tmp = SOURCE_PREFS_PATH + '.tmp-' + process.pid;
    fs.writeFileSync(tmp, JSON.stringify(prefs, null, 2) + '\n', 'utf8');
    fs.renameSync(tmp, SOURCE_PREFS_PATH);
  } catch { /* 偏好记录只影响还原时选择哪个原版变体，写入失败不应使替换失败 */ }
}
function rememberSourcePrefs(states, target) {
  let prefs = null;
  for (const s of states) {
    const stateTarget = s.target || target;
    if (stateTarget !== 'zh') continue;
    if (s.state === 'zh') {
      // 已处于某个旧版的专属译文：记住它是从哪个原件变体中文化而来，还原时不能写到新版本原件上。
      if (s.localized && s.localized.sourceSha256 !== s.item.sourceSha256) {
        if (prefs === null) prefs = loadSourcePrefs();
        prefs.items[sourceKey(s.item)] = s.localized.sourceSha256;
      }
      continue;
    }
    if (s.state !== 'source') continue;
    if (prefs === null) prefs = loadSourcePrefs();
    const key = sourceKey(s.item);
    if (s.variant) prefs.items[key] = s.variant;
    else delete prefs.items[key];
  }
  if (prefs !== null) saveSourcePrefs(prefs);
}
/** 测试版在官方 npm 运行时的只读映射：dsh/node_modules/@deepseek-ai/<pkg>/... → <node_modules>/@deepseek-ai/<pkg>/...。 */
function npmRuntimePath(itemPath) {
  const prefix = 'dsh/node_modules/';
  const rel = itemPath.startsWith(prefix) ? itemPath.slice(prefix.length) : '';
  if (!rel || rel.split('/').includes('..')) throw new Error('无法映射到 npm 运行时路径: ' + itemPath);
  if (!NPM_PACKAGES_ROOT) throw new Error('找不到官方 npm 运行时包根: ' + RESOURCES);
  return path.join(NPM_PACKAGES_ROOT, ...rel.split('/'));
}
function targetPath(item) {
  if (item.location !== 'asar') return path.join(PROFILE, ...item.path.split('/'));
  return NPM_RUNTIME ? npmRuntimePath(item.path) : ASAR;
}
function assertOfficialWriteAllowed() {
  if (NPM_RUNTIME) throw new Error('当前 DSH 0.4.1-alpha.1 以 npm 包运行时启动：测试版只读识别官方提示词并允许自动翻译管理第三方说明，不支持在 npm 运行时内直接切换官方提示词。官方提示词开关需要桌面安装包，手动切换可等待正式版桌面版。');
}
function groupOf(item) { return item.group; }
function wantGroups(manifest) {
  if (args.group === 'all') return manifest.files;
  if (args.group !== 'official' && args.group !== 'third-party') throw new Error('--group 只能是 official | third-party | all');
  return manifest.files.filter((f) => groupOf(f) === args.group);
}

function collectItemStates(items) {
  const states = [];
  let fd = null, parsed = null;
  let runtimeVersion = null;
  try {
    const needAsar = !NPM_RUNTIME && items.some((i) => i.location === 'asar');
    if (needAsar) {
      if (!fs.existsSync(ASAR)) throw new Error('找不到 app.asar: ' + ASAR);
      fd = fs.openSync(ASAR, 'r');
      parsed = parseHeaderFromFile(fd);
      runtimeVersion = runtimeVersionOf(fd, parsed.header, parsed.base);
    }
    if (NPM_RUNTIME) runtimeVersion = RUNTIME_VERSION;
    for (const item of items) {
      let cur = null, state = 'missing';
      if (item.location === 'asar') {
        if (NPM_RUNTIME) {
          const p = npmRuntimePath(item.path);
          if (fs.existsSync(p)) { cur = sha256(fs.readFileSync(p)); state = classify(cur, item, runtimeVersion); }
        } else {
          const entry = getEntry(parsed.header, item.path);
          if (entry && !entry.files) {
            cur = hashOfEntry(fd, parsed.base, entry);
            if (cur) state = classify(cur, item, runtimeVersion);
          }
        }
      } else {
        const p = targetPath(item);
        if (fs.existsSync(p)) { cur = sha256(fs.readFileSync(p)); state = classify(cur, item); }
      }
      const variant = state === 'source' ? (sourceVariantOf(cur, item) ?? null) : null;
      const localized = state === 'zh' ? (localizedTranslationOf(cur, item, runtimeVersion) ?? null) : null;
      states.push({ item, state, cur, variant, localized });
    }
  } finally {
    if (fd !== null) fs.closeSync(fd);
  }
  return states;
}
function collectStates(manifest, group) {
  const items = group === 'all' ? manifest.files : manifest.files.filter((f) => f.group === group);
  return collectItemStates(items);
}
/** 第三方动态视图：只包含当前已安装插件中实际存在的内置条目与自动翻译条目。 */
function thirdPartyView(manifest) {
  return buildThirdPartyView({ manifest, profileDir: PROFILE, dataDir: DATA, stateDir: STATE_DIR });
}
function itemsInScope(manifest, group, scope = {}) {
  let items = group === 'all' ? manifest.files : manifest.files.filter((f) => f.group === group);
  if (group === 'third-party' || group === 'all') {
    // 已卸载插件/已不存在的第三方文件直接不是条目，不能作为“缺失”阻塞总开关。
    const active = new Set(thirdPartyView(manifest).builtinKeys);
    items = items.filter((f) => f.group !== 'third-party' || active.has(f.location + '\0' + f.path));
  }
  if (scope.category) items = items.filter((f) => f.category === scope.category);
  if (scope.excludeCategory) items = items.filter((f) => f.category !== scope.excludeCategory);
  return items;
}
function collectScopedStates(manifest, group, scope = {}) {
  return collectItemStates(itemsInScope(manifest, group, scope));
}

function summary(states) {
  const counts = { zh: 0, source: 0, previous: 0, changed: 0, missing: 0 };
  for (const s of states) counts[s.state]++;
  return counts;
}

function publicStatus(manifest) {
  const toFile = (s) => ({ location: s.item.location, path: s.item.path, label: s.item.label, category: s.item.category, state: s.state, identical: s.item.sha256 === s.item.sourceSha256, sourceVariant: s.state === 'source' ? (s.variant || null) : null });
  const groups = {};
  let thirdPartyInfo = null;
  for (const g of ['official', 'third-party']) {
    if (g === 'third-party') {
      const view = thirdPartyView(manifest);
      groups[g] = { counts: view.counts, files: view.entries, categories: view.categories };
      thirdPartyInfo = { plugins: view.plugins, autoFiles: view.auto.files };
      continue;
    }
    const items = manifest.files.filter((f) => f.group === g);
    if (!items.length) continue;
    const states = collectStates(manifest, g);
    // 每个分类的独立状态（官方选装分类“子智能体工具与连接器”需要单独的“全部开启”开关）。
    const categories = {};
    for (const s of states) {
      const id = s.item.category;
      if (!categories[id]) categories[id] = { states: [] };
      categories[id].states.push(s);
    }
    for (const id of Object.keys(categories)) {
      const catStates = categories[id].states;
      categories[id] = { counts: summary(catStates), files: catStates.map(toFile) };
    }
    groups[g] = {
      counts: summary(states),
      files: states.map(toFile),
      categories,
    };
  }
  return { mode: 'status', resources: RESOURCES, runtimeVersion: RUNTIME_VERSION, runtimeLayout: RUNTIME_LAYOUT, readOnlyOfficial: NPM_RUNTIME, dataset: path.dirname(path.resolve(DATA)) === path.join(DATA_ROOT, 'releases') ? DATA : 'legacy-rc', profile: PROFILE, backupRoot: BACKUP_ROOT, stateDir: STATE_DIR, groups, auto: autoSummary(STATE_DIR), thirdParty: thirdPartyInfo };
}

// ---------- 写入 ----------
function rebuildAsar(tmpPath, toReplace) {
  const srcFd = fs.openSync(ASAR, 'r');
  const parsed = parseHeaderFromFile(srcFd);
  const leaves = collectLeaves(parsed.header, '', []);
  const beforeCount = leaves.filter((l) => l.node.unpacked !== true && l.node.link === undefined && l.node.offset !== undefined).length;
  const records = [];
  for (const { node, path: p } of leaves) {
    if (node.unpacked === true || node.link !== undefined) continue;
    if (typeof node.offset !== 'string' && typeof node.offset !== 'number') continue;
    if (typeof node.size !== 'number') continue;
    records.push({ node, path: p, oldOffset: Number(node.offset), oldSize: node.size });
  }
  records.sort((a, b) => a.oldOffset - b.oldOffset);
  let cursor = 0;
  for (const rec of records) {
    const rep = toReplace.get(rec.path);
    rec.newOffset = cursor;
    rec.size = rep ? rep.length : rec.oldSize;
    rec.replaced = Boolean(rep);
    rec.data = rep || null;
    rec.node.offset = String(rec.newOffset);
    rec.node.size = rec.size;
    if (rec.replaced) rec.node.integrity = makeIntegrity(rec.data);
    cursor += rec.size;
  }
  const headerBuf = buildHeader(parsed.header);
  const outFd = fs.openSync(tmpPath, 'w');
  const chunk = Buffer.alloc(1024 * 1024);
  let written = 0;
  try {
    fs.writeSync(outFd, headerBuf);
    for (const rec of records) {
      if (rec.replaced) {
        fs.writeSync(outFd, rec.data);
        written += rec.data.length;
        continue;
      }
      let remaining = rec.oldSize;
      let oldPos = parsed.base + rec.oldOffset;
      while (remaining > 0) {
        const want = Math.min(remaining, chunk.length);
        const r = fs.readSync(srcFd, chunk, 0, want, oldPos);
        if (r !== want) throw new Error('读取原始 app.asar 数据失败: ' + rec.path);
        let w = 0;
        while (w < r) w += fs.writeSync(outFd, chunk, w, r - w);
        remaining -= r; oldPos += r; written += r;
      }
    }
    if (headerBuf.length + written !== 8 + headerBuf.readUInt32LE(4) + cursor) throw new Error('内部偏移计算不一致。');
  } finally {
    fs.closeSync(srcFd);
    fs.closeSync(outFd);
  }
  // 校验
  const vfd = fs.openSync(tmpPath, 'r');
  try {
    const vp = parseHeaderFromFile(vfd);
    for (const [p, data] of toReplace) {
      const e = getEntry(vp.header, p);
      if (!e) throw new Error('重建后的 app.asar 缺少条目: ' + p);
      if (sha256(readEntry(vfd, vp.base, e)) !== sha256(data)) throw new Error('重建后的条目校验失败: ' + p);
    }
    const afterLeaves = collectLeaves(vp.header, '', []).filter((l) => l.node.unpacked !== true && l.node.link === undefined && l.node.offset !== undefined).length;
    if (afterLeaves !== beforeCount) throw new Error(`重建后条目数量变化: ${beforeCount} -> ${afterLeaves}`);
  } finally {
    fs.closeSync(vfd);
  }
}

function stampDir() {
  const d = new Date().toISOString().replace(/[:.]/g, '-');
  let dir = path.join(BACKUP_ROOT, d);
  let n = 0;
  while (fs.existsSync(dir)) dir = path.join(BACKUP_ROOT, d + '-' + (++n));
  return dir;
}

function makeBackup(changedStates, meta) {
  const dir = stampDir();
  fs.mkdirSync(dir, { recursive: true });
  const info = { createdAt: new Date().toISOString(), resources: RESOURCES, profileDir: PROFILE, action: meta.action, group: meta.group, target: meta.target, appAsar: null, profileFiles: [] };
  const needAsar = changedStates.some((s) => s.item.location === 'asar');
  if (needAsar) {
    fs.copyFileSync(ASAR, path.join(dir, 'app.asar'));
    const buf = fs.readFileSync(path.join(dir, 'app.asar'));
    info.appAsar = { originalSize: buf.length, originalSha256: sha256(buf) };
  }
  for (const s of changedStates) {
    if (s.item.location !== 'profile') continue;
    const src = targetPath(s.item);
    if (!fs.existsSync(src)) continue;
    const rel = s.item.path;
    const dst = path.join(dir, 'profile', ...rel.split('/'));
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    fs.copyFileSync(src, dst);
    const buf = fs.readFileSync(src);
    info.profileFiles.push({ path: rel, originalSize: buf.length, originalSha256: sha256(buf) });
  }
  fs.writeFileSync(path.join(dir, 'backup.json'), JSON.stringify(info, null, 2) + '\n');
  return dir;
}

function rollback(dir) {
  const metaPath = path.join(dir, 'backup.json');
  if (!fs.existsSync(metaPath)) throw new Error('备份目录缺少 backup.json: ' + dir);
  const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8'));
  if (meta.appAsar) {
    const src = path.join(dir, 'app.asar');
    const tmp = ASAR + '.dsh-cot-cn-constraint.rollback.tmp';
    fs.copyFileSync(src, tmp);
    const fd = fs.openSync(tmp, 'r');
    try { parseHeaderFromFile(fd); } finally { fs.closeSync(fd); }
    fs.copyFileSync(tmp, ASAR);
    fs.rmSync(tmp, { force: true });
  }
  for (const pf of meta.profileFiles || []) {
    const src = path.join(dir, 'profile', ...pf.path.split('/'));
    const dst = path.join(PROFILE, ...pf.path.split('/'));
    if (!fs.existsSync(src)) throw new Error('备份缺少文件: ' + src);
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    const tmp = dst + '.dsh-cot-cn-constraint.restore.tmp';
    fs.copyFileSync(src, tmp);
    fs.copyFileSync(tmp, dst);
    fs.rmSync(tmp, { force: true });
  }
}

/** 把一组状态的当前内容写成 target 版本；重建 asar、备份、失败回滚都在这里完成。 */
function writeStates(toChange, target, meta) {
  if (NPM_RUNTIME && toChange.some((s) => s.item.location === 'asar')) assertOfficialWriteAllowed();
  const hashed = isContentAddressedManifest(MANIFEST);
  const targets = new Map();
  let prefs = null;
  for (const s of toChange) {
    const stateTarget = s.target || target;
    let p;
    let wantSha;
    if (stateTarget === 'zh') {
      // 旧 rc 的原版变体写它自己的译文，保留该版本原有的代码行为；其它情况写 rc.5 主译文。
      const edition = s.state === 'source' && s.variant ? localizedTranslationForSource(s.item, s.variant) : undefined;
      if (edition) {
        wantSha = edition.sha256;
        if (!hashed) {
          if (typeof edition.file !== 'string') throw new Error('旧格式清单的 localizedVariants 缺少 file: ' + s.item.path);
          p = path.join(DATA, ...edition.file.split('/'));
        }
      } else {
        wantSha = s.item.sha256;
        if (!hashed) p = path.join(DATA, 'files', s.item.location, ...s.item.path.split('/'));
      }
    } else {
      if (prefs === null) prefs = loadSourcePrefs().items;
      let preferred = prefs[sourceKey(s.item)];
      // 当前实际内容比可能过期的偏好更可靠：专属译文只属于它自己的原版变体。
      if (s.state === 'zh' && s.localized) preferred = s.localized.sourceSha256 === s.item.sourceSha256 ? null : s.localized.sourceSha256;
      const variant = preferred ? sourceVariantsOf(s.item).find((v) => v.sha256 === preferred) : null;
      if (variant) {
        wantSha = variant.sha256;
        if (!hashed) {
          if (typeof variant.file !== 'string') throw new Error('旧格式清单的 sourceVariants 缺少 file: ' + s.item.path);
          p = path.join(DATA, ...variant.file.split('/'));
        }
      } else {
        wantSha = s.item.sourceSha256;
        if (!hashed) p = path.join(DATA, 'source', s.item.location, ...s.item.path.split('/'));
      }
    }
    let buf;
    if (hashed) {
      // 内容寻址存储：按 manifest 声明的哈希从共享 blob 根读取并校验，不保存按路径复制的文件。
      buf = readBlob(DATA, MANIFEST, wantSha);
    } else {
      if (!fs.existsSync(p)) throw new Error('缺少目标数据文件: ' + p);
      buf = fs.readFileSync(p);
      if (sha256(buf) !== wantSha) throw new Error('目标数据文件哈希与 manifest 不一致: ' + p);
    }
    targets.set(s, buf);
  }
  const asarReplace = new Map();
  for (const s of toChange) if (s.item.location === 'asar') asarReplace.set(s.item.path, targets.get(s));
  const changedAsar = toChange.filter((s) => s.item.location === 'asar');
  const changedProfile = toChange.filter((s) => s.item.location === 'profile');

  let tmpPath = null;
  if (changedAsar.length) {
    if (!fs.existsSync(ASAR)) throw new Error('找不到 app.asar: ' + ASAR);
    tmpPath = ASAR + '.dsh-cot-cn-constraint.tmp';
    rebuildAsar(tmpPath, asarReplace);
  }
  const bdir = makeBackup(toChange, { action: meta.action || 'set', group: meta.group, target: meta.target || target });
  try {
    if (changedAsar.length) fs.copyFileSync(tmpPath, ASAR);
    for (const s of changedProfile) {
      const dst = targetPath(s.item);
      fs.mkdirSync(path.dirname(dst), { recursive: true });
      const tmp = dst + '.dsh-cot-cn-constraint.tmp';
      fs.writeFileSync(tmp, targets.get(s));
      fs.copyFileSync(tmp, dst);
      fs.rmSync(tmp, { force: true });
    }
  } catch (e) {
    try { rollback(bdir); } catch (re) { throw new Error(e.message + '\n回滚也失败: ' + re.message); }
    throw new Error(e.message + '\n已从备份回滚: ' + bdir);
  } finally {
    if (tmpPath) fs.rmSync(tmpPath, { force: true });
  }
  rememberSourcePrefs(toChange, target);
  return { changed: toChange.length, changedAsar: changedAsar.length, changedProfile: changedProfile.length, backup: bdir };
}

function groupCounts(manifest, group) {
  if (group === 'third-party') return thirdPartyView(manifest).counts;
  return summary(collectStates(manifest, group));
}
function isPartialCounts(c) { const total = c.zh + c.source + c.previous + c.changed + c.missing; return c.zh > 0 && c.zh < total; }
function skipEntry(s) { return { location: s.item.location, path: s.item.path, label: s.item.label, category: s.item.category, state: s.state }; }

function applySet(manifest) {
  if (NPM_RUNTIME) assertOfficialWriteAllowed();
  if (args.group === 'all' || (args.group !== 'official' && args.group !== 'third-party')) {
    throw new Error('set 需要 --group official 或 --group third-party');
  }
  if (args.category && args.excludeCategory) throw new Error('--category 与 --exclude-category 不能同时使用');
  const target = args.target === 'zh' ? 'zh' : args.target === 'source' ? 'source' : null;
  if (!target) throw new Error('--target 只能是 zh 或 source');
  const scope = { category: args.category || null, excludeCategory: args.excludeCategory || null };
  const states = collectScopedStates(manifest, args.group, scope);
  // 第三方总开关的计数包含自动检测翻译写入的条目（仅限仍有效且存在的文件）。
  const dynamicWholeGroup = args.group === 'third-party' && !scope.category && !scope.excludeCategory;
  const settledCounts = () => (dynamicWholeGroup ? thirdPartyView(manifest).counts : summary(collectScopedStates(manifest, args.group, scope)));
  if (args.category && states.length === 0) throw new Error(`分类 ${args.category} 在 ${args.group} 分组中没有文件`);
  const toChange = [];
  const skipped = [];
  const problems = [];
  const missing = [];
  for (const s of states) {
    if (s.state === target) continue;
    if (target === 'zh' && s.item.sha256 === s.item.sourceSha256 && s.state === 'source') continue;
    if (s.state === 'missing') {
      if (args.skipChanged) skipped.push(skipEntry(s));
      else missing.push(`缺失: ${s.item.location}: ${s.item.path}`);
      continue;
    }
    if (s.state === 'changed') {
      if (args.skipChanged) skipped.push(skipEntry(s));
      else if (!args.force) problems.push(`已变化（跳过，需 --force）: ${s.item.location}: ${s.item.path}`);
      else toChange.push(s);
      continue;
    }
    toChange.push(s);
  }
  if (missing.length) throw new Error('存在缺失的目标文件：\n' + missing.join('\n'));
  if (problems.length && !args.force) {
    throw new Error('存在无法安全替换的文件：\n' + problems.join('\n'));
  }
  const skippedChanged = skipped.filter((x) => x.state === 'changed').length;
  const skippedMissing = skipped.filter((x) => x.state === 'missing').length;

  // 关闭第三方总开关时，同时还原自动翻译写入的内容并关闭自动开关（保留译文缓存）。
  let autoResult = null;
  const settleAuto = () => {
    if (args.group === 'third-party' && !args.category && !args.excludeCategory && target === 'source') {
      try { autoResult = autoRestore({ profileDir: PROFILE, dataDir: DATA, stateDir: STATE_DIR }); } catch (e) { autoResult = { error: e.message }; }
    }
    if (args.disableAuto) {
      try { saveSettings(STATE_DIR, { autoTranslate: false }); } catch (e) { autoResult = { ...(autoResult || {}), settingsError: e.message }; }
    }
  };

  if (toChange.length === 0) {
    settleAuto();
    const counts = settledCounts();
    return {
      mode: 'set', group: args.group, category: args.category || null, excludeCategory: args.excludeCategory || null, target, changed: 0, changedAsar: 0, changedProfile: 0,
      alreadyTarget: states.length - skipped.length, backup: null,
      skipped, skippedChanged, skippedMissing, counts, partial: isPartialCounts(counts), auto: autoResult,
      message: skipped.length
        ? `没有可应用的文件：${skippedChanged} 个已变化、${skippedMissing} 个缺失的文件已跳过并保留原样。`
        : '所有目标已经是该状态，无需变更。',
    };
  }
  const written = writeStates(toChange, target, { action: 'set', group: args.group });
  settleAuto();
  const counts = settledCounts();
  let message = `已切换 ${written.changed} 个文件（asar ${written.changedAsar}，profile ${written.changedProfile}），备份在 ${written.backup}`;
  if (skipped.length) message += `；已跳过 ${skippedChanged} 个已变化、${skippedMissing} 个缺失的文件（保留原样）`;
  if (autoResult && autoResult.restored) message += `；同时${autoResult.message}`;
  if (autoResult && autoResult.error) message += `；自动翻译还原失败：${autoResult.error}`;
  return {
    mode: 'set', group: args.group, category: args.category || null, excludeCategory: args.excludeCategory || null, target, ...written,
    alreadyTarget: states.length - toChange.length - skipped.length,
    skipped, skippedChanged, skippedMissing, counts, partial: isPartialCounts(counts), auto: autoResult,
    message,
  };
}

/** 单个提示词开关：只切换清单里的一个文件，不改动其它项。 */
function applyOne(manifest) {
  const target = args.target === 'zh' ? 'zh' : args.target === 'source' ? 'source' : null;
  if (!target) throw new Error('--target 只能是 zh 或 source');
  if (args.location !== 'asar' && args.location !== 'profile') throw new Error('set-one 需要 --location asar 或 profile');
  if (!args.itemPath) throw new Error('set-one 需要 --path');
  const item = manifest.files.find((f) => f.location === args.location && f.path === args.itemPath);
  if (!item) throw new Error('清单中没有这个文件: ' + args.location + ': ' + args.itemPath);
  if (NPM_RUNTIME && item.location === 'asar') assertOfficialWriteAllowed();
  if (item.group === 'third-party') {
    const active = thirdPartyView(manifest).builtinKeys;
    if (!active.includes(item.location + '\0' + item.path)) throw new Error(`该第三方插件说明不存在或插件已卸载：${item.label || item.path}`);
  }
  const [s] = collectItemStates([item]);
  if (s.state === 'missing') throw new Error(`该文件缺失，无法切换：${item.label || item.path}`);
  if (s.state === 'changed') throw new Error(`该文件已变化（与内置原版和译文都不一致），无法单独切换：${item.label || item.path}`);
  const identical = target === 'zh' && item.sha256 === item.sourceSha256 && s.state === 'source';
  if (s.state === target || identical) {
    const counts = groupCounts(manifest, item.group);
    return { mode: 'set-one', group: item.group, location: item.location, path: item.path, label: item.label, target, changed: 0, alreadyTarget: true, backup: null, counts, partial: isPartialCounts(counts), message: target === 'zh' ? '该项已经中文化，无需更改。' : '该项已经是原版，无需更改。' };
  }
  const written = writeStates([s], target, { action: 'set-one', group: item.group });
  const counts = groupCounts(manifest, item.group);
  return {
    mode: 'set-one', group: item.group, location: item.location, path: item.path, label: item.label, target, ...written,
    alreadyTarget: false, counts, partial: isPartialCounts(counts),
    message: `已将「${item.label || item.path}」${target === 'zh' ? '中文化' : '还原为原版'}，备份在 ${written.backup}`,
  };
}

/**
 * 批量应用多个开关修改：只退出并重启一次，所有修改共用一次备份与一个原子写入流程。
 * plan.changes = [{ location, path, target }]，可选 plan.autoTranslate 在同一次退出中切换自动翻译设置。
 */
function applyBatch(manifest) {
  if (!args.planFile) throw new Error('batch 需要 --plan-file');
  let plan;
  try { plan = JSON.parse(fs.readFileSync(path.resolve(args.planFile), 'utf8')); } catch (e) { throw new Error('无法读取批处理计划：' + e.message); }
  if (!plan || !Array.isArray(plan.changes)) throw new Error('批处理计划缺少 changes 数组');
  if (plan.changes.length > 2000) throw new Error('单次最多批量提交 2000 项开关修改');
  if (Object.prototype.hasOwnProperty.call(plan, 'autoTranslate') && typeof plan.autoTranslate !== 'boolean') throw new Error('plan.autoTranslate 必须是布尔值');
  if (NPM_RUNTIME && plan.changes.some((ch) => ch && ch.location === 'asar')) assertOfficialWriteAllowed();
  const seen = new Set();
  const toChange = [];
  const skipped = [];
  for (const ch of plan.changes) {
    if (!ch || typeof ch !== 'object') throw new Error('批处理项格式错误');
    const { location, path: itemPath } = ch;
    const target = ch.target === 'zh' ? 'zh' : ch.target === 'source' ? 'source' : null;
    if ((location !== 'asar' && location !== 'profile') || typeof itemPath !== 'string' || !itemPath || !target) throw new Error('批处理项需要 location=asar|profile、path 与 target=zh|source');
    const key = location + '\0' + itemPath;
    if (seen.has(key)) throw new Error('批处理项重复: ' + location + ': ' + itemPath);
    seen.add(key);
    const item = manifest.files.find((f) => f.location === location && f.path === itemPath);
    if (!item) throw new Error('清单中没有这个文件: ' + location + ': ' + itemPath);
    if (item.group !== 'official') throw new Error('只能批量切换官方提示词；旧第三方硬编码条目已移除: ' + (item.label || item.path));
    const [s] = collectItemStates([item]);
    if (s.state === 'missing') throw new Error(`该文件缺失，无法切换：${item.label || item.path}`);
    if (s.state === 'changed') throw new Error(`该文件已变化（与内置原版和译文都不一致），无法切换：${item.label || item.path}`);
    const identical = target === 'zh' && item.sha256 === item.sourceSha256 && s.state === 'source';
    if (s.state === target || identical) {
      skipped.push({ location: item.location, path: item.path, label: item.label, target, reason: identical && s.state !== target ? 'identical' : 'already-target' });
      continue;
    }
    toChange.push({ ...s, target });
  }
  const beforeAuto = loadSettings(STATE_DIR).autoTranslate === true;
  const hasAuto = typeof plan.autoTranslate === 'boolean';
  const autoDesired = hasAuto ? plan.autoTranslate === true : beforeAuto;
  const autoChanged = autoDesired !== beforeAuto;
  if (toChange.length === 0 && !autoChanged) {
    return { mode: 'batch', changed: 0, changedAsar: 0, changedProfile: 0, alreadyTarget: true, backup: null, skipped, auto: null, message: '没有需要应用的修改：所有开关已经是目标状态。' };
  }
  let written = { changed: 0, changedAsar: 0, changedProfile: 0, backup: null };
  if (toChange.length > 0) written = writeStates(toChange, 'mixed', { action: 'batch', group: 'official', target: 'mixed' });
  let autoResult = null;
  let autoSettingsError = null;
  if (autoChanged) {
    if (autoDesired === false) {
      try { autoResult = autoRestore({ profileDir: PROFILE, dataDir: DATA, stateDir: STATE_DIR }); }
      catch (e) { autoResult = { error: e.message }; }
    }
    try { saveSettings(STATE_DIR, { autoTranslate: autoDesired }); }
    catch (e) { autoSettingsError = e.message; }
  }
  const officialCounts = summary(collectStates(manifest, 'official'));
  let message = `已一次应用 ${written.changed} 个文件（asar ${written.changedAsar}，profile ${written.changedProfile}），备份在 ${written.backup}`;
  if (skipped.length) message += `；${skipped.length} 项已处于目标状态，无需改动`;
  if (autoChanged) {
    if (autoSettingsError) message += `；自动翻译设置保存失败：${autoSettingsError}`;
    else if (autoDesired) message += '；已开启自动检测并翻译，重启后将统一接管所有第三方插件说明（翻译并应用完成后可能需要再次重启）';
    else if (autoResult && autoResult.error) message += `；已关闭自动翻译，但还原自动译文失败：${autoResult.error}`;
    else message += `；已关闭自动检测并翻译${autoResult && autoResult.restored ? `，并${autoResult.message}` : '，自动译文已还原或无需还原'}`;
  }
  return {
    mode: 'batch', changed: written.changed, changedAsar: written.changedAsar, changedProfile: written.changedProfile,
    backup: written.backup, alreadyTarget: false, skipped, counts: officialCounts,
    auto: autoResult, autoChanged, autoEnabled: autoDesired,
    ...(autoSettingsError ? { autoSettingsError } : {}),
    message,
  };
}

function findLatestBackup() {
  if (!fs.existsSync(BACKUP_ROOT)) throw new Error('没有备份目录: ' + BACKUP_ROOT);
  const dirs = fs.readdirSync(BACKUP_ROOT).map((n) => path.join(BACKUP_ROOT, n)).filter((p) => fs.statSync(p).isDirectory()).sort();
  if (!dirs.length) throw new Error('没有可用备份: ' + BACKUP_ROOT);
  return dirs[dirs.length - 1];
}

function restore() {
  if (NPM_RUNTIME) throw new Error('当前 DSH 0.4.1-alpha.1 以 npm 包运行时启动：不支持从备份还原桌面 app.asar；第三方说明还原请使用自动翻译的还原功能。');
  const dir = args.backup ? path.resolve(args.backup) : findLatestBackup();
  const metaPath = path.join(dir, 'backup.json');
  if (!fs.existsSync(metaPath)) throw new Error('备份目录缺少 backup.json: ' + dir);
  const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8'));
  const restored = [];
  if (meta.appAsar) {
    const src = path.join(dir, 'app.asar');
    if (!fs.existsSync(src)) throw new Error('备份缺少 app.asar: ' + src);
    const tmp = ASAR + '.dsh-cot-cn-constraint.restore.tmp';
    fs.copyFileSync(src, tmp);
    const fd = fs.openSync(tmp, 'r');
    try { parseHeaderFromFile(fd); } finally { fs.closeSync(fd); }
    fs.copyFileSync(tmp, ASAR);
    fs.rmSync(tmp, { force: true });
    restored.push('app.asar');
  }
  for (const pf of meta.profileFiles || []) {
    const src = path.join(dir, 'profile', ...pf.path.split('/'));
    const dst = path.join(PROFILE, ...pf.path.split('/'));
    if (!fs.existsSync(src)) throw new Error('备份缺少文件: ' + src);
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    const tmp = dst + '.dsh-cot-cn-constraint.restore.tmp';
    fs.copyFileSync(src, tmp);
    fs.copyFileSync(tmp, dst);
    fs.rmSync(tmp, { force: true });
    restored.push('profile:' + pf.path);
  }
  if (!restored.length) throw new Error('该备份目录中没有可恢复的文件: ' + dir);
  return { mode: 'restore', backup: dir, restored, message: `已从备份恢复 ${restored.length} 项: ${dir}` };
}

function main() {
  const manifest = loadManifest();
  let result;
  if (args.mode === 'status') result = publicStatus(manifest);
  else if (args.mode === 'set') result = applySet(manifest);
  else if (args.mode === 'set-one') result = applyOne(manifest);
  else if (args.mode === 'batch') result = applyBatch(manifest);
  else if (args.mode === 'auto-apply') result = autoApply({ profileDir: PROFILE, dataDir: DATA, stateDir: STATE_DIR });
  else if (args.mode === 'auto-restore') result = autoRestore({ profileDir: PROFILE, dataDir: DATA, stateDir: STATE_DIR });
  else if (args.mode === 'auto-status') result = autoSummary(STATE_DIR);
  else if (args.mode === 'restore') result = restore();
  else if (args.mode === 'check') {
    const groups = publicStatus(manifest).groups;
    result = { mode: 'check', groups };
    for (const g of Object.values(groups)) {
      if (g.counts.changed || g.counts.missing) process.exitCode = 1;
    }
  } else if (args.mode === 'list') {
    result = { mode: 'list', files: manifest.files.map((f) => ({ location: f.location, path: f.path, group: f.group, category: f.category, label: f.label })) };
  } else throw new Error('未知 mode: ' + args.mode);

  if (args.json) {
    process.stdout.write(JSON.stringify(result, null, 2) + '\n');
  } else {
    console.log(JSON.stringify(result, null, 2));
    if (result.message) console.log(result.message);
    else if (result.groups) {
      for (const [g, v] of Object.entries(result.groups)) {
        console.log(`[${g}] zh=${v.counts.zh} source=${v.counts.source} previous=${v.counts.previous} changed=${v.counts.changed} missing=${v.counts.missing}`);
        if (args.mode === 'status') for (const f of v.files) console.log(`  [${f.state}] ${f.location}:${f.path}`);
      }
    }
  }
}

try { main(); } catch (e) {
  console.error('错误: ' + e.message);
  process.exitCode = 1;
}
