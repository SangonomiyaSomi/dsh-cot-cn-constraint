// dsh-cot-cn-constraint 测试版独立客户端入口（不依赖 dsh-context）。
// 提供两个入口：① 侧栏「思维链管理」→ 提示词管理 / 提示词注入；② 会话页签「语言统计」。
import { createElement as h } from 'react'
import { makeCharStatsView } from './charStatsView'
import { installCotPromptManager } from './cotPromptManager'
import { makePromptInjectionView } from './promptInjectionView'

const API = '/api/dsh-cot-cn-constraint'
const VIEW_ID = 'cot-lang-stats'

function apply(ctx: any): void {
  installCotPromptManager(ctx, { PromptInjection: makePromptInjectionView() })
  const CharStatsView = makeCharStatsView()
  let disposed = false
  let disposeView: unknown = null

  const register = (order: number): void => {
    if (disposed || disposeView !== null) return
    try {
      disposeView = ctx.slots.inject('conversation.view', () => ctx.slots.register({
        name: 'conversation.view', id: VIEW_ID, order, label: () => '语言统计',
      }, (props: { sessionId?: string }) => h(CharStatsView, props || {})))
    } catch (error) {
      try { console.error('[dsh-cot-cn-constraint] language statistics tab failed', error) } catch { /* ignore */ }
    }
  }

  // 宿主检测当前 profile 是否安装了独立的 dsh-context：
  // 已安装 → order 19（在 dsh-context「上下文」order 20 左边）；未安装 → order 11（在内置「轨迹」order 10 右边）。
  // 检测失败时回退 order 15，同样位于轨迹与 dsh-context 之间。
  fetch(`${API}/placement`, { headers: { accept: 'application/json' } })
    .then((res) => res.json())
    .then((data: { ok?: boolean; languageStatsOrder?: unknown }) => {
      const order = data && data.ok === true && (data.languageStatsOrder === 11 || data.languageStatsOrder === 19) ? data.languageStatsOrder : 15
      register(order)
    })
    .catch(() => { register(15) })

  ctx.effect(() => () => {
    disposed = true
    if (typeof disposeView === 'function') { try { disposeView() } catch { /* ignore */ } }
    disposeView = null
  }, 'dsh-cot-cn-constraint: language statistics tab')
}

export const name = 'dsh-cot-cn-constraint'
export const inject = ['slots']
export { apply }
