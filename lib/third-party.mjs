// 动态第三方插件视图（纯 Node，无第三方依赖）。
//
// 第三方插件说明以「当前 profile 里实际安装的插件和实际存在的文件」为准：
//   - 内置精翻补丁（manifest 中 group=third-party）只在所属插件仍已安装且文件仍存在时列出；
//     插件卸载后整个条目消失，不计入分母，也不再作为“缺失”出现在状态、清单或开关预检里。
//   - 自动检测并翻译（lib/autotranslate.mjs）已经写入的说明，以 origin='auto' 的条目列出；
//     插件卸载、文件被删除或插件更新覆盖后，对应条目同样消失。
//   - 刷新视图时会自动修剪自动翻译状态：删除已不存在/已失效文件的 applied 记录，删除不再属于
//     当前任何存在的说明片段的缓存与原文备份。仍在使用或已还原为英文但插件仍安装的片段缓存保留。
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {
  DEFAULT_DATA, DEFAULT_PROFILE, DEFAULT_STATE, autoDir, autoSummary, composeCandidate, extractJsCandidates,
  extractMarkdownCandidate, hasTranslatableText, listThirdPartyPlugins, loadApplied, loadCache,
  readAutoState, readJson, saveApplied, saveCache, scanCandidates, splitForTranslation, writeAutoState,
} from './autotranslate.mjs';

export const AUTO_CATEGORY = 'auto-translated';
export const AUTO_CATEGORY_LABEL = '自动检测翻译';
const AUTO_BUSY_PHASES = ['scanning', 'translating', 'applying', 'restoring'];
const sha256 = (buf) => crypto.createHash('sha256').update(buf).digest('hex');
const itemKey = (item) => item.location + '\0' + item.path;

function resolveInside(root, rel) {
  if (typeof rel !== 'string' || !rel) return null;
  const base = path.resolve(root);
  const target = path.resolve(base, ...rel.split('/'));
  if (target === base || !target.startsWith(base + path.sep)) return null;
  return target;
}

function readFileIfExists(file) {
  try {
    if (!fs.statSync(file).isFile()) return null;
    return fs.readFileSync(file);
  } catch {
    return null;
  }
}

function pluginForPath(plugins, rel) {
  let best = null;
  for (const plugin of plugins) {
    if (rel === plugin.rel || rel.startsWith(plugin.rel + '/')) {
      if (!best || plugin.rel.length > best.rel.length) best = plugin;
    }
  }
  return best;
}

/** 与 apply.mjs 的 classify 相同的判定；供第三方内置条目使用。 */
function classifyBuiltin(cur, item) {
  if (cur === item.sha256 && cur !== item.sourceSha256) return { state: 'zh', variant: null };
  if (cur === item.sourceSha256) return { state: 'source', variant: null };
  for (const v of Array.isArray(item.sourceVariants) ? item.sourceVariants : []) {
    if (cur === v.sha256) return { state: 'source', variant: v.sha256 };
  }
  if (item.previousSha256 && cur === item.previousSha256 && cur !== item.sourceSha256) return { state: 'previous', variant: null };
  if (cur === item.sha256) return { state: 'zh', variant: null };
  return { state: 'changed', variant: null };
}

function isMarkdownRecord(rel, rec) {
  if (/\.md$/i.test(rel)) return true;
  const items = rec && Array.isArray(rec.latestItems) ? rec.latestItems : [];
  return items.length > 0 && items.every((i) => i && i.kind === 'markdown');
}

/** 从自动翻译的原文备份里重建候选，用于展示已写入的中文片段并保留对应缓存键。 */
function rebuildCandidates(rel, plugin, original, rec) {
  const out = [];
  if (isMarkdownRecord(rel, rec)) {
    const c = extractMarkdownCandidate(original);
    if (c) {
      const cand = { ...c, rel, plugin };
      cand.parts = splitForTranslation(c.original, 'md');
      if (hasTranslatableText(cand)) out.push(cand);
    }
    return out;
  }
  for (const c of extractJsCandidates(original)) {
    const cand = { ...c, rel, plugin };
    cand.parts = splitForTranslation(c.original, 'js');
    if (hasTranslatableText(cand)) out.push(cand);
  }
  return out;
}

function emptyCounts() {
  return { zh: 0, source: 0, previous: 0, changed: 0, missing: 0 };
}

function countEntries(entries) {
  const counts = emptyCounts();
  for (const entry of entries) if (Object.prototype.hasOwnProperty.call(counts, entry.state)) counts[entry.state]++;
  return counts;
}

function quiescent(stateDir) {
  return !AUTO_BUSY_PHASES.includes(readAutoState(stateDir).phase);
}

/** 清理 originals 目录中不再被任何有效 applied 记录引用的备份文件。 */
function pruneOriginals(stateDir, active) {
  const dir = autoDir(stateDir);
  const originalsDir = path.join(dir, 'originals');
  const referenced = new Set();
  for (const { rec } of active) {
    if (!rec || typeof rec.originalBackup !== 'string') continue;
    const abs = resolveInside(dir, rec.originalBackup);
    if (abs && fs.existsSync(abs)) referenced.add(path.resolve(abs));
  }
  let names;
  try { names = fs.readdirSync(originalsDir, { withFileTypes: true }); } catch { return 0; }
  let removed = 0;
  for (const ent of names) {
    if (!ent.isFile()) continue;
    const abs = path.resolve(originalsDir, ent.name);
    if (!abs.startsWith(path.resolve(originalsDir) + path.sep)) continue;
    if (referenced.has(abs)) continue;
    try { fs.rmSync(abs, { force: true }); removed++; } catch { /* 清理失败不影响展示 */ }
  }
  return removed;
}

/**
 * 动态构建第三方插件视图（只读文件内容；必要时修剪自动翻译状态）。
 * 选项：{ profileDir, dataDir, stateDir, manifest, persist=false }。persist 默认 true。
 */
export function buildThirdPartyView(options = {}) {
  const profileDir = options.profileDir || DEFAULT_PROFILE;
  const dataDir = options.dataDir || DEFAULT_DATA;
  const stateDir = options.stateDir || DEFAULT_STATE;
  const persist = options.persist !== false;
  const manifest = options.manifest || readJson(path.join(dataDir, 'manifest.json'), { files: [] });
  const allItems = manifest && Array.isArray(manifest.files) ? manifest.files : [];
  const installed = listThirdPartyPlugins(profileDir);
  const byName = new Map(installed.map((p) => [p.name, p]));

  // ---------- 1. 内置精翻条目：插件已安装且文件仍存在 ----------
  const entries = [];
  const builtin = [];
  const seen = new Set();
  const builtinKeys = [];
  for (const item of allItems) {
    if (item.group !== 'third-party' || item.location !== 'profile') continue;
    const plugin = pluginForPath(installed, item.path);
    if (!plugin) continue; // 插件已卸载或未启用：整个条目不存在
    const target = resolveInside(profileDir, item.path);
    if (!target) continue;
    const buf = readFileIfExists(target);
    if (!buf) continue; // 插件更新后文件已改名/删除：不显示“缺失”
    const cls = classifyBuiltin(sha256(buf), item);
    const entry = {
      location: item.location,
      path: item.path,
      label: item.label,
      category: item.category,
      state: cls.state,
      identical: item.sha256 === item.sourceSha256,
      sourceVariant: cls.state === 'source' ? (cls.variant || null) : null,
      origin: 'builtin',
      plugin: plugin.name,
      pluginVersion: plugin.version || '',
      toggleable: true,
    };
    entries.push(entry);
    builtin.push(entry);
    builtinKeys.push(itemKey(entry));
    seen.add(itemKey(entry));
  }

  // ---------- 2. 核对自动翻译记录：文件不存在/已失效的记录自动删除 ----------
  const applied = loadApplied(stateDir);
  const active = [];
  const removedApplied = [];
  let appliedChanged = false;
  for (const rel of Object.keys(applied.files)) {
    const rec = applied.files[rel];
    const target = resolveInside(profileDir, rel);
    const buf = target ? readFileIfExists(target) : null;
    if (!buf) {
      delete applied.files[rel];
      appliedChanged = true;
      removedApplied.push({ rel, plugin: rec && rec.plugin, reason: 'missing' });
      continue;
    }
    const cur = sha256(buf);
    if (rec && typeof rec.appliedSha256 === 'string' && cur === rec.appliedSha256) {
      active.push({ rel, rec, target, current: buf });
      continue;
    }
    if (rec && typeof rec.originalSha256 === 'string' && cur === rec.originalSha256) {
      // 文件已是原版（例如被手动还原）：自动译文记录失效。
      delete applied.files[rel];
      appliedChanged = true;
      removedApplied.push({ rel, plugin: rec && rec.plugin, reason: 'alreadyOriginal' });
      continue;
    }
    // 文件被插件更新或外部修改：不能再视为自动译文，也不能安全还原。
    delete applied.files[rel];
    appliedChanged = true;
    removedApplied.push({ rel, plugin: rec && rec.plugin, reason: 'changed' });
  }

  // ---------- 3. 自动翻译条目与可保留的缓存键 ----------
  const dir = autoDir(stateDir);
  const cache = loadCache(stateDir);
  const cacheStamp = cache.updatedAt || null;
  const rebuiltAll = [];
  const autoEntries = [];
  let canPruneCache = true;
  for (const a of active) {
    const backup = resolveInside(dir, a.rec.originalBackup);
    const origBuf = backup ? readFileIfExists(backup) : null;
    const backupValid = Boolean(origBuf) && sha256(origBuf) === a.rec.originalSha256;
    if (!backupValid) {
      // 原文备份缺失或损坏：不能重建片段，也不能判断哪些缓存仍被使用；本次不修剪缓存。
      canPruneCache = false;
      continue;
    }
    const original = origBuf.toString('utf8');
    const pluginName = a.rec.plugin || (pluginForPath(installed, a.rel) || {}).name || pluginFromRel(a.rel);
    const candidates = rebuildCandidates(a.rel, pluginName, original, a.rec);
    rebuiltAll.push(...candidates);
    const segments = [];
    const usedKeys = new Set();
    for (const c of candidates) {
      for (const part of c.parts || []) if (part.type === 'tr') usedKeys.add(part.key);
      const translated = composeCandidate(c, cache);
      if (translated === null || translated === c.original) continue;
      segments.push({ label: c.label || c.kind || '说明', old: c.original, new: translated });
    }
    const plugin = byName.get(pluginName) || pluginForPath(installed, a.rel) || null;
    const fileName = a.rel.split('/').pop();
    const entry = {
      location: 'profile',
      path: a.rel,
      label: `${pluginName} · ${fileName}（自动翻译）`,
      category: AUTO_CATEGORY,
      state: 'zh',
      identical: false,
      sourceVariant: null,
      origin: 'auto',
      plugin: pluginName,
      pluginVersion: plugin ? plugin.version || '' : '',
      toggleable: false,
      autoSegments: segments.length,
    };
    autoEntries.push({
      entry,
      rel: a.rel,
      plugin: pluginName,
      pluginVersion: entry.pluginVersion,
      original,
      current: a.current.toString('utf8'),
      sourceSize: origBuf.length,
      zhSize: a.current.length,
      segments,
      usedKeys: [...usedKeys],
    });
    if (!seen.has(itemKey(entry))) {
      seen.add(itemKey(entry));
      entries.push(entry);
    }
  }

  // ---------- 4. 修剪孤立缓存：只保留当前仍存在候选的片段 ----------
  // 当前候选 = 本次扫描到的英文候选（自动翻译关闭/尚未应用的文件） + 已应用文件从原文备份重建的候选。
  const skipPaths = new Set(allItems.filter((f) => f.group === 'third-party' && f.location === 'profile').map((f) => f.path));
  const scan = scanCandidates({ profileDir, dataDir, skipPaths });
  const keepKeys = new Set();
  for (const c of [...scan.candidates, ...rebuiltAll]) {
    for (const part of c.parts || []) if (part.type === 'tr') keepKeys.add(part.key);
  }
  let removedSegments = 0;
  let removedFailures = 0;
  if (canPruneCache) {
    for (const key of Object.keys(cache.segments)) {
      if (keepKeys.has(key)) continue;
      delete cache.segments[key];
      removedSegments++;
    }
    for (const key of Object.keys(cache.failures)) {
      if (keepKeys.has(key)) continue;
      delete cache.failures[key];
      removedFailures++;
    }
  }
  const cacheChanged = removedSegments > 0 || removedFailures > 0;

  // ---------- 5. 持久化清理结果（自动任务进行中则不改写状态文件，避免干扰） ----------
  let removedBackups = 0;
  let persisted = false;
  if (persist && quiescent(stateDir)) {
    if (appliedChanged) {
      saveApplied(stateDir, applied);
      persisted = true;
    }
    if (cacheChanged) {
      // 再次确认缓存与自动阶段没有被并发任务更新。
      const fresh = loadCache(stateDir);
      if ((fresh.updatedAt || null) === cacheStamp && quiescent(stateDir)) {
        saveCache(stateDir, cache);
        persisted = true;
      }
    }
    if (appliedChanged || persisted || canPruneCache) removedBackups = pruneOriginals(stateDir, active);
    // 清理后把自动状态的空闲摘要同步为剩余的真实记录，界面不再显示已卸载条目的旧计数。
    if (quiescent(stateDir)) {
      const stored = readAutoState(stateDir);
      const shown = autoSummary(stateDir).state;
      if (shown.phase === 'idle' && stored.phase === 'idle' && shown.message !== stored.message) {
        writeAutoState(stateDir, { message: shown.message });
      }
    }
  }

  // ---------- 6. 分类与计数 ----------
  const categories = {};
  for (const entry of entries) {
    const id = entry.category;
    if (!categories[id]) categories[id] = { states: [] };
    categories[id].states.push(entry);
  }
  for (const id of Object.keys(categories)) {
    const list = categories[id].states;
    categories[id] = { counts: countEntries(list), files: list.slice() };
  }
  return {
    profileDir,
    dataDir,
    stateDir,
    plugins: installed.map((p) => ({ name: p.name, version: p.version || '' })),
    entries,
    builtin,
    builtinKeys,
    categories,
    counts: countEntries(entries),
    autoEntries,
    auto: {
      files: autoEntries.length,
      items: autoEntries.reduce((n, e) => n + e.segments.length, 0),
      scannedCandidates: scan.candidates.length,
    },
    reconcile: {
      removedApplied,
      removedSegments,
      removedFailures,
      removedBackups,
      canPruneCache,
      persisted,
    },
  };
}

function pluginFromRel(rel) {
  const m = /^node_modules\/((?:@[^/]+\/)?[^/]+)/.exec(String(rel || ''));
  return m ? m[1] : '';
}

/**
 * 生成 /catalog 的第三方分组：保留内置精翻分类与内容，但只列出当前实际存在的内置文件；
 * 追加自动检测翻译写入的说明（每个文件包含中英对照片段）。
 */
export function buildThirdPartyCatalog(options = {}) {
  const dataDir = options.dataDir || DEFAULT_DATA;
  const catalog = options.catalog || readJson(path.join(dataDir, 'catalog.json'), { groups: [] });
  const view = buildThirdPartyView(options);
  const staticGroup = (catalog.groups || []).find((g) => g.id === 'third-party') || { id: 'third-party', label: '第三方插件', categories: [] };
  const activeBuiltin = new Set(view.builtinKeys);
  const categories = [];
  for (const cat of staticGroup.categories || []) {
    const files = (cat.files || []).filter((f) => activeBuiltin.has(itemKey(f)));
    if (!files.length) continue;
    categories.push({ ...cat, files: files.map((f) => ({ ...f })) });
  }
  if (view.autoEntries.length) {
    categories.push({
      id: AUTO_CATEGORY,
      label: AUTO_CATEGORY_LABEL,
      files: view.autoEntries.map((a) => ({
        location: 'profile',
        path: a.rel,
        label: a.entry.label,
        category: AUTO_CATEGORY,
        origin: 'auto',
        plugin: a.plugin,
        sourceSize: a.sourceSize,
        zhSize: a.zhSize,
        segments: a.segments,
      })),
    });
  }
  return {
    group: { id: 'third-party', label: staticGroup.label || '第三方插件', categories },
    view,
  };
}

/**
 * 读取自动翻译条目的原文/译文内容（仅限当前有效、哈希匹配的自动翻译文件）。
 * side: 'source' 返回自动翻译前的原文备份；'zh' 返回当前已写入的中文文件。
 */
export function autoEntryContent(options = {}) {
  const profileDir = options.profileDir || DEFAULT_PROFILE;
  const stateDir = options.stateDir || DEFAULT_STATE;
  const rel = options.path;
  const side = options.side;
  if ((side !== 'source' && side !== 'zh') || typeof rel !== 'string' || !rel) return null;
  const rec = loadApplied(stateDir).files[rel];
  if (!rec || typeof rec.appliedSha256 !== 'string' || typeof rec.originalSha256 !== 'string') return null;
  const target = resolveInside(profileDir, rel);
  const cur = target ? readFileIfExists(target) : null;
  if (!cur || sha256(cur) !== rec.appliedSha256) return null;
  const dir = autoDir(stateDir);
  const backup = resolveInside(dir, rec.originalBackup);
  const orig = backup ? readFileIfExists(backup) : null;
  if (!orig || sha256(orig) !== rec.originalSha256) return null;
  const pluginName = rec.plugin || pluginFromRel(rel);
  const fileName = rel.split('/').pop();
  return {
    text: (side === 'source' ? orig : cur).toString('utf8'),
    label: `${pluginName} · ${fileName}（自动翻译）`,
  };
}
