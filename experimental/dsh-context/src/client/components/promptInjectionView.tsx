import { useState, useSyncExternalStore, type ReactElement } from 'react'
import type { ContextSettings, SettingsState } from '../settings'
import type { SettingsField } from '../shared/types'
import type { ViewKit } from '../viewkit'
import { PrefRow } from './settingsCard'

const CSS = `
.pi-root{height:100%;overflow-y:auto;box-sizing:border-box;padding:0 0 44px;color:var(--dsw-alias-label-primary);background:var(--dsw-alias-bg-base);font-size:13px;line-height:1.55}
.pi-shell{width:100%;max-width:none;margin:0 auto;padding:0;display:flex;flex-direction:column;gap:14px}
.pi-hero,.pi-card{border:var(--lc-line-strong,1px solid var(--dsw-alias-border-l2));border-radius:12px;background:var(--dsw-alias-bg-layer-2);box-sizing:border-box}
.pi-hero{padding:18px 20px;display:flex;gap:18px;align-items:flex-start;justify-content:space-between;flex-wrap:wrap}
.pi-title{font-size:20px;font-weight:650;line-height:1.3;margin:0}
.pi-sub{font-size:12.5px;color:var(--dsw-alias-label-secondary);margin:5px 0 0;max-width:760px}
.pi-pills{display:flex;gap:6px;flex-wrap:wrap;align-items:center}
.pi-pill{display:inline-flex;align-items:center;gap:5px;white-space:nowrap;border-radius:999px;padding:2px 10px;font-size:11.5px;line-height:20px;border:1px solid color-mix(in srgb,currentColor 18%,transparent);color:var(--dsw-alias-label-secondary)}
.pi-pill-on{color:#25a244;border-color:color-mix(in srgb,#25a244 35%,transparent);background:color-mix(in srgb,#25a244 8%,transparent)}
.pi-pill-off{color:var(--dsw-alias-label-tertiary)}
.pi-grid{display:grid;grid-template-columns:minmax(0,1.06fr) minmax(0,.94fr);gap:14px;align-items:start}
@media (max-width:980px){.pi-grid{grid-template-columns:minmax(0,1fr)}}
.pi-stack{display:flex;flex-direction:column;gap:14px;min-width:0}
.pi-card{padding:16px 18px}
.pi-cardhead{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:8px}
.pi-cardtitle{margin:0;font-size:14.5px;font-weight:650}
.pi-small{font-size:11.5px;color:var(--dsw-alias-label-tertiary)}
.pi-note{font-size:12px;color:var(--dsw-alias-label-secondary);margin:4px 0 8px;line-height:1.65}
.pi-callout{border:1px solid color-mix(in srgb,#c98a18 36%,transparent);border-radius:10px;background:color-mix(in srgb,#c98a18 8%,transparent);padding:10px 14px;font-size:12.5px;line-height:1.7;color:var(--dsw-alias-label-secondary)}
.pi-callout strong{color:var(--dsw-alias-label-primary);font-weight:650}
.pi-btn{border:1px solid var(--dsw-alias-border-l1);border-radius:8px;padding:4px 11px;background:transparent;color:inherit;cursor:pointer;font:inherit;font-size:12px}
.pi-btn:hover:enabled{background:var(--dsw-alias-interactive-bg-hover)}
.pi-btn:disabled{opacity:.45;cursor:default}
.pi-num{display:inline-flex;align-items:center;gap:6px}
.pi-num input{width:70px;height:34px;box-sizing:border-box;border-radius:10px;border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-module-platform);color:inherit;font:inherit;text-align:center;outline:none}
.pi-num input:focus{border-color:var(--dsw-alias-state-business-primary)}
.pi-unit{font-size:11.5px;color:var(--dsw-alias-label-tertiary)}
.pi-layer{display:grid;grid-template-columns:32px minmax(0,1fr);gap:10px;margin-top:11px}
.pi-numdot{width:28px;height:28px;border-radius:9px;display:flex;align-items:center;justify-content:center;font-size:12px;font-weight:700;color:var(--dsw-alias-state-business-primary);background:color-mix(in srgb,var(--dsw-alias-state-business-primary) 11%,transparent)}
.pi-layertitle{font-weight:600;font-size:13px}
.pi-layerbody{font-size:12px;color:var(--dsw-alias-label-secondary);margin-top:1px}
.pi-quote{margin:6px 0 0;border-radius:8px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-base);padding:8px 10px;font-size:12px;line-height:1.65;color:var(--dsw-alias-label-secondary);white-space:pre-wrap;word-break:break-word}
.pi-quote-tag{display:inline-block;font-size:10.5px;font-weight:650;letter-spacing:.04em;color:var(--dsw-alias-state-business-primary);margin-bottom:3px}
.pi-flow{display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin:8px 0 4px;font-size:11.5px;color:var(--dsw-alias-label-secondary)}
.pi-chip{border:1px solid var(--dsw-alias-border-l1);border-radius:6px;padding:2px 7px;background:var(--dsw-alias-bg-base);white-space:nowrap}
.pi-arrow{opacity:.5}
.pi-list{margin:5px 0 0;padding-left:18px;color:var(--dsw-alias-label-secondary);font-size:12px;line-height:1.7}
.pi-list li{margin:3px 0}
.pi-list strong{color:var(--dsw-alias-label-primary);font-weight:600}
.pi-good{display:inline-block;font-size:10.5px;font-weight:650;color:#25a244;border:1px solid color-mix(in srgb,#25a244 32%,transparent);border-radius:4px;padding:0 5px;margin-right:5px;white-space:nowrap}
.pi-warn{display:inline-block;font-size:10.5px;font-weight:650;color:#c98a18;border:1px solid color-mix(in srgb,#c98a18 35%,transparent);border-radius:4px;padding:0 5px;margin-right:5px;white-space:nowrap}
.pi-credit{margin-top:10px;font-size:11.5px;color:var(--dsw-alias-label-tertiary);line-height:1.65}
.pi-kpis{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;margin-top:10px}
@media (max-width:520px){.pi-kpis{grid-template-columns:minmax(0,1fr)}}
.pi-kpi{border:1px solid var(--dsw-alias-border-l1);border-radius:8px;padding:8px 10px;background:var(--dsw-alias-bg-base)}
.pi-kpivalue{font-size:16px;font-weight:650;font-variant-numeric:tabular-nums}
.pi-kpilabel{font-size:11px;color:var(--dsw-alias-label-tertiary);margin-top:1px}
.pi-saved{font-size:11.5px;color:var(--dsw-alias-label-tertiary)}
`

function InjectionSettings(props: { settings: ContextSettings; state: SettingsState }): ReactElement {
  const { settings, state } = props
  const [note, setNote] = useState('')
  const disabled = !state.customWritable
  const put = (field: SettingsField, value: string | number): void => {
    if (disabled) return
    setNote('')
    settings.set(field, value)
  }
  const defaults: ReadonlyArray<readonly [SettingsField, string | number]> = [
    ['promptInjection', 'off'], ['trailingReminder', 'off'], ['trailingNeutral', 'off'],
    ['correctionBudget', '0'], ['tailGuard', 'off'], ['adaptiveBudget', 'off'],
  ]
  const reset = (): void => {
    if (disabled) return
    for (const [field, value] of defaults) {
      const current = String(state[field as keyof SettingsState])
      if (current !== String(value)) settings.set(field, value)
    }
    setNote('已恢复默认设置：全部关闭')
  }
  const dirty = defaults.some(([field, value]) => String(state[field as keyof SettingsState]) !== String(value))
  return (
    <>
      <div className="pi-cardhead">
        <h3 className="pi-cardtitle">注入控制</h3>
        <button type="button" className="pi-btn" disabled={disabled || !dirty} onClick={reset}>恢复默认（全部关闭）</button>
      </div>
      <p className="pi-note">以下都是 DSH 热偏好：改动即时生效并写回当前 profile，不需要重启，也不修改既有会话日志。{statusLabel(state)}{note !== '' ? ` · ${note}` : ''}</p>
      <PrefRow label="提示词注入" desc="总开关。关闭后三层面板全部停用，模型请求原样透传；不会影响提示词管理、自动翻译或上下文洞察。" value={state.promptInjection} disabled={disabled}
        options={[{ id: 'on', label: '开启 — 中文思考引导' }, { id: 'off', label: '关闭 — 完全透传' }]} onPick={id => { put('promptInjection', id) }} />
      <PrefRow label="尾部临时提醒" desc="通过 llm/stream 仅在本次请求克隆的 messages 末尾追加；不写入原请求、不落盘、不进 UI、不增长历史。off 只保留固定强段。" value={state.trailingReminder} disabled={disabled || state.promptInjection === 'off'}
        options={[{ id: 'stream', label: 'stream — 启用尾部提醒' }, { id: 'off', label: 'off — 只保留固定强段' }]} onPick={id => { put('trailingReminder', id) }} />
      <PrefRow label="中性便签模式" desc="每个主循环请求的尾部基础提醒；触发纠正时会在同一条临时便签里再接一段强化版【语言纠正】。" value={state.trailingNeutral} disabled={disabled || state.promptInjection === 'off' || state.trailingReminder === 'off'}
        options={[{ id: 'short', label: 'short — 压缩版' }, { id: 'full', label: 'full — 完整版' }, { id: 'off', label: 'off — 不加中性便签' }]} onPick={id => { put('trailingNeutral', id) }} />
      <div className="lc-settings-group-title" style={{ marginTop: '18px' }}>检测与纠正节奏 <span className="pi-small" style={{ fontWeight: 400 }}>按长程分析改进</span></div>
      <PrefRow label="尾部守卫" desc="开启时同时运行原生整块检测与末 60 个语言信号检测；只有整块判中文、而末 60 信号汉字占比已低于 0.30 时追加升级。关闭后退回上游 detector v2，仅看整块平均分。" value={state.tailGuard} disabled={disabled || state.promptInjection === 'off'}
        options={[{ id: 'on', label: '开启 — 整块 + 尾部守卫' }, { id: 'off', label: '关闭 — 仅上游整块检测' }]} onPick={id => { put('tailGuard', id) }} />
      <PrefRow label="长任务滚动预算" desc={`开启时，纠正预算表示最近 24 个有 reasoning 的步骤内最多追加几次纠正（对应上游 maxPerTurn 语义的改进）；更早的额度随步骤滚出窗口而恢复，不再在整个 turn 永久耗尽。关闭则保留上游 1.2.0 的每 turn 硬上限（用于对照）。`} value={state.adaptiveBudget} disabled={disabled || state.promptInjection === 'off'}
        options={[{ id: 'on', label: '开启 — 24 步滚动额度' }, { id: 'off', label: '关闭 — 旧版每 turn 硬上限' }]} onPick={id => { put('adaptiveBudget', id) }} />
      <PrefRow label="滚动纠正预算" desc={state.adaptiveBudget === 'on' ? `当前：最多 ${state.correctionBudget} 次 / 最近 24 步；设为 0 可禁用纠正、只保留固定段与中性便签。` : `当前：旧版语义，整个 turn 最多 ${state.correctionBudget} 次；连续英文隔步，新 turn 重置。`} value={state.correctionBudget} disabled={disabled || state.promptInjection === 'off'} options={[]} onPick={() => {}}
        trailing={<span className="pi-num"><input type="number" min={0} max={50} step={1} value={state.correctionBudget} disabled={disabled || state.promptInjection === 'off'} aria-label="滚动纠正预算" onChange={event => { const raw = Number(event.target.value); if (Number.isFinite(raw)) put('correctionBudget', String(Math.max(0, Math.min(50, Math.round(raw))))) }} /><span className="pi-unit">次</span></span>} />
      <div className="pi-kpis">
        <div className="pi-kpi"><div className="pi-kpivalue">{state.promptInjection === 'on' ? '129 字符级' : '已关闭'}</div><div className="pi-kpilabel">{state.promptInjection === 'on' ? '固定强段常驻 system prompt（上游估算 ≈93 tokens/请求）' : '不追加任何 system 段或临时消息'}</div></div>
        <div className="pi-kpi"><div className="pi-kpivalue">{state.correctionBudget} × 24 步</div><div className="pi-kpilabel">{state.adaptiveBudget === 'on' ? '滚动预算上限；0 表示不纠正' : '当前为旧版硬上限，不随长 turn 回补'}</div></div>
        <div className="pi-kpi"><div className="pi-kpivalue">内存态</div><div className="pi-kpilabel">追踪器只保留匿名计数，不保存 prompt / reasoning 片段</div></div>
      </div>
      {!state.customWritable ? <p className="lc-settings-note" role="status">热设置服务暂不可用{state.customError !== '' ? `（${state.customError}）` : '，正在连接…'}。<button type="button" className="pi-btn" onClick={() => { settings.reloadCustomSettings() }}>重试</button></p> : null}
    </>
  )
}

function statusLabel(state: SettingsState): string {
  return state.customWritable ? '修改即生效' : '设置只读'
}

/** 「提示词注入」工作标签页：热设置 + 三层机制、改进点、成本与解释边界。 */
export function makePromptInjectionView(_kit: ViewKit, settings: ContextSettings): () => ReactElement {
  const subscribe = settings.store.subscribe.bind(settings.store)
  const snapshot = settings.store.getSnapshot.bind(settings.store)
  return function PromptInjectionView(): ReactElement {
    const state = useSyncExternalStore(subscribe, snapshot)
    const on = state.promptInjection === 'on'
    const tailOn = on && state.trailingReminder === 'stream'
    return (
      <div className="pi-root" data-testid="prompt-injection-view">
        <style>{CSS}</style>
        <div className="pi-shell">
          <div className="pi-hero">
            <div>
              <h2 className="pi-title">提示词注入</h2>
              <p className="pi-sub">把 dsh-zh-yayan@1.2.0 的「固定强段 + 请求尾部临时便签 + 按需语言纠正」合入实验版，并依据 <code>session-bb1abf43…</code> 的 499 步复盘增加尾部守卫、滚动预算与强化纠正。这里的管理页、上下文洞察和提示词正文翻译各有独立开关，互不替代。</p>
            </div>
            <div className="pi-pills" aria-label="当前注入状态">
              <span className={`pi-pill ${on ? 'pi-pill-on' : 'pi-pill-off'}`}>{on ? '● 注入已开启' : '○ 注入已关闭'}</span>
              <span className="pi-pill">固定层 {on ? '生效' : '停用'}</span>
              <span className={`pi-pill ${tailOn ? 'pi-pill-on' : 'pi-pill-off'}`}>尾部便签 {tailOn ? (state.trailingNeutral === 'off' ? '仅纠正' : state.trailingNeutral) : '关闭'}</span>
              <span className={`pi-pill ${state.tailGuard === 'on' && on ? 'pi-pill-on' : 'pi-pill-off'}`}>尾部守卫 {state.tailGuard === 'on' && on ? '开启' : '关闭'}</span>
            </div>
          </div>
          <div className="pi-callout" role="note">
            <strong>默认全部关闭，请按需开启。</strong>「提示词注入」的全部设置（包括总开关）默认均为关闭，不会自动改动模型请求。请阅读下方说明，仅在确实需要时逐项开启；不确定时建议保持关闭。
          </div>
          <div className="pi-grid">
            <div className="pi-stack">
              <section className="pi-card" aria-label="注入设置">
                <InjectionSettings settings={settings} state={state} />
              </section>
              <section className="pi-card" aria-label="三层机制">
                <h3 className="pi-cardtitle">三层机制</h3>
                <p className="pi-note">只影响模型推理的输入语境；不改采样、不拦截、不改写或强制模型输出。</p>
                <div className="pi-layer">
                  <div className="pi-numdot">1</div>
                  <div><div className="pi-layertitle">固定强段 · 始终在 system prompt <span className="pi-small">section <code>zh-yayan:strong</code> @ 10250</span></div>
                    <div className="pi-layerbody">上游原版始终生效的内核：对推理、工具结果后的续写以及短英文过渡句都给出明确中文要求；即使尾部临时层关闭，它仍在。</div>
                    <div className="pi-quote"><span className="pi-quote-tag">STRONG_TEXT · 123 字符级 · 上游估算 ≈93 tokens/请求</span><br />【思考语言】reasoning 全程用简体中文（从第一个字到最后一个字）；读完英文工具结果、代码或文档后也一样。不得用英文短句（如 Let me check.）起句、过渡或总结；代码、路径、标识符、报错原文可保留。发现自己在用英文，立即改回中文。</div>
                  </div>
                </div>
                <div className="pi-layer">
                  <div className="pi-numdot">2</div>
                  <div><div className="pi-layertitle">尾部临时便签 · 仅附加到本次请求的内存副本</div>
                    <div className="pi-layerbody">监听 <code>llm/stream</code>，只处理主循环请求；克隆请求并在 <code>messages</code> 末尾追加一条临时 user 便签，再调用底层流。原请求、会话日志和界面不变，也不累积历史。</div>
                    <div className="pi-flow"><span className="pi-chip">session event → 推理</span><span className="pi-arrow">→</span><span className="pi-chip">detector + 尾部守卫</span><span className="pi-arrow">→</span><span className="pi-chip">下个请求</span><span className="pi-arrow">→</span><span className="pi-chip">[固定 system] + [中性便签] + [纠正?]</span></div>
                    <div className="pi-quote"><span className="pi-quote-tag">TRAILING_TEXT_SHORT · 默认</span><br />{state.trailingNeutral === 'full' ? '【思考语言】reasoning 全程用简体中文思考；读完英文工具结果、代码后同样用中文；代码、路径、标识符可保留原文。' : '【思考语言】reasoning 全程用简体中文思考。'}<br /><br /><span className="pi-quote-tag">CORRECTION_TEXT · 强化版，仅在触发纠正的请求中追加</span><br />【语言纠正】检测到上一步 reasoning 已转向英文，或在中文起笔后以英文收尾；现在从第一个字起，把当前技术规划、方案比较、步骤和检查项全部用简体中文思考和续写。代码、路径、标识符、命令与报错原文可保留，不要把规划句、过渡句或总结写成英文。</div>
                  </div>
                </div>
                <div className="pi-layer">
                  <div className="pi-numdot">3</div>
                  <div><div className="pi-layertitle">按需纠正 · 由每会话语言轨迹决定，不是每次都喊</div>
                    <div className="pi-layerbody">每个 <code>assistant/message</code> 的 reasoning 更新当前会话的匿名计数。只有最近一次有效检测为英文（包括被尾部守卫升级的漂移）且预算、隔步条件允许时，下一次请求才追加强化版纠正；纯中文不会额外消耗纠正额度。瞬时失败一律 fail-open，不阻断主模型流。</div>
                  </div>
                </div>
              </section>
            </div>
            <div className="pi-stack">
              <section className="pi-card" aria-label="检测器与改进">
                <h3 className="pi-cardtitle">如何判断「已经转英文」</h3>
                <p className="pi-note">先剥掉围栏代码、行内代码、URL、Windows 路径与绝对路径；剩下的文本里，每个汉字、每个长度至少 2 的英文单词各算一个语言信号。</p>
                <ol className="pi-list">
                  <li><strong>原生整块 detector v2：</strong><code>汉字数 / (汉字数 + 英文词数) &lt; 0.30</code> 判英文。与 yayan 1.2.0 完全同口径，便于与既有观测对照。</li>
                  <li><strong>尾部守卫（改进）：</strong>若整块按原规则仍判中文，但总信号数超过 60，则额外检查<strong>最后 60 个信号</strong>；尾窗分数低于 0.30 就视为已漂移并升级为英文。它专门补救“大段中文铺垫 → 末尾英文实际规划”把整块均分托高的问题。</li>
                  <li><strong>样本证据：</strong>第 35 轮对 499 个真实 reasoning 的复盘发现：原生整块已判英 202 块、判定 flip 205 次；270 个长块中 119 块中文起笔却英文收尾，其中 58 块原生仍标中文。尾窗是启发式，阈值边缘或技术名词密集的混合段仍可能误报或漏报。</li>
                </ol>
              </section>
              <section className="pi-card" aria-label="相对上游的改进">
                <h3 className="pi-cardtitle">相较 dsh-zh-yayan@1.2.0 的实验改进</h3>
                <ul className="pi-list">
                  <li><span className="pi-good">长任务</span><strong>滚动预算：</strong>预算为 <code>correctionBudget</code>（概念上替代上游的 <code>maxPerTurn</code> 硬计数），默认 0 表示不纠正；开启纠正并启用「长任务滚动预算」时，含义为<strong>最近 24 个有效步骤内最多 N 次</strong>，旧额度会滑出窗口，持续长 turn 可再次获得纠正，不再是全 turn 只能用完三次。关闭「长任务滚动预算」则按上游每 turn 硬上限执行。</li>
                  <li><span className="pi-good">检测</span><strong>尾部守卫：</strong>在原生整块平均分之外增加末 60 语言信号的独立判断，原生仍判中文时也会触发 <code>tailDrift</code>。可单独关闭对照旧 detector。</li>
                  <li><span className="pi-good">文案</span><strong>纠正目标更完整：</strong>保留「从第一个字起」但新增要求把整段技术规划、方案比较、步骤与检查项都续写为中文；明确检测到的是英文或中文起笔后英文收尾，不再只笼统说上一步用了英文。</li>
                  <li><span className="pi-good">整合</span><strong>可热调且不污染历史：</strong>总开关与检测/预算策略都在此标签页调整，沿用 DSH volatile 配置；临时便签仍不进 session、不触发 runtime-context 快照。上游固定文本、尾部便签与防重入 <code>Symbol.for(&quot;dsh.zh-yayan.injectSkip&quot;)</code> 保留。</li>
                </ul>
              </section>
              <section className="pi-card" aria-label="成本与局限">
                <h3 className="pi-cardtitle">成本、观测口径与局限</h3>
                <ul className="pi-list">
                  <li><strong>提示词成本：</strong>默认全部关闭时不会产生上述提示词成本。开启后固定强段每个请求都会发送（上游估算约 93 tokens）；尾部 short 约 17 tokens/请求、full 约 46 tokens/请求（上游估算）。纠正只在触发时计入，强化版比上游 56 字更长，实际 tokens 依分词器而定。临时便签不进入历史，因此不会逐步累积。</li>
                  <li><strong>“有效”不等于最终答复语言：</strong>应比较原生判英块占比、尾部漂移漏报量、纠正后的恢复时长与复发率，以及是否减少技术推理的英文接管；最终回答中文可能只是翻译回中文，不能单独作为推理保持中文的证据。</li>
                  <li><strong>副作用：</strong>尾部提醒是临时的，重放/恢复请求时不含这些 tokens；检测是概率启发式，代码、专有名词和引文可能影响分数；强化提醒可能仍只带来短时复位。「提示词注入」的全部设置（含总开关）默认关闭，请按需逐项开启，并可用 <code>tailGuard</code>、<code>adaptiveBudget</code>、<code>trailingNeutral</code> 做对照。</li>
                  <li><strong>隐私：</strong>仅内存保留最近一次匿名分数与每会话计数，不输出或落盘思维链正文、会话标题或工具结果。没有启用上游开发者用的 <code>traceFile</code>。</li>
                </ul>
                <div className="pi-credit">致谢：提示词注入的理念、原始三层设计与 1.2.0 版实现来自 <strong>ArthurZhu1992 / dsh-zh-yayan</strong>（MIT，© 2026 ArthurZhu1992）。本实验版在原实现基础上融合、重构并试验性改进；上游仍是独立可安装插件。详细版本、许可与致谢见仓库 README.md 与 THIRD-PARTY-NOTICES.md。</div>
              </section>
            </div>
          </div>
        </div>
      </div>
    )
  }
}
