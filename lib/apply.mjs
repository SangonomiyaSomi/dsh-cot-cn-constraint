#!/usr/bin/env node
// 提示词中文化/还原引擎（纯 Node，无依赖）。
// 用法:
//   node lib/apply.mjs --mode status  [--group official|third-party|all] [--json]
//   node lib/apply.mjs --mode set     --group <g> --target zh|source [--force] [--json]
//   node lib/apply.mjs --mode restore [--backup <dir>] [--json]
//   node lib/apply.mjs --mode check   [--json]
//   node lib/apply.mjs --mode list
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import os from 'node:os';
import { fileURLToPath } from 'node:url';

// 若以 Electron（ELECTRON_RUN_AS_NODE=1）运行，禁用 asar 虚拟文件系统，
// 以便把 app.asar 当作普通二进制文件读写。
if (process.versions && process.versions.electron) process.noAsar = true;

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PLUGIN_ROOT = path.resolve(HERE, '..');
const sha256 = (buf) => crypto.createHash('sha256').update(buf).digest('hex');

function parseArgs(argv) {
  const out = { mode: 'status', group: 'all', target: 'zh', force: false, json: false };
  const need = { '--mode': 'mode', '--group': 'group', '--target': 'target', '--data': 'data', '--resources': 'resources', '--profile': 'profile', '--backup-root': 'backupRoot', '--backup': 'backup' };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--force') { out.force = true; continue; }
    if (a === '--json') { out.json = true; continue; }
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
  console.log('用法: node lib/apply.mjs --mode status|set|restore|check|list [--group official|third-party|all] [--target zh|source] [--force] [--json] [--data <dir>] [--resources <dir>] [--profile <dir>] [--backup-root <dir>] [--backup <dir>]');
  process.exit(0);
}

const DATA = args.data ? path.resolve(args.data) : path.join(PLUGIN_ROOT, 'data');
const RESOURCES = args.resources ? path.resolve(args.resources) : (process.env.DSH_RESOURCES || path.join(process.env.LOCALAPPDATA || '', 'Programs', 'DeepSeek Harness', 'resources'));
const PROFILE = args.profile ? path.resolve(args.profile) : (process.env.DSH_PROFILE_DIR || path.join(os.homedir(), '.dsh', 'profiles', 'desktop'));
const BACKUP_ROOT = args.backupRoot ? path.resolve(args.backupRoot) : path.join(os.homedir(), '.dsh', 'dsh-cot-cn-constraint', 'backups');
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
function loadManifest() {
  const m = JSON.parse(fs.readFileSync(path.join(DATA, 'manifest.json'), 'utf8'));
  if (!Array.isArray(m.files)) throw new Error('manifest.json 缺少 files。');
  return m;
}
function classify(cur, item) {
  // 译文与原版完全一致时，当前内容就是“原版”，避免被误判为“已中文化”。
  if (cur === item.sha256 && cur !== item.sourceSha256) return 'zh';
  if (item.previousSha256 && cur === item.previousSha256 && cur !== item.sourceSha256) return 'previous';
  if (cur === item.sourceSha256) return 'source';
  if (cur === item.sha256) return 'zh';
  return 'changed';
}
function targetPath(item) {
  return item.location === 'asar' ? ASAR : path.join(PROFILE, ...item.path.split('/'));
}
function groupOf(item) { return item.group; }
function wantGroups(manifest) {
  if (args.group === 'all') return manifest.files;
  if (args.group !== 'official' && args.group !== 'third-party') throw new Error('--group 只能是 official | third-party | all');
  return manifest.files.filter((f) => groupOf(f) === args.group);
}

function collectStates(manifest, group) {
  const items = group === 'all' ? manifest.files : manifest.files.filter((f) => f.group === group);
  const states = [];
  let fd = null, parsed = null;
  try {
    const needAsar = items.some((i) => i.location === 'asar');
    if (needAsar) {
      if (!fs.existsSync(ASAR)) throw new Error('找不到 app.asar: ' + ASAR);
      fd = fs.openSync(ASAR, 'r');
      parsed = parseHeaderFromFile(fd);
    }
    for (const item of items) {
      let cur = null, state = 'missing';
      if (item.location === 'asar') {
        const entry = getEntry(parsed.header, item.path);
        if (entry && !entry.files) {
          cur = hashOfEntry(fd, parsed.base, entry);
          if (cur) state = classify(cur, item);
        }
      } else {
        const p = targetPath(item);
        if (fs.existsSync(p)) { cur = sha256(fs.readFileSync(p)); state = classify(cur, item); }
      }
      states.push({ item, state, cur });
    }
  } finally {
    if (fd !== null) fs.closeSync(fd);
  }
  return states;
}

function summary(states) {
  const counts = { zh: 0, source: 0, previous: 0, changed: 0, missing: 0 };
  for (const s of states) counts[s.state]++;
  return counts;
}

function publicStatus(manifest) {
  const groups = {};
  for (const g of ['official', 'third-party']) {
    const items = manifest.files.filter((f) => f.group === g);
    if (!items.length) continue;
    const states = collectStates(manifest, g);
    groups[g] = {
      counts: summary(states),
      files: states.map((s) => ({ location: s.item.location, path: s.item.path, label: s.item.label, category: s.item.category, state: s.state })),
    };
  }
  return { mode: 'status', resources: RESOURCES, profile: PROFILE, backupRoot: BACKUP_ROOT, groups };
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

function applySet(manifest) {
  if (args.group === 'all' || (args.group !== 'official' && args.group !== 'third-party')) {
    throw new Error('set 需要 --group official 或 --group third-party');
  }
  const target = args.target === 'zh' ? 'zh' : args.target === 'source' ? 'source' : null;
  if (!target) throw new Error('--target 只能是 zh 或 source');
  const states = collectStates(manifest, args.group);
  const toChange = [];
  const problems = [];
  const missing = [];
  for (const s of states) {
    if (s.state === target) continue;
    if (target === 'zh' && s.item.sha256 === s.item.sourceSha256 && s.state === 'source') continue;
    if (s.state === 'missing') { missing.push(`缺失: ${s.item.location}: ${s.item.path}`); continue; }
    if (s.state === 'changed' && !args.force) { problems.push(`已变化（跳过，需 --force）: ${s.item.location}: ${s.item.path}`); continue; }
    toChange.push(s);
  }
  if (missing.length) throw new Error('存在缺失的目标文件：\n' + missing.join('\n'));
  if (problems.length && !args.force) {
    throw new Error('存在无法安全替换的文件：\n' + problems.join('\n'));
  }
  if (toChange.length === 0) {
    return { mode: 'set', group: args.group, target, changed: 0, alreadyTarget: states.length, backup: null, message: '所有目标已经是该状态，无需变更。' };
  }
  const toChangeFiltered = toChange;
  // 读取目标字节
  const targets = new Map();
  for (const s of toChangeFiltered) {
    const baseDir = target === 'zh' ? path.join(DATA, 'files') : path.join(DATA, 'source');
    const p = path.join(baseDir, s.item.location, ...s.item.path.split('/'));
    if (!fs.existsSync(p)) throw new Error('缺少目标数据文件: ' + p);
    const buf = fs.readFileSync(p);
    const wantSha = target === 'zh' ? s.item.sha256 : s.item.sourceSha256;
    if (sha256(buf) !== wantSha) throw new Error('目标数据文件哈希与 manifest 不一致: ' + p);
    targets.set(s, buf);
  }
  const asarReplace = new Map();
  for (const s of toChangeFiltered) if (s.item.location === 'asar') asarReplace.set(s.item.path, targets.get(s));
  const changedAsar = toChangeFiltered.filter((s) => s.item.location === 'asar');
  const changedProfile = toChangeFiltered.filter((s) => s.item.location === 'profile');

  let tmpPath = null;
  if (changedAsar.length) {
    if (!fs.existsSync(ASAR)) throw new Error('找不到 app.asar: ' + ASAR);
    tmpPath = ASAR + '.dsh-cot-cn-constraint.tmp';
    rebuildAsar(tmpPath, asarReplace);
  }
  const bdir = makeBackup(toChangeFiltered, { action: 'set', group: args.group, target });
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
  return {
    mode: 'set', group: args.group, target,
    changed: toChangeFiltered.length, changedAsar: changedAsar.length, changedProfile: changedProfile.length,
    backup: bdir,
    message: `已切换 ${toChangeFiltered.length} 个文件（asar ${changedAsar.length}，profile ${changedProfile.length}），备份在 ${bdir}`,
  };
}

function findLatestBackup() {
  if (!fs.existsSync(BACKUP_ROOT)) throw new Error('没有备份目录: ' + BACKUP_ROOT);
  const dirs = fs.readdirSync(BACKUP_ROOT).map((n) => path.join(BACKUP_ROOT, n)).filter((p) => fs.statSync(p).isDirectory()).sort();
  if (!dirs.length) throw new Error('没有可用备份: ' + BACKUP_ROOT);
  return dirs[dirs.length - 1];
}

function restore() {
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
