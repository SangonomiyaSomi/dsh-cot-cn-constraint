import { useEffect, useSyncExternalStore, type ReactElement } from 'react'
import { createPortal } from 'react-dom'
import type { ContextSettings } from '../settings'
import type { ViewKit } from '../viewkit'
import { PreferenceRows } from './settingsCard'

export interface PluginSettingsDialogProps {
  open: boolean
  onClose: () => void
}

/** 上下文洞察的「插件设置」入口：自定义弹层，不再把表单直接铺在原生插件详情页。 */
export function makeContextSettingsDialog(kit: ViewKit, settings: ContextSettings): (props: PluginSettingsDialogProps) => ReactElement | null {
  const { t } = kit
  const subscribe = settings.store.subscribe.bind(settings.store)
  const snapshot = settings.store.getSnapshot.bind(settings.store)

  return function PluginSettingsDialog(props: PluginSettingsDialogProps): ReactElement | null {
    const state = useSyncExternalStore(subscribe, snapshot)
    const { open, onClose } = props
    useEffect(() => {
      if (!open || typeof document === 'undefined') return
      const onKey = (event: KeyboardEvent): void => {
        if (event.key === 'Escape') {
          event.stopPropagation()
          onClose()
        }
      }
      document.addEventListener('keydown', onKey)
      return () => {
        document.removeEventListener('keydown', onKey)
      }
    }, [open, onClose])
    if (!open || typeof document === 'undefined') return null
    const disabled = state.status !== 'ready' || !state.writable
    return createPortal(
      <div
        className="lc-plugin-settings-backdrop"
        role="presentation"
        onMouseDown={event => {
          if (event.target === event.currentTarget) onClose()
        }}
      >
        <section className="lc-plugin-settings-dialog" role="dialog" aria-modal="true" aria-labelledby="lc-plugin-settings-title">
          <header className="lc-plugin-settings-head">
            <div>
              <h2 id="lc-plugin-settings-title" className="lc-plugin-settings-title">{t('plugin.settings')}</h2>
              <p className="lc-plugin-settings-sub">入口、可见性与上下文洞察的视图默认值。修改即时生效，由 DSH 热偏好持久化。</p>
            </div>
            <button type="button" className="lc-plugin-settings-close" aria-label="关闭插件设置" onClick={onClose}>×</button>
          </header>
          <div className="lc-plugin-settings-body">
            {state.status === 'loading' ? <p className="lc-settings-note" role="status">正在加载设置…</p> : null}
            {state.status === 'unavailable' ? <p className="lc-settings-note" role="status">设置服务暂时不可用，请重新加载实验插件。</p> : null}
            {state.status === 'ready' && !state.writable ? <p className="lc-settings-note" role="status">{t('settings.readOnly')}</p> : null}
            {state.status === 'ready' || disabled ? <PreferenceRows t={t} state={state} set={(field, value) => { settings.set(field, value) }} /> : null}
          </div>
          <footer className="lc-plugin-settings-foot">
            <span className="lc-plugin-settings-hint">打开状态的改动无需重启；切换标签页立即生效。</span>
            <button type="button" className="lc-plugin-settings-done" onClick={onClose}>完成</button>
          </footer>
        </section>
      </div>,
      document.body,
    )
  }
}
