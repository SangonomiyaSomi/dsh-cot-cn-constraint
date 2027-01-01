// 语言统计：独立的会话页签（conversation.view），从 dsh-cot-cn-constraint 自有 /lang-stats 读取聚合结果。
// 视觉按 dsh-context 的仪表板风格重做：紧凑卡片、分段统计条、图例与细粒度表格；不再依赖 dsh-context 运行。
import { useCallback, useEffect, useState, type CSSProperties, type ReactElement } from 'react'

type Scope = 'reasoning' | 'reply' | 'toolArgs' | 'all'
type Granularity = 'steps' | 'turns'

interface Counts { total: number; latin: number; han: number; other: number; control: number }
interface Shares { latin: number; han: number; other: number; control: number }
interface Delta {
  comparedTo: number
  latinPp: number; hanPp: number; otherPp: number; controlPp: number
  totalChars: number; latinChars: number; hanChars: number; otherChars: number; controlChars: number
}
interface StepRecord {
  ordinal: number; globalStep: number; turn: number | null; turnOrdinal: number; stepInTurn: number
  step: number | null; seq: number | null; time: number | null
  counts: Counts; shares: Shares | null; delta: Delta | null
}
interface TurnRecord {
  turn: number | null; ordinal: number; steps: number; firstSeq: number | null; lastSeq: number | null
  firstTime: number | null; lastTime: number | null; counts: Counts; shares: Shares | null; delta: Delta | null
}
interface Stats {
  version: number; generatedAt: string; scope: Scope; scopeLabel: string; definitions: Record<string, string>
  eventCount: number; assistantMessages: number
  totals: { counts: Counts; shares: Shares | null }; steps: StepRecord[]; turns: TurnRecord[]
}

const SCOPES: ReadonlyArray<readonly [Scope, string]> = [
  ['reasoning', '思维链 reasoning'],
  ['reply', '可见回复 text'],
  ['toolArgs', '工具调用参数'],
  ['all', '全部生成'],
]
const COLOR = { latin: '#4f8cf7', han: '#f0a742', other: '#8a94a6', total: '#b18cff' }
const PAGE = 80

const CSS = `
.dcs-root{height:100%;overflow-y:auto;scrollbar-gutter:stable;box-sizing:border-box;padding:8px 10px 18px;color:var(--dsw-alias-label-primary);background:var(--dsw-alias-bg-base);font-size:13px;line-height:1.5;container-type:inline-size;container-name:dcs}
.dcs-shell{display:flex;flex-direction:column;gap:8px;min-width:0}
.dcs-top{display:grid;grid-template-columns:minmax(0,1.08fr) minmax(0,.92fr);gap:8px;align-items:stretch}
.dcs-card{background:var(--dsw-alias-bg-layer-1);border:1px solid var(--dsw-alias-border-l2);border-radius:10px;padding:10px 12px;box-sizing:border-box;min-width:0}
.dcs-cardhead{display:flex;align-items:center;gap:8px;flex-wrap:wrap;min-width:0;margin-bottom:9px}
.dcs-cardhead.no-bottom{margin-bottom:0}
.dcs-title-mark{display:inline-flex;align-items:center;justify-content:center;width:20px;height:20px;border-radius:5px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-secondary);flex:none}
.dcs-cardtitle{font-size:13.5px;font-weight:600;line-height:1.4;white-space:nowrap}
.dcs-cardsub{font-size:11.5px;color:var(--dsw-alias-label-secondary);min-width:0;white-space:normal;overflow-wrap:anywhere;line-height:1.45}
.dcs-spacer{flex:1 1 auto}
.dcs-muted-text{font-size:11.5px;color:var(--dsw-alias-label-secondary);white-space:nowrap}
.dcs-updated{font-size:11px;color:var(--dsw-alias-label-tertiary);white-space:nowrap}
.dcs-btn{border:1px solid var(--dsw-alias-border-l2);border-radius:6px;padding:3px 9px;background:transparent;color:inherit;cursor:pointer;font:inherit;font-size:11.5px;white-space:nowrap;transition:background .15s,border-color .15s}
.dcs-btn:hover:enabled{background:var(--dsw-alias-interactive-bg-hover);border-color:var(--dsw-alias-label-secondary)}
.dcs-btn:disabled{opacity:.45;cursor:default}
.dcs-chips{display:flex;gap:3px;flex-wrap:wrap;align-items:center}
.dcs-chip{border:1px solid var(--dsw-alias-border-l2);border-radius:8px;padding:3px 9px;background:transparent;color:var(--dsw-alias-label-secondary);cursor:pointer;font:inherit;font-size:11.5px;line-height:1.55;white-space:nowrap;transition:background .15s,color .15s,border-color .15s}
.dcs-chip:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary);border-color:var(--dsw-alias-label-secondary)}
.dcs-chip[aria-pressed="true"],.dcs-chip[aria-pressed="true"]:hover{background:var(--dsw-alias-button-primary-fill);color:var(--dsw-alias-label-primary-foreground);border-color:transparent;font-weight:600}
.dcs-summary{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:7px}
.dcs-tile{background:var(--dsw-alias-bg-layer-2);border:1px solid var(--dsw-alias-border-l1);border-radius:8px;padding:8px 9px;min-width:0;box-sizing:border-box}
.dcs-tile-top{display:flex;align-items:flex-start;gap:6px;color:var(--dsw-alias-label-secondary);font-size:11.5px;line-height:1.45;min-width:0;overflow-wrap:anywhere}
.dcs-tile-top .dcs-dot{margin-top:3px}
.dcs-dot{display:inline-block;width:8px;height:8px;border-radius:2px;flex:none}
.dcs-big{font-size:23px;font-weight:600;line-height:1.25;margin-top:4px;font-variant-numeric:tabular-nums;letter-spacing:.1px;min-width:0;max-width:100%;overflow-wrap:anywhere}
.dcs-small{color:var(--dsw-alias-label-tertiary);font-size:11px;margin-top:2px;font-variant-numeric:tabular-nums;line-height:1.5;overflow-wrap:anywhere}
.dcs-bigmix{display:flex;align-items:baseline;gap:4px;flex-wrap:wrap}
.dcs-big-unit{font-size:11.5px;font-weight:400;color:var(--dsw-alias-label-secondary)}
.dcs-bar{display:flex;gap:1px;height:7px;border-radius:4px;overflow:hidden;background:var(--dsw-alias-bg-layer-2);margin-top:10px}
.dcs-bar-seg{height:100%;min-width:0}
.dcs-legend{display:flex;flex-direction:column;gap:5px;margin-top:9px}
.dcs-legend-row{display:flex;align-items:flex-start;gap:7px;min-width:0;font-size:11.5px}
.dcs-legend-name{display:flex;align-items:center;gap:6px;flex:none;white-space:nowrap;line-height:1.5;color:var(--dsw-alias-label-secondary)}
.dcs-legend-name .dcs-dot{width:7px;height:7px;border-radius:2px}
.dcs-legend-desc{flex:1 1 auto;min-width:0;color:var(--dsw-alias-label-tertiary);white-space:normal;overflow-wrap:anywhere;line-height:1.5}
.dcs-legend-value{flex:none;white-space:nowrap;font-variant-numeric:tabular-nums;color:var(--dsw-alias-label-primary);font-weight:550}
.dcs-legend-value span{color:var(--dsw-alias-label-tertiary);font-weight:400;margin-left:4px}
.dcs-defs{display:flex;flex-direction:column;gap:6px}
.dcs-def{display:grid;grid-template-columns:74px minmax(0,1fr);gap:8px;font-size:11.5px;line-height:1.55}
.dcs-def-k{color:var(--dsw-alias-label-secondary);white-space:nowrap}
.dcs-def-v{color:var(--dsw-alias-label-tertiary);min-width:0;word-break:break-word}
.dcs-detail{padding-bottom:8px}
.dcs-detail-head{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:8px}
.dcs-controlgroup{display:flex;align-items:center;gap:5px;flex-wrap:wrap;row-gap:4px;min-width:0}
.dcs-grouplabel{font-size:11px;color:var(--dsw-alias-label-tertiary);white-space:nowrap}
.dcs-tablewrap{border:1px solid var(--dsw-alias-border-l1);border-radius:8px;overflow-y:auto;overflow-x:hidden;max-height:520px;background:var(--dsw-alias-bg-base)}
.dcs-table{width:100%;table-layout:fixed;border-collapse:collapse;min-width:0;font-variant-numeric:tabular-nums;font-size:12px}
.dcs-table th:nth-child(1),.dcs-table td:nth-child(1){width:260px}
.dcs-table th:nth-child(2),.dcs-table td:nth-child(2){width:92px}
.dcs-table th{position:sticky;top:0;z-index:1;text-align:right;font-size:11px;font-weight:550;color:var(--dsw-alias-label-secondary);padding:8px 10px;border-bottom:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-1);white-space:nowrap}
.dcs-table td{padding:8px 10px;border-bottom:1px solid var(--dsw-alias-border-l1);vertical-align:middle}
.dcs-table tr:last-child td{border-bottom:none}
.dcs-table th:first-child,.dcs-table td:first-child{text-align:left}
.dcs-table tbody tr:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(128,128,128,.06))}
.dcs-where{font-weight:600;white-space:normal;overflow-wrap:anywhere;font-size:12.5px;line-height:1.45}
.dcs-dim{color:var(--dsw-alias-label-tertiary);font-size:11px;margin-top:1px;white-space:normal;overflow-wrap:anywhere;line-height:1.45}
.dcs-totalcell{text-align:right;white-space:normal}
.dcs-totalcell b{font-size:13px;font-weight:600}
.dcs-metric{border-radius:6px;padding:4px 7px;min-width:0;box-sizing:border-box;width:100%}
.dcs-metric-main{display:flex;align-items:baseline;justify-content:flex-end;gap:5px;white-space:nowrap}
.dcs-metric-pct{font-weight:600;font-size:12.5px}
.dcs-metric-n{font-size:11px;color:var(--dsw-alias-label-secondary)}
.dcs-delta{display:flex;justify-content:flex-end;gap:4px;font-size:10.5px;color:var(--dsw-alias-label-tertiary);margin-top:2px;white-space:nowrap}
.dcs-delta b{font-weight:500}
.dcs-empty{padding:22px 14px;text-align:center;color:var(--dsw-alias-label-secondary);font-size:12px}
.dcs-error{border:1px solid color-mix(in srgb,#e5534b 45%,transparent);color:#e5534b;background:color-mix(in srgb,#e5534b 7%,transparent);padding:8px 10px;border-radius:8px;font-size:12px;white-space:pre-wrap}
.dcs-loading{opacity:.62}
.dcs-more{display:flex;justify-content:center;padding:8px}
.dcs-foot{display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;font-size:11px;color:var(--dsw-alias-label-tertiary);padding:0 2px}
.dcs-foot>span{min-width:0;overflow-wrap:anywhere}
/* 布局按语言统计页实际可用宽度（容器宽度）自适应，而不是按整个窗口宽度：窄窗不再挤压数字或依赖横向滚动。 */
@container dcs (max-width:1299px){.dcs-summary{grid-template-columns:repeat(2,minmax(0,1fr))}}
@container dcs (max-width:1050px){
  .dcs-table th:nth-child(1),.dcs-table td:nth-child(1){width:224px}
  .dcs-table th:nth-child(2),.dcs-table td:nth-child(2){width:84px}
}
@container dcs (min-width:1600px){
  .dcs-table th:nth-child(1),.dcs-table td:nth-child(1){width:300px}
  .dcs-table th:nth-child(2),.dcs-table td:nth-child(2){width:104px}
}
@container dcs (max-width:820px){.dcs-top{grid-template-columns:minmax(0,1fr)}}
@container dcs (max-width:520px){.dcs-summary{grid-template-columns:minmax(0,1fr)}}
/* 窄容器下表格改为每行一张紧凑卡片：上方是轮次/步骤与时间，下方 2×2 显示总数和三类占比，不丢列、不横向滚动。 */
@container dcs (max-width:820px){
  .dcs-tablewrap{max-height:560px;overflow:auto}
  .dcs-table{display:block;width:100%}
  .dcs-table thead{display:none}
  .dcs-table tbody{display:grid;gap:8px;padding:8px}
  .dcs-table tr{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:7px;padding:9px;border:1px solid var(--dsw-alias-border-l1);border-radius:8px;background:var(--dsw-alias-bg-layer-1)}
  .dcs-table td{display:block;width:auto!important;min-width:0;padding:0;border:none;text-align:left;background:none}
  .dcs-table td::before{content:attr(data-label);display:block;font-size:10.5px;font-weight:500;color:var(--dsw-alias-label-tertiary);margin-bottom:3px;letter-spacing:.02em}
  .dcs-table td:first-child{grid-column:1/-1;display:flex;align-items:baseline;justify-content:space-between;flex-wrap:wrap;gap:2px 10px;padding-bottom:7px;border-bottom:1px solid var(--dsw-alias-border-l1)}
  .dcs-table td:first-child::before{display:none}
  .dcs-where{font-size:13px}
  .dcs-dim{margin-top:0;font-size:10.5px}
  .dcs-totalcell{text-align:left}
  .dcs-totalcell b{font-size:15px;display:inline-block}
  .dcs-totalcell .dcs-delta{justify-content:flex-start;display:inline-flex;margin-left:6px;margin-top:0}
  .dcs-totalcell .dcs-delta span{white-space:nowrap}
  .dcs-metric{padding:6px 8px;background-color:var(--dsw-alias-bg-layer-2)}
  .dcs-metric-main,.dcs-delta{justify-content:flex-start}
  .dcs-table tbody tr:hover{background:var(--dsw-alias-bg-layer-1)}
}
@container dcs (max-width:440px){.dcs-table tr{grid-template-columns:minmax(0,1fr)}}
`

function fmtInt(n: number): string { return typeof n === 'number' && Number.isFinite(n) ? n.toLocaleString('zh-CN') : '—' }
function fmtShare(n: number | undefined | null): string { return typeof n === 'number' && Number.isFinite(n) ? `${n.toFixed(2)}%` : '—' }
function fmtDelta(n: number | null | undefined): string {
  if (typeof n !== 'number' || !Number.isFinite(n)) return '—'
  if (Math.abs(n) < 0.005) return '±0.00 pp'
  return `${n > 0 ? '+' : '−'}${Math.abs(n).toFixed(2)} pp`
}
function fmtTime(ms: number | null | undefined): string {
  if (typeof ms !== 'number' || !Number.isFinite(ms)) return '—'
  try { return new Date(ms).toLocaleTimeString('zh-CN', { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' }) } catch { return '—' }
}
function metricStyle(color: string, share: number | undefined | null): CSSProperties {
  const p = typeof share === 'number' && Number.isFinite(share) ? Math.max(0, Math.min(100, share)) : 0
  return { backgroundImage: `linear-gradient(90deg, color-mix(in srgb, ${color} 22%, transparent) ${p}%, transparent ${p}%)` }
}
function Icon(props: { size?: number }): ReactElement {
  const s = props.size ?? 15
  return <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 19V9M10 19V4M16 19v-7M22 19H2" /></svg>
}

function Metric(props: { color: string; label: string; share: number | undefined | null; count: number | undefined; deltaPp: number | undefined | null }): ReactElement {
  const { color, label, share, count, deltaPp } = props
  return (
    <div className="dcs-metric" style={metricStyle(color, share)} title={`${label}：${fmtShare(share)}（${fmtInt(count ?? 0)} 个码点）`}>
      <div className="dcs-metric-main"><span className="dcs-metric-pct">{fmtShare(share)}</span><span className="dcs-metric-n">{fmtInt(count ?? 0)}</span></div>
      <div className="dcs-delta"><span>Δ 较上一非空</span><b>{fmtDelta(deltaPp)}</b></div>
    </div>
  )
}

function Tile(props: { color?: string; label: string; value: string; unit?: string; meta: string }): ReactElement {
  return (
    <div className="dcs-tile">
      <div className="dcs-tile-top">{props.color ? <span className="dcs-dot" style={{ background: props.color }} /> : null}{props.label}</div>
      <div className="dcs-big dcs-bigmix">{props.value}{props.unit ? <span className="dcs-big-unit">{props.unit}</span> : null}</div>
      <div className="dcs-small">{props.meta}</div>
    </div>
  )
}

export function makeCharStatsView(): (props: { sessionId?: string }) => ReactElement {
  return function CharStatsView(props: { sessionId?: string }): ReactElement {
    const sessionId = typeof props.sessionId === 'string' ? props.sessionId : ''
    const [scope, setScope] = useState<Scope>('reasoning')
    const [granularity, setGranularity] = useState<Granularity>('turns')
    const [data, setData] = useState<Stats | null>(null)
    const [loading, setLoading] = useState(false)
    const [error, setError] = useState('')
    const [visible, setVisible] = useState(PAGE)
    const [tick, setTick] = useState(0)
    const refresh = useCallback(() => { setTick((v) => v + 1) }, [])

    useEffect(() => {
      if (sessionId === '') return
      let active = true
      let controller: AbortController | null = null
      const load = async (first: boolean): Promise<void> => {
        controller?.abort()
        const own = new AbortController()
        controller = own
        if (first) { setLoading(true); setError('') }
        try {
          const response = await fetch('/api/dsh-cot-cn-constraint/lang-stats', {
            method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ sessionId, scope }), signal: own.signal,
          })
          const payload = await response.json() as { ok?: boolean; error?: unknown; stats?: Stats }
          if (!active || own.signal.aborted) return
          if (!response.ok || payload.ok !== true || payload.stats === undefined) {
            const detail = typeof payload.error === 'string' ? payload.error : JSON.stringify(payload.error ?? response.status)
            throw new Error(detail)
          }
          if (payload.stats.scope !== scope) throw new Error('返回的统计范围与请求不一致')
          setData(payload.stats); setError('')
        } catch (err) {
          if (!active || own.signal.aborted || (err instanceof DOMException && err.name === 'AbortError')) return
          setError(err instanceof Error ? err.message : String(err))
        } finally {
          if (active && controller === own) setLoading(false)
        }
      }
      void load(true)
      const timer = window.setInterval(() => { void load(false) }, 8000)
      return () => { active = false; window.clearInterval(timer); controller?.abort() }
    }, [sessionId, scope, tick])

    useEffect(() => { setVisible(PAGE) }, [scope, granularity, sessionId])
    const selectScope = (next: Scope): void => { if (next === scope) return; setData(null); setError(''); setScope(next) }

    const rows = data === null ? [] : granularity === 'steps' ? data.steps : data.turns
    const shown = rows.slice(Math.max(0, rows.length - visible)).reverse()
    const totals = data?.totals
    const shares = totals?.shares ?? null
    const count = totals?.counts
    const definitions = data?.definitions
    const hasData = data !== null && totals !== undefined && count !== undefined && count.total > 0
    const emptyText = data === null ? '' : rows.length === 0 ? '该会话没有助手消息。' : `所选范围「${data.scopeLabel}」没有可统计的字符（例如未记录明文推理或该步骤没有此部分内容）。`

    const controls = (
      <>
        <div className="dcs-controlgroup" role="group" aria-label="统计范围"><span className="dcs-grouplabel">范围</span>
          {SCOPES.map(([id, label]) => <button key={id} type="button" className="dcs-chip" aria-pressed={scope === id} onClick={() => selectScope(id)}>{label}</button>)}
        </div>
        <div className="dcs-controlgroup" role="group" aria-label="聚合粒度"><span className="dcs-grouplabel">视图</span>
          <button type="button" className="dcs-chip" aria-pressed={granularity === 'turns'} onClick={() => setGranularity('turns')}>按轮次</button>
          <button type="button" className="dcs-chip" aria-pressed={granularity === 'steps'} onClick={() => setGranularity('steps')}>按步骤</button>
        </div>
      </>
    )

    return (
      <div className="dcs-root" data-testid="cot-lang-stats">
        <style>{CSS}</style>
        <div className="dcs-shell">
          {error !== '' ? <div className="dcs-error" role="alert">统计读取失败：{error}</div> : null}
          <div className="dcs-top">
            <section className="dcs-card" aria-label="语言统计概览">
              <div className="dcs-cardhead">
                <span className="dcs-title-mark"><Icon size={13} /></span>
                <span className="dcs-cardtitle">语言统计</span>
                <span className="dcs-cardsub">生成文本字符构成 · 仅统计 assistant/message</span>
                <span className="dcs-spacer" />
                {data !== null ? <span className="dcs-updated">更新于 {fmtTime(Date.parse(data.generatedAt))}</span> : null}
                <button type="button" className="dcs-btn" disabled={loading || sessionId === ''} onClick={refresh}>{loading ? '读取中…' : '立即刷新'}</button>
              </div>
              {sessionId === '' ? <div className="dcs-card dcs-empty">当前没有打开的会话，请从左侧进入一个已有会话后查看。</div> : null}
              {loading && data === null && error === '' ? <div className="dcs-empty">正在读取完整会话并统计字符…</div> : null}
              {data !== null && totals !== undefined && count !== undefined ? (
                <>
                  <div className="dcs-summary">
                    <Tile color={COLOR.total} label="本会话所选范围合计" value={fmtInt(count.total)} unit="字符" meta={`${fmtInt(data.assistantMessages)} 条助手消息 · ${fmtInt(data.turns.length)} 轮`} />
                    <Tile color={COLOR.latin} label="拉丁字母" value={fmtShare(shares?.latin)} meta={`${fmtInt(count.latin)} 字符 · Script=Latin`} />
                    <Tile color={COLOR.han} label="汉字" value={fmtShare(shares?.han)} meta={`${fmtInt(count.han)} 字符 · Script=Han`} />
                    <Tile color={COLOR.other} label="其它字符" value={fmtShare(shares?.other)} meta={`${fmtInt(count.other)} 字符 · 其中控制符 ${fmtInt(count.control)}（${fmtShare(shares?.control)}）`} />
                  </div>
                  {hasData && shares !== null ? (
                    <>
                      <div className="dcs-bar" role="img" aria-label="字符构成比例">
                        <span className="dcs-bar-seg" style={{ width: `${shares.latin}%`, background: COLOR.latin }} />
                        <span className="dcs-bar-seg" style={{ width: `${shares.han}%`, background: COLOR.han }} />
                        <span className="dcs-bar-seg" style={{ width: `${shares.other}%`, background: COLOR.other }} />
                      </div>
                      <div className="dcs-legend">
                        <div className="dcs-legend-row"><span className="dcs-legend-name"><span className="dcs-dot" style={{ background: COLOR.latin }} />拉丁字母</span><span className="dcs-legend-desc">Unicode Script=Latin（含全角与带重音字母）</span><span className="dcs-legend-value">{fmtShare(shares.latin)}<span>{fmtInt(count.latin)}</span></span></div>
                        <div className="dcs-legend-row"><span className="dcs-legend-name"><span className="dcs-dot" style={{ background: COLOR.han }} />汉字</span><span className="dcs-legend-desc">Unicode Script=Han（含汉字、〇、々等）</span><span className="dcs-legend-value">{fmtShare(shares.han)}<span>{fmtInt(count.han)}</span></span></div>
                        <div className="dcs-legend-row"><span className="dcs-legend-name"><span className="dcs-dot" style={{ background: COLOR.other }} />其它字符</span><span className="dcs-legend-desc">标点、数字、空白、emoji、符号、控制符等</span><span className="dcs-legend-value">{fmtShare(shares.other)}<span>{fmtInt(count.other)}</span></span></div>
                      </div>
                    </>
                  ) : null}
                </>
              ) : null}
            </section>

            <section className="dcs-card" aria-label="统计口径与视图">
              <div className="dcs-cardhead">
                <span className="dcs-title-mark"><Icon size={13} /></span>
                <span className="dcs-cardtitle">统计口径</span>
                <span className="dcs-cardsub">仅计数与占比 · 不保存正文</span>
                <span className="dcs-spacer" />
                {data !== null ? <span className="dcs-updated">每 8 秒自动刷新</span> : null}
              </div>
              <p className="dcs-small" style={{ margin: '0 0 8px', fontSize: '11.5px', color: 'var(--dsw-alias-label-secondary)', lineHeight: '1.65' }}>逐步、逐轮统计模型生成内容的拉丁字母、汉字和其它字符（含控制符）。此处只显示字符计数、占比与变化，不显示、不保存任何思维链或回复正文。</p>
              <div className="dcs-defs">
                <div className="dcs-def"><span className="dcs-def-k">计数单位</span><span className="dcs-def-v">{definitions?.unit ?? 'Unicode code point；一个字符是一个码点（不是 UTF-16 码元）'}</span></div>
                <div className="dcs-def"><span className="dcs-def-k">其它字符</span><span className="dcs-def-v">{definitions?.other ?? '标点、数字、空白、emoji、符号与控制符；控制符为 Unicode Cc / Cf 子集'}。控制符：{definitions?.control ?? 'Cc（含换行、制表、NUL、DEL）与 Cf（零宽空格、ZWJ、BOM 等格式控制符）'}。</span></div>
                <div className="dcs-def"><span className="dcs-def-k">占比 / Δ</span><span className="dcs-def-v">占比以全部码点为分母，三类之和恒为 100%。Δ：{definitions?.delta ?? '与上一条 total>0 的同范围记录相比的百分点差值（pp）及字符总数变化'}；空片段（0 字符）的占比和 Δ 显示为 —。</span></div>
                <div className="dcs-def"><span className="dcs-def-k">不包含</span><span className="dcs-def-v">上下文输入、工具结果或用户文本不计入；只统计会话原始事件里的 assistant/message。</span></div>
              </div>
            </section>
          </div>

          <section className="dcs-card dcs-detail" aria-label="逐轮与逐步骤明细">
            <div className="dcs-detail-head">
              <div className="dcs-cardhead no-bottom" style={{ marginBottom: 0 }}>
                <span className="dcs-title-mark"><Icon size={13} /></span>
                <span className="dcs-cardtitle">{granularity === 'steps' ? '逐步骤明细' : '逐轮明细'}</span>
                {data !== null ? <span className="dcs-cardsub">{data.scopeLabel} · {granularity === 'steps' ? `${fmtInt(data.steps.length)} 步` : `${fmtInt(data.turns.length)} 轮聚合`} · 最新在前</span> : null}
              </div>
              <span className="dcs-spacer" />
              {controls}
            </div>
            {data === null && sessionId !== '' && !loading && error === '' ? <div className="dcs-empty">暂无统计数据。</div> : null}
            {data !== null && (!hasData || rows.length === 0) ? <div className="dcs-empty">{emptyText}</div> : null}
            {data !== null && hasData && rows.length > 0 ? (
              <>
                <div className={loading ? 'dcs-loading' : ''}>
                  <div className="dcs-tablewrap">
                    <table className="dcs-table">
                      <thead><tr>
                        <th>{granularity === 'steps' ? '步骤' : '轮次'}</th><th>总字符</th><th>拉丁字母</th><th>汉字</th><th>其它字符（含控制符）</th>
                      </tr></thead>
                      <tbody>
                        {shown.map((row) => {
                          const isStep = granularity === 'steps'
                          const step = row as StepRecord
                          const s = row.shares
                          const c = row.counts
                          const d = row.delta
                          return (
                            <tr key={isStep ? `s-${step.ordinal}` : `t-${(row as TurnRecord).ordinal}`}>
                              <td data-label={isStep ? '步骤' : '轮次'}>
                                <div className="dcs-where">{isStep ? `第 ${step.turnOrdinal} 轮 · 步 ${step.stepInTurn}` : `第 ${(row as TurnRecord).ordinal} 轮`}</div>
                                <div className="dcs-dim">{isStep ? `全局 #${step.ordinal}${step.seq !== null ? ` · seq ${step.seq}` : ''} · ${fmtTime(step.time)}` : `第 ${(row as TurnRecord).steps} 步${row.firstSeq !== null ? ` · seq ${row.firstSeq}–${row.lastSeq}` : ''} · ${fmtTime(row.firstTime)}–${fmtTime(row.lastTime)}`}</div>
                              </td>
                              <td className="dcs-totalcell" data-label="总字符"><b>{fmtInt(c.total)}</b><div className="dcs-delta"><span>{d === null ? 'Δ —' : `字符 ${d.totalChars >= 0 ? '+' : '−'}${fmtInt(Math.abs(d.totalChars))}`}</span></div></td>
                              <td data-label="拉丁字母"><Metric color={COLOR.latin} label="拉丁字母" share={s?.latin} count={c.latin} deltaPp={d?.latinPp} /></td>
                              <td data-label="汉字"><Metric color={COLOR.han} label="汉字" share={s?.han} count={c.han} deltaPp={d?.hanPp} /></td>
                              <td data-label="其它字符"><Metric color={COLOR.other} label="其它字符" share={s?.other} count={c.other} deltaPp={d?.otherPp} /></td>
                            </tr>
                          )
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
                {rows.length > visible ? <div className="dcs-more"><button type="button" className="dcs-btn" onClick={() => setVisible((v) => v + PAGE)}>再显示更早的 {Math.min(PAGE, rows.length - visible)} 条（已显示最新 {visible} / 共 {fmtInt(rows.length)} 条）</button></div> : null}
              </>
            ) : null}
          </section>

          {data !== null ? (
            <div className="dcs-foot">
              <span>原始事件 {fmtInt(data.eventCount)} 条 · 仅统计 assistant/message · 最新在前，每次加载更早 {PAGE} 条</span>
              <span>计数不含上下文输入、工具结果或用户文本</span>
            </div>
          ) : null}
        </div>
      </div>
    )
  }
}
