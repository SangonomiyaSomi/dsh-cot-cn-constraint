// 校验补丁文件：node tools/verify-patch.mjs <patch.json> [...]
// 规则：每个 old 在源文件中恰好出现一次；new 非空且不等于 old；
// 顺序应用后输出结果摘要。不修改任何文件。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isContentAddressedManifest, readBlob } from '../lib/storage.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const DATA = path.join(ROOT, 'data');

function sourceFor(item) {
  // 新格式：从根清单的逻辑条目解析 sourceSha256，再从内容寻址 blob 仓库读取原文。
  try {
    const manifest = JSON.parse(fs.readFileSync(path.join(DATA, 'manifest.json'), 'utf8'));
    if (isContentAddressedManifest(manifest)) {
      const entry = manifest.files.find((f) => f.location === item.location && f.path === item.path);
      if (entry && typeof entry.sourceSha256 === 'string') {
        try {
          const buf = readBlob(DATA, manifest, entry.sourceSha256);
          return { text: buf.toString('utf8'), from: 'blobs/' + entry.sourceSha256 };
        } catch { /* 继续尝试旧格式或 profile 原件 */ }
      }
    }
  } catch { /* 清单不存在时回退旧布局 */ }
  const p = path.join(DATA, 'source', item.location, ...item.path.split('/'));
  if (fs.existsSync(p)) return { text: fs.readFileSync(p, 'utf8'), from: p };
  if (item.location === 'profile') {
    const prof = process.env.DSH_PROFILE_DIR || path.join(process.env.USERPROFILE, '.dsh', 'profiles', 'desktop');
    const q = path.join(prof, ...item.path.split('/'));
    if (fs.existsSync(q)) return { text: fs.readFileSync(q, 'utf8'), from: q };
  }
  return null;
}

export function verifyPatchFile(file) {
  const errors = [];
  const doc = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (!doc || !Array.isArray(doc.files)) return { errors: ['顶层必须是 {"files":[...]}'], files: [] };
  const results = [];
  for (const item of doc.files) {
    const tag = `${item.location}:${item.path}`;
    if (!['asar', 'profile'].includes(item.location)) { errors.push(`${tag}: 非法 location`); continue; }
    if (typeof item.path !== 'string' || !item.path) { errors.push(`${tag}: 缺少 path`); continue; }
    if (!Array.isArray(item.patches) || item.patches.length === 0) { errors.push(`${tag}: patches 为空`); continue; }
    const src = sourceFor(item);
    if (!src) { errors.push(`${tag}: 找不到源文件 data/source/${item.location}/${item.path}`); continue; }
    let text = src.text;
    for (let i = 0; i < item.patches.length; i++) {
      const p = item.patches[i];
      const where = `${tag} patch#${i + 1}`;
      if (typeof p.old !== 'string' || !p.old) { errors.push(`${where}: old 为空`); continue; }
      if (typeof p.new !== 'string' || !p.new) { errors.push(`${where}: new 为空`); continue; }
      if (p.new === p.old) { errors.push(`${where}: new 与 old 相同`); continue; }
      const count = text.split(p.old).length - 1;
      const want = p.count === undefined ? 1 : p.count;
      if (count !== want) { errors.push(`${where}: old 在当前文本中出现 ${count} 次（要求 ${want} 次）`); continue; }
      const idx = text.indexOf(p.old);
      text = text.slice(0, idx) + p.new + text.slice(idx + p.old.length);
    }
    results.push({ path: item.path, location: item.location, patches: item.patches.length, bytes: text.length });
  }
  return { errors, files: results };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const files = process.argv.slice(2);
  if (files.length === 0) { console.error('用法: node tools/verify-patch.mjs <patch.json> [...]'); process.exit(2); }
  let bad = 0;
  for (const f of files) {
    let r;
    try { r = verifyPatchFile(f); } catch (e) { console.error(`ERROR ${f}: ${e.message}`); bad++; continue; }
    if (r.errors.length) {
      bad++;
      console.error(`FAIL ${f}`);
      for (const e of r.errors) console.error('  - ' + e);
    } else {
      console.log(`OK ${f}: ${r.files.length} files`);
      for (const x of r.files) console.log(`   ${x.location}:${x.path} (${x.patches} patches)`);
    }
  }
  process.exit(bad ? 1 : 0);
}
