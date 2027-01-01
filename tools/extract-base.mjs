// 从 Prompt Backup 目录提取基础的原版/译文文件到内容寻址仓库 data/blobs/<sha256>（不写按路径复制的旧目录）。
// 用法: node tools/extract-base.mjs
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { writeBlob } from '../lib/storage.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const PB = process.env.PROMPT_BACKUP || 'D:/Somi/OneDrive/Documents/Deepseek Harness/Prompt Backup';
const DATA = path.join(ROOT, 'data');
const BLOBS = path.join(DATA, 'blobs');
const sha256 = (buf) => crypto.createHash('sha256').update(buf).digest('hex');

function parseAsar(file) {
  const fd = fs.openSync(file, 'r');
  const lead = Buffer.alloc(16);
  fs.readSync(fd, lead, 0, 16, 0);
  if (lead.readUInt32LE(0) !== 4) throw new Error('not an asar file: ' + file);
  const headerPickleSize = lead.readUInt32LE(4);
  const payloadSize = lead.readUInt32LE(8);
  const jsonLen = lead.readUInt32LE(12);
  const base = 8 + headerPickleSize;
  const raw = Buffer.alloc(jsonLen);
  fs.readSync(fd, raw, 0, jsonLen, 16);
  const header = JSON.parse(raw.toString('utf8'));
  return { fd, header, base };
}

function readEntry(fd, base, entry) {
  if (entry.unpacked || entry.link !== undefined) throw new Error('cannot read unpacked/link entry');
  const offset = base + Number(entry.offset);
  const buf = Buffer.alloc(Number(entry.size));
  fs.readSync(fd, buf, 0, Number(entry.size), offset);
  return buf;
}

function getEntry(header, p) {
  let node = header;
  for (const part of p.split('/')) {
    if (!node.files || !(part in node.files)) return undefined;
    node = node.files[part];
  }
  return node;
}

const manifest = JSON.parse(fs.readFileSync(path.join(PB, 'manifest.json'), 'utf8'));
const backups = fs.readdirSync(path.join(PB, 'backups')).sort();
const srcBackup = path.join(PB, 'backups', backups[0]);
const srcAsarPath = path.join(srcBackup, 'app.asar');
const srcAsar = parseAsar(srcAsarPath);
const srcBackupMeta = JSON.parse(fs.readFileSync(path.join(srcBackup, 'backup.json'), 'utf8'));

let nAsar = 0;
let nProfile = 0;
const problems = [];
for (const item of manifest.files) {
  // 译文
  const zhSrc = path.join(PB, 'files', item.location, ...item.path.split('/'));
  const zhBuf = fs.readFileSync(zhSrc);
  if (sha256(zhBuf) !== item.sha256) problems.push('zh hash mismatch: ' + item.path);
  writeBlob(BLOBS, zhBuf);
  // 原版
  if (item.location === 'asar') {
    const entry = getEntry(srcAsar.header, item.path);
    if (!entry) { problems.push('missing asar entry in backup A: ' + item.path); continue; }
    const buf = readEntry(srcAsar.fd, srcAsar.base, entry);
    if (sha256(buf) !== item.sourceSha256) problems.push('source hash mismatch: ' + item.path);
    writeBlob(BLOBS, buf);
    nAsar++;
  } else {
    const srcPath = path.join(srcBackup, 'profile', ...item.path.split('/'));
    const buf = fs.readFileSync(srcPath);
    if (sha256(buf) !== item.sourceSha256) problems.push('source hash mismatch (profile): ' + item.path);
    writeBlob(BLOBS, buf);
    nProfile++;
  }
}
fs.closeSync(srcAsar.fd);
console.log(`extracted to content-addressed blobs: asar=${nAsar} profile=${nProfile} total=${manifest.files.length} from backup ${backups[0]}`);
if (problems.length) {
  console.log('PROBLEMS:');
  for (const p of problems) console.log('  ' + p);
}
