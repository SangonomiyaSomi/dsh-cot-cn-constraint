// 提示词注入面板：控制项与模式文案直接改写自 ArthurZhu1992/dsh-zh-yayan@1.2.4 的 client.js（MIT）。
// 本插件只改数据来源（自有 /settings 接口）与布局：左列由「注入控制」独占，「三层机制」移到右列。
// 提示词注入默认沿用上游 dsh-zh-yayan 1.2.4 的推荐设置（开启、auto、stream、maxPerTurn=3、stableAnchorEvery=3）；保存即热生效，无需重启。
import { useEffect, useMemo, useState, useSyncExternalStore, type ReactElement } from 'react'

type Mode = 'auto' | 'short' | 'full' | 'off'
type Settings = {
  promptInjection: 'on' | 'off'
  trailingReminder: 'stream' | 'off'
  trailingNeutral: Mode
  maxPerTurn: number
  stableAnchorEvery: number
}
type Field = keyof Settings

const API = '/api/dsh-cot-cn-constraint'
const DEFAULTS: Settings = Object.freeze({ promptInjection: 'on', trailingReminder: 'stream', trailingNeutral: 'auto', maxPerTurn: 3, stableAnchorEvery: 3 })
const FIELDS: Field[] = ['promptInjection', 'trailingReminder', 'trailingNeutral', 'maxPerTurn', 'stableAnchorEvery']
const MODE_ORDER: Mode[] = ['auto', 'short', 'full', 'off']

const STRONG_TEXT = '【思考语言】reasoning 全程（含起句与收尾）用简体中文；不得用英文短句起句、过渡或总结；工具输出、代码、路径、标识符可保留原文；发现自己在用英文，立即改回中文。'
const TRAILING_TEXT = '【思考语言】reasoning 全程用简体中文思考；读完英文工具结果、代码后同样用中文；代码、路径、标识符可保留原文。'
const TRAILING_TEXT_SHORT = '【思考语言】reasoning 全程用简体中文，含收尾。'
const CORRECTION_TEXT = '【语言纠正】上一步 reasoning 用了英文；这一步从第一个字起全程用简体中文思考，工具输出、代码只是资料。'

const MODES: Record<Mode, {
  title: string; tag: string; desc: string; meta: string[]
  tokens: string; tokensSub: string; freq: string; freqSub: string; rules: string[]
}> = {
  auto: {
    title: 'auto · 自适应', tag: '句级检测',
    desc: '每轮首步 + 稳定期短锚；尾部英文会更快发现；中英混合或尾部英文出现后，下一步起每步纠正，连续 2 步高置信度中文后退出。',
    meta: ['锚点 18 / 纠正 44', 'V4 句级检测'],
    tokens: '锚点 18 / 纠正 44', tokensSub: '按需触发',
    freq: '每轮首步 + 周期', freqSub: '漂移期每步',
    rules: [
      '每轮首个请求追加一次 28 字短锚。',
      '稳定中文期每 N 个有效 reasoning 步追加一次短锚。',
      '整段英文、首句英文、尾部两句英文或连续 mixed 时进入漂移；下一步起每步纠正，连续 2 步高置信度中文后退出。',
      '用户明确要求用英文思考/回答时，本会话暂停 auto 注入。',
    ],
  },
  short: {
    title: 'short', tag: '经典',
    desc: '每个请求前贴一张 28 字短便签，提醒最直接。',
    meta: ['约 +18 tokens / 请求', '每步注入'],
    tokens: '约 18 / 请求', tokensSub: '固定强段另计',
    freq: '每步', freqSub: '中文稳定期也贴',
    rules: [
      '每个模型请求前追加 28 字短中性便签。',
      '上一步判英文时，再追加【语言纠正】。',
      '每轮最多纠正次数与隔步规则仍生效。',
    ],
  },
  full: {
    title: 'full', tag: '更稳',
    desc: '每个请求前贴完整中性规则，适合反复漂移的模型。',
    meta: ['约 +46 tokens / 请求', '每步注入'],
    tokens: '约 46 / 请求', tokensSub: '固定强段另计',
    freq: '每步', freqSub: '中文稳定期也贴',
    rules: [
      '每个模型请求前追加完整中性规则（约 46 tokens）。',
      '上一步判英文时，再追加【语言纠正】。',
      '适合短便签压不住漂移的模型。',
    ],
  },
  off: {
    title: 'off', tag: '最省',
    desc: '中文期不贴便签；上一步判英文后，下一请求再纠正。',
    meta: ['中文期 0', '首步不设锚'],
    tokens: '中文期 0', tokensSub: '纠正 +44',
    freq: '按需', freqSub: '只在上一步英文后',
    rules: [
      '中文期不追加任何便签，只保留固定强段。',
      '上一步判英文后，下一请求追加【语言纠正】。',
      '首步不设锚；英文首步会等到下一步才纠正。',
    ],
  },
}

const CSS = `
.pi-root{height:100%;overflow-y:auto;box-sizing:border-box;padding:18px 24px 44px;color:var(--dsw-alias-label-primary);background:var(--dsw-alias-bg-base);font-size:13px;line-height:1.55}
.pi-shell{width:100%;max-width:none;margin:0 auto;display:flex;flex-direction:column;gap:14px}
.pi-hero,.pi-card{border:1px solid var(--dsw-alias-border-l2);border-radius:12px;background:var(--dsw-alias-bg-layer-2);box-sizing:border-box}
.pi-hero{padding:18px 20px;display:flex;gap:18px;align-items:flex-start;justify-content:space-between;flex-wrap:wrap}
.pi-title{font-size:20px;font-weight:650;line-height:1.3;margin:0}
.pi-sub{font-size:12.5px;color:var(--dsw-alias-label-secondary);margin:5px 0 0;max-width:900px}
.pi-pills{display:flex;gap:6px;flex-wrap:wrap;align-items:center}
.pi-pill{display:inline-flex;align-items:center;gap:5px;white-space:nowrap;border-radius:999px;padding:2px 10px;font-size:11.5px;line-height:20px;border:1px solid color-mix(in srgb,currentColor 18%,transparent);color:var(--dsw-alias-label-secondary)}
.pi-pill-on{color:#25a244;border-color:color-mix(in srgb,#25a244 35%,transparent);background:color-mix(in srgb,#25a244 8%,transparent)}
.pi-pill-off{color:var(--dsw-alias-label-tertiary)}
.pi-callout{border:1px solid color-mix(in srgb,#4f8cff 32%,transparent);border-radius:10px;background:color-mix(in srgb,#4f8cff 7%,transparent);padding:10px 14px;font-size:12.5px;line-height:1.7;color:var(--dsw-alias-label-secondary)}
.pi-callout strong{color:var(--dsw-alias-label-primary);font-weight:650}
.pi-grid{display:grid;grid-template-columns:minmax(0,1.12fr) minmax(0,.88fr);gap:14px;align-items:start}
@media (max-width:1040px){.pi-grid{grid-template-columns:minmax(0,1fr)}}
.pi-stack{display:flex;flex-direction:column;gap:14px;min-width:0}
.pi-card{padding:16px 18px}
.pi-cardhead{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:8px}
.pi-cardtitle{margin:0;font-size:14.5px;font-weight:650}
.pi-cardtitle small{font-weight:400;font-size:11px;color:var(--dsw-alias-label-tertiary);margin-left:6px}
.pi-small{font-size:11.5px;color:var(--dsw-alias-label-tertiary)}
.pi-note{font-size:12px;color:var(--dsw-alias-label-secondary);margin:4px 0 8px;line-height:1.65}
.pi-kbd{font-size:10.5px;opacity:.65;font-family:ui-monospace,Consolas,monospace;border:1px solid var(--dsw-alias-border-l1);border-radius:6px;padding:2px 6px;white-space:nowrap}
.pi-btn{border:1px solid var(--dsw-alias-border-l1);border-radius:8px;padding:4px 11px;background:transparent;color:inherit;cursor:pointer;font:inherit;font-size:12px}
.pi-btn:hover:enabled{background:var(--dsw-alias-interactive-bg-hover)}
.pi-btn:disabled{opacity:.45;cursor:default}
.pi-btn-primary{background:#4d6bfe;border-color:#4d6bfe;color:#fff}
.pi-btn-primary:hover:enabled{background:#425ee6}
.pi-controlsec{border-top:1px solid var(--dsw-alias-border-l1);margin-top:13px;padding-top:12px}
.pi-controlsec:first-of-type{border-top:0;margin-top:0;padding-top:0}
.pi-sectlabel{font-size:11.5px;font-weight:600;color:var(--dsw-alias-label-tertiary);letter-spacing:.02em;margin:0 0 8px}
.pi-row{display:flex;justify-content:space-between;gap:14px;align-items:flex-start;padding:10px 0 0;border-top:1px solid var(--dsw-alias-border-l1)}
.pi-row:first-of-type{padding-top:0;border-top:0}
.pi-row-info{min-width:0}
.pi-row-title{display:block;font-weight:600;font-size:12.8px}
.pi-row-desc{display:block;margin-top:2px;opacity:.68;font-size:11.5px;line-height:1.6}
.pi-row-control{display:flex;gap:7px;align-items:center;flex:none;padding-top:1px}
.pi-seg{display:inline-flex;padding:3px;border:1px solid var(--dsw-alias-border-l2);border-radius:8px;background:var(--dsw-alias-bg-base)}
.pi-seg button{border:0;background:transparent;color:inherit;border-radius:6px;padding:4px 9px;cursor:pointer;font:inherit;font-size:11.5px;opacity:.7;white-space:nowrap}
.pi-seg button[aria-pressed="true"]{background:color-mix(in srgb,#4f8cff 20%,transparent);opacity:1;box-shadow:inset 0 0 0 1px color-mix(in srgb,#4f8cff 38%,transparent)}
.pi-seg button:disabled{opacity:.32;cursor:not-allowed}
.pi-input{width:72px;height:29px;box-sizing:border-box;border-radius:7px;border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-base);color:inherit;padding:0 8px;font:inherit;font-size:12px;font-family:ui-monospace,Consolas,monospace}
.pi-input:focus{outline:none;border-color:#4f8cff;box-shadow:0 0 0 3px color-mix(in srgb,#4f8cff 14%,transparent)}
.pi-input:disabled{opacity:.45}
.pi-quick{display:flex;gap:5px;flex-wrap:wrap;margin-top:6px}
.pi-quick button{border:1px solid var(--dsw-alias-border-l1);background:transparent;color:inherit;border-radius:6px;padding:3px 7px;font:inherit;font-size:10.5px;opacity:.75;cursor:pointer}
.pi-quick button:hover:enabled{opacity:1;border-color:var(--dsw-alias-label-secondary)}
.pi-quick button:disabled{opacity:.35;cursor:not-allowed}
.pi-modes{display:grid;grid-template-columns:1fr 1fr;gap:9px}
@media (max-width:620px){.pi-modes{grid-template-columns:1fr}}
.pi-mode{position:relative;display:block;cursor:pointer;padding:10px 12px 9px;border:1px solid var(--dsw-alias-border-l1);border-radius:10px;background:var(--dsw-alias-bg-base);transition:border-color .15s ease,background .15s ease}
.pi-mode:hover{background:var(--dsw-alias-interactive-bg-hover);border-color:color-mix(in srgb,currentColor 30%,transparent)}
.pi-mode.selected{border-color:color-mix(in srgb,#4f8cff 72%,currentColor);background:linear-gradient(145deg,color-mix(in srgb,#4f8cff 11%,transparent),transparent)}
.pi-mode.disabled{opacity:.5;cursor:not-allowed}
.pi-mode:focus-within{outline:2px solid color-mix(in srgb,#4f8cff 55%,transparent);outline-offset:2px}
.pi-mode input{position:absolute;opacity:0;pointer-events:none}
.pi-mode-top{display:flex;align-items:center;gap:7px}
.pi-radio{width:14px;height:14px;border:1.5px solid color-mix(in srgb,currentColor 35%,transparent);border-radius:50%;display:inline-grid;place-items:center;flex:none}
.pi-radio::after{content:"";width:7px;height:7px;border-radius:50%;background:transparent}
.pi-mode.selected .pi-radio{border-color:#4f8cff}
.pi-mode.selected .pi-radio::after{background:#4f8cff}
.pi-mode-title{font-weight:650;font-size:12.5px}
.pi-tag{margin-left:auto;font-size:10px;line-height:1;border-radius:999px;padding:4px 7px;white-space:nowrap;background:color-mix(in srgb,#4f8cff 14%,transparent);color:#6ea8fe;border:1px solid color-mix(in srgb,#4f8cff 30%,transparent)}
.pi-mode-desc{margin:6px 0 7px;opacity:.68;font-size:11.5px;line-height:1.5;min-height:34px}
.pi-mode-meta{display:flex;gap:5px;flex-wrap:wrap}
.pi-mini{font-size:10.5px;opacity:.6;border:1px solid color-mix(in srgb,currentColor 14%,transparent);border-radius:6px;padding:2px 5px;white-space:nowrap}
.pi-inline-note{opacity:.74;font-size:11.5px;padding:8px 10px;border-radius:8px;background:var(--dsw-alias-bg-base);border:1px dashed var(--dsw-alias-border-l2);line-height:1.6;margin-top:9px}
.pi-warn{color:#e6a33a;background:color-mix(in srgb,#f2b75c 10%,transparent);border:1px solid color-mix(in srgb,#f2b75c 30%,transparent);border-radius:8px;padding:7px 9px;font-size:11.5px;margin-top:9px;line-height:1.6}
.pi-footer{display:flex;gap:8px;justify-content:flex-end;align-items:center;flex-wrap:wrap;padding-top:12px;margin-top:13px;border-top:1px solid var(--dsw-alias-border-l1)}
.pi-status{opacity:.72;font-size:11.5px;margin-right:auto}
.pi-status.dirty{color:#e6a33a;opacity:1}
.pi-status.saved{color:#49c97e;opacity:1}
.pi-err{color:#ff6b72;font-size:11.5px;margin-right:auto;line-height:1.6}
.pi-layer{display:grid;grid-template-columns:28px minmax(0,1fr);gap:10px;margin-top:12px}
.pi-layer:first-of-type{margin-top:4px}
.pi-numdot{width:26px;height:26px;border-radius:8px;display:flex;align-items:center;justify-content:center;font-size:12px;font-weight:700;color:#6ea8fe;background:color-mix(in srgb,#4f8cff 13%,transparent)}
.pi-layertitle{font-weight:600;font-size:13px;line-height:1.5}
.pi-layerbody{font-size:12px;color:var(--dsw-alias-label-secondary);margin-top:2px;line-height:1.65}
.pi-quote{margin:7px 0 0;border-radius:8px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-base);padding:8px 10px;font-size:11.5px;line-height:1.65;color:var(--dsw-alias-label-secondary);white-space:pre-wrap;word-break:break-word}
.pi-quote-tag{display:inline-block;font-size:10.5px;font-weight:650;color:#6ea8fe;margin-bottom:2px}
.pi-flow{display:flex;flex-wrap:wrap;align-items:center;gap:5px;margin-top:8px}
.pi-state{border:1px solid var(--dsw-alias-border-l2);border-radius:6px;padding:2px 6px;font-size:10.5px;font-family:ui-monospace,Consolas,monospace;opacity:.75}
.pi-state.hot{color:#6ea8fe;border-color:color-mix(in srgb,#4f8cff 35%,transparent);background:color-mix(in srgb,#4f8cff 8%,transparent);opacity:1}
.pi-arrow{opacity:.5;font-size:10.5px}
.pi-preview-body{padding-top:2px}
.pi-preview-mode{display:flex;align-items:center;gap:7px;flex-wrap:wrap;margin-bottom:9px}
.pi-preview-label{font-size:13px;font-weight:700;color:#6ea8fe}
.pi-metrics{display:grid;grid-template-columns:1fr 1fr;gap:7px;margin-bottom:9px}
.pi-metric{border:1px solid var(--dsw-alias-border-l1);border-radius:9px;padding:8px 9px;min-width:0;background:var(--dsw-alias-bg-base)}
.pi-metric .k{opacity:.6;font-size:10.5px}
.pi-metric .v{margin-top:2px;font-weight:650;font-size:11.5px}
.pi-metric .v small{display:block;font-weight:400;opacity:.6;font-size:10px;margin-top:2px}
.pi-rule-box{border:1px solid var(--dsw-alias-border-l1);border-radius:9px;padding:9px 10px;background:var(--dsw-alias-bg-base)}
.pi-rule-head{display:flex;justify-content:space-between;opacity:.6;font-size:10.5px;margin-bottom:4px}
.pi-rule-list{margin:0;padding:0 0 0 15px;opacity:.78;font-size:11.5px;line-height:1.65}
.pi-rule-list li{margin:3px 0}
.pi-footnote{opacity:.58;font-size:10.5px;margin:9px 0 0;line-height:1.6}
.pi-fulltext{white-space:nowrap}
.pi-credit{margin-top:10px;font-size:11.5px;color:var(--dsw-alias-label-tertiary);line-height:1.65}
`

/** 轻量设置订阅：所有注入面板状态都来自本插件 /settings，不依赖 dsh-context。 */
function makeSettingsStore() {
  let snapshot: { loading: boolean; error: string; value: Settings } = { loading: true, error: '', value: { ...DEFAULTS } }
  const listeners = new Set<() => void>()
  const emit = (next: typeof snapshot): void => { snapshot = next; for (const fn of listeners) fn() }
  const normalize = (raw: unknown): Settings => {
    const o = raw && typeof raw === 'object' ? raw as Record<string, unknown> : {}
    const mode = o.trailingNeutral === 'auto' || o.trailingNeutral === 'short' || o.trailingNeutral === 'full' || o.trailingNeutral === 'off' ? o.trailingNeutral : DEFAULTS.trailingNeutral
    const num = (v: unknown, max: number, fallback: number): number => Number.isFinite(Number(v)) ? Math.max(0, Math.min(max, Math.round(Number(v)))) : fallback
    return {
      promptInjection: o.promptInjection === 'off' ? 'off' : 'on',
      trailingReminder: o.trailingReminder === 'off' ? 'off' : 'stream',
      trailingNeutral: mode,
      maxPerTurn: num(o.maxPerTurn, 50, DEFAULTS.maxPerTurn),
      stableAnchorEvery: num(o.stableAnchorEvery, 20, DEFAULTS.stableAnchorEvery),
    }
  }
  let started = false
  const load = async (): Promise<void> => {
    emit({ ...snapshot, loading: true, error: '' })
    try {
      const res = await fetch(`${API}/settings`, { headers: { accept: 'application/json' } })
      const data = await res.json() as { ok?: boolean; settings?: unknown; error?: string }
      if (!res.ok || data.ok !== true) throw new Error(typeof data.error === 'string' ? data.error : '读取设置失败')
      emit({ loading: false, error: '', value: normalize(data.settings) })
    } catch (error) {
      emit({ loading: false, error: error instanceof Error ? error.message : String(error), value: snapshot.value })
    }
  }
  return {
    subscribe(fn: () => void): () => void { listeners.add(fn); return () => listeners.delete(fn) },
    snapshot: (): typeof snapshot => snapshot,
    ensureLoaded(): void { if (started) return; started = true; void load() },
    async save(draft: Settings, saved: Settings): Promise<Settings> {
      let latest = saved
      for (const field of FIELDS) {
        if (draft[field] === saved[field]) continue
        const res = await fetch(`${API}/settings`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ field, value: draft[field] }) })
        const data = await res.json() as { ok?: boolean; settings?: unknown; error?: string }
        if (!res.ok || data.ok !== true) throw new Error(typeof data.error === 'string' ? data.error : `保存 ${field} 失败`)
        latest = normalize(data.settings)
      }
      emit({ loading: false, error: '', value: latest })
      return latest
    },
    reload(): void { void load() },
    normalize,
  }
}
const store = makeSettingsStore()

function clamp(n: number, min: number, max: number): number { return Math.min(max, Math.max(min, n)) }
function same(a: Settings, b: Settings): boolean { return FIELDS.every((k) => a[k] === b[k]) }

function StatusPills(props: { state: Settings }): ReactElement {
  const { state } = props
  const on = state.promptInjection === 'on'
  const tailOn = on && state.trailingReminder === 'stream'
  return (
    <div className="pi-pills" aria-label="当前注入状态">
      <span className={`pi-pill ${on ? 'pi-pill-on' : 'pi-pill-off'}`}>{on ? '● 注入已开启' : '○ 注入已关闭'}</span>
      <span className="pi-pill">固定层 {on ? '生效' : '停用'}</span>
      <span className={`pi-pill ${tailOn ? 'pi-pill-on' : 'pi-pill-off'}`}>尾部提醒 {tailOn ? (state.trailingNeutral === 'off' ? '仅纠正' : state.trailingNeutral) : '关闭'}</span>
      <span className={`pi-pill ${on && state.trailingNeutral === 'auto' ? 'pi-pill-on' : 'pi-pill-off'}`}>检测器 {on ? (state.trailingNeutral === 'auto' ? 'V4 自适应' : 'V2') : '停用'}</span>
    </div>
  )
}

function Mechanism(): ReactElement {
  return (
    <section className="pi-card" aria-label="三层机制" data-testid="three-layer-mechanism">
      <div className="pi-cardhead"><h3 className="pi-cardtitle">三层机制<small>固定强段 · 临时提醒 · 按需纠正</small></h3></div>
      <p className="pi-note">只影响模型推理的输入语境；不改采样、不拦截、不改写或强制模型输出。</p>
      <div className="pi-layer">
        <div className="pi-numdot">1</div>
        <div>
          <div className="pi-layertitle">固定强段 · system prompt 尾部 <span className="pi-small">section @ 10250</span></div>
          <div className="pi-layerbody">总开关关闭时返回空文本、不占请求；开启后固定注入，即使尾部临时提醒关闭也仍生效。</div>
          <div className="pi-quote"><span className="pi-quote-tag">固定强段原文 · 84 字符 · 约 67 tokens/请求</span><br />{STRONG_TEXT}</div>
        </div>
      </div>
      <div className="pi-layer">
        <div className="pi-numdot">2</div>
        <div>
          <div className="pi-layertitle">尾部临时提醒 · 追加到本次请求克隆的 messages 末尾</div>
          <div className="pi-layerbody">监听 <code>llm/stream</code>，只处理主循环请求；在克隆的 <code>messages</code> 末尾追加一条临时 <code>system</code> 消息再调用底层流。原请求、会话日志、界面和历史均不改变；提醒只落在本次请求的临时副本上，不会写入或改写系统提示。</div>
          <div className="pi-flow"><span className="pi-state hot">session/event</span><span className="pi-arrow">→</span><span className="pi-state">detectV4 · auto</span><span className="pi-arrow">→</span><span className="pi-state">下个请求</span><span className="pi-arrow">→</span><span className="pi-state">[固定强段] + [临时 system 提醒]</span></div>
          <div className="pi-quote"><span className="pi-quote-tag">TRAILING_TEXT_SHORT · auto 锚点 / short · ≈18 tokens</span><br />{TRAILING_TEXT_SHORT}<br /><br /><span className="pi-quote-tag">TRAILING_TEXT · full · ≈46 tokens</span><br />{TRAILING_TEXT}<br /><br /><span className="pi-quote-tag">CORRECTION_TEXT · ≈44 tokens，仅在纠正时追加</span><br />{CORRECTION_TEXT}</div>
        </div>
      </div>
      <div className="pi-layer">
        <div className="pi-numdot">3</div>
        <div>
          <div className="pi-layertitle">按需纠正 · 由每会话语言轨迹决定，不是每次都喊</div>
          <div className="pi-layerbody"><code>assistant/message</code> 的 reasoning 只更新内存中的匿名计数与状态（每会话 LRU，不保存正文）。<code>auto</code> 用句级 <code>detectV4</code> 与 STABLE → WATCH → DRIFT → RECOVER 状态机：漂移后下一步起每步纠正，连续 2 步高置信度中文后退出；<code>short/full/off</code> 保留 detector v2 与每轮最多纠正次数。用户明确要求用英文时暂停 auto；任何异常 fail-open 原样放行。</div>
        </div>
      </div>
    </section>
  )
}

function Preview(props: { state: Settings }): ReactElement {
  const { state } = props
  const on = state.promptInjection === 'on'
  const info = MODES[state.trailingNeutral]
  const streamOn = state.trailingReminder === 'stream'
  return (
    <section className="pi-card" aria-label="检测器与生效预览" data-testid="injection-preview">
      <div className="pi-cardhead"><h3 className="pi-cardtitle">检测与生效预览</h3><code className="pi-kbd">热生效</code></div>
      <p className="pi-note">auto 自适应：{MODES.auto.desc}</p>
      {state.trailingNeutral === 'auto' ? (
        <div className="pi-flow" aria-label="自适应状态机">
          <span className="pi-state hot">STABLE</span><span className="pi-arrow">— 每轮首步 / 每 {state.stableAnchorEvery || '∞'} 步 →</span>
          <span className="pi-state">WATCH</span><span className="pi-arrow">— 尾部英文 / 连续 2 次 mixed →</span>
          <span className="pi-state">DRIFT</span><span className="pi-arrow">— 连续 2 步高置信度 zh →</span>
          <span className="pi-state">RECOVER</span>
        </div>
      ) : null}
      {!on ? <div className="pi-inline-note">总开关当前关闭：固定强段不注入，<code>llm/stream</code> 原样透传，不产生任何提示词成本。</div>
        : !streamOn ? <div className="pi-warn">尾部临时提醒已关闭：只剩固定 system 强段，{state.trailingNeutral === 'auto' ? 'auto 的锚点与纠正都不会触发' : '不会追加中性便签或纠正'}。</div> : null}
      <div className="pi-preview-body" style={{ marginTop: '10px' }}>
        <div className="pi-preview-mode"><span className="pi-preview-label">{info.title.split(' · ')[0]}</span><span className="pi-mini">{state.promptInjection === 'on' ? info.tag : '总开关关闭 · 未生效'}</span></div>
        <div className="pi-metrics">
          <div className="pi-metric"><div className="k">额外 token（便签增量）</div><div className="v">{info.tokens}<small>{info.tokensSub}</small></div></div>
          <div className="pi-metric"><div className="k">注入频率</div><div className="v">{info.freq}<small>{info.freqSub}</small></div></div>
        </div>
        <div className="pi-rule-box">
          <div className="pi-rule-head"><span>会怎样发生</span><span>{state.trailingNeutral === 'auto' ? '下一步 / 每步' : state.trailingNeutral === 'off' ? '下一步' : '每请求'}</span></div>
          <ul className="pi-rule-list">{info.rules.map((x) => <li key={x}>{x}</li>)}</ul>
        </div>
        <p className="pi-footnote">固定 system 强段约 67 tokens / 请求，所有模式相同；以上为便签增量估算。当前每轮最多纠正次数 {state.maxPerTurn}；稳定期短锚间隔 {state.stableAnchorEvery} 步。临时提醒不写入会话，因此重放请求不会包含它们。</p>
      </div>
    </section>
  )
}

export function PromptInjectionView(): ReactElement {
  const snap = useSyncExternalStore(store.subscribe, store.snapshot)
  const base = snap.value
  const [draft, setDraft] = useState<Settings | null>(null)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const [err, setErr] = useState('')
  useEffect(() => { store.ensureLoaded() }, [])
  useEffect(() => { if (!snap.loading && draft === null) setDraft(base) }, [snap.loading, base, draft])
  const info = MODES[draft?.trailingNeutral ?? DEFAULTS.trailingNeutral]
  const writable = !snap.loading && snap.error === '' && draft !== null
  const dirty = draft !== null && !same(draft, base)
  const on = draft?.promptInjection === 'on'
  const auto = draft?.trailingNeutral === 'auto'
  const update = <K extends Field>(k: K, v: Settings[K]): void => {
    if (!writable || !draft || busy) return
    setDraft({ ...draft, [k]: v } as Settings)
    setMsg(''); setErr('')
  }
  const discard = (): void => { setDraft(base); setMsg(''); setErr('') }
  const reset = (): void => { if (!writable || busy) return; setDraft({ ...DEFAULTS }); setMsg('已恢复默认值（推荐设置，尚未保存）'); setErr('') }
  const save = (): void => {
    if (!writable || busy || !dirty || !draft) return
    setBusy(true); setErr(''); setMsg('保存中…')
    store.save(draft, base).then((latest) => { setDraft(latest); setMsg('已保存并生效（热偏好，无需重启）') }, (e: unknown) => {
      setErr('保存失败：' + (e instanceof Error ? e.message : String(e))); setMsg('')
    }).finally(() => setBusy(false))
  }
  const numberInput = (key: 'maxPerTurn' | 'stableAnchorEvery', max: number, ariaLabel: string, extraDisabled: boolean): ReactElement =>
    <input className="pi-input" type="number" min={0} max={max} step={1} inputMode="numeric" value={draft ? String(draft[key]) : '0'} disabled={!writable || busy || extraDisabled} aria-label={ariaLabel}
      onChange={(e) => { if (e.target.value === '') return; const n = Number(e.target.value); if (Number.isFinite(n)) update(key, clamp(Math.round(n), 0, max)) }} />
  const quick = (n: number, label: string): ReactElement => <button type="button" key={n} disabled={!writable || busy || !on || !auto} onClick={() => update('stableAnchorEvery', n)}>{label}</button>
  const modeCard = (id: Mode): ReactElement => {
    const m = MODES[id]
    const selected = draft?.trailingNeutral === id
    const disabled = !writable || busy || !on
    return (
      <label key={id} className={`pi-mode${selected ? ' selected' : ''}${disabled ? ' disabled' : ''}`}>
        <input type="radio" name="pi-trailing-neutral" value={id} checked={selected} disabled={disabled} onChange={() => update('trailingNeutral', id)} />
        <div className="pi-mode-top"><span className="pi-radio" /><span className="pi-mode-title">{m.title}</span><span className="pi-tag">{m.tag}</span></div>
        <p className="pi-mode-desc">{m.desc}</p>
        <div className="pi-mode-meta">{m.meta.map((x) => <span className="pi-mini" key={x}>{x}</span>)}</div>
      </label>
    )
  }
  const statusText = snap.loading || !draft ? '正在读取设置…' : err ? err : msg ? <span className={msg.startsWith('已保存') ? 'pi-status saved' : 'pi-status'} role="status">{msg}</span>
    : dirty ? <span className="pi-status dirty">有未保存的修改</span> : <span className="pi-status">没有未保存的修改 · 修改后点「保存」生效（热偏好，无需重启）</span>
  return (
    <div className="pi-root" data-testid="prompt-injection-view">
      <style>{CSS}</style>
      <div className="pi-shell">
        <div className="pi-hero">
          <div>
            <h2 className="pi-title">提示词注入</h2>
            <p className="pi-sub">通过三层输入侧提醒帮助模型保持中文推理：固定 system 强段 + <code>llm/stream</code> 请求尾部临时 system 提醒 + 按需语言纠正。提示词正文翻译、自动翻译与提示词注入各有独立设置，互不替代。</p>
          </div>
          <StatusPills state={draft ?? base} />
        </div>
        <div className="pi-callout" role="note"><strong>默认采用推荐设置。</strong>总开关默认开启，中性便签为 auto 自适应、尾部临时提醒为 stream，每轮最多纠正 3 次、稳定期短锚间隔 3 步。开启后会按左侧「注入控制」向模型请求加入三层输入侧提醒，可逐项调低或关闭后点「保存」；修改仅在保存后热生效、不修改既有会话日志。</div>
        {snap.error !== '' ? <div className="pi-card"><div className="pi-err" role="alert">设置读取失败：{snap.error} <button type="button" className="pi-btn" onClick={() => store.reload()}>重试</button></div></div> : null}
        {snap.loading || draft === null ? <div className="pi-card"><div className="pi-note">正在读取注入设置…</div></div> : (
          <div className="pi-grid">
            <div className="pi-stack">
              <section className="pi-card pi-control" aria-label="注入控制" data-testid="injection-control">
                <div className="pi-cardhead"><h3 className="pi-cardtitle">注入控制</h3><button type="button" className="pi-btn" disabled={!writable || busy || same(draft, DEFAULTS)} onClick={reset}>恢复默认</button></div>
                <p className="pi-note">以下都是本插件的热设置：保存后立即生效并写回当前 profile，不需要重启，也不修改既有会话日志。{snap.error === '' ? '修改即生效' : '设置读取失败'}。</p>
                <div className="pi-controlsec">
                  <div className="pi-row">
                    <div className="pi-row-info"><span className="pi-row-title">提示词注入（总开关）</span><span className="pi-row-desc">总开关。关闭时固定强段不注入，尾部提醒与语言纠正均停用，模型请求原样透传；不影响提示词管理或自动翻译。</span></div>
                    <div className="pi-row-control"><div className="pi-seg" role="group" aria-label="提示词注入总开关">
                      <button type="button" aria-pressed={on} disabled={!writable || busy} onClick={() => update('promptInjection', 'on')}>on · 开启</button>
                      <button type="button" aria-pressed={draft.promptInjection === 'off'} disabled={!writable || busy} onClick={() => update('promptInjection', 'off')}>off · 关闭</button>
                    </div></div>
                  </div>
                </div>
                <div className="pi-controlsec">
                  <p className="pi-sectlabel">中性便签模式 <span className="pi-small" style={{ fontWeight: 400 }}>· 选择固定策略，或让插件按思考语言自适应（automatic detector v4）</span></p>
                  <div className="pi-modes" role="radiogroup" aria-label="中性便签模式">{MODE_ORDER.map(modeCard)}</div>
                  {auto ? (
                    <div className="pi-inline-note" style={{ marginTop: '10px' }}>
                      <div className="pi-row" style={{ borderTop: 0, paddingTop: 0 }}>
                        <div className="pi-row-info"><span className="pi-row-title">稳定期短锚间隔</span><span className="pi-row-desc">每完成 N 个有效 reasoning 步，在下一次请求前追加一次 28 字短便签；0 = 关闭周期锚（仍保留每轮首步锚）。</span>
                          <div className="pi-quick">{quick(0, '0 · 每轮首步')}{quick(3, '3 · 推荐')}{quick(5, '5')}{quick(10, '10')}</div>
                        </div>
                        <div className="pi-row-control">{numberInput('stableAnchorEvery', 20, '稳定期短锚间隔', !on)}<span className="pi-mini">步</span></div>
                      </div>
                      <div className="pi-inline-note" style={{ marginTop: '9px' }}>进入 <strong>DRIFT</strong> 后，下一步起每步追加【语言纠正】；不受「每轮最多纠正次数」限制。整段英文、首句英文、尾部两句英文或连续 mixed 都会立即升级；单句短英文只进入 WATCH。</div>
                    </div>
                  ) : null}
                </div>
                <div className="pi-controlsec">
                  <div className="pi-row">
                    <div className="pi-row-info"><span className="pi-row-title">尾部临时提醒通道</span><span className="pi-row-desc">通过 <code>llm/stream</code> 只在本次请求克隆的 <code>messages</code> 末尾临时追加一条 <code>system</code> 提醒；原请求不变，不落盘、不进 UI、不累积历史。<code>off</code> 只保留固定强段。</span></div>
                    <div className="pi-row-control"><div className="pi-seg" role="group" aria-label="尾部临时提醒通道">
                      <button type="button" aria-pressed={draft.trailingReminder === 'stream'} disabled={!writable || busy || !on} onClick={() => update('trailingReminder', 'stream')}>stream · 启用</button>
                      <button type="button" aria-pressed={draft.trailingReminder === 'off'} disabled={!writable || busy || !on} onClick={() => update('trailingReminder', 'off')}>off · 关闭</button>
                    </div></div>
                  </div>
                  <div className="pi-row">
                    <div className="pi-row-info"><span className="pi-row-title">每轮最多纠正次数</span><span className="pi-row-desc">同一个 turn 内最多追加【语言纠正】的次数（0–50）；连续英文隔步提醒，新 turn 重置。仅 <code>short/full/off</code> 使用；<code>auto</code> 由状态机决定。</span></div>
                    <div className="pi-row-control">{numberInput('maxPerTurn', 50, '每轮最多纠正次数', !on || auto || draft.trailingReminder === 'off')}<span className="pi-mini">次</span></div>
                  </div>
                  {auto ? <div className="pi-inline-note">当前为 auto 模式：漂移期每步纠正，不使用「每轮最多纠正次数」；该输入已禁用。</div> : null}
                </div>
                {err !== '' ? <div className="pi-err" role="alert" style={{ marginTop: '10px' }}>{err}</div> : null}
                <div className="pi-footer">
                  <span className="pi-status-wrap">{statusText}</span>
                  <button type="button" className="pi-btn" disabled={!writable || busy} onClick={discard}>放弃</button>
                  <button type="button" className="pi-btn pi-btn-primary" disabled={!writable || busy || !dirty} onClick={save}>{busy ? '保存中…' : '保存'}</button>
                </div>
              </section>
            </div>
            <div className="pi-stack">
              <Mechanism />
              <Preview state={draft} />
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

// 兼容旧的工厂命名：新面板不使用 dsh-context 的 ViewKit / ContextSettings。
export function makePromptInjectionView(_kit?: unknown, _settings?: unknown): () => ReactElement {
  return PromptInjectionView
}
