// v1.1.0：第三方插件说明的自动检测、机器翻译缓存、应用与还原（纯 Node，无第三方依赖）。
//
// 设计边界（与 README「自动检测并翻译」一节一致）：
//   - 只处理当前 profile 已启用的第三方 DSH 插件（@deepseek-ai/* 官方包与本插件除外）。
//   - 只扫描插件实际加载的 Host 入口及其相对导入的模块，外加插件自带的 SKILL.md。
//   - 候选是工具 / 参数的说明属性（description、toolDescription）以及 systemPrompt 注册对象里的
//     text 字段的英文字符串字面量（含相邻字面量拼接）；技能文档按行翻译。
//   - 已由 data/manifest.json 内置项覆盖的第三方文件不参与自动翻译，避免两套数据互相覆盖。
//   - 自动译文缓存在状态目录 auto/cache.json；写入第三方插件文件前备份原文到 auto/originals/；
//     可完整还原。缓存保留在还原之后，重新启用无需再次联网翻译。
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

// 正式发布包的名称；自动翻译扫描 profile 时跳过本插件自身。
export const OWN_NAME = 'dsh-cot-cn-constraint';
// 状态目录继续沿用原名，保留升级前的设置、翻译缓存、原文备份与还原记录。
export const STATE_NAME = 'dsh-cot-cn-constraint';
export const AUTO_VERSION = 1;
const HERE = path.dirname(fileURLToPath(import.meta.url));
const PLUGIN_ROOT = path.resolve(HERE, '..');
export const DEFAULT_PROFILE = path.join(os.homedir(), '.dsh', 'profiles', 'desktop');
export const DEFAULT_STATE = path.join(os.homedir(), '.dsh', STATE_NAME);
export const DEFAULT_DATA = path.join(PLUGIN_ROOT, 'data');
export const MAX_CHUNK_CHARS = 3000;
const MAX_FILE_BYTES = 4 * 1024 * 1024;
const MAX_GRAPH_FILES = 64;
const MAX_GRAPH_BYTES = 12 * 1024 * 1024;
export const MAX_SEGMENTS_PER_CYCLE = 120;
export const FAILURE_COOLDOWN_MS = 30 * 60 * 1000;
const CJK_RE = /[\u3400-\u9fff]/u;
const MAX_FAILURE_MESSAGE = 240;

const sha256 = (data) => crypto.createHash('sha256').update(data).digest('hex');

export function autoDir(stateDir = DEFAULT_STATE) {
  return path.join(stateDir, 'auto');
}
function settingsPath(stateDir) { return path.join(stateDir, 'settings.json'); }
function cachePath(stateDir) { return path.join(autoDir(stateDir), 'cache.json'); }
function appliedPath(stateDir) { return path.join(autoDir(stateDir), 'applied.json'); }
function autoStatePath(stateDir) { return path.join(stateDir, 'auto-state.json'); }

export function readJson(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return fallback; }
}
export function writeJsonAtomic(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = file + '.tmp-' + process.pid + '-' + Date.now();
  fs.writeFileSync(tmp, JSON.stringify(value, null, 2) + '\n', 'utf8');
  fs.renameSync(tmp, file);
}
function writeFileAtomic(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = file + '.tmp-' + process.pid + '-' + Date.now();
  fs.writeFileSync(tmp, data);
  fs.renameSync(tmp, file);
}

// ---------- 设置与状态文件 ----------

export function loadSettings(stateDir = DEFAULT_STATE) {
  const raw = readJson(settingsPath(stateDir), null);
  return { autoTranslate: Boolean(raw && raw.autoTranslate === true) };
}
export function saveSettings(stateDir, patch) {
  const next = { ...loadSettings(stateDir), ...patch };
  next.autoTranslate = next.autoTranslate === true;
  next.updatedAt = new Date().toISOString();
  writeJsonAtomic(settingsPath(stateDir), next);
  return next;
}
export function loadCache(stateDir = DEFAULT_STATE) {
  const raw = readJson(cachePath(stateDir), null);
  if (!raw || typeof raw !== 'object') return { version: AUTO_VERSION, segments: {}, failures: {} };
  return {
    version: AUTO_VERSION,
    updatedAt: raw.updatedAt || null,
    segments: raw.segments && typeof raw.segments === 'object' ? raw.segments : {},
    failures: raw.failures && typeof raw.failures === 'object' ? raw.failures : {},
  };
}
export function saveCache(stateDir, cache) {
  cache.version = AUTO_VERSION;
  cache.updatedAt = new Date().toISOString();
  writeJsonAtomic(cachePath(stateDir), cache);
}
export function loadApplied(stateDir = DEFAULT_STATE) {
  const raw = readJson(appliedPath(stateDir), null);
  if (!raw || typeof raw !== 'object' || typeof raw.files !== 'object' || raw.files === null) {
    return { version: AUTO_VERSION, files: {} };
  }
  return { version: AUTO_VERSION, files: raw.files };
}
export function saveApplied(stateDir, applied) {
  writeJsonAtomic(appliedPath(stateDir), { version: AUTO_VERSION, updatedAt: new Date().toISOString(), files: applied.files || {} });
}
/**
 * 迁移旧版内置第三方精翻：旧静态开关已被移除，第三方说明统一由自动翻译接管。
 * 仅当 profile 文件当前哈希恰好等于旧版静态中文译文哈希时，才把旧版随包的英文原版复制为自动翻译的原文备份，
 * 并把该文件登记为一条自动翻译 applied 记录；之后关闭自动翻译会像其它自动译文一样还原为英文。
 * 不匹配（未应用、已被插件更新或用户修改）的文件一律不改动。
 */
export function migrateLegacyThirdParty(options = {}) {
  const profileDir = options.profileDir || DEFAULT_PROFILE;
  const dataDir = options.dataDir || DEFAULT_DATA;
  const stateDir = options.stateDir || DEFAULT_STATE;
  const doc = readJson(path.join(dataDir, 'legacy-thirdparty', 'manifest.json'), null);
  if (!doc || !Array.isArray(doc.entries) || doc.entries.length === 0) return { adopted: [] };
  const applied = loadApplied(stateDir);
  const dir = autoDir(stateDir);
  const adopted = [];
  let changed = false;
  for (const entry of doc.entries) {
    if (!entry || typeof entry.path !== 'string' || !entry.path || typeof entry.originalFile !== 'string') continue;
    if (applied.files[entry.path]) continue;
    if (!/^[0-9a-f]{64}$/.test(String(entry.originalSha256 || '')) || !/^[0-9a-f]{64}$/.test(String(entry.appliedSha256 || ''))) continue;
    let target;
    try { target = safeJoin(profileDir, entry.path); } catch { continue; }
    let currentBuf;
    try {
      if (!fs.statSync(target).isFile()) continue;
      currentBuf = fs.readFileSync(target);
    } catch { continue; }
    if (sha256(currentBuf) !== entry.appliedSha256) continue;
    let originalBuf;
    try { originalBuf = fs.readFileSync(path.join(dataDir, 'legacy-thirdparty', ...entry.originalFile.split('/'))); } catch { continue; }
    if (sha256(originalBuf) !== entry.originalSha256) continue;
    const backupRel = 'originals/' + sha256(entry.path) + '-' + entry.originalSha256 + '.orig';
    writeFileAtomic(path.join(dir, ...backupRel.split('/')), originalBuf);
    const m = /^node_modules\/((?:@[^/]+\/)?[^/]+)/.exec(entry.path);
    applied.files[entry.path] = {
      plugin: entry.plugin || (m ? m[1] : ''),
      originalSha256: entry.originalSha256,
      originalSize: originalBuf.length,
      originalBackup: backupRel,
      items: Number(entry.items) || 0,
      firstAppliedAt: new Date().toISOString(),
      appliedSha256: entry.appliedSha256,
      appliedAt: new Date().toISOString(),
      appliedSize: currentBuf.length,
      latestItems: [{ kind: 'legacy-builtin', label: entry.label || '旧版内置第三方精翻' }],
      migratedFromLegacyBuiltin: true,
    };
    changed = true;
    adopted.push(entry.path);
  }
  if (changed) saveApplied(stateDir, applied);
  return { adopted };
}
export function readAutoState(stateDir = DEFAULT_STATE) {
  const raw = readJson(autoStatePath(stateDir), null);
  return raw && typeof raw === 'object' ? raw : { phase: 'idle' };
}
export function writeAutoState(stateDir, patch) {
  const next = { ...readAutoState(stateDir), ...patch, updatedAt: new Date().toISOString() };
  if (patch.phase !== undefined) next.phase = patch.phase;
  writeJsonAtomic(autoStatePath(stateDir), next);
  return next;
}
export function autoSummary(stateDir = DEFAULT_STATE) {
  const settings = loadSettings(stateDir);
  const cache = loadCache(stateDir);
  const applied = loadApplied(stateDir);
  const state = readAutoState(stateDir);
  const files = Object.keys(applied.files);
  let appliedItems = 0;
  for (const rel of files) appliedItems += Number(applied.files[rel].items) || 0;
  const active = settings.autoTranslate || files.length > 0 || ['scanning', 'translating', 'applying', 'restoring'].includes(state.phase);
  const failed = Object.values(cache.failures || {}).filter((x) => x && x.message).length;
  // 空闲时若记录仍带着旧口径的「已应用 N 条译文，M 个文件」摘要，按当前真实记录改写；
  // 避免卸载/清理后正文计数已是新值，摘要却还显示已删除条目的旧计数。
  const busy = ['scanning', 'translating', 'applying', 'restoring'].includes(state.phase);
  let shownState = active ? state : { phase: 'off', updatedAt: state.updatedAt || null };
  if (active && !busy && state.phase === 'idle' && typeof state.message === 'string'
    && /^当前已安装的第三方插件中，可自动翻译的说明均已处理（已应用 \d+ 条译文，\d+ 个文件）。$/u.test(state.message)
    && !state.message.includes(`已应用 ${appliedItems} 条译文，${files.length} 个文件`)) {
    shownState = {
      ...state,
      message: files.length > 0
        ? `当前已安装的第三方插件中，可自动翻译的说明均已处理（已应用 ${appliedItems} 条译文，${files.length} 个文件）。`
        : '未发现需要自动翻译的第三方插件说明。',
    };
  }
  return {
    enabled: settings.autoTranslate,
    appliedFiles: files.length,
    appliedItems,
    translatedSegments: Object.keys(cache.segments || {}).length,
    failedSegments: failed,
    cached: Boolean(cache.updatedAt),
    state: shownState,
  };
}

// ---------- 文本判定与分段 ----------

export function hasChinese(text) { return CJK_RE.test(String(text || '')); }

/** 是否是值得送去英译中的自然语言英文（跳过标识符、路径、已有中文、含占位符的文本）。 */
export function isNaturalEnglish(text) {
  if (typeof text !== 'string') return false;
  const t = text.trim();
  if (t.length < 12 || t.length > 20000) return false;
  if (CJK_RE.test(t)) return false;
  // 模板占位符、printf 占位符、${...} 等：交给内置数据或人工，不冒险让机器翻译改动它们。
  if (/\$\{|\{\{|\}\}|%[sdifo@]|\{[A-Za-z_][\w.]*\}/.test(t)) return false;
  if (/^(?:https?:\/\/|\/|\.{1,2}\/|[A-Za-z]:\\)/.test(t)) return false;
  if (/\.(?:js|mjs|cjs|json|md|txt|yml|yaml|exe|dll|node|wasm)$/i.test(t)) return false;
  const letters = (t.match(/[A-Za-z]/g) || []).length;
  if (letters < 12) return false;
  const words = t.match(/[A-Za-z]{2,}/g) || [];
  if (words.length < 3) return false;
  const nonWs = t.replace(/\s/g, '').length;
  if (nonWs === 0 || letters / nonWs < 0.55) return false;
  if (!/[aeiouyAEIOUY]/.test(t) || !/[a-z]/.test(t)) return false;
  if (!/\s/.test(t)) return false;
  return true;
}

export function translationKey(text) {
  return sha256('v1|' + text);
}

/** 把超长英文切成每块不超过 limit 的片段；在句末标点后的空白处断句，保留全部字符。 */
export function splitLongCore(core, limit = MAX_CHUNK_CHARS) {
  if (core.length <= limit) return [core];
  // 在句末标点后的空白处断句，保留全部字符。
  const boundaries = [];
  const re = /[.!?;:](?=\s)/g;
  let m;
  while ((m = re.exec(core))) boundaries.push(m.index + 1);
  const out = [];
  let start = 0;
  while (core.length - start > limit) {
    let cut = -1;
    for (const b of boundaries) { if (b > start && b <= start + limit) cut = b; }
    if (cut <= start) {
      cut = core.lastIndexOf(' ', start + limit);
      if (cut <= start) cut = start + limit;
    }
    out.push(core.slice(start, cut));
    start = cut;
  }
  if (start < core.length) out.push(core.slice(start));
  return out;
}

/**
 * 把候选字符串拆成保留文本与待翻译片段。
 * kind: 'js'（工具/提示说明字符串）或 'md'（技能文档）。
 * 返回 parts: [{ type:'keep', text } | { type:'tr', key, text }]；所有 text 依次拼接等于原文。
 */
export function splitForTranslation(text, kind = 'js') {
  const parts = [];
  const lines = String(text).split(/(\r?\n)/);
  let inFence = false;
  for (let i = 0; i < lines.length; i++) {
    const piece = lines[i];
    if (piece === '\n' || piece === '\r\n' || piece === '') { parts.push({ type: 'keep', text: piece }); continue; }
    if (kind === 'md') {
      if (/^\s*(```|~~~)/.test(piece)) { inFence = !inFence; parts.push({ type: 'keep', text: piece }); continue; }
      if (inFence) { parts.push({ type: 'keep', text: piece }); continue; }
    }
    // 行首行尾空白 + Markdown 前缀保持原样，只翻自然语言核心。
    const m = piece.match(/^(\s*(?:(?:#{1,6}|[-*+]|\d+[.)]|>)\s+)?)([\s\S]*?)(\s*)$/);
    const lead = m ? m[1] : '';
    const core = m ? m[2] : piece;
    const trail = m ? m[3] : '';
    if (lead) parts.push({ type: 'keep', text: lead });
    if (core && isNaturalEnglish(core)) {
      for (const chunk of splitLongCore(core)) {
        parts.push({ type: 'tr', key: translationKey(chunk), text: chunk });
      }
    } else if (core) {
      parts.push({ type: 'keep', text: core });
    }
    if (trail) parts.push({ type: 'keep', text: trail });
  }
  return parts;
}

export function hasTranslatableText(candidate) {
  return Array.isArray(candidate.parts) && candidate.parts.some((p) => p.type === 'tr');
}

export function pendingSegments(candidates, cache, options = {}) {
  const now = options.now || Date.now();
  const cooldown = options.cooldownMs === undefined ? FAILURE_COOLDOWN_MS : options.cooldownMs;
  const out = [];
  const seen = new Set();
  const failures = (cache && cache.failures) || {};
  for (const c of candidates) {
    for (const part of c.parts || []) {
      if (part.type !== 'tr' || seen.has(part.key)) continue;
      seen.add(part.key);
      if (cache && cache.segments && Object.prototype.hasOwnProperty.call(cache.segments, part.key)) continue;
      const failure = failures[part.key];
      if (failure && failure.at && now - new Date(failure.at).getTime() < cooldown) continue;
      out.push({ key: part.key, text: part.text });
    }
  }
  return out;
}

export function composeCandidate(candidate, cache) {
  let out = '';
  for (const part of candidate.parts || []) {
    if (part.type === 'keep') { out += part.text; continue; }
    const hit = cache && cache.segments ? cache.segments[part.key] : null;
    if (!hit || typeof hit.zh !== 'string' || !hit.zh) return null;
    out += hit.zh;
  }
  return out;
}

/** 译文质量的最低校验：非空、与原文不同、确实含中文。 */
export function acceptableTranslation(source, translated) {
  if (typeof translated !== 'string') return false;
  const t = translated.trim();
  if (!t) return false;
  if (t === source.trim()) return false;
  if (!CJK_RE.test(t)) return false;
  return true;
}

export function failureMessage(error) {
  const raw = error instanceof Error ? error.message : String(error);
  return raw.slice(0, MAX_FAILURE_MESSAGE);
}

// ---------- 匿名翻译回退（与 DSH experimental translator 相同的公开端点） ----------

export async function anonymousTranslate(text, options = {}) {
  const fetchImpl = options.fetchImpl || fetch;
  const timeoutMs = options.timeoutMs || 15000;
  const errors = [];
  for (const provider of [options.provider || 'bing', 'google']) {
    if (provider !== 'bing' && provider !== 'google') continue;
    try {
      const timeout = AbortSignal.timeout(timeoutMs);
      if (provider === 'bing') {
        const url = new URL('https://edge.microsoft.com/translate/translatetext');
        url.searchParams.set('from', 'en');
        url.searchParams.set('to', 'zh-Hans');
        url.searchParams.set('isEnterpriseClient', 'false');
        const response = await fetchImpl(url, {
          method: 'POST', body: JSON.stringify([text]), headers: { 'content-type': 'application/json' },
          redirect: 'error', credentials: 'omit', signal: timeout,
        });
        if (!response.ok) throw new Error('bing HTTP ' + response.status);
        const payload = await response.json();
        const out = payload && payload[0] && payload[0].translations && payload[0].translations[0] && payload[0].translations[0].text;
        if (typeof out !== 'string') throw new Error('bing 返回格式异常');
        return { text: out, provider: 'bing' };
      }
      const url = new URL('https://translate.googleapis.com/translate_a/single');
      const form = new URLSearchParams({ client: 'gtx', sl: 'en', tl: 'zh-CN', dt: 't', q: text });
      for (const key of [...form.keys()]) url.searchParams.delete(key);
      const response = await fetchImpl(url, {
        method: 'POST', body: form.toString(), headers: { 'content-type': 'application/x-www-form-urlencoded' },
        redirect: 'error', credentials: 'omit', signal: timeout,
      });
      if (!response.ok) throw new Error('google HTTP ' + response.status);
      const payload = await response.json();
      if (!Array.isArray(payload) || !Array.isArray(payload[0])) throw new Error('google 返回格式异常');
      const out = payload[0].map((s) => (Array.isArray(s) && typeof s[0] === 'string' ? s[0] : '')).join('');
      if (typeof out !== 'string' || !out) throw new Error('google 返回格式异常');
      return { text: out, provider: 'google' };
    } catch (error) {
      errors.push(failureMessage(error));
    }
  }
  throw new Error('匿名翻译不可用: ' + errors.join('; '));
}

// ---------- 插件与文件发现 ----------

export function listThirdPartyPlugins(profileDir = DEFAULT_PROFILE) {
  const pkg = readJson(path.join(profileDir, 'package.json'), null);
  const bundles = pkg && pkg.dsh && pkg.dsh.profile && Array.isArray(pkg.dsh.profile.bundles) ? pkg.dsh.profile.bundles : [];
  const out = [];
  for (const name of bundles) {
    if (typeof name !== 'string' || name === OWN_NAME || name.startsWith('@deepseek-ai/')) continue;
    const dir = path.join(profileDir, 'node_modules', ...name.split('/'));
    const p = readJson(path.join(dir, 'package.json'), null);
    if (!p || typeof p !== 'object' || !p.dsh || (!p.dsh.bundle && !p.dsh.client)) continue;
    out.push({ name, version: p.version || '', dir, rel: 'node_modules/' + name, description: typeof p.description === 'string' ? p.description : '' });
  }
  return out;
}

function pickExportTarget(value) {
  if (typeof value === 'string') return value;
  if (Array.isArray(value)) { for (const v of value) { const t = pickExportTarget(v); if (t) return t; } return null; }
  if (value && typeof value === 'object') {
    for (const key of ['import', 'default', 'require', 'node']) { const t = pickExportTarget(value[key]); if (t) return t; }
  }
  return null;
}

function resolveEntrySpec(plugin, spec) {
  const pkg = readJson(path.join(plugin.dir, 'package.json'), {});
  let sub = null;
  if (spec === plugin.name) sub = '.';
  else if (spec.startsWith(plugin.name + '/')) sub = './' + spec.slice(plugin.name.length + 1);
  else return null;
  let rel = null;
  if (pkg.exports && typeof pkg.exports === 'object') {
    if (sub === '.' && typeof pkg.exports === 'string') rel = pkg.exports;
    else if (sub in pkg.exports) rel = pickExportTarget(pkg.exports[sub]);
    else if (!sub.startsWith('./') && sub in pkg.exports) rel = pickExportTarget(pkg.exports[sub]);
  }
  if (!rel && typeof pkg.main === 'string' && sub === '.') rel = pkg.main;
  if (!rel && typeof pkg.module === 'string' && sub === '.') rel = pkg.module;
  if (!rel && sub !== '.') rel = sub;
  if (!rel) return null;
  let file = path.resolve(plugin.dir, rel);
  if (!file.startsWith(path.resolve(plugin.dir) + path.sep) && file !== path.resolve(plugin.dir)) return null;
  const candidates = [file, file + '.js', file + '.mjs', file + '.cjs', path.join(file, 'index.js'), path.join(file, 'index.mjs'), path.join(file, 'index.cjs')];
  for (const c of candidates) {
    try { if (fs.statSync(c).isFile()) return c; } catch { /* next */ }
  }
  return null;
}

function entrySpecsOf(plugin) {
  const specs = [];
  try {
    const patch = fs.readFileSync(path.join(plugin.dir, 'cordis.patch.yml'), 'utf8');
    for (const m of patch.matchAll(/^\s*name:\s*['"]?([^\s'"#]+)['"]?/gm)) {
      const spec = m[1];
      if (spec === plugin.name || spec.startsWith(plugin.name + '/')) specs.push(spec);
    }
  } catch { /* fall through */ }
  if (!specs.length) specs.push(plugin.name);
  return [...new Set(specs)];
}

const RELATIVE_SPEC_RE = /(?:import|export)\s+(?:[^'"]*?\s+from\s+)?['"](\.[^'"]+)['"]|(?:import|require)\s*\(\s*['"](\.[^'"]+)['"]\s*\)/g;

function resolveRelative(fromFile, spec) {
  const base = path.resolve(path.dirname(fromFile), spec);
  const candidates = [base, base + '.js', base + '.mjs', base + '.cjs', base + '.json', path.join(base, 'index.js'), path.join(base, 'index.mjs'), path.join(base, 'index.cjs')];
  for (const c of candidates) {
    try { if (fs.statSync(c).isFile()) return c; } catch { /* next */ }
  }
  return null;
}

/** 返回插件实际加载的 Host 入口与相对导入可达的 JS 文件。 */
export function hostFilesOf(plugin) {
  const root = path.resolve(plugin.dir);
  const files = [];
  const seen = new Set();
  let total = 0;
  const queue = [];
  for (const spec of entrySpecsOf(plugin)) {
    const resolved = resolveEntrySpec(plugin, spec);
    if (resolved) queue.push(resolved);
  }
  while (queue.length && files.length < MAX_GRAPH_FILES && total < MAX_GRAPH_BYTES) {
    const file = queue.shift();
    if (seen.has(file)) continue;
    seen.add(file);
    let stat;
    try { stat = fs.statSync(file); } catch { continue; }
    if (!stat.isFile() || stat.size > MAX_FILE_BYTES) continue;
    if (!/\.(?:js|mjs|cjs)$/i.test(file)) continue;
    let text;
    try { text = fs.readFileSync(file, 'utf8'); } catch { continue; }
    files.push({ file, rel: path.relative(root, file).split(path.sep).join('/'), text });
    total += Buffer.byteLength(text);
    if (/\.(?:min\.js|min\.mjs|min\.cjs)$/i.test(file)) continue;
    RELATIVE_SPEC_RE.lastIndex = 0;
    let m;
    while ((m = RELATIVE_SPEC_RE.exec(text))) {
      const spec = m[1] || m[2];
      if (!spec) continue;
      const target = resolveRelative(file, spec);
      if (target && target.startsWith(root + path.sep) && !seen.has(target)) queue.push(target);
    }
  }
  return files;
}

function skillMarkdownOf(plugin) {
  const out = [];
  const walk = (dir, depth) => {
    if (depth > 6) return;
    let entries;
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const entry of entries) {
      if (entry.isSymbolicLink()) continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (['node_modules', '.git', 'test', 'tests', '__tests__', 'coverage'].includes(entry.name)) continue;
        walk(full, depth + 1);
        continue;
      }
      if (!entry.isFile() || !/\.md$/i.test(entry.name)) continue;
      const rel = path.relative(plugin.dir, full).split(path.sep).join('/');
      const isSkill = entry.name.toLowerCase() === 'skill.md' || /(^|\/)(skills?|commands?)\//i.test(rel);
      if (!isSkill) continue;
      if (entry.name.toLowerCase() === 'readme.md') continue;
      let stat;
      try { stat = fs.statSync(full); } catch { continue; }
      if (stat.size > 512 * 1024) continue;
      out.push({ file: full, rel: path.relative(plugin.dir, full).split(path.sep).join('/'), text: fs.readFileSync(full, 'utf8') });
    }
  };
  walk(plugin.dir, 0);
  return out;
}

// ---------- JS 字符串字面量解析 ----------

function skipWs(src, i) {
  while (i < src.length && /\s/.test(src[i])) i++;
  return i;
}

function readJsString(src, i) {
  const quote = src[i];
  if (quote !== "'" && quote !== '"' && quote !== '`') return null;
  const start = i;
  i++;
  let closed = false;
  let interpolated = false;
  while (i < src.length) {
    const ch = src[i];
    if (ch === '\\') { i += 2; continue; }
    if (quote === '`' && ch === '$' && src[i + 1] === '{') interpolated = true;
    if (ch === quote) { closed = true; i++; break; }
    if (quote !== '`' && (ch === '\n' || ch === '\r')) return null; // 未闭合的普通字符串
    i++;
  }
  if (!closed) return null;
  return { start, end: i, quote, interpolated, raw: src.slice(start, i) };
}

export function decodeJsString(raw) {
  const quote = raw[0];
  const inner = raw.slice(1, -1);
  let out = '';
  for (let i = 0; i < inner.length; i++) {
    const ch = inner[i];
    if (ch !== '\\') { out += ch; continue; }
    const next = inner[++i];
    if (next === undefined) break;
    if (next === 'n') out += '\n';
    else if (next === 'r') out += '\r';
    else if (next === 't') out += '\t';
    else if (next === 'b') out += '\b';
    else if (next === 'f') out += '\f';
    else if (next === 'v') out += '\v';
    else if (next === '0' && !/[0-9]/.test(inner[i + 1] || '')) out += '\0';
    else if (next === 'x' && /^[0-9a-fA-F]{2}$/.test(inner.slice(i + 1, i + 3))) { out += String.fromCharCode(parseInt(inner.slice(i + 1, i + 3), 16)); i += 2; }
    else if (next === 'u' && inner[i + 1] === '{') {
      const close = inner.indexOf('}', i + 2);
      if (close > 0) { const cp = parseInt(inner.slice(i + 2, close), 16); if (Number.isFinite(cp) && cp <= 0x10ffff) out += String.fromCodePoint(cp); i = close; } else out += 'u';
    } else if (next === 'u' && /^[0-9a-fA-F]{4}$/.test(inner.slice(i + 1, i + 5))) { out += String.fromCharCode(parseInt(inner.slice(i + 1, i + 5), 16)); i += 4; }
    else if (next === '\r' || next === '\n' || next === '\u2028' || next === '\u2029') { if (next === '\r' && inner[i + 1] === '\n') i++; /* 续行 */ }
    else out += next;
  }
  return out;
}

/** 从 pos 解析由 '+' 连接的纯字符串字面量表达式；遇到变量/调用则放弃整个表达式。 */
function parseConcatAt(src, pos) {
  let i = skipWs(src, pos);
  const literals = [];
  let expectLiteral = true;
  while (true) {
    if (expectLiteral) {
      const lit = readJsString(src, i);
      if (!lit) return null;
      literals.push(lit);
      i = skipWs(src, lit.end);
      expectLiteral = false;
      continue;
    }
    if (src[i] === '+') {
      i = skipWs(src, i + 1);
      const next = src[i];
      if (next !== "'" && next !== '"' && next !== '`') return null;
      expectLiteral = true;
      continue;
    }
    break;
  }
  if (!literals.length) return null;
  if (literals.some((l) => l.interpolated)) return null;
  const value = literals.map((l) => decodeJsString(l.raw)).join('');
  return {
    start: literals[0].start,
    end: literals[literals.length - 1].end,
    value,
  };
}

/** 抽取一个 JS 文件中的候选说明文本（不修改文件）。 */
export function extractJsCandidates(source) {
  const out = [];
  const seen = new Set();
  const add = (parsed, kind, label) => {
    if (!parsed) return;
    const value = parsed.value;
    if (!isNaturalEnglish(value)) return;
    const key = kind + '|' + parsed.start + '|' + parsed.end;
    if (seen.has(key)) return;
    seen.add(key);
    out.push({ kind, label, start: parsed.start, end: parsed.end, original: value });
  };
  const propRe = /(?<![\w$])["']?(description|toolDescription)["']?\s*:\s*/g;
  let m;
  while ((m = propRe.exec(source))) {
    const parsed = parseConcatAt(source, propRe.lastIndex);
    if (!parsed) continue;
    add(parsed, 'js-desc', m[1]);
    if (parsed.end > propRe.lastIndex) propRe.lastIndex = parsed.end;
  }
  if (/\bsystemPrompt\b/.test(source)) {
    const textRe = /(?<![\w$])["']?(text)["']?\s*:\s*/g;
    while ((m = textRe.exec(source))) {
      const context = source.slice(Math.max(0, m.index - 420), Math.min(source.length, m.index + 420));
      if (!/systemPrompt|\.section\s*\(|\.context\s*\(/.test(context)) continue;
      const parsed = parseConcatAt(source, textRe.lastIndex);
      if (!parsed) continue;
      add(parsed, 'js-text', 'text');
      if (parsed.end > textRe.lastIndex) textRe.lastIndex = parsed.end;
    }
  }
  out.sort((a, b) => a.start - b.start);
  // 去掉被另一个候选范围包含的条目（例如 systemPrompt 的 text 内恰好出现 description: 文本）。
  const filtered = [];
  let lastEnd = -1;
  for (const c of out) {
    if (c.start < lastEnd) continue;
    filtered.push(c);
    lastEnd = c.end;
  }
  return filtered;
}

export function extractMarkdownCandidate(text) {
  if (typeof text !== 'string') return null;
  const parts = splitForTranslation(text, 'md');
  if (!parts.some((p) => p.type === 'tr')) return null;
  return { kind: 'markdown', label: 'SKILL.md', start: 0, end: text.length, original: text };
}

// ---------- 扫描 ----------

function safeJoin(root, rel) {
  const target = path.resolve(root, ...rel.split('/'));
  if (target !== path.resolve(root) && !target.startsWith(path.resolve(root) + path.sep)) throw new Error('路径越界: ' + rel);
  return target;
}

/**
 * 扫描当前 profile 中已启用的第三方插件，返回候选与统计（只读）。
 */
export function scanCandidates(options = {}) {
  const profileDir = options.profileDir || DEFAULT_PROFILE;
  const dataDir = options.dataDir || DEFAULT_DATA;
  // 所有第三方插件说明统一由自动翻译接管，不再跳过旧版硬编码精翻覆盖过的文件。
  const skipPaths = options.skipPaths || new Set();
  const plugins = listThirdPartyPlugins(profileDir);
  const candidates = [];
  const report = { plugins: [], filesScanned: 0, candidates: 0 };
  for (const plugin of plugins) {
    let jsFiles = [];
    try { jsFiles = hostFilesOf(plugin); } catch { jsFiles = []; }
    let mdFiles = [];
    try { mdFiles = skillMarkdownOf(plugin); } catch { mdFiles = []; }
    let count = 0;
    for (const f of jsFiles) {
      const rel = plugin.rel + (f.rel ? '/' + f.rel : '');
      report.filesScanned++;
      if (skipPaths.has(rel)) continue;
      for (const c of extractJsCandidates(f.text)) {
        const fullRel = rel;
        const candidate = { ...c, rel: fullRel, plugin: plugin.name };
        candidate.parts = splitForTranslation(candidate.original, 'js');
        if (!hasTranslatableText(candidate)) continue;
        candidate.id = sha256(fullRel + '\0' + candidate.kind + '\0' + candidate.original);
        candidates.push(candidate);
        count++;
      }
    }
    for (const f of mdFiles) {
      const rel = plugin.rel + '/' + f.rel;
      report.filesScanned++;
      if (skipPaths.has(rel)) continue;
      const c = extractMarkdownCandidate(f.text);
      if (!c) continue;
      const candidate = { ...c, rel, plugin: plugin.name };
      candidate.parts = splitForTranslation(c.original, 'md');
      if (!hasTranslatableText(candidate)) continue;
      candidate.id = sha256(rel + '\0' + candidate.kind + '\0' + candidate.original);
      candidates.push(candidate);
      count++;
    }
    report.plugins.push({ name: plugin.name, version: plugin.version, jsFiles: jsFiles.length, mdFiles: mdFiles.length, candidates: count });
  }
  report.candidates = candidates.length;
  return { candidates, report, profileDir, dataDir };
}

// ---------- 生成改写与应用 ----------

/**
 * 根据已缓存的译文，为扫描到的候选生成每个文件的新内容。
 * 返回数组：[{ rel, plugin, original, content, items:[{kind,label,start,end,source,translated}] }]
 */
export function buildRewrites(profileDir, candidates, cache) {
  const byRel = new Map();
  for (const c of candidates) {
    const translated = composeCandidate(c, cache);
    if (translated === null || translated === c.original) continue;
    let entry = byRel.get(c.rel);
    if (!entry) {
      let original;
      try { original = fs.readFileSync(safeJoin(profileDir, c.rel), 'utf8'); } catch { continue; }
      entry = { rel: c.rel, plugin: c.plugin, original, items: [] };
      byRel.set(c.rel, entry);
    }
    entry.items.push({ kind: c.kind, label: c.label, start: c.start, end: c.end, source: c.original, translated });
  }
  const out = [];
  for (const entry of byRel.values()) {
    let content = entry.original;
    const md = entry.items.filter((i) => i.kind === 'markdown');
    if (md.length) {
      if (md.length !== 1 || entry.items.length !== 1) continue;
      content = md[0].translated;
    } else {
      const sorted = [...entry.items].sort((a, b) => b.start - a.start);
      let ok = true;
      let lastStart = Infinity;
      for (const item of sorted) {
        if (item.end > lastStart || item.start < 0 || item.end > content.length) { ok = false; break; }
        if (content.slice(item.start, item.end) !== entry.original.slice(item.start, item.end)) { ok = false; break; }
        content = content.slice(0, item.start) + JSON.stringify(item.translated) + content.slice(item.end);
        lastStart = item.start;
      }
      if (!ok) continue;
    }
    if (content === entry.original) continue;
    out.push({ rel: entry.rel, plugin: entry.plugin, original: entry.original, content, items: entry.items });
  }
  return out;
}

export function autoApply(options = {}) {
  const profileDir = options.profileDir || DEFAULT_PROFILE;
  const dataDir = options.dataDir || DEFAULT_DATA;
  const stateDir = options.stateDir || DEFAULT_STATE;
  migrateLegacyThirdParty({ profileDir, dataDir, stateDir });
  const cache = options.cache || loadCache(stateDir);
  const scan = scanCandidates({ profileDir, dataDir });
  const rewrites = buildRewrites(profileDir, scan.candidates, cache);
  const applied = loadApplied(stateDir);
  const dir = autoDir(stateDir);
  const files = [];
  for (const rw of rewrites) {
    const target = safeJoin(profileDir, rw.rel);
    let currentBuf;
    try { currentBuf = fs.readFileSync(target); } catch { continue; }
    if (currentBuf.toString('utf8') !== rw.original) continue; // 竞态：扫描后被改动，放弃本次
    const currentSha = sha256(currentBuf);
    let record = applied.files[rw.rel];
    if (record && record.appliedSha256 === currentSha) {
      // 同一个文件追加新的自动译文：保留最初的原文备份。
      let prevItems = Number(record.items) || 0;
      record = { ...record, items: prevItems + rw.items.length, appliedAt: new Date().toISOString() };
    } else {
      // 首次自动修改，或文件被外部更新过：以当前内容作为新的原文备份。
      const originalBuf = currentBuf;
      const backupRel = 'originals/' + sha256(rw.rel) + '-' + currentSha + '.orig';
      writeFileAtomic(path.join(dir, ...backupRel.split('/')), originalBuf);
      record = {
        plugin: rw.plugin,
        originalSha256: currentSha,
        originalSize: originalBuf.length,
        originalBackup: backupRel,
        items: rw.items.length,
        firstAppliedAt: new Date().toISOString(),
      };
    }
    const newBuf = Buffer.from(rw.content, 'utf8');
    writeFileAtomic(target, newBuf);
    record.appliedSha256 = sha256(newBuf);
    record.appliedAt = new Date().toISOString();
    record.appliedSize = newBuf.length;
    record.latestItems = rw.items.map((i) => ({ kind: i.kind, label: i.label }));
    applied.files[rw.rel] = record;
    files.push({ rel: rw.rel, plugin: rw.plugin, items: rw.items.length });
  }
  if (files.length) saveApplied(stateDir, applied);
  return {
    mode: 'auto-apply', changed: files.length, files,
    appliedFiles: Object.keys(applied.files).length,
    remainingCandidates: scan.candidates.length - rewrites.reduce((n, rw) => n + rw.items.length, 0),
    message: files.length ? `已自动应用中文化 ${files.reduce((n, f) => n + f.items, 0)} 条译文到 ${files.length} 个第三方插件文件` : '没有可应用的自动译文。',
  };
}

export function autoRestore(options = {}) {
  const profileDir = options.profileDir || DEFAULT_PROFILE;
  const dataDir = options.dataDir || DEFAULT_DATA;
  const stateDir = options.stateDir || DEFAULT_STATE;
  migrateLegacyThirdParty({ profileDir, dataDir, stateDir });
  const applied = loadApplied(stateDir);
  const dir = autoDir(stateDir);
  let restored = 0;
  let stale = 0;
  const files = [];
  for (const rel of Object.keys(applied.files)) {
    const rec = applied.files[rel];
    let target;
    try { target = safeJoin(profileDir, rel); } catch { delete applied.files[rel]; continue; }
    if (!fs.existsSync(target)) { delete applied.files[rel]; stale++; files.push({ rel, stale: true }); continue; }
    const currentSha = sha256(fs.readFileSync(target));
    if (currentSha === rec.appliedSha256) {
      try {
        const orig = fs.readFileSync(path.join(dir, ...String(rec.originalBackup).split('/')));
        if (sha256(orig) !== rec.originalSha256) throw new Error('原文备份哈希不一致');
        writeFileAtomic(target, orig);
        restored++;
        files.push({ rel, restored: true });
      } catch (error) {
        stale++;
        files.push({ rel, stale: true, error: failureMessage(error) });
      }
      delete applied.files[rel];
    } else if (currentSha === rec.originalSha256) {
      delete applied.files[rel];
      files.push({ rel, alreadyOriginal: true });
    } else {
      // 文件已被插件更新或外部修改：保留现状，放弃还原记录（缓存译文仍保留供新版复用）。
      delete applied.files[rel];
      stale++;
      files.push({ rel, stale: true });
    }
  }
  saveApplied(stateDir, applied);
  return {
    mode: 'auto-restore', restored, stale, files,
    appliedFiles: Object.keys(applied.files).length,
    message: restored ? `已还原 ${restored} 个由自动翻译修改的第三方插件文件` : (stale ? '自动译文对应的文件已变化，未还原任何文件' : '没有需要还原的自动译文。'),
  };
}

/** 命令行入口：node lib/autotranslate.mjs scan|apply|restore|status [--profile] [--state] [--data] [--json] */
function cli() {
  const argv = process.argv.slice(2);
  const opts = { cmd: argv[0] || 'status', profileDir: undefined, stateDir: undefined, dataDir: undefined, json: argv.includes('--json') };
  for (let i = 1; i < argv.length; i++) {
    if (argv[i] === '--profile') opts.profileDir = argv[++i];
    else if (argv[i] === '--state') opts.stateDir = argv[++i];
    else if (argv[i] === '--data') opts.dataDir = argv[++i];
  }
  const paths = {};
  if (opts.profileDir) paths.profileDir = path.resolve(opts.profileDir);
  if (opts.stateDir) paths.stateDir = path.resolve(opts.stateDir);
  if (opts.dataDir) paths.dataDir = path.resolve(opts.dataDir);
  let result;
  if (opts.cmd === 'scan') {
    const scan = scanCandidates(paths);
    result = { report: scan.report, candidates: scan.candidates.map((c) => ({ plugin: c.plugin, rel: c.rel, kind: c.kind, label: c.label, start: c.start, end: c.end, chars: c.original.length, preview: c.original.slice(0, 140) })) };
  } else if (opts.cmd === 'apply') result = autoApply(paths);
  else if (opts.cmd === 'restore') result = autoRestore(paths);
  else result = autoSummary(paths.stateDir);
  process.stdout.write(JSON.stringify(result, null, 2) + '\n');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { cli(); } catch (error) { console.error('错误: ' + failureMessage(error)); process.exitCode = 1; }
}
