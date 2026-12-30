// 从当前安装的 app.asar 提取"新增覆盖"的官方文件原版到内容寻址仓库 data/blobs/<sha256>。
// 仅提取 lib/ 下的 .js 文件（排除 .d.ts/.map）；跳过基础 manifest 已覆盖的路径。
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { writeBlob } from '../lib/storage.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const DATA = path.join(ROOT, 'data');
const BLOBS = path.join(DATA, 'blobs');
const RES = process.env.DSH_RESOURCES || path.join(process.env.LOCALAPPDATA, 'Programs', 'DeepSeek Harness', 'resources');
const ASAR = path.join(RES, 'app.asar');

const PKGS = [
  'dsh-agent-instructions', 'dsh-cli-account', 'dsh-cua-mcp', 'dsh-experimental-tool-worktree',
  'dsh-file-reference-local', 'dsh-mcp-client', 'dsh-mcp-resources', 'dsh-plan-mode',
  'dsh-plugin-manager', 'dsh-plugin-market', 'dsh-subagent', 'dsh-tool-ask-user', 'dsh-tool-bash',
  'dsh-tool-bash-persistent', 'dsh-tool-cordis', 'dsh-tool-document', 'dsh-tool-exec-host',
  'dsh-tool-present', 'dsh-tool-pwsh-persistent', 'dsh-tool-ralph', 'dsh-tool-registry-ptc',
  'dsh-tool-session-control', 'dsh-tool-str-replace-editor', 'dsh-tool-todo', 'dsh-tool-workflow',
  'dsh-tool-workspace-dependencies', 'dsh-tools', 'dsh-web-deepseek-api', 'dsh-skill-filesystem',
];

const sha256 = (b) => crypto.createHash('sha256').update(b).digest('hex');

function parseAsar(file) {
  const fd = fs.openSync(file, 'r');
  const lead = Buffer.alloc(16);
  fs.readSync(fd, lead, 0, 16, 0);
  if (lead.readUInt32LE(0) !== 4) throw new Error('bad asar');
  const headerPickleSize = lead.readUInt32LE(4);
  const jsonLen = lead.readUInt32LE(12);
  const base = 8 + headerPickleSize;
  const raw = Buffer.alloc(jsonLen);
  fs.readSync(fd, raw, 0, jsonLen, 16);
  return { fd, base, header: JSON.parse(raw.toString('utf8')) };
}
function readEntry(fd, base, e) {
  const buf = Buffer.alloc(Number(e.size));
  fs.readSync(fd, buf, 0, Number(e.size), base + Number(e.offset));
  return buf;
}
function walk(node, prefix, out) {
  for (const [k, v] of Object.entries(node.files || {})) {
    const p = prefix ? prefix + '/' + k : k;
    if (v.files) walk(v, p, out);
    else out.push([p, v]);
  }
}

// 基础 manifest 已有路径
const baseManifest = path.join(DATA, 'manifest.json');
let basePaths = new Set();
if (fs.existsSync(baseManifest)) {
  for (const it of JSON.parse(fs.readFileSync(baseManifest, 'utf8')).files || []) basePaths.add(it.path);
}

const { fd, base, header } = parseAsar(ASAR);
const all = [];
walk(header, '', all);
const entries = all.filter(([p, e]) => {
  const m = p.match(/^dsh\/node_modules\/@deepseek-ai\/([^/]+)\/(.+)$/);
  if (!m) return false;
  if (!PKGS.includes(m[1])) return false;
  const rel = m[2];
  if (!rel.startsWith('lib/')) return false;
  if (!/\.(js|cjs)$/.test(rel)) return false;
  if (rel.endsWith('.d.ts')) return false;
  if (basePaths.has(p)) return false;
  return true;
});

let n = 0, total = 0;
const report = [];
for (const [p, e] of entries) {
  const buf = readEntry(fd, base, e);
  writeBlob(BLOBS, buf);
  n++; total += buf.length;
  // 提取 defineTool 名称
  const text = buf.toString('utf8');
  const names = [...text.matchAll(/defineTool\s*\(\s*\{[^}]{0,400}?name\s*:\s*['"`]([a-z0-9_]+)['"`]/g)].map(x => x[1]);
  report.push({ path: p, size: buf.length, tools: [...new Set(names)] });
}
fs.closeSync(fd);
console.log(`extracted ${n} new source files into content-addressed blobs, ${(total / 1024).toFixed(1)} KB`);
for (const r of report) console.log(`${String(r.size).padStart(8)}  ${r.path}  ${r.tools.length ? '  TOOLS: ' + r.tools.join(',') : ''}`);
