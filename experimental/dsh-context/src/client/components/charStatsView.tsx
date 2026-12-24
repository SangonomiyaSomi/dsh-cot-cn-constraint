import { createElement as h, useCallback, useEffect, useState, type CSSProperties, type ReactElement } from 'react'

type Scope = 'reasoning' | 'reply' | 'toolArgs' | 'all'
type Granularity = 'steps' | 'turns'

interface Counts {
  total: number
  latin: number
  han: number
  other: number
  control: number
}

interface Shares {
  latin: number
  han: number
  other: number
  control: number
}

interface Delta {
  comparedTo: number
  latinPp: number
  hanPp: number
  otherPp: number
  controlPp: number
  totalChars: number
  latinChars: number
  hanChars: number
  otherChars: number
  controlChars: number
}

interface StepRecord {
  ordinal: number
  globalStep: number
  turn: number | null
  turnOrdinal: number
  stepInTurn: number
  step: number | null
  seq: number | null
  time: number | null
  counts: Counts
  shares: Shares | null
  delta: Delta | null
}

interface TurnRecord {
  turn: number | null
  ordinal: number
  steps: number
  firstSeq: number | null
  lastSeq: number | null
  firstTime: number | null
  lastTime: number | null
  counts: Counts
  shares: Shares | null
  delta: Delta | null
}

interface Stats {
  version: number
  generatedAt: string
  scope: Scope
  scopeLabel: string
  definitions: Record<string, string>
  eventCount: number
  assistantMessages: number
  totals: { counts: Counts; shares: Shares | null }
  steps: StepRecord[]
  turns: TurnRecord[]
}

const SCOPES: ReadonlyArray<readonly [Scope, string]> = [
  ['reasoning', '思维链 reasoning'],
  ['reply', '可见回复 text'],
  ['toolArgs', '工具调用参数'],
  ['all', '全部生成'],
]

const PAGE = 80

const COLOR = { latin: '#4f8cf7', han: '#f0a742', other: '#9aa4b2' }

const CSS = `
.dcs-root{height:100%;overflow:auto;box-sizing:border-box;padding:20px 24px 48px;color:var(--dsw-alias-label-primary);background:var(--dsw-alias-bg-base);font-size:13px;line-height:1.5}
.dcs-shell{max-width:1320px;margin:0 auto;display:flex;flex-direction:column;gap:14px}
.dcs-head{display:flex;align-items:flex-start;justify-content:space-between;gap:16px;flex-wrap:wrap}
.dcs-title{font-size:20px;font-weight:650;line-height:1.3}
.dcs-sub{font-size:12.5px;color:var(--dsw-alias-label-secondary);margin-top:4px;max-width:820px}
.dcs-actions{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.dcs-updated{font-size:12px;color:var(--dsw-alias-label-tertiary)}
.dcs-btn{border:1px solid var(--dsw-alias-border-l1);border-radius:8px;padding:5px 12px;background:transparent;color:inherit;cursor:pointer;font:inherit;transition:background .15s,border-color .15s}
.dcs-btn:hover{background:var(--dsw-alias-interactive-bg-hover)}
.dcs-btn[aria-pressed="true"]{border-color:var(--dsw-alias-border-l2,rgba(128,128,128,.55));background:var(--dsw-alias-interactive-bg-hover,rgba(128,128,128,.14));font-weight:600}
.dcs-btn:disabled{opacity:.5;cursor:default}
.dcs-controls{display:flex;gap:18px;flex-wrap:wrap;align-items:center;justify-content:space-between}
.dcs-group{display:flex;gap:6px;flex-wrap:wrap;align-items:center}
.dcs-group-label{font-size:12px;color:var(--dsw-alias-label-tertiary);margin-right:2px}
.dcs-summary{display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:10px}
.dcs-card{border:1px solid var(--dsw-alias-border-l1);border-radius:12px;background:var(--dsw-alias-bg-layer-1);padding:12px 14px;min-width:0}
.dcs-card-top{display:flex;align-items:center;gap:7px;color:var(--dsw-alias-label-secondary);font-size:12.5px}
.dcs-dot{width:8px;height:8px;border-radius:50%;flex:none}
.dcs-big{font-size:26px;font-weight:650;line-height:1.25;margin-top:5px;font-variant-numeric:tabular-nums}
.dcs-small{color:var(--dsw-alias-label-tertiary);font-size:12px;margin-top:2px;font-variant-numeric:tabular-nums}
.dcs-total{display:flex;flex-direction:column;justify-content:center}
.dcs-total b{font-size:15px;font-weight:600;font-variant-numeric:tabular-nums}
.dcs-legend{font-size:12px;color:var(--dsw-alias-label-tertiary);line-height:1.75;border:1px dashed var(--dsw-alias-border-l1);border-radius:10px;padding:9px 12px}
.dcs-table-wrap{border:1px solid var(--dsw-alias-border-l1);border-radius:12px;overflow:auto;background:var(--dsw-alias-bg-layer-1)}
.dcs-table{width:100%;border-collapse:collapse;min-width:880px;font-variant-numeric:tabular-nums}
.dcs-table th{position:sticky;top:0;z-index:1;text-align:right;font-size:12px;font-weight:550;color:var(--dsw-alias-label-secondary);padding:10px 12px;border-bottom:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1);white-space:nowrap}
.dcs-table td{padding:9px 12px;border-bottom:1px solid var(--dsw-alias-border-l1);vertical-align:top}
.dcs-table tr:last-child td{border-bottom:none}
.dcs-table th:first-child,.dcs-table td:first-child{text-align:left}
.dcs-table tbody tr:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(128,128,128,.06))}
.dcs-where{font-weight:600;white-space:nowrap}
.dcs-dim{color:var(--dsw-alias-label-tertiary);font-size:11.5px;margin-top:2px;white-space:nowrap}
.dcs-metric{border-radius:7px;padding:4px 7px;min-width:125px}
.dcs-metric-main{display:flex;align-items:baseline;justify-content:flex-end;gap:6px;white-space:nowrap}
.dcs-metric-pct{font-weight:650;font-size:14px}
.dcs-metric-n{font-size:11.5px;color:var(--dsw-alias-label-secondary)}
.dcs-delta{display:flex;justify-content:flex-end;gap:5px;font-size:11px;color:var(--dsw-alias-label-tertiary);margin-top:3px;white-space:nowrap}
.dcs-delta b{font-weight:550}
.dcs-delta .up{color:inherit}
.dcs-empty{padding:34px;text-align:center;color:var(--dsw-alias-label-secondary)}
.dcs-error{border:1px solid color-mix(in srgb, #e5534b 45%, transparent);color:#e5534b;background:color-mix(in srgb, #e5534b 7%, transparent);padding:10px 12px;border-radius:10px;font-size:12.5px;white-space:pre-wrap}
.dcs-loading{opacity:.62}
.dcs-more{display:flex;justify-content:center;padding:10px}
.dcs-foot{display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;font-size:12px;color:var(--dsw-alias-label-tertiary)}
@container (max-width:640px){.dcs-root{padding:14px 12px 36px}.dcs-title{font-size:18px}}
`

function fmtInt(n: number): string {
  return typeof n === 'number' && Number.isFinite(n) ? n.toLocaleString('zh-CN') : '—'
}

function fmtShare(n: number | undefined | null): string {
  return typeof n === 'number' && Number.isFinite(n) ? `${n.toFixed(2)}%` : '—'
}

function fmtDelta(n: number | null | undefined): string {
  if (typeof n !== 'number' || !Number.isFinite(n)) return '—'
  if (Math.abs(n) < 0.005) return '±0.00 pp'
  return `${n > 0 ? '+' : '−'}${Math.abs(n).toFixed(2)} pp`
}

function fmtTime(ms: number | null | undefined): string {
  if (typeof ms !== 'number' || !Number.isFinite(ms)) return '—'
  try {
    return new Date(ms).toLocaleTimeString('zh-CN', { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' })
  } catch {
    return '—'
  }
}

function metricStyle(color: string, share: number | undefined | null): CSSProperties {
  const p = typeof share === 'number' && Number.isFinite(share) ? Math.max(0, Math.min(100, share)) : 0
  return {
    backgroundImage: `linear-gradient(90deg, color-mix(in srgb, ${color} 22%, transparent) ${p}%, transparent ${p}%)`,
  }
}

function Metric(props: { color: string; label: string; share: number | undefined | null; count: number | undefined; deltaPp: number | undefined | null; deltaChars?: number | null }): ReactElement {
  const { color, label, share, count, deltaPp } = props
  return h('div', { className: 'dcs-metric', style: metricStyle(color, share), title: `${label}：${fmtShare(share)}（${fmtInt(count ?? 0)} 个码点）` },
    h('div', { className: 'dcs-metric-main' }, h('span', { className: 'dcs-metric-pct' }, fmtShare(share)), h('span', { className: 'dcs-metric-n' }, fmtInt(count ?? 0))),
    h('div', { className: 'dcs-delta' }, h('span', null, 'Δ 较上一非空'), h('b', { className: deltaPp == null ? '' : deltaPp > 0.005 ? 'up' : deltaPp < -0.005 ? 'down' : '' }, fmtDelta(deltaPp))),
  )
}

function SummaryCard(props: { color: string; label: string; hint: string; share: number | null; count: number }): ReactElement {
  return h('div', { className: 'dcs-card' },
    h('div', { className: 'dcs-card-top' }, h('span', { className: 'dcs-dot', style: { background: props.color } }), props.label),
    h('div', { className: 'dcs-big' }, fmtShare(props.share)),
    h('div', { className: 'dcs-small' }, `${fmtInt(props.count)} 字符 · ${props.hint}`),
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

    const refresh = useCallback(() => {
      setTick(v => v + 1)
    }, [])

    useEffect(() => {
      if (sessionId === '') return
      let active = true
      let controller: AbortController | null = null
      const load = async (first: boolean): Promise<void> => {
        controller?.abort()
        const own = new AbortController()
        controller = own
        if (first) {
          setLoading(true)
          setError('')
        }
        try {
          const response = await fetch('/api/dsh-cot-cn-constraint/lang-stats', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ sessionId, scope }),
            signal: own.signal,
          })
          const payload = await response.json() as { ok?: boolean; error?: unknown; stats?: Stats }
          if (!active || own.signal.aborted) return
          if (!response.ok || payload.ok !== true || payload.stats === undefined) {
            const detail = typeof payload.error === 'string' ? payload.error : JSON.stringify(payload.error ?? response.status)
            throw new Error(detail)
          }
          if (payload.stats.scope !== scope) throw new Error('返回的统计范围与请求不一致')
          setData(payload.stats)
          setError('')
        } catch (err) {
          if (!active || own.signal.aborted || (err instanceof DOMException && err.name === 'AbortError')) return
          setError(err instanceof Error ? err.message : String(err))
        } finally {
          if (active && controller === own) setLoading(false)
        }
      }
      void load(true)
      const timer = window.setInterval(() => {
        void load(false)
      }, 8000)
      return () => {
        active = false
        window.clearInterval(timer)
        controller?.abort()
      }
    }, [sessionId, scope, tick])

    useEffect(() => {
      setVisible(PAGE)
    }, [scope, granularity, sessionId])

    const selectScope = (next: Scope): void => {
      if (next === scope) return
      setData(null)
      setError('')
      setScope(next)
    }

    const rows = data === null ? [] : granularity === 'steps' ? data.steps : data.turns
    const shown = rows.slice(Math.max(0, rows.length - visible)).reverse()
    const totals = data?.totals
    const share = totals?.shares ?? null
    const count = totals?.counts
    const definitions = data?.definitions

    return h('div', { className: 'dcs-root', 'data-testid': 'cot-lang-stats' },
      h('style', null, CSS),
      h('div', { className: 'dcs-shell' },
        h('div', { className: 'dcs-head' },
          h('div', null,
            h('div', { className: 'dcs-title' }, '生成文本语言统计'),
            h('div', { className: 'dcs-sub' }, '逐步、逐轮统计模型生成内容的拉丁字母、汉字和其它字符（含控制符）。此处只显示字符计数、占比与变化，不显示、不保存任何思维链或回复正文。'),
          ),
          h('div', { className: 'dcs-actions' },
            data !== null ? h('span', { className: 'dcs-updated' }, `更新于 ${fmtTime(Date.parse(data.generatedAt))} · 每 8 秒自动刷新`) : null,
            h('button', { type: 'button', className: 'dcs-btn', disabled: loading || sessionId === '', onClick: refresh }, loading ? '读取中…' : '立即刷新'),
          ),
        ),
        h('div', { className: 'dcs-controls' },
          h('div', { className: 'dcs-group', role: 'group', 'aria-label': '统计范围' },
            h('span', { className: 'dcs-group-label' }, '统计范围'),
            ...SCOPES.map(([id, label]) => h('button', { key: id, type: 'button', className: 'dcs-btn', 'aria-pressed': scope === id, onClick: () => selectScope(id) }, label)),
          ),
          h('div', { className: 'dcs-group', role: 'group', 'aria-label': '聚合粒度' },
            h('span', { className: 'dcs-group-label' }, '视图'),
            h('button', { type: 'button', className: 'dcs-btn', 'aria-pressed': granularity === 'turns', onClick: () => setGranularity('turns') }, '按轮次'),
            h('button', { type: 'button', className: 'dcs-btn', 'aria-pressed': granularity === 'steps', onClick: () => setGranularity('steps') }, '按步骤'),
          ),
        ),
        error !== '' ? h('div', { className: 'dcs-error', role: 'alert' }, `统计读取失败：${error}`) : null,
        sessionId === '' ? h('div', { className: 'dcs-card dcs-empty' }, '当前没有打开的会话，请从左侧进入一个已有会话后查看。') : null,
        loading && data === null && error === '' ? h('div', { className: 'dcs-card dcs-empty' }, '正在读取完整会话并统计字符…') : null,
        data !== null && totals !== undefined && count !== undefined ? [
          h('div', { key: 'summary', className: 'dcs-summary' },
            h(SummaryCard, { color: COLOR.latin, label: '拉丁字母', hint: 'Script=Latin', share: share?.latin ?? null, count: count.latin }),
            h(SummaryCard, { color: COLOR.han, label: '汉字', hint: 'Script=Han', share: share?.han ?? null, count: count.han }),
            h(SummaryCard, { color: COLOR.other, label: '其它字符', hint: `其中控制符 ${fmtInt(count.control)}（${fmtShare(share?.control)}）`, share: share?.other ?? null, count: count.other }),
            h('div', { key: 'total', className: 'dcs-card dcs-total' },
              h('div', { className: 'dcs-card-top' }, '本会话所选范围合计'),
              h('b', null, `${fmtInt(count.total)} 字符`),
              h('div', { className: 'dcs-small' }, `${fmtInt(data.assistantMessages)} 条助手消息 · ${fmtInt(data.turns.length)} 轮 · 当前${granularity === 'steps' ? `${fmtInt(data.steps.length)} 步` : `${fmtInt(data.steps.length)} 步聚合`}`),
            ),
          ),
          h('div', { key: 'legend', className: 'dcs-legend' },
            `口径：${definitions?.unit ?? ''}。拉丁字母：${definitions?.latin ?? ''}；汉字：${definitions?.han ?? ''}；其它：${definitions?.other ?? ''}。控制符：${definitions?.control ?? ''}。占比以全部码点为分母，三类之和恒为 100%。Δ：${definitions?.delta ?? ''}；空片段（0 字符）的占比和 Δ 显示为 —。`,
          ),
          rows.length === 0 || count.total === 0 ? h('div', { key: 'empty', className: 'dcs-card dcs-empty' },
            rows.length === 0 ? '该会话没有助手消息。' : `所选范围「${data.scopeLabel}」没有可统计的字符（例如未记录明文推理或该步骤没有此部分内容）。`,
          ) : h('div', { key: 'table', className: loading ? 'dcs-table-wrap dcs-loading' : 'dcs-table-wrap' },
            h('table', { className: 'dcs-table' },
              h('thead', null, h('tr', null,
                h('th', null, granularity === 'steps' ? '步骤' : '轮次'),
                h('th', null, '总字符'),
                h('th', null, '拉丁字母'),
                h('th', null, '汉字'),
                h('th', null, '其它字符（含控制符）'),
              )),
              h('tbody', null, ...shown.map((row) => {
                const isStep = granularity === 'steps'
                const step = row as StepRecord
                const s = row.shares
                const c = row.counts
                const d = row.delta
                return h('tr', { key: isStep ? `s-${step.ordinal}` : `t-${(row as TurnRecord).ordinal}` },
                  h('td', null,
                    h('div', { className: 'dcs-where' }, isStep ? `第 ${step.turnOrdinal} 轮 · 步 ${step.stepInTurn}` : `第 ${(row as TurnRecord).ordinal} 轮`),
                    h('div', { className: 'dcs-dim' }, isStep
                      ? `全局 #${step.ordinal}${step.seq !== null ? ` · seq ${step.seq}` : ''} · ${fmtTime(step.time)}`
                      : `第 ${(row as TurnRecord).steps} 步${row.firstSeq !== null ? ` · seq ${row.firstSeq}–${row.lastSeq}` : ''} · ${fmtTime(row.firstTime)}–${fmtTime(row.lastTime)}`),
                  ),
                  h('td', { style: { textAlign: 'right' } },
                    h('div', { className: 'dcs-metric-pct' }, fmtInt(c.total)),
                    h('div', { className: 'dcs-delta' }, h('span', null, d === null ? 'Δ —' : `字符 ${d.totalChars >= 0 ? '+' : '−'}${fmtInt(Math.abs(d.totalChars))}`)),
                  ),
                  h('td', null, h(Metric, { color: COLOR.latin, label: '拉丁字母', share: s?.latin, count: c.latin, deltaPp: d?.latinPp, deltaChars: d?.latinChars })),
                  h('td', null, h(Metric, { color: COLOR.han, label: '汉字', share: s?.han, count: c.han, deltaPp: d?.hanPp, deltaChars: d?.hanChars })),
                  h('td', null, h(Metric, { color: COLOR.other, label: '其它字符', share: s?.other, count: c.other, deltaPp: d?.otherPp, deltaChars: d?.otherChars })),
                )
              })),
            ),
            rows.length > visible ? h('div', { className: 'dcs-more' },
              h('button', { type: 'button', className: 'dcs-btn', onClick: () => setVisible(v => v + PAGE) }, `再显示更早的 ${Math.min(PAGE, rows.length - visible)} 条（已显示最新 ${visible} / 共 ${fmtInt(rows.length)} 条）`),
            ) : null,
          ),
          h('div', { key: 'foot', className: 'dcs-foot' },
            h('span', null, `原始事件 ${fmtInt(data.eventCount)} 条 · 仅统计 assistant/message · 最新在前，每次加载更早 ${PAGE} 条`),
            h('span', null, '计数不含上下文输入、工具结果或用户文本'),
          ),
        ] : null,
      ),
    )
  }
}
