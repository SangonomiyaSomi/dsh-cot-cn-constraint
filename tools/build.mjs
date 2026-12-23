// 构建 data/manifest.json 与 data/catalog.json。
// 用法: node tools/build.mjs
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { verifyPatchFile } from './verify-patch.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const DATA = path.join(ROOT, 'data');
const PATCH_DIR = path.join(ROOT, 'tools', 'patches');
const sha256 = (buf) => crypto.createHash('sha256').update(buf).digest('hex');
const OFFICIAL = (p) => p.includes('/@deepseek-ai/');
// 官方选装插件（安装在 profile 中的子智能体工具、连接器等）单独成类，不计入官方“全部开启”。
const OPTIONAL_OFFICIAL_CATEGORY = 'subagent-connectors';
const OPTIONAL_OFFICIAL_LABEL = '子智能体工具与连接器';

function inferGroup(location, p) {
  if (location === 'profile' && !p.includes('node_modules/@deepseek-ai/')) return 'third-party';
  return 'official';
}
function inferCategory(location, p, group) {
  if (group === 'third-party') return 'plugin-info';
  if (group === 'official' && location === 'profile') return OPTIONAL_OFFICIAL_CATEGORY;
  if (/\/presets\/|cordis\.patch\.yml$/.test(p)) return 'initial-system';
  if (/SKILL\.md$/.test(p)) return 'skill-guide';
  if (/\/dsh-tool-|\/dsh-tools\/|plugin-market\/lib\/types\/tools\.js|plugin-manager\/lib\/types\/tools\.js/.test(p)) return 'tool-info';
  if (/\/dsh-system-prompt\/|\/dsh-agent-loop\/|\/dsh-base\//.test(p)) return 'initial-system';
  if (/\/dsh-skill\/|\/dsh-skill-office\/|\/dsh-skill-filesystem\/|\/dsh-tool-skill\//.test(p)) return 'skill-guide';
  if (/dsh-mcp-client\/lib\/types\/tool-loading|\/tools\.js$/.test(p)) return 'tool-info';
  return 'dynamic-context';
}
const CATEGORIES = {
  official: [['initial-system', '初始系统提示词'], ['dynamic-context', '动态上下文'], ['tool-info', '工具信息'], ['skill-guide', '技能说明'], [OPTIONAL_OFFICIAL_CATEGORY, OPTIONAL_OFFICIAL_LABEL]],
  'third-party': [['plugin-info', '插件说明']],
};
const CATEGORY_LABELS = {
  'initial-system': '初始系统提示词',
  'dynamic-context': '动态上下文',
  'tool-info': '工具信息',
  'skill-guide': '技能说明',
  'plugin-info': '插件说明',
  [OPTIONAL_OFFICIAL_CATEGORY]: OPTIONAL_OFFICIAL_LABEL,
};

function makeLineSegments(aStr, bStr) {
  const a = aStr.replace(/\r\n/g, '\n').split('\n');
  const b = bStr.replace(/\r\n/g, '\n').split('\n');
  if (a.length !== b.length) {
    let p = 0;
    while (p < a.length && p < b.length && a[p] === b[p]) p++;
    let s = 0;
    while (s < a.length - p && s < b.length - p && a[a.length - 1 - s] === b[b.length - 1 - s]) s++;
    const oldMid = a.slice(p, a.length - s).join('\n');
    const newMid = b.slice(p, b.length - s).join('\n');
    if (oldMid === newMid) return [];
    return [{ label: `L${p + 1}-L${a.length - s}`, old: oldMid, new: newMid }];
  }
  const segs = [];
  let i = 0;
  while (i < a.length) {
    if (a[i] === b[i]) { i++; continue; }
    let j = i;
    while (j < a.length && a[j] !== b[j]) j++;
    segs.push({ label: `L${i + 1}-L${j}`, old: a.slice(i, j).join('\n'), new: b.slice(i, j).join('\n') });
    i = j;
  }
  return segs;
}

function main() {
  const baseDoc = JSON.parse(fs.readFileSync(path.join(DATA, 'base.json'), 'utf8'));
  const baseItems = baseDoc.files;
  const baseKey = new Set(baseItems.map((i) => i.location + '\0' + i.path));

  // 1. 补丁
  const patchFiles = fs.existsSync(PATCH_DIR) ? fs.readdirSync(PATCH_DIR).filter((n) => n.endsWith('.json')).sort() : [];
  const items = new Map(); // key -> item
  for (const b of baseItems) {
    const key = b.location + '\0' + b.path;
    const group = inferGroup(b.location, b.path);
    items.set(key, {
      location: b.location, path: b.path, group,
      category: b.category || inferCategory(b.location, b.path, group),
      label: b.label || b.path.split('/').slice(-2).join('/'),
      base: true, previousSha256: b.previousSha256,
    });
  }
  let patchedCount = 0;
  for (const pf of patchFiles) {
    const file = path.join(PATCH_DIR, pf);
    const r = verifyPatchFile(file);
    if (r.errors.length) {
      console.error(`补丁校验失败 ${pf}:`);
      for (const e of r.errors) console.error('  - ' + e);
      process.exit(1);
    }
    const doc = JSON.parse(fs.readFileSync(file, 'utf8'));
    for (const it of doc.files) {
      const key = it.location + '\0' + it.path;
      if (baseKey.has(key)) {
        console.error(`补丁 ${pf} 试图修改基础覆盖文件（已由 v2 完整翻译）: ${it.path}`);
        process.exit(1);
      }
      const group = it.group || inferGroup(it.location, it.path);
      let category = it.category || inferCategory(it.location, it.path, group);
      // 无论补丁条目原先声明什么分类，官方选装（profile）文件统一归入独立分类。
      if (group === 'official' && it.location === 'profile') category = OPTIONAL_OFFICIAL_CATEGORY;
      const srcPath = path.join(DATA, 'source', it.location, ...it.path.split('/'));
      if (!fs.existsSync(srcPath)) {
        console.error(`缺少源文件: ${srcPath}`);
        process.exit(1);
      }
      const srcText = fs.readFileSync(srcPath, 'utf8');
      let out = srcText;
      for (let i = 0; i < it.patches.length; i++) {
        const p = it.patches[i];
        const c = out.split(p.old).length - 1;
        const want = p.count === undefined ? 1 : p.count;
        if (c !== want) {
          console.error(`应用补丁失败 ${it.path} patch#${i + 1}: old 出现 ${c} 次（要求 ${want}）`);
          process.exit(1);
        }
        const idx = out.indexOf(p.old);
        out = out.slice(0, idx) + p.new + out.slice(idx + p.old.length);
      }
      const outPath = path.join(DATA, 'files', it.location, ...it.path.split('/'));
      fs.mkdirSync(path.dirname(outPath), { recursive: true });
      fs.writeFileSync(outPath, out, 'utf8');
      patchedCount++;
      // 可选：同一官方文件在不同机器上可能存在于多个合法「原版」变体（例如早期本地部分译文）。
      // alternates 列出各变体的 SHA-256；对应字节存放在 data/source-variants/<sha>/<location>/<path>。
      const sourceVariants = [];
      for (const alt of it.alternates || []) {
        if (typeof alt !== 'string' || !/^[0-9a-f]{64}$/.test(alt)) {
          console.error(`补丁 ${pf} 文件 ${it.path}: alternates 含非法哈希 ${String(alt)}`);
          process.exit(1);
        }
        const variantRel = ['source-variants', alt, it.location, ...it.path.split('/')].join('/');
        const variantPath = path.join(DATA, ...variantRel.split('/'));
        if (!fs.existsSync(variantPath)) {
          console.error(`缺少原版变体文件: ${variantPath}`);
          process.exit(1);
        }
        const variantBuf = fs.readFileSync(variantPath);
        if (sha256(variantBuf) !== alt) {
          console.error(`原版变体哈希不一致: ${variantPath}`);
          process.exit(1);
        }
        if (alt === sha256(Buffer.from(srcText, 'utf8')) || sha256(variantBuf) === sha256(fs.readFileSync(path.join(DATA, 'files', it.location, ...it.path.split('/'))))) {
          console.error(`原版变体哈希不能与主原版或译文相同: ${alt}`);
          process.exit(1);
        }
        if (!sourceVariants.some((v) => v.sha256 === alt)) sourceVariants.push({ sha256: alt, file: variantRel });
      }
      items.set(key, {
        location: it.location, path: it.path, group, category,
        label: it.label || it.path.split('/').slice(-2).join('/'),
        base: false,
        previousSha256: it.previousSha256,
        ...(sourceVariants.length ? { sourceVariants } : {}),
        segments: it.patches.map((p, i) => ({ label: p.label || `chunk ${i + 1}`, old: p.old, new: p.new })),
      });
    }
  }

  // 1.5 同一官方文件在不同 DSH rc 版本中可能有不同的原件与译文。
  // 主条目始终保存 rc.5 的原版/译文；editions.json 为旧 rc 版本登记原版变体和匹配该版本的完整译文，
  // 使旧版运行时只切换提示词，不把较新版本的代码行为带过去。
  const editionsFile = path.join(DATA, 'editions.json');
  if (fs.existsSync(editionsFile)) {
    const editionDoc = JSON.parse(fs.readFileSync(editionsFile, 'utf8'));
    if (!editionDoc || editionDoc.formatVersion !== 1 || !Array.isArray(editionDoc.variants)) {
      console.error('data/editions.json 格式错误：需要 formatVersion=1 和 variants 数组');
      process.exit(1);
    }
    const seenEditionSources = new Set();
    for (const ed of editionDoc.variants) {
      const key = ed.location + '\0' + ed.path;
      const it = items.get(key);
      if (!it || it.group !== 'official' || it.location !== 'asar') {
        console.error(`版本译文只能引用已有官方 asar 条目: ${String(ed.path)}`);
        process.exit(1);
      }
      if (!/^[0-9a-f]{64}$/.test(ed.sourceSha256) || !/^[0-9a-f]{64}$/.test(ed.sha256)) {
        console.error(`版本译文哈希格式错误: ${ed.path}`);
        process.exit(1);
      }
      if (!Array.isArray(ed.versions) || ed.versions.length === 0 || ed.versions.some((v) => typeof v !== 'string' || !/^0\.3\.0-rc\.[1-4]$/.test(v))) {
        console.error(`版本译文 versions 只能列出 rc.1–rc.4: ${ed.path}`);
        process.exit(1);
      }
      if (typeof ed.file !== 'string' || !/^localized-variants\/[0-9a-f]{64}\/asar\//.test(ed.file) || ed.file.includes('..')) {
        console.error(`版本译文路径非法: ${String(ed.file)}`);
        process.exit(1);
      }
      const mainSrc = fs.readFileSync(path.join(DATA, 'source', ed.location, ...ed.path.split('/')));
      if (ed.sourceSha256 === sha256(mainSrc)) {
        console.error(`旧版原版变体不能与主原版相同: ${ed.path}`);
        process.exit(1);
      }
      const variantRel = ['source-variants', ed.sourceSha256, ed.location, ...ed.path.split('/')].join('/');
      const variantPath = path.join(DATA, ...variantRel.split('/'));
      if (!fs.existsSync(variantPath) || sha256(fs.readFileSync(variantPath)) !== ed.sourceSha256) {
        console.error(`缺少原版变体或哈希不一致: ${variantPath}`);
        process.exit(1);
      }
      const zhPath = path.join(DATA, ...ed.file.split('/'));
      if (!fs.existsSync(zhPath)) {
        console.error(`缺少旧版译文文件: ${zhPath}`);
        process.exit(1);
      }
      const zhBuf = fs.readFileSync(zhPath);
      if (sha256(zhBuf) !== ed.sha256) {
        console.error(`旧版译文哈希不一致: ${zhPath}`);
        process.exit(1);
      }
      if (ed.sha256 === ed.sourceSha256 || ed.sha256 === sha256(fs.readFileSync(path.join(DATA, 'files', ed.location, ...ed.path.split('/'))))) {
        console.error(`旧版译文不能与旧版原版或主译文相同: ${ed.path}`);
        process.exit(1);
      }
      const dedupe = key + '\0' + ed.sourceSha256;
      if (seenEditionSources.has(dedupe)) {
        console.error(`同一原版变体重复登记译文: ${ed.path} ${ed.sourceSha256}`);
        process.exit(1);
      }
      seenEditionSources.add(dedupe);
      it.sourceVariants = it.sourceVariants || [];
      if (!it.sourceVariants.some((v) => v.sha256 === ed.sourceSha256)) {
        it.sourceVariants.push({ sha256: ed.sourceSha256, file: variantRel });
      }
      it.localizedVariants = it.localizedVariants || [];
      it.localizedVariants.push({ sourceSha256: ed.sourceSha256, sha256: ed.sha256, file: ed.file, versions: [...new Set(ed.versions)].sort() });
    }
  }

  // 2. manifest + catalog
  const manifestFiles = [];
  const catalog = new Map(); // group -> category -> files[]
  for (const [key, it] of items) {
    const srcPath = path.join(DATA, 'source', it.location, ...it.path.split('/'));
    const zhPath = path.join(DATA, 'files', it.location, ...it.path.split('/'));
    if (!fs.existsSync(srcPath)) { console.error(`缺少原版文件: ${srcPath}`); process.exit(1); }
    if (!fs.existsSync(zhPath)) { console.error(`缺少译文文件: ${zhPath}`); process.exit(1); }
    const srcBuf = fs.readFileSync(srcPath);
    const zhBuf = fs.readFileSync(zhPath);
    // 译文与原版完全相同的文件没有可切换内容，不进入清单，避免开关状态永远“部分开启”。
    if (sha256(srcBuf) === sha256(zhBuf)) continue;
    const mf = {
      location: it.location, path: it.path, group: it.group, category: it.category,
      label: it.label, sourceSha256: sha256(srcBuf), sha256: sha256(zhBuf),
    };
    if (it.previousSha256) mf.previousSha256 = it.previousSha256;
    if (it.sourceVariants && it.sourceVariants.length) {
      for (const v of it.sourceVariants) {
        if (!fs.existsSync(path.join(DATA, ...v.file.split('/')))) { console.error(`缺少原版变体文件: ${v.file}`); process.exit(1); }
      }
      mf.sourceVariants = it.sourceVariants;
    }
    if (it.localizedVariants && it.localizedVariants.length) {
      mf.localizedVariants = it.localizedVariants;
    }
    manifestFiles.push(mf);

    const segments = it.segments || makeLineSegments(srcBuf.toString('utf8'), zhBuf.toString('utf8'));
    if (!catalog.has(it.group)) catalog.set(it.group, new Map());
    const cats = catalog.get(it.group);
    if (!cats.has(it.category)) cats.set(it.category, []);
    cats.get(it.category).push({
      location: it.location, path: it.path, label: it.label, category: it.category,
      sourceSize: srcBuf.length, zhSize: zhBuf.length,
      segments: segments.filter((s) => s.old !== s.new),
    });
  }

  const manifest = {
    formatVersion: 2,
    builtFor: '0.3.0-rc.5',
    generatedAt: new Date().toISOString(),
    groups: {
      official: { label: '官方提示词' },
      'third-party': { label: '第三方插件' },
    },
    files: manifestFiles,
  };
  fs.writeFileSync(path.join(DATA, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n', 'utf8');

  const catalogGroups = [];
  for (const group of ['official', 'third-party']) {
    const catList = CATEGORIES[group].map(([id, label]) => ({
      id, label,
      ...(id === OPTIONAL_OFFICIAL_CATEGORY ? { optional: true, excludeFromAll: true } : {}),
      files: catalog.get(group)?.get(id) || [],
    }));
    const any = catList.some((c) => c.files.length > 0);
    // 允许补丁声明的其他分类（如 third-party 的 dynamic-context）
    const cats = catalog.get(group);
    if (cats) for (const [cid, files] of cats) if (!CATEGORIES[group].some(([x]) => x === cid)) catList.push({ id: cid, label: CATEGORY_LABELS[cid] || cid, files });
    if (any || catList.some((c) => c.files.length > 0)) {
      catalogGroups.push({ id: group, label: manifest.groups[group].label, categories: catList.filter((c) => c.files.length > 0 || CATEGORIES[group].some(([x]) => x === c.id)) });
    }
  }
  const catalogDoc = { formatVersion: 1, generatedAt: manifest.generatedAt, groups: catalogGroups };
  fs.writeFileSync(path.join(DATA, 'catalog.json'), JSON.stringify(catalogDoc, null, 2) + '\n', 'utf8');

  const stats = { base: baseItems.length, patched: patchedCount, total: manifestFiles.length, catalogBytes: JSON.stringify(catalogDoc).length };
  console.log('build ok:', JSON.stringify(stats));
  for (const g of catalogGroups) for (const c of g.categories) console.log(`  ${g.label} / ${c.label}: ${c.files.length} 文件`);
}

main();
