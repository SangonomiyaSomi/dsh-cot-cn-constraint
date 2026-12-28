import type {
  BalanceSource,
  ContextTab,
  DefaultDeltaBase,
  DefaultFileSort,
  DefaultGranularity,
  DefaultOverviewRange,
  DefaultTimelineMetric,
  DefaultToolSort,
  DefaultTimelineMode,
  FleetTab,
  InsightsEntry,
  LanguageStatsTab,
  OverviewAutoSteps,
  PromptInjectionSwitch,
  SessionPanelCard,
  SettingsField,
  TrailingNeutral,
  TrailingReminder,
} from '../shared/types'

export type { DefaultDeltaBase, DefaultFileSort, DefaultToolSort, SettingsField } from '../shared/types'

export function overviewThresholdOf(value: OverviewAutoSteps): number | null {
  return value === 'off' ? null : Number(value)
}

export interface SettingsScopeLike {
  getSnapshot(): { status: string; value: unknown; writable: boolean }
  subscribe(listener: () => void): () => void
  set(field: string, value: unknown): Promise<void>
}

export interface ConfigFormsFace {
  get(namespace: string): SettingsScopeLike
  whileServed(namespaces: readonly string[], register: () => () => void): () => void
}

export interface SettingsState {
  status: 'loading' | 'ready' | 'unavailable'
  customWritable: boolean
  customError: string
  contextTab: ContextTab
  languageStatsTab: LanguageStatsTab
  granularity: DefaultGranularity
  mode: DefaultTimelineMode
  metric: DefaultTimelineMetric
  deltaBase: DefaultDeltaBase
  toolSort: DefaultToolSort
  fileSort: DefaultFileSort
  insightsEntry: InsightsEntry
  overviewAutoSteps: OverviewAutoSteps
  overviewRange: DefaultOverviewRange
  fleetTab: FleetTab
  sessionPanelCard: SessionPanelCard
  balanceSource: BalanceSource
  promptPrefix: string
  promptSuffix: string
  promptInjection: PromptInjectionSwitch
  trailingReminder: TrailingReminder
  trailingNeutral: TrailingNeutral
  correctionBudget: string
  tailGuard: PromptInjectionSwitch
  adaptiveBudget: PromptInjectionSwitch
  writable: boolean
}

export interface ContextSettings {
  store: { subscribe(listener: () => void): () => void; getSnapshot(): SettingsState }
  contextTab(): ContextTab
  languageStatsTab(): LanguageStatsTab
  defaultGranularity(): DefaultGranularity
  defaultTimelineMode(): DefaultTimelineMode
  defaultTimelineMetric(): DefaultTimelineMetric
  defaultDeltaBase(): DefaultDeltaBase
  defaultToolSort(): DefaultToolSort
  defaultFileSort(): DefaultFileSort
  insightsEntry(): InsightsEntry
  overviewAutoSteps(): OverviewAutoSteps
  defaultOverviewRange(): DefaultOverviewRange
  fleetTab(): FleetTab
  sessionPanelCard(): SessionPanelCard
  balanceSource(): BalanceSource
  promptInjection(): PromptInjectionSwitch
  trailingReminder(): TrailingReminder
  trailingNeutral(): TrailingNeutral
  correctionBudget(): string
  tailGuard(): PromptInjectionSwitch
  adaptiveBudget(): PromptInjectionSwitch
  reloadCustomSettings(): void
  attach(scope: SettingsScopeLike): () => void
  set(field: SettingsField, value: string | number): void
}

type Prefs = {
  contextTab?: ContextTab
  languageStatsTab?: LanguageStatsTab
  granularity?: DefaultGranularity
  mode?: DefaultTimelineMode
  metric?: DefaultTimelineMetric
  deltaBase?: DefaultDeltaBase
  toolSort?: DefaultToolSort
  fileSort?: DefaultFileSort
  insightsEntry?: InsightsEntry
  overviewAutoSteps?: OverviewAutoSteps
  overviewRange?: DefaultOverviewRange
  fleetTab?: FleetTab
  sessionPanelCard?: SessionPanelCard
  balanceSource?: BalanceSource
  promptPrefix?: string
  promptSuffix?: string
  promptInjection?: PromptInjectionSwitch
  trailingReminder?: TrailingReminder
  trailingNeutral?: TrailingNeutral
  correctionBudget?: string
  tailGuard?: PromptInjectionSwitch
  adaptiveBudget?: PromptInjectionSwitch
}

function showHide(value: unknown): 'show' | 'hide' | undefined {
  return value === 'show' || value === 'hide' ? value : undefined
}

function onOff(value: unknown): 'on' | 'off' | undefined {
  return value === 'on' || value === 'off' ? value : undefined
}

export function normalizeCorrectionBudget(value: unknown, fallback: number): string {
  const n = Number(value)
  return String(Number.isFinite(n) ? Math.max(0, Math.min(50, Math.round(n))) : fallback)
}

const EXPERIMENTAL_FIELDS = new Set<string>([
  'contextTab', 'languageStatsTab', 'promptInjection', 'trailingReminder', 'trailingNeutral',
  'correctionBudget', 'tailGuard', 'adaptiveBudget',
])
const SETTINGS_API = '/api/dsh-cot-cn-constraint/settings'

function prefsOf(value: unknown): Prefs {
  if (value === null || typeof value !== 'object') return {}
  const v = value as Record<string, unknown>
  return {
    ...(showHide(v.contextTab) !== undefined ? { contextTab: showHide(v.contextTab) } : {}),
    ...(showHide(v.languageStatsTab) !== undefined ? { languageStatsTab: showHide(v.languageStatsTab) } : {}),
    ...(v.defaultGranularity === 'step' || v.defaultGranularity === 'turn' ? { granularity: v.defaultGranularity } : {}),
    ...(v.defaultTimelineMode === 'total' || v.defaultTimelineMode === 'delta' ? { mode: v.defaultTimelineMode } : {}),
    ...(v.defaultTimelineMetric === 'duration' || v.defaultTimelineMetric === 'tps' || v.defaultTimelineMetric === 'cache' || v.defaultTimelineMetric === 'none'
      ? { metric: v.defaultTimelineMetric }
      : {}),
    ...(v.defaultDeltaBase === 'step' || v.defaultDeltaBase === 'turn' ? { deltaBase: v.defaultDeltaBase } : {}),
    ...(v.defaultToolSort === 'size' || v.defaultToolSort === 'count' || v.defaultToolSort === 'name' ? { toolSort: v.defaultToolSort } : {}),
    ...(v.defaultFileSort === 'count' || v.defaultFileSort === 'lines' || v.defaultFileSort === 'latest' || v.defaultFileSort === 'path' || v.defaultFileSort === 'name'
      ? { fileSort: v.defaultFileSort }
      : {}),
    ...(showHide(v.insightsEntry) !== undefined ? { insightsEntry: showHide(v.insightsEntry) } : {}),
    ...(v.overviewAutoSteps === '100' || v.overviewAutoSteps === '200' || v.overviewAutoSteps === '300' || v.overviewAutoSteps === 'off' ? { overviewAutoSteps: v.overviewAutoSteps } : {}),
    ...(v.defaultOverviewRange === 'today' || v.defaultOverviewRange === '7d' || v.defaultOverviewRange === '30d' ? { overviewRange: v.defaultOverviewRange } : {}),
    ...(showHide(v.fleetTab) !== undefined ? { fleetTab: showHide(v.fleetTab) } : {}),
    ...(showHide(v.sessionPanelCard) !== undefined ? { sessionPanelCard: showHide(v.sessionPanelCard) } : {}),
    ...(v.balanceSource === 'account' || v.balanceSource === 'api' ? { balanceSource: v.balanceSource } : {}),
    ...(typeof v.promptPrefix === 'string' ? { promptPrefix: v.promptPrefix } : {}),
    ...(typeof v.promptSuffix === 'string' ? { promptSuffix: v.promptSuffix } : {}),
    ...(onOff(v.promptInjection) !== undefined ? { promptInjection: onOff(v.promptInjection) } : {}),
    ...(v.trailingReminder === 'stream' || v.trailingReminder === 'off' ? { trailingReminder: v.trailingReminder } : {}),
    ...(v.trailingNeutral === 'short' || v.trailingNeutral === 'full' || v.trailingNeutral === 'off' ? { trailingNeutral: v.trailingNeutral } : {}),
    ...(v.correctionBudget !== undefined && v.correctionBudget !== null && v.correctionBudget !== '' && Number.isFinite(Number(v.correctionBudget)) ? { correctionBudget: normalizeCorrectionBudget(v.correctionBudget, 0) } : {}),
    ...(onOff(v.tailGuard) !== undefined ? { tailGuard: onOff(v.tailGuard) } : {}),
    ...(onOff(v.adaptiveBudget) !== undefined ? { adaptiveBudget: onOff(v.adaptiveBudget) } : {}),
  }
}

export function createContextSettings(): ContextSettings {
  let state: SettingsState = {
    status: 'loading',
    customWritable: false,
    customError: '',
    contextTab: 'show',
    languageStatsTab: 'show',
    granularity: 'step',
    mode: 'total',
    metric: 'duration',
    deltaBase: 'step',
    toolSort: 'count',
    fileSort: 'lines',
    insightsEntry: 'show',
    overviewAutoSteps: '100',
    overviewRange: '30d',
    fleetTab: 'show',
    sessionPanelCard: 'show',
    balanceSource: 'account',
    promptPrefix: '',
    promptSuffix: '',
    // 提示词注入的全部设置（含总开关）默认关闭，须由用户按需开启。
    promptInjection: 'off',
    trailingReminder: 'off',
    trailingNeutral: 'off',
    correctionBudget: '0',
    tailGuard: 'off',
    adaptiveBudget: 'off',
    writable: false,
  }
  let scope: SettingsScopeLike | undefined
  const listeners = new Set<() => void>()
  const unchanged = (a: SettingsState, b: SettingsState): boolean => (Object.keys(b) as (keyof SettingsState)[]).every(key => a[key] === b[key])
  const publish = (next: SettingsState): void => {
    if (unchanged(state, next)) return
    state = next
    for (const listener of listeners) listener()
  }
  const applyCustom = (value: unknown): void => {
    const parsed = prefsOf(value)
    const picked: Prefs = {}
    for (const key of Object.keys(parsed) as (keyof Prefs)[]) {
      if (EXPERIMENTAL_FIELDS.has(key)) (picked as Record<string, unknown>)[key] = parsed[key]
    }
    publish({ ...state, ...picked, customWritable: true, customError: '' })
  }
  const loadCustom = async (): Promise<void> => {
    try {
      const response = await fetch(SETTINGS_API, { credentials: 'same-origin' })
      const payload = await response.json() as { ok?: boolean; settings?: unknown }
      if (!response.ok || payload.ok !== true) throw new Error('settings unavailable')
      applyCustom(payload.settings)
    } catch (error) {
      publish({ ...state, customWritable: false, customError: error instanceof Error ? error.message : String(error) })
    }
  }
  const sync = (bound: SettingsScopeLike): void => {
    const snap = bound.getSnapshot()
    let prefs: Prefs = {}
    try { prefs = prefsOf(snap.value) } catch {}
    publish({
      ...state,
      ...prefs,
      status: snap.status === 'ready' || snap.status === 'unavailable' ? snap.status : 'loading',
      writable: snap.writable,
    })
  }
  const api: ContextSettings = {
    store: {
      subscribe(listener) {
        listeners.add(listener)
        return () => { listeners.delete(listener) }
      },
      getSnapshot: () => state,
    },
    contextTab: () => state.contextTab,
    languageStatsTab: () => state.languageStatsTab,
    defaultGranularity: () => state.granularity,
    defaultTimelineMode: () => state.mode,
    defaultTimelineMetric: () => state.metric,
    defaultDeltaBase: () => state.deltaBase,
    defaultToolSort: () => state.toolSort,
    defaultFileSort: () => state.fileSort,
    insightsEntry: () => state.insightsEntry,
    overviewAutoSteps: () => state.overviewAutoSteps,
    defaultOverviewRange: () => state.overviewRange,
    fleetTab: () => state.fleetTab,
    sessionPanelCard: () => state.sessionPanelCard,
    balanceSource: () => state.balanceSource,
    promptInjection: () => state.promptInjection,
    trailingReminder: () => state.trailingReminder,
    trailingNeutral: () => state.trailingNeutral,
    correctionBudget: () => state.correctionBudget,
    tailGuard: () => state.tailGuard,
    adaptiveBudget: () => state.adaptiveBudget,
    reloadCustomSettings: () => { void loadCustom() },
    attach(bound) {
      scope = bound
      sync(bound)
      const unsubscribe = bound.subscribe(() => { sync(bound) })
      return () => {
        unsubscribe()
        if (scope === bound) scope = undefined
      }
    },
    set(field, value) {
      const patch = prefsOf({ [field]: value })
      publish({ ...state, ...patch })
      if (EXPERIMENTAL_FIELDS.has(field)) {
        if (typeof fetch !== 'function') return
        void fetch(SETTINGS_API, {
          method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ field, value }),
        }).then(async response => {
          const payload = await response.json() as { ok?: boolean; settings?: unknown; error?: string }
          if (!response.ok || payload.ok !== true) throw new Error(payload.error ?? 'settings write failed')
          applyCustom(payload.settings)
        }).catch(() => { void loadCustom() })
        return
      }
      const bound = scope
      if (bound === undefined) return
      void bound.set(field, value).catch(() => {
        publish({ ...state, ...(scope === bound ? prefsOf(bound.getSnapshot().value) : {}) })
      })
    },
  }
  if (typeof fetch === 'function') void loadCustom()
  return api
}
