import { createElement as h } from 'react'
import { makeAgentHeads } from './agentHeads'
import { clearAttachmentPaths } from './attachmentSource'
import { registerContextCommand } from './command'
import { makeCharStatsView } from './components/charStatsView'
import { installCotPromptManager } from './cotPromptManager'
import { makeContextJumpButton } from './components/contextJump'
import { makeContextModal } from './components/contextModal'
import { makeContextSection } from './components/contextPanel'
import { makeContextView } from './components/contextView'
import { makeFleetView } from './components/fleetView'
import { makeOverviewPanel } from './components/overviewPanel'
import { makePromptInjectionView } from './components/promptInjectionView'
import { registerCostRefresh, resetCostRefresh } from './costRefresh'
import { watchDesktopFiles } from './dshFaces'
import { watchFleetTab } from './fleetTab'
import { watchHistoryFaces } from './historyPage'
import { DICTS } from './i18n'
import { modalStoreOf } from './modalStore'
import { watchContextTab, watchLanguageStatsTab } from './placement'
import { resetSessionWarm } from './prefetch'
import { disposeRetention } from './retention'
import { CONTEXT_VIEW_ID, asRecord, entrySeated, type ClientCtx } from './services'
import { createContextSettings, type ConfigFormsFace } from './settings'
import { resetShadowWatches } from './shadowWatch'
import { installFallbackStyles } from './styleSheets'
import { resetTimelineDetailStores } from './timelineSource'
import { watchGate } from './toggleGate'
import { resetVersionSource } from './versionSource'
import { makeViewKit } from './viewkit'
import './styles/tailwind.css'
import './styles/base.css'
import './styles/stats.css'
import './styles/jump.css'
import './styles/settings.css'
import './styles/stackedBar.css'
import './styles/timelineChart.css'
import './styles/timelineMilestone.css'
import './styles/requestDetail.css'
import './styles/events.css'
import './styles/fileCard.css'
import './styles/commandPanel.css'
import './styles/modal.css'
import './styles/browser.css'
import './styles/detailSections.css'
import './styles/attachments.css'
import './styles/agentGraph.css'
import './styles/fleet.css'
import './styles/pulse.css'
import './styles/pulseFiles.css'
import './styles/overview.css'
import './styles/contextPanel.css'
import './styles/dateRange.css'
import './styles/recom.css'

const NS = 'dsh-context'
const BUNDLE_NS = 'dsh-cot-cn-constraint'

function refreshCostDependents(ctx: ClientCtx): void {
  try {
    const sessions = ctx.get('sessions') as { refresh?(): unknown; getSnapshot?(): unknown; refreshProjections?(id: string): unknown } | undefined
    if (sessions === undefined) return
    void Promise.resolve(sessions.refresh?.()).catch(() => {})
    const state = asRecord(sessions.getSnapshot?.())
    const current = typeof state?.current === 'string' ? state.current : undefined
    if (current !== undefined) void Promise.resolve(sessions.refreshProjections?.(current)).catch(() => {})
  } catch {}
}

const JUMP_SLOT = 'conversation.chat.assistant-actions'
const JUMP_ID = 'context-jump'

function apply(ctx: ClientCtx): void {
  installFallbackStyles(ctx)
  if (entrySeated(ctx, JUMP_SLOT, JUMP_ID)) return
  ctx.effect(() => ctx.locale.register(NS, DICTS), 'dsh-context: dictionaries')
  const t = ctx.locale.bind(NS)

  const kit = makeViewKit(t, ctx.locale)
  ctx.effect(
    () => () => {
      resetSessionWarm()
      resetTimelineDetailStores()
      resetShadowWatches()
      clearAttachmentPaths()
      resetVersionSource()
      resetCostRefresh()
      disposeRetention()
    },
    'dsh-context: warm-up timers',
  )
  ctx.effect(
    () =>
      registerCostRefresh(() => {
        refreshCostDependents(ctx)
      }),
    'dsh-context: cost refresh',
  )
  watchDesktopFiles(ctx)
  watchHistoryFaces(ctx)
  const settings = createContextSettings()
  const heads = makeAgentHeads()
  const ContextView = makeContextView(ctx, kit, settings, heads)
  const CharStatsView = makeCharStatsView()
  const FleetView = makeFleetView(ctx, kit, heads, settings)
  const PromptInjectionView = makePromptInjectionView(kit, settings)

  ctx.effect(
    () =>
      watchContextTab(settings, () =>
        ctx.slots.inject('conversation.view', () =>
          ctx.slots.register({ name: 'conversation.view', id: CONTEXT_VIEW_ID, order: 20, locale: NS, label: () => t('tab.dashboard') }, props => h(ContextView, props)),
        ),
      ),
    'dsh-context: context tab visibility',
  )

  ctx.effect(() => watchFleetTab(ctx, settings, props => h(FleetView, props as unknown as Parameters<typeof FleetView>[0]), t, NS), 'dsh-context: fleet tab')

  ctx.effect(
    () =>
      watchLanguageStatsTab(settings, () =>
        ctx.slots.inject('conversation.view', () =>
          ctx.slots.register({ name: 'conversation.view', id: 'cot-lang-stats', order: 21, locale: NS, label: () => '语言统计' }, props => h(CharStatsView, props as { sessionId?: string })),
        ),
      ),
    'dsh-context: language statistics tab visibility',
  )

  const ContextJump = makeContextJumpButton(ctx, kit, settings)
  ctx.slots.inject(JUMP_SLOT, () => ctx.slots.register({ name: JUMP_SLOT, id: JUMP_ID, order: 20, locale: NS }, props => h(ContextJump, props)))

  const installSection = (): (() => void) => {
    try {
      const ContextSection = makeContextSection(ctx, kit)
      const dispose = ctx.slots.inject('conversation.session.panel.section', () => {
        try {
          return ctx.slots.register({ name: 'conversation.session.panel.section', id: 'dsh-context', order: 10, locale: NS, label: () => t('tab.context') }, props => h(ContextSection, props))
        } catch {
          return () => {}
        }
      })
      return typeof dispose === 'function' ? (dispose as () => void) : () => {}
    } catch {
      return () => {}
    }
  }
  ctx.effect(
    () =>
      watchGate(
        settings.store,
        () => settings.sessionPanelCard() === 'show',
        () => [installSection()],
      ),
    'dsh-context: session panel card',
  )

  registerContextCommand(ctx, kit)
  const ContextModal = makeContextModal(ctx, kit, settings)
  ctx.slots.inject('conversation.input.overlay', () =>
    ctx.slots.register(
      { name: 'conversation.input.overlay', id: 'context-modal', order: 10, locale: NS, inject: (sessionId = '') => ({ hooks: { contextModal: modalStoreOf(sessionId) }, warm: true }) },
      props => h(ContextModal, props),
    ),
  )

  const OverviewPanel = makeOverviewPanel(ctx, kit, settings)
  // 上下文洞察不再单独占据左侧栏入口：与提示词管理合并为「思维链管理」的双标签页。
  installCotPromptManager(ctx, { ContextInsights: OverviewPanel, PromptInjection: PromptInjectionView })

  ctx.inject(['configForms'], raw => {
    const c = raw as ClientCtx & { configForms?: ConfigFormsFace }
    const forms = c.configForms
    if (forms === undefined || typeof forms.get !== 'function' || typeof forms.whileServed !== 'function') return
    c.effect(() => settings.attach(forms.get(BUNDLE_NS)), 'dsh-context: config forms')
    // 不在原生插件详情页注册任何表单；设置只从「上下文洞察 → 插件设置」或「提示词注入」进入。
    // forms.get(BUNDLE_NS) 仍提供 DSH volatile 热偏好的订阅/写入能力。
  })
}

export const name = 'dsh-context'
export const inject = ['slots', 'locale']
export { apply }
