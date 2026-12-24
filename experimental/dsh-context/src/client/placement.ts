import type { ContextSettings } from './settings'
import { watchGate } from './toggleGate'

/** 上下文「仪表板」标签页：由设置中的显示/隐藏热切换。 */
export function watchContextTab(settings: ContextSettings, mount: () => unknown): () => void {
  return watchGate(settings.store, () => settings.contextTab() === 'show', () => [mount()])
}

/** 语言统计标签页：独立于上下文标签页，可单独显示或隐藏。 */
export function watchLanguageStatsTab(settings: ContextSettings, mount: () => unknown): () => void {
  return watchGate(settings.store, () => settings.languageStatsTab() === 'show', () => [mount()])
}
