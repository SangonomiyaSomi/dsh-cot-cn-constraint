// 原始提示词管理客户端（来自 dsh-cot-cn-constraint 1.2.0 未提交工作树）并入实验合并包。
// 仅转换外层加载器为模块导出；界面、API 调用与交互逻辑保持原样。
import * as React from 'react'
import { createPortal as reactCreatePortal } from 'react-dom'

export function installCotPromptManager(ctx: any, options?: { ContextInsights?: any; PromptInjection?: any }): void {
  var h = React.createElement
  var createPortal = typeof reactCreatePortal === 'function' ? reactCreatePortal : null
  var ContextInsights = options && options.ContextInsights ? options.ContextInsights : null
  var PromptInjection = options && options.PromptInjection ? options.PromptInjection : null

var PANEL_ID = 'dsh-cot-cn-constraint'
var API = '/api/dsh-cot-cn-constraint'
var STYLE_ID = 'dsh-cot-cn-constraint-style'
var MAX_FULL_CHARS = 300000
var OPTIONAL_OFFICIAL_CATEGORY = 'subagent-connectors'

var CSS = [
  '.dsfct-page{height:100%;overflow:auto;box-sizing:border-box;padding:18px 24px 44px;color:var(--dsw-alias-label-primary);background:var(--dsw-alias-bg-base)}',
  '.dsfct-shell{width:100%;max-width:none;margin:0 auto;display:flex;flex-direction:column;gap:10px}',
  '.dsfct-head{display:flex;align-items:flex-start;gap:12px}',
  '.dsfct-brand{display:flex;align-items:center;gap:10px;flex:1;min-width:0}',
  '.dsfct-brand-icon{display:inline-flex;align-items:center;justify-content:center;width:36px;height:36px;border-radius:10px;background:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.06));flex:none}',
  '.dsfct-title{font-size:20px;font-weight:650;line-height:1.25}',
  '.dsfct-sub{font-size:12.5px;color:var(--dsw-alias-label-secondary);margin-top:2px;line-height:1.45}',
  '.dsfct-head-actions{display:flex;align-items:center;gap:8px;flex:none}',
  '.dsfct-card{border:1px solid var(--dsw-alias-border-l1);border-radius:12px;background:var(--dsw-alias-bg-layer-1);padding:14px 16px}',
  '.dsfct-topgrid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px;align-items:stretch}',
  '.dsfct-topgrid > .dsfct-card{min-width:0;box-sizing:border-box}',
  '.dsfct-topgrid .dsfct-switch-card{gap:10px}',
  '@media (max-width:1180px){.dsfct-topgrid{grid-template-columns:repeat(2,minmax(0,1fr))}}',
  '@media (max-width:720px){.dsfct-topgrid{grid-template-columns:1fr}}',
  '.dsfct-switch-card{display:flex;gap:14px;align-items:flex-start;justify-content:space-between}',
  '.dsfct-switch-main{min-width:0;flex:1}',
  '.dsfct-switch-name{font-size:14.5px;font-weight:600;line-height:1.35}',
  '.dsfct-switch-desc{font-size:12.5px;color:var(--dsw-alias-label-secondary);line-height:1.5;margin-top:3px}',
  '.dsfct-switch-meta{margin-top:8px;font-size:12px;color:var(--dsw-alias-label-tertiary);line-height:1.55}',
  '.dsfct-switch-side{display:flex;flex-direction:row;align-items:flex-start;gap:12px;flex:none}',
  '.dsfct-switch-control{display:flex;flex-direction:column;align-items:flex-end;gap:6px;flex:none}',
  '.dsfct-auto-control{display:flex;flex-direction:column;align-items:flex-end;gap:6px;flex:none;padding-left:12px;border-left:1px solid var(--dsw-alias-border-l1);min-width:118px}',
  '.dsfct-auto-title{font-size:11.5px;font-weight:600;line-height:1.4;color:var(--dsw-alias-label-secondary);white-space:nowrap}',
  '.dsfct-auto-cta{display:flex;flex-direction:row;align-items:center;gap:8px}',
  '.dsfct-auto-info{margin-top:8px;font-size:12px;color:var(--dsw-alias-label-tertiary);line-height:1.6}',
  '.dsfct-auto-msg{margin-top:3px;color:var(--dsw-alias-label-secondary)}',
  '.dsfct-auto-msg[data-tone="err"]{color:var(--dsw-alias-state-error-primary,#cf222e)}',
  '.dsfct-switch-state{font-size:11.5px;color:var(--dsw-alias-label-secondary);white-space:nowrap}',
  '.dsfct-toggle{position:relative;width:44px;height:24px;border-radius:999px;border:1px solid transparent;background:var(--dsw-alias-interactive-bg-active,rgba(0,0,0,.16));cursor:pointer;transition:background .15s ease;padding:0;flex:none}',
  '.dsfct-toggle[data-on="true"]{background:#4d6bfe}',
  '.dsfct-toggle[data-mixed="true"]{background:rgba(77,107,254,.38)}',
  '.dsfct-toggle:disabled{opacity:.5;cursor:default}',
  '.dsfct-toggle:focus-visible{outline:2px solid var(--dsw-alias-state-focus,#4d6bfe);outline-offset:2px}',
  '.dsfct-knob{position:absolute;top:2px;left:2px;width:18px;height:18px;border-radius:50%;background:#fff;box-shadow:0 1px 3px rgba(0,0,0,.25);transition:transform .15s ease}',
  '.dsfct-toggle[data-on="true"] .dsfct-knob{transform:translateX(20px)}',
  '.dsfct-toggle[data-mixed="true"] .dsfct-knob{transform:translateX(10px)}',
  '.dsfct-badge{display:inline-flex;align-items:center;padding:1px 8px;border-radius:999px;font-size:11px;line-height:1.65;background:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.06));color:var(--dsw-alias-label-secondary);margin-right:6px;white-space:nowrap}',
  '.dsfct-badge[data-tone="ok"]{background:rgba(46,160,67,.16);color:#1a7f37}',
  '.dsfct-badge[data-tone="warn"]{background:rgba(210,153,34,.2);color:#9a6700}',
  '.dsfct-badge[data-tone="err"]{background:rgba(207,34,46,.16);color:#cf222e}',
  '.dsfct-error{border:1px solid rgba(207,34,46,.35);background:rgba(207,34,46,.07);color:var(--dsw-alias-state-error-primary,#cf222e);padding:8px 12px;border-radius:10px;font-size:12.5px;line-height:1.55;white-space:pre-wrap;word-break:break-word}',
  '.dsfct-notice{border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1);padding:8px 12px;border-radius:10px;font-size:12.5px;line-height:1.55;color:var(--dsw-alias-label-secondary);white-space:pre-wrap;word-break:break-word}',
  '.dsfct-info{font-size:12.5px;color:var(--dsw-alias-label-secondary);line-height:1.6}',
  '.dsfct-readonly-tag{display:inline-flex;align-items:center;justify-content:center;height:22px;padding:0 8px;border-radius:999px;font-size:11px;line-height:1;background:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.06));color:var(--dsw-alias-label-tertiary);white-space:nowrap;flex:none}',
  '.dsfct-draftbar{position:sticky;bottom:0;z-index:6;display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;padding:12px 16px;border:1px solid var(--dsw-alias-border-l1);border-radius:12px;background:var(--dsw-alias-bg-layer-1);box-shadow:0 -6px 20px rgba(0,0,0,.12)}',
  '.dsfct-draftbar-text{font-size:13px;line-height:1.5;color:var(--dsw-alias-label-primary);min-width:0}',
  '.dsfct-draftbar-sub{font-size:12px;color:var(--dsw-alias-label-secondary);margin-top:1px}',
  '.dsfct-draftbar-actions{display:flex;gap:8px;align-items:center;flex:none}',
  '.dsfct-btn{height:32px;padding:0 14px;border-radius:8px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.05));color:var(--dsw-alias-label-primary);font-family:inherit;font-size:13px;cursor:pointer;white-space:nowrap}',
  '.dsfct-btn:hover{background:var(--dsw-alias-interactive-bg-active,rgba(0,0,0,.1))}',
  '.dsfct-btn:disabled{opacity:.5;cursor:default}',
  '.dsfct-browser{display:grid;grid-template-columns:minmax(240px,300px) minmax(0,1fr);gap:14px;align-items:stretch;flex:1 1 auto;min-height:360px}',
  '@media (max-width:860px){.dsfct-browser{grid-template-columns:1fr}}',
  '.dsfct-pane{border:1px solid var(--dsw-alias-border-l1);border-radius:12px;background:var(--dsw-alias-bg-layer-1);overflow:hidden;min-width:0;min-height:0;display:flex;flex-direction:column}',
  '.dsfct-tree{flex:1 1 auto;min-height:240px;overflow:auto;padding:8px}',
  '.dsfct-cat{font-size:11.5px;font-weight:600;letter-spacing:.03em;color:var(--dsw-alias-label-tertiary);padding:10px 8px 4px}',
  '.dsfct-file-row{display:flex;align-items:center;gap:4px;border-radius:8px;padding-right:7px}',
  '.dsfct-file-row:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.05))}',
  '.dsfct-file-row[data-active="true"]{background:var(--dsw-alias-interactive-bg-active,rgba(0,0,0,.09))}',
  '.dsfct-file{display:block;flex:1;min-width:0;text-align:left;border:none;background:transparent;border-radius:8px;padding:7px 9px;cursor:pointer;color:var(--dsw-alias-label-primary);font-family:inherit}',
  '.dsfct-file-toggle{width:36px;height:20px;flex:none}',
  '.dsfct-file-toggle .dsfct-knob{width:14px;height:14px;top:2px;left:2px}',
  '.dsfct-file-toggle[data-on="true"] .dsfct-knob{transform:translateX(16px)}',
  '.dsfct-file-label{font-size:12.5px;line-height:1.4;word-break:break-word}',
  '.dsfct-file-sub{font-size:11px;color:var(--dsw-alias-label-tertiary);margin-top:2px;word-break:break-all;line-height:1.35}',
  '.dsfct-detail{padding:14px 16px;min-height:0}',
  '.dsfct-detail-head{display:flex;gap:10px;align-items:flex-start;justify-content:space-between}',
  '.dsfct-detail-title{font-size:14px;font-weight:600;line-height:1.45;word-break:break-word}',
  '.dsfct-detail-path{font-size:11.5px;color:var(--dsw-alias-label-tertiary);word-break:break-all;margin:4px 0 10px;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace}',
  '.dsfct-detail-meta{font-size:11.5px;color:var(--dsw-alias-label-tertiary);line-height:1.55;margin-bottom:10px}',
  '.dsfct-detail-body{flex:1 1 auto;min-height:0;display:flex;flex-direction:column;gap:12px;overflow:auto}',
  '.dsfct-detail-body > .dsfct-fulltext{flex:1 1 auto;min-height:0;display:flex;flex-direction:column}',
  '.dsfct-fulltext > .dsfct-pre{flex:1 1 auto;min-height:0;max-height:none}',
  '.dsfct-detail-body > .dsfct-seg{margin-bottom:0;flex:1 1 auto;min-height:240px;display:flex;flex-direction:column}',
  '.dsfct-detail-body > .dsfct-seg > .dsfct-seg-label{flex:none}',
  '.dsfct-tabs{display:flex;gap:6px;margin-bottom:12px;flex-wrap:wrap}',
  '.dsfct-tab{height:28px;padding:0 12px;border-radius:999px;border:1px solid var(--dsw-alias-border-l1);background:transparent;color:var(--dsw-alias-label-secondary);font-family:inherit;font-size:12.5px;cursor:pointer}',
  '.dsfct-tab[data-active="true"]{background:var(--dsw-alias-label-primary);color:var(--dsw-alias-bg-layer-1);border-color:transparent}',
  '.dsfct-worktabs{display:flex;align-items:center;gap:4px;border-bottom:1px solid var(--dsw-alias-border-l1)}',
  '.dsfct-worktab{display:inline-flex;align-items:center;gap:7px;padding:8px 14px 10px;border:0;border-bottom:2px solid transparent;margin-bottom:-1px;background:transparent;color:var(--dsw-alias-label-secondary);font-family:inherit;font-size:13.5px;font-weight:550;line-height:1.35;cursor:pointer;border-radius:8px 8px 0 0;transition:color .15s ease,background .15s ease,border-color .15s ease}',
  '.dsfct-worktab:hover{color:var(--dsw-alias-label-primary);background:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.05))}',
  '.dsfct-worktab[data-active="true"]{color:var(--dsw-alias-label-primary);border-bottom-color:#4d6bfe}',
  '.dsfct-worktab:focus-visible{outline:2px solid var(--dsw-alias-state-focus,#4d6bfe);outline-offset:-2px}',
  '.dsfct-worktab-icon{display:inline-flex;align-items:center;justify-content:center;opacity:.82}',
  '.dsfct-promptpane{display:flex;flex-direction:column;gap:14px;min-width:0;flex:1 1 auto;min-height:0}',
  '.dsfct-page[data-dsfct-tab="prompts"]{display:flex;flex-direction:column;padding-bottom:18px}',
  '.dsfct-page[data-dsfct-tab="prompts"] .dsfct-shell{flex:1 1 auto;min-height:0}',
  '.dsfct-page[data-dsfct-tab="insights"]{display:flex;flex-direction:column;padding:18px 24px 0;overflow:hidden}',
  '.dsfct-page[data-dsfct-tab="insights"] .dsfct-shell{flex:1 1 auto;min-height:0;max-width:none;gap:10px}',
  '.dsfct-insightpane{flex:1 1 auto;min-height:0;display:flex;flex-direction:column;overflow:hidden}',
  '.dsfct-insightpane > .lc-ov-page{flex:1 1 auto;height:auto;min-height:0}',
  '.dsfct-insightpane .lc-ov-pagehead{padding-top:4px;margin-bottom:12px}',
  '.dsfct-insight-missing{flex:1 1 auto;display:flex;align-items:center;justify-content:center;color:var(--dsw-alias-label-secondary);font-size:13px}',
  '.dsfct-page[data-dsfct-tab="injection"]{display:flex;flex-direction:column;padding:18px 24px 0;overflow:hidden}',
  '.dsfct-page[data-dsfct-tab="injection"] .dsfct-shell{flex:1 1 auto;min-height:0;max-width:none;gap:10px}',
  '.dsfct-injectionpane{flex:1 1 auto;min-height:0;overflow:hidden}',
  '.dsfct-injectionpane > .pi-root{height:100%;min-height:0}',
  '.dsfct-injectionpane .pi-root{padding-bottom:36px}',
  '.dsfct-insightpane .lc-ov-pagecontent{padding-left:0;padding-right:0}',
  '.dsfct-injection-missing{flex:1 1 auto;display:flex;align-items:center;justify-content:center;color:var(--dsw-alias-label-secondary);font-size:13px}',
  '.dsfct-seg{margin-bottom:12px;border:1px solid var(--dsw-alias-border-l1);border-radius:10px;overflow:hidden}',
  '.dsfct-seg-label{font-size:11.5px;font-weight:600;padding:6px 10px;background:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.04));color:var(--dsw-alias-label-secondary);border-bottom:1px solid var(--dsw-alias-border-l1)}',
  '.dsfct-seg-cols{display:grid;grid-template-columns:1fr 1fr;flex:1 1 auto;min-height:0}',
  '@media (max-width:980px){.dsfct-seg-cols{grid-template-columns:1fr}}',
  '.dsfct-seg-col{min-width:0;min-height:0;display:flex;flex-direction:column}',
  '.dsfct-seg-col + .dsfct-seg-col{border-left:1px solid var(--dsw-alias-border-l1)}',
  '@media (max-width:980px){.dsfct-seg-col + .dsfct-seg-col{border-left:none;border-top:1px solid var(--dsw-alias-border-l1)}}',
  '.dsfct-seg-head{flex:none;font-size:11px;font-weight:600;padding:5px 10px;color:var(--dsw-alias-label-tertiary);background:var(--dsw-alias-bg-layer-2,rgba(0,0,0,.025))}',
  '.dsfct-seg-col > .dsfct-pre{flex:1 1 auto;min-height:0;max-height:none}',
  '.dsfct-pre{margin:0;padding:10px 12px;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:12px;line-height:1.55;white-space:pre-wrap;word-break:break-word;overflow-wrap:anywhere;max-height:520px;overflow:auto;color:var(--dsw-alias-label-primary)}',
  '.dsfct-muted{font-size:12.5px;color:var(--dsw-alias-label-tertiary);line-height:1.55}',
  '.dsfct-log-pre{margin:6px 0 0;padding:10px 12px;border-radius:8px;background:var(--dsw-alias-bg-layer-2,rgba(0,0,0,.035));font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:11.5px;line-height:1.5;white-space:pre-wrap;word-break:break-word;max-height:260px;overflow:auto}',
  '.dsfct-overlay{position:fixed;inset:0;z-index:2147483200;display:flex;align-items:center;justify-content:center;background:rgba(10,10,14,.38);backdrop-filter:blur(2px);-webkit-backdrop-filter:blur(2px)}',
  '.dsfct-overlay-box{max-width:min(460px,calc(100vw - 40px));padding:22px 26px;border-radius:14px;background:var(--dsw-alias-bg-layer-1,#fff);color:var(--dsw-alias-label-primary,#1b1b20);box-shadow:0 20px 60px rgba(0,0,0,.32);font-size:14px;line-height:1.65;text-align:center}',
  '.dsfct-overlay-title{font-weight:600;font-size:15px;margin-bottom:6px}',
  '.dsfct-overlay-sub{font-size:12.5px;color:var(--dsw-alias-label-secondary);line-height:1.6}',
  '.dsfct-modal-box{max-width:min(620px,calc(100vw - 40px));max-height:calc(100vh - 80px);overflow:auto;padding:20px 22px;border-radius:14px;background:var(--dsw-alias-bg-layer-1,#fff);color:var(--dsw-alias-label-primary,#1b1b20);box-shadow:0 20px 60px rgba(0,0,0,.32);font-size:13px;line-height:1.6;text-align:left}',
  '.dsfct-modal-title{font-size:15.5px;font-weight:650;margin-bottom:8px}',
  '.dsfct-modal-text{color:var(--dsw-alias-label-primary,#1b1b20);line-height:1.65}',
  '.dsfct-modal-list{margin:10px 0;padding:8px 10px;border-radius:8px;background:var(--dsw-alias-bg-layer-2,rgba(0,0,0,.04));max-height:180px;overflow:auto;font-size:12px;line-height:1.8}',
  '.dsfct-modal-note{font-size:12px;color:var(--dsw-alias-label-secondary);margin:10px 0 14px;line-height:1.6}',
  '.dsfct-modal-actions{display:flex;justify-content:flex-end;gap:8px;flex-wrap:wrap}',
  '.dsfct-btn-primary{background:#4d6bfe;border-color:#4d6bfe;color:#fff}',
  '.dsfct-btn-primary:hover{background:#425ee6}',
  '.dsfct-spinner{display:inline-block;width:14px;height:14px;border:2px solid currentColor;border-right-color:transparent;border-radius:50%;animation:dsfct-spin .8s linear infinite;vertical-align:-2px;margin-right:6px}',
  '@keyframes dsfct-spin{to{transform:rotate(360deg)}}',
  '.dsfct-nav-icon{display:inline-flex;align-items:center;justify-content:center}',
].join('')

function ensureStyle() {
  if (typeof document === 'undefined') return null
  var tag = document.querySelector('style[data-plugin-css="' + STYLE_ID + '"]')
  if (tag === null) {
    tag = document.createElement('style')
    tag.dataset.pluginCss = STYLE_ID
    document.head.append(tag)
  }
  if (tag.textContent !== CSS) tag.textContent = CSS
  return tag
}

function PanelIcon(props) {
  var size = (props && props.size) || 20
  return h('svg', {
    width: size, height: size, viewBox: '0 0 24 24', fill: 'none',
    stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round',
    'aria-hidden': 'true',
  },
    h('path', { d: 'M4 5h9M8.5 3v2M6 5c0 4 3 7 7 9M12 5c0 4-3 7-7 9' }),
    h('path', { d: 'M13 20l4-9 4 9M14.5 17h5' }))
}

function InsightsIcon(props) {
  var size = (props && props.size) || 16
  return h('svg', {
    width: size, height: size, viewBox: '0 0 24 24', fill: 'none',
    stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round',
    'aria-hidden': 'true',
  },
    h('path', { d: 'M4 19V5M4 19h16' }),
    h('path', { d: 'M8 15v-3M12 15V8M16 15v-5M20 15V6' }))
}

function InjectionIcon(props) {
  var size = (props && props.size) || 16
  return h('svg', {
    width: size, height: size, viewBox: '0 0 24 24', fill: 'none',
    stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round',
    'aria-hidden': 'true',
  },
    h('path', { d: 'M4 5.5h16v10H9l-5 4v-14z' }),
    h('path', { d: 'M8 10h8M8 13h5' }))
}

function SidebarIcon() {
  return h('span', { className: 'dsfct-nav-icon' }, h(PanelIcon, { size: 20 }))
}

function api(path, init) {
  var options = Object.assign({ credentials: 'same-origin' }, init || {})
  return fetch(API + path, options).then(function (response) {
    return response.json().catch(function () { return null }).then(function (data) {
      if (!response.ok || (data && data.ok === false)) {
        var message = data && data.error ? data.error : ('HTTP ' + response.status)
        var error = new Error(message)
        error.payload = data
        throw error
      }
      return data || {}
    })
  })
}

function errorText(error) {
  if (error === null || error === undefined) return '未知错误'
  return error.message ? error.message : String(error)
}

function fileKey(location, path) {
  return location + '\u0000' + path
}

function formatBytes(n) {
  var value = Number(n) || 0
  if (value < 1024) return value + ' B'
  if (value < 1024 * 1024) return (value / 1024).toFixed(1) + ' KB'
  return (value / 1024 / 1024).toFixed(2) + ' MB'
}

function stateBadge(state) {
  if (state === 'zh') return { label: '已中文化', tone: 'ok' }
  if (state === 'source') return { label: '原版', tone: '' }
  if (state === 'previous') return { label: '旧版译文', tone: 'warn' }
  if (state === 'changed') return { label: '已变化', tone: 'err' }
  if (state === 'missing') return { label: '缺失', tone: 'err' }
  return { label: '未知', tone: '' }
}

// 草稿阶段使用：未应用修改存放在 draft（location\0path -> 'zh'|'source'），不立即触发退出重启。
function actualDesiredTarget(st) {
  if (!st) return null
  if (st.state === 'zh') return 'zh'
  if (st.state === 'previous') return 'previous'
  if (st.state === 'source') return 'source'
  return null
}

function canToggleState(st) {
  if (!st) return false
  if (st.origin === 'auto' || st.toggleable === false) return false
  if (st.state !== 'zh' && st.state !== 'source' && st.state !== 'previous') return false
  if (st.state === 'source' && st.identical) return false
  return true
}

function effectiveStateOf(st, desired) {
  if (!st) return 'missing'
  if (desired === 'zh') return 'zh'
  if (desired === 'source') return st.state === 'zh' || st.state === 'previous' ? 'source' : st.state
  return st.state
}

function buildDraftChanges(status, draft) {
  var changes = []
  if (!status || !status.groups || !status.groups.official || !draft) return changes
  var files = status.groups.official.files || []
  for (var i = 0; i < files.length; i++) {
    var st = files[i]
    var key = fileKey(st.location, st.path)
    if (!Object.prototype.hasOwnProperty.call(draft, key)) continue
    var target = draft[key]
    if (target !== 'zh' && target !== 'source') continue
    if (!canToggleState(st)) continue
    if (target === actualDesiredTarget(st)) continue
    changes.push({ location: st.location, path: st.path, target: target, label: st.label || st.path })
  }
  return changes
}

// filterFiles 可选：让官方主开关只看核心官方文件（排除选装分类），或只看选装分类本身。
// draft 可选：用尚未应用的草稿覆盖显示状态/计数，使开关与计数即时反映暂存修改。
function groupState(status, groupId, filterFiles, draft) {
  var groups = status && status.groups ? status.groups : null
  var g = groups ? groups[groupId] : null
  if (!g) return null
  var allFiles = g.files || []
  var files = filterFiles ? allFiles.filter(filterFiles) : allFiles
  var effective = []
  for (var ei = 0; ei < files.length; ei++) {
    var f = files[ei]
    var key = fileKey(f.location, f.path)
    var desired = draft && Object.prototype.hasOwnProperty.call(draft, key) ? draft[key] : null
    effective.push({ file: f, state: effectiveStateOf(f, desired) })
  }
  var c = { zh: 0, source: 0, previous: 0, changed: 0, missing: 0 }
  for (var ci = 0; ci < effective.length; ci++) {
    var st = effective[ci].state
    if (Object.prototype.hasOwnProperty.call(c, st)) c[st]++
  }
  var zh = c.zh || 0
  var source = c.source || 0
  var previous = c.previous || 0
  var changed = c.changed || 0
  var missing = c.missing || 0
  var total = zh + source + previous + changed + missing
  var on = total > 0 && zh === total
  var mixed = !on && zh + previous > 0
  // 部分开启时：若已没有可继续中文化的原版/旧版译文（剩下的只是已变化/缺失或译文相同的文件），
  // 点击全局开关应把已中文化的部分还原为原版，而不是徒劳地再次尝试开启。
  var pendingSource = 0
  for (var fi = 0; fi < effective.length; fi++) {
    if (effective[fi].state === 'source' && !effective[fi].file.identical) pendingSource++
  }
  var target = on ? 'source' : (zh > 0 && pendingSource === 0 && previous === 0 ? 'source' : 'zh')
  return {
    total: total,
    counts: c,
    on: on,
    mixed: mixed,
    problem: changed > 0 || missing > 0,
    target: target,
    files: files,
  }
}

function SwitchCard(props) {
  var view = props.view
  var statusLoading = props.statusLoading
  var busy = props.busy
  var desktop = props.desktop
  var onToggle = props.onToggle

  var stateText = '读取状态中…'
  var meta = ''
  var problems = []
  var allMissing = false
  if (!statusLoading && view) {
    var c = view.counts
    var zh = c.zh || 0
    var source = c.source || 0
    var previous = c.previous || 0
    var changed = c.changed || 0
    var missing = c.missing || 0
    allMissing = view.total > 0 && missing === view.total
    if (allMissing) stateText = '未安装'
    else if (view.on) stateText = '已开启'
    else if (view.mixed) stateText = '部分开启'
    else stateText = '已关闭'
    meta = '已中文化 ' + zh + '/' + view.total + ' · 原版 ' + source
    if (previous > 0) meta += ' · 旧版译文 ' + previous
    if (changed > 0) meta += ' · 已变化 ' + changed
    if (missing > 0) meta += ' · 缺失 ' + missing
    problems = (view.files || []).filter(function (f) {
      return f.state === 'changed' || f.state === 'missing' || f.state === 'previous'
    })
  } else if (!statusLoading && !view) {
    stateText = '状态不可用'
  }

  // 已变化/缺失的文件不再让整个开关变灰：点击后由 Host 返回 needsConfirm，由用户决定是否跳过这些文件。
  var disabled = statusLoading || Boolean(busy) || !view || !desktop || allMissing
  return h('div', { className: 'dsfct-card dsfct-switch-card' },
    h('div', { className: 'dsfct-switch-main' },
      h('div', { className: 'dsfct-switch-name' }, props.title),
      h('div', { className: 'dsfct-switch-desc' }, props.desc),
      meta ? h('div', { className: 'dsfct-switch-meta' }, meta) : null,
      problems.length > 0 ? h('div', { className: 'dsfct-switch-meta' },
        problems.slice(0, 12).map(function (f) {
          var badge = stateBadge(f.state)
          return h('div', { key: f.location + ':' + f.path },
            h('span', { className: 'dsfct-badge', 'data-tone': badge.tone }, badge.label),
            h('span', null, f.label || f.path))
        }),
        problems.length > 12 ? h('div', null, '…… 另有 ' + (problems.length - 12) + ' 项') : null) : null,
      props.children || null),
    h('div', { className: 'dsfct-switch-side' },
      h('div', { className: 'dsfct-switch-control' },
        h('div', { className: 'dsfct-switch-state' }, busy === props.groupId ? '执行中…' : stateText),
        h('button', {
          type: 'button',
          role: 'switch',
          className: 'dsfct-toggle',
          'aria-checked': Boolean(view && view.on),
          'aria-label': props.ariaLabel || props.title,
          'data-on': view && view.on ? 'true' : 'false',
          'data-mixed': view && view.mixed && !view.on ? 'true' : 'false',
          disabled: disabled,
          onClick: function () { if (view) onToggle(props.groupId, view.target) },
        }, h('span', { className: 'dsfct-knob' }))),
      props.extraControl || null))
}

function FullText(props) {
  // props: { entry }  entry = {status:'loading'|'ok'|'error', text?, error?}
  if (!props.entry || props.entry.status === 'loading') {
    return h('div', { className: 'dsfct-muted' }, h('span', { className: 'dsfct-spinner' }), '读取中…')
  }
  if (props.entry.status === 'error') {
    return h('div', { className: 'dsfct-error' }, '读取失败：' + props.entry.error)
  }
  var text = props.entry.text || ''
  var shown = text
  var truncated = false
  if (text.length > MAX_FULL_CHARS) {
    shown = text.slice(0, MAX_FULL_CHARS)
    truncated = true
  }
  return h('div', { className: 'dsfct-fulltext' },
    truncated ? h('div', { className: 'dsfct-muted', style: { marginBottom: '8px' } },
      '文件较大（' + formatBytes(text.length) + '），此处显示前 ' + MAX_FULL_CHARS.toLocaleString() + ' 个字符；中英对照页签包含全部实际改动。') : null,
    h('pre', { className: 'dsfct-pre' }, shown))
}

function Browser(props) {
  var catalog = props.catalog
  var status = props.status
  var onToggleFile = props.onToggleFile
  var groups = catalog && catalog.groups ? catalog.groups : []
  var state = React.useState(groups.length > 0 ? groups[0].id : 'official')
  var groupId = state[0]
  var setGroupId = state[1]
  var selState = React.useState('')
  var selectedKey = selState[0]
  var setSelectedKey = selState[1]
  var tabState = React.useState('segments')
  var tab = tabState[0]
  var setTab = tabState[1]
  var fullState = React.useState({})
  var full = fullState[0]
  var setFull = fullState[1]

  var group = null
  for (var gi = 0; gi < groups.length; gi++) {
    if (groups[gi].id === groupId) { group = groups[gi]; break }
  }
  if (!group && groups.length > 0) group = groups[0]
  var categories = group ? group.categories || [] : []
  var flat = []
  for (var ci = 0; ci < categories.length; ci++) {
    var files = categories[ci].files || []
    for (var fi = 0; fi < files.length; fi++) {
      flat.push({ file: files[fi], category: categories[ci] })
    }
  }
  var selected = null
  for (var si = 0; si < flat.length; si++) {
    if (fileKey(flat[si].file.location, flat[si].file.path) === selectedKey) { selected = flat[si]; break }
  }
  if (!selected && flat.length > 0) selected = flat[0]
  var selectedFile = selected ? selected.file : null

  var statusGroup = status && status.groups ? status.groups[groupId] : null
  var fileStatus = null
  if (selectedFile && statusGroup && statusGroup.files) {
    for (var sti = 0; sti < statusGroup.files.length; sti++) {
      if (statusGroup.files[sti].location === selectedFile.location && statusGroup.files[sti].path === selectedFile.path) {
        fileStatus = statusGroup.files[sti]
        break
      }
    }
  }
  var badge = fileStatus ? stateBadge(fileStatus.state) : null

  function loadFull(side) {
    if (!selectedFile) return
    var key = fileKey(selectedFile.location, selectedFile.path) + '\u0000' + side
    if (full[key] && full[key].status === 'ok') return
    setFull(function (prev) {
      var next = Object.assign({}, prev)
      next[key] = { status: 'loading' }
      return next
    })
    var url = API + '/content?location=' + encodeURIComponent(selectedFile.location) +
      '&path=' + encodeURIComponent(selectedFile.path) + '&side=' + encodeURIComponent(side)
    fetch(url, { credentials: 'same-origin' }).then(function (r) {
      return r.json().catch(function () { return null })
    }).then(function (data) {
      setFull(function (prev) {
        var next = Object.assign({}, prev)
        if (data && data.ok) next[key] = { status: 'ok', text: data.text || '' }
        else next[key] = { status: 'error', error: (data && data.error) || '读取失败' }
        return next
      })
    }, function (err) {
      setFull(function (prev) {
        var next = Object.assign({}, prev)
        next[key] = { status: 'error', error: errorText(err) }
        return next
      })
    })
  }

  function pickTab(next) {
    setTab(next)
    if (next === 'source' || next === 'zh') loadFull(next)
  }

  var tabs = [
    { id: 'segments', label: '中英对照' },
    { id: 'source', label: '完整原文' },
    { id: 'zh', label: '完整译文' },
  ]

  var detail = null
  if (selectedFile) {
    var fullKey = fileKey(selectedFile.location, selectedFile.path) + '\u0000' + tab
    var detailBody = null
    if (tab === 'segments') {
      var segments = selectedFile.segments || []
      detailBody = segments.length === 0
        ? h('div', { className: 'dsfct-muted' }, '该文件没有记录到改动片段。')
        : segments.map(function (seg, index) {
            return h('div', { className: 'dsfct-seg', key: index },
              h('div', { className: 'dsfct-seg-label' }, '改动' + (seg.label ? ' · ' + seg.label : '')),
              h('div', { className: 'dsfct-seg-cols' },
                h('div', { className: 'dsfct-seg-col' },
                  h('div', { className: 'dsfct-seg-head' }, '原版'),
                  h('pre', { className: 'dsfct-pre' }, seg.old)),
                h('div', { className: 'dsfct-seg-col' },
                  h('div', { className: 'dsfct-seg-head' }, '中文译文'),
                  h('pre', { className: 'dsfct-pre' }, seg.new))))
          })
    } else {
      detailBody = h(FullText, { entry: full[fullKey] })
    }
    detail = h('div', { className: 'dsfct-pane dsfct-detail' },
      h('div', { className: 'dsfct-detail-head' },
        h('div', { className: 'dsfct-detail-title' }, selectedFile.label || selectedFile.path),
        badge ? h('span', { className: 'dsfct-badge', 'data-tone': badge.tone }, badge.label) : null),
      h('div', { className: 'dsfct-detail-path' }, selectedFile.location + ': ' + selectedFile.path),
      h('div', { className: 'dsfct-detail-meta' },
        '原版 ' + formatBytes(selectedFile.sourceSize) + ' → 中文 ' + formatBytes(selectedFile.zhSize) +
        ' · 改动片段 ' + (selectedFile.segments ? selectedFile.segments.length : 0) + ' 处'),
      h('div', { className: 'dsfct-tabs' }, tabs.map(function (t) {
        return h('button', {
          type: 'button', key: t.id, className: 'dsfct-tab',
          'data-active': tab === t.id ? 'true' : 'false',
          onClick: function () { pickTab(t.id) },
        }, t.label)
      })),
      h('div', { className: 'dsfct-detail-body' }, detailBody))
  } else {
    detail = h('div', { className: 'dsfct-pane dsfct-detail' },
      h('div', { className: 'dsfct-muted' }, '该分组暂无可展示的内容。'))
  }

  return h('div', { className: 'dsfct-browser' },
    h('div', { className: 'dsfct-pane' },
      h('div', { className: 'dsfct-tabs', style: { padding: '10px 10px 0', marginBottom: '2px' } },
        groups.map(function (g) {
          var gCount = 0
          ;(g.categories || []).forEach(function (c) { gCount += (c.files || []).length })
          return h('button', {
            type: 'button', key: g.id, className: 'dsfct-tab',
            'data-active': group && group.id === g.id ? 'true' : 'false',
            onClick: function () { setGroupId(g.id); setSelectedKey(''); setTab('segments') },
          }, g.label + ' (' + gCount + ')')
        })),
      h('div', { className: 'dsfct-tree' },
        categories.map(function (category) {
          var cfiles = category.files || []
          if (cfiles.length === 0) return null
          return h(React.Fragment, { key: category.id },
            h('div', { className: 'dsfct-cat' }, category.label + ' · ' + cfiles.length),
            cfiles.map(function (file) {
              var key = fileKey(file.location, file.path)
              var active = selectedFile && selectedFile.location === file.location && selectedFile.path === file.path
              var st = null
              if (statusGroup && statusGroup.files) {
                for (var i = 0; i < statusGroup.files.length; i++) {
                  if (statusGroup.files[i].location === file.location && statusGroup.files[i].path === file.path) { st = statusGroup.files[i]; break }
                }
              }
              var d = st && Object.prototype.hasOwnProperty.call(props.draft || {}, key) ? props.draft[key] : null
              var actualTarget = actualDesiredTarget(st)
              var draftActive = Boolean(d && d !== actualTarget)
              var effective = st ? effectiveStateOf(st, d) : 'missing'
              var b = st ? stateBadge(effective) : null
              // 每一个官方提示词自己的开关：先写入草稿，确认后统一“应用并重启”；不再逐项立即重启。
              var checked = Boolean(st && effective === 'zh')
              // 自动检测并翻译写入的第三方说明由自动开关统一管理，不提供旧的硬编码单独开关。
              var autoManaged = Boolean(st && (st.origin === 'auto' || st.toggleable === false))
              var rowDisabled = Boolean(props.statusLoading) || Boolean(props.busy) || props.desktop === false || !st || !canToggleState(st)
              var toggleTitle = draftActive ? '待应用：当前选择为“' + (checked ? '开启' : '关闭') + '”，点击继续切换；确认后点“应用并重启”生效'
                : !st ? '状态未知'
                : st.state === 'changed' ? '该提示词已变化（与内置原版、译文都不一致），无法单独切换'
                : st.state === 'missing' ? '该提示词文件缺失，无法单独切换'
                : st.state === 'source' && st.identical ? '内置译文与原版相同，无需切换'
                : st.state === 'zh' ? '点击暂存关闭这一项（还原为原版）'
                : st.state === 'previous' ? '旧版译文，点击暂存更新为最新中文'
                : '点击暂存开启这一项（中文化）'
              var rowSwitch = autoManaged
                ? h('span', { className: 'dsfct-readonly-tag', title: '由“自动检测并翻译”统一管理，不再提供旧的硬编码单独开关' }, '自动管理')
                : h('button', {
                    type: 'button', role: 'switch', className: 'dsfct-toggle dsfct-file-toggle',
                    'aria-checked': checked, 'aria-label': '单独切换：' + (file.label || file.path),
                    'data-on': checked ? 'true' : 'false', disabled: rowDisabled, title: toggleTitle,
                    onClick: function (ev) { ev.stopPropagation(); if (onToggleFile && st) onToggleFile(file, st) },
                  }, h('span', { className: 'dsfct-knob' }))
              return h('div', {
                key: key, className: 'dsfct-file-row',
                'data-active': active ? 'true' : 'false',
              },
                h('button', {
                  type: 'button', className: 'dsfct-file',
                  onClick: function () { setSelectedKey(key); setTab('segments') },
                },
                  h('div', { className: 'dsfct-file-label' }, file.label || file.path),
                  h('div', { className: 'dsfct-file-sub' },
                    (b ? b.label + ' · ' : '') + (draftActive ? '待应用 · ' : '') + file.location + ' · 片段 ' + (file.segments ? file.segments.length : 0))),
                rowSwitch)
            }))
        }))),
    detail)
}

function PromptManagerPage(slotProps) {
  var activeTabState = React.useState('prompts')
  var activeTab = activeTabState[0]
  var setActiveTab = activeTabState[1]
  var statusState = React.useState(null)
  var status = statusState[0]
  var setStatus = statusState[1]
  var loadingState = React.useState(true)
  var statusLoading = loadingState[0]
  var setStatusLoading = loadingState[1]
  var statusErrState = React.useState('')
  var statusError = statusErrState[0]
  var setStatusError = statusErrState[1]
  var catalogState = React.useState(null)
  var catalog = catalogState[0]
  var setCatalog = catalogState[1]
  var catalogErrState = React.useState('')
  var catalogError = catalogErrState[0]
  var setCatalogError = catalogErrState[1]
  var errState = React.useState('')
  var error = errState[0]
  var setError = errState[1]
  var noticeState = React.useState('')
  var notice = noticeState[0]
  var setNotice = noticeState[1]
  var busyState = React.useState('')
  var busy = busyState[0]
  var setBusy = busyState[1]
  var exitState = React.useState(null)
  var exiting = exitState[0]
  var setExiting = exitState[1]
  var logState = React.useState(null)
  var logData = logState[0]
  var setLogData = logState[1]
  var logErrState = React.useState('')
  var logError = logErrState[0]
  var setLogError = logErrState[1]
  var logOpenState = React.useState(false)
  var logOpen = logOpenState[0]
  var setLogOpen = logOpenState[1]
  var confirmState = React.useState(null)
  var confirmData = confirmState[0]
  var setConfirmData = confirmState[1]
  var pollState = React.useState(false)
  var autoPoll = pollState[0]
  var setAutoPoll = pollState[1]
  var draftState = React.useState({})
  var draft = draftState[0]
  var setDraft = draftState[1]
  var autoDraftState = React.useState(null)
  var autoDraft = autoDraftState[0]
  var setAutoDraft = autoDraftState[1]
  var aliveRef = React.useRef(true)
  var timersRef = React.useRef([])

  React.useEffect(function () {
    aliveRef.current = true
    return function () {
      aliveRef.current = false
      timersRef.current.forEach(function (t) { window.clearTimeout(t) })
      timersRef.current = []
    }
  }, [])

  function refreshStatus(quiet) {
    if (quiet !== true) setStatusLoading(true)
    setStatusError('')
    api('/status').then(function (data) {
      if (!aliveRef.current) return
      setStatus(data)
      setStatusLoading(false)
    }, function (err) {
      if (!aliveRef.current) return
      // 后台轮询失败（例如 DSH 正在退出重启）时保留上一次状态，等待页面重连或下一次轮询。
      if (quiet === true) return
      setStatus(null)
      setStatusLoading(false)
      setStatusError(errorText(err))
    })
  }

  function loadCatalog() {
    setCatalogError('')
    api('/catalog').then(function (data) {
      if (!aliveRef.current) return
      setCatalog(data.catalog)
    }, function (err) {
      if (!aliveRef.current) return
      setCatalogError(errorText(err))
    })
  }

  function refreshLog() {
    setLogError('')
    api('/log').then(function (data) {
      if (!aliveRef.current) return
      setLogData(data)
    }, function (err) {
      if (!aliveRef.current) return
      setLogError(errorText(err))
    })
  }

  React.useEffect(function () {
    refreshStatus()
    loadCatalog()
    refreshLog()
  }, [])

  function clearDraft() {
    setDraft({})
    setAutoDraft(null)
  }

  function sendApply(payload, busyKey, exitInfo, options) {
    if (busy || statusLoading) return
    if (!status || !status.desktop) {
      setError('仅支持 DeepSeek Harness 桌面版（当前环境无法自动退出 DSH）。')
      return
    }
    var clearOnSuccess = Boolean(options && options.clearDraft)
    var pollAfter = Boolean(options && options.autoPoll)
    setBusy(busyKey)
    setError('')
    setNotice('')
    api('/apply', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
    }).then(function (data) {
      if (!aliveRef.current) return
      setBusy('')
      if (data.needsConfirm) {
        // 有已变化/缺失的文件：先不退出，弹窗让用户确认是否跳过它们。
        setConfirmData(data)
        return
      }
      if (data.already) {
        setNotice(data.message || '无需更改。')
        if (clearOnSuccess) clearDraft()
        refreshStatus()
        return
      }
      if (clearOnSuccess) clearDraft()
      if (pollAfter) setAutoPoll(true)
      setExiting(exitInfo)
      var t1 = window.setTimeout(function () { if (aliveRef.current) refreshStatus(true) }, 4000)
      var t2 = window.setTimeout(function () {
        if (!aliveRef.current) return
        setExiting(null)
        setError('等待 DSH 退出超时。请展开“最近执行日志”查看助手的输出，或手动重启 DSH。')
        refreshStatus()
        refreshLog()
      }, 25000)
      timersRef.current.push(t1, t2)
    }, function (err) {
      if (!aliveRef.current) return
      setBusy('')
      setError(errorText(err))
    })
  }

  // 官方主开关 / 选装主开关：只修改本地草稿，不立即发起退出重启。
  function handleToggle(group, target) {
    if (busy || statusLoading || !desktop) return
    if (group !== 'official' && group !== OPTIONAL_OFFICIAL_CATEGORY) return
    var files = status && status.groups && status.groups.official && Array.isArray(status.groups.official.files) ? status.groups.official.files : []
    var scoped = files.filter(function (f) {
      return group === OPTIONAL_OFFICIAL_CATEGORY ? f.category === OPTIONAL_OFFICIAL_CATEGORY : f.category !== OPTIONAL_OFFICIAL_CATEGORY
    })
    setDraft(function (prev) {
      var next = Object.assign({}, prev)
      for (var i = 0; i < scoped.length; i++) {
        var st = scoped[i]
        if (!canToggleState(st)) continue
        var key = fileKey(st.location, st.path)
        var actual = actualDesiredTarget(st)
        if (target === actual) delete next[key]
        else next[key] = target
      }
      return next
    })
    setError('')
    setNotice('')
  }

  // 单个官方提示词开关：同样只暂存在草稿中，可连续修改多项后一次提交或取消。
  function handleToggleFile(file, st) {
    if (busy || statusLoading || !desktop) return
    if (!canToggleState(st)) return
    var key = fileKey(file.location, file.path)
    var actual = actualDesiredTarget(st)
    setDraft(function (prev) {
      var next = Object.assign({}, prev)
      var current = Object.prototype.hasOwnProperty.call(prev, key) ? prev[key] : actual
      var target = current === 'zh' ? 'source' : 'zh'
      if (target === actual) delete next[key]
      else next[key] = target
      return next
    })
    setError('')
    setNotice('')
  }

  // 自动检测并翻译开关也先暂存；应用时与其它开关一起提交。
  function handleAutoDraftToggle() {
    if (busy || statusLoading || !desktop || !auto || autoActive) return
    var actual = Boolean(auto && auto.enabled)
    var current = autoDraft === null || autoDraft === actual ? actual : autoDraft
    var next = !current
    setAutoDraft(next === actual ? null : next)
    setError('')
    setNotice('')
  }

  function confirmApply() {
    if (!confirmData || busy) return
    var c = confirmData
    setConfirmData(null)
    var payload = { group: c.group, target: c.target, skipChanged: true }
    if (c.category) payload.category = c.category
    sendApply(payload, c.category || c.group, { kind: 'group', group: c.group, category: c.category || null, target: c.target })
  }

  function cancelDraft() {
    if (busy) return
    clearDraft()
    setConfirmData(null)
    setError('')
    setNotice('已取消未应用的修改，所有开关已恢复为当前生效状态。')
  }

  // 仅自动检测并翻译发生改变时沿用原有后台任务流程（开启后扫描翻译；关闭时还原自动译文并重启）。
  function applyAutoOnly(enabled) {
    if (busy || statusLoading) return
    if (!status || !status.desktop) {
      setError('仅支持 DeepSeek Harness 桌面版（当前环境无法自动退出 DSH）。')
      return
    }
    var next = enabled === true
    setBusy('auto')
    setError('')
    setNotice('')
    api('/auto', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ enabled: next }),
    }).then(function (data) {
      if (!aliveRef.current) return
      setBusy('')
      setAutoDraft(null)
      setAutoPoll(true)
      setNotice(data.message || (next ? '已开启自动检测并翻译。' : '已关闭自动检测并翻译。'))
      refreshStatus(true)
      var t1 = window.setTimeout(function () { if (aliveRef.current) refreshStatus(true) }, 600)
      var t2 = window.setTimeout(function () { if (aliveRef.current) setAutoPoll(false) }, 9000)
      timersRef.current.push(t1, t2)
    }, function (err) {
      if (!aliveRef.current) return
      setBusy('')
      setError(errorText(err))
    })
  }

  // “应用并重启”：把草稿中的多项官方开关修改与可选的自动翻译切换一次性提交，只退出并重启一次。
  function applyDraft() {
    if (busy || statusLoading) return
    if (!status || !status.desktop) {
      setError('仅支持 DeepSeek Harness 桌面版（当前环境无法自动退出 DSH）。')
      return
    }
    var changes = buildDraftChanges(status, draft)
    var actualAuto = Boolean(status && status.auto && status.auto.enabled)
    var autoChange = autoDraft !== null && autoDraft !== actualAuto
    if (changes.length === 0 && !autoChange) {
      clearDraft()
      return
    }
    if (changes.length === 0) {
      applyAutoOnly(autoDraft)
      return
    }
    var payload = { changes: changes.map(function (c) { return { location: c.location, path: c.path, target: c.target } }) }
    if (autoChange) payload.autoTranslate = autoDraft
    sendApply(payload, 'batch', { kind: 'batch', count: changes.length, auto: autoChange ? autoDraft : null }, { clearDraft: true, autoPoll: autoChange === true })
  }

  var officialView = groupState(status, 'official', function (f) { return f.category !== OPTIONAL_OFFICIAL_CATEGORY }, draft)
  var optionalView = groupState(status, 'official', function (f) { return f.category === OPTIONAL_OFFICIAL_CATEGORY }, draft)
  var desktop = Boolean(status && status.desktop)
  var readOnlyNpm = Boolean(status && status.runtimeLayout === 'npm')
  var auto = status && status.auto ? status.auto : null
  var autoOn = Boolean(auto && auto.enabled)
  var autoState = auto && auto.state ? auto.state : { phase: 'off' }
  var autoPhase = autoState.phase || 'off'
  var autoActive = autoPhase === 'scanning' || autoPhase === 'translating' || autoPhase === 'applying' || autoPhase === 'restoring'
  var autoSig = status && status.auto ? [status.auto.enabled ? '1' : '0', status.auto.appliedFiles || 0, status.auto.appliedItems || 0].join(':') : ''
  var autoStatusText = auto ? (autoOn ? '已开启' : '已关闭') : '读取中…'
  if (autoPhase === 'scanning') autoStatusText = '正在检测…'
  else if (autoPhase === 'translating') autoStatusText = '正在翻译…'
  else if (autoPhase === 'applying') autoStatusText = '正在应用并重启…'
  else if (autoPhase === 'restoring') autoStatusText = '正在还原并重启…'
  else if (autoPhase === 'error') autoStatusText = autoOn ? '部分未完成' : '已关闭'
  var autoPending = autoDraft !== null && autoDraft !== autoOn
  var autoDisplayOn = autoPending ? autoDraft : autoOn

  // 自动翻译进行中（或刚点完自动开关）时轮询状态；quiet=true 不会把主界面切成“读取状态中…”。
  React.useEffect(function () {
    if (!autoActive && !autoPoll) return undefined
    var timer = window.setInterval(function () {
      if (aliveRef.current) refreshStatus(true)
    }, 1500)
    return function () { window.clearInterval(timer) }
  }, [autoActive, autoPoll])

  // 自动译文数量变化（新应用或已还原/清理）时重新读取动态内容清单，让第三方条目及时出现或消失。
  var lastCatalogSigRef = React.useRef(null)
  React.useEffect(function () {
    if (!autoSig) return
    if (lastCatalogSigRef.current === null) { lastCatalogSigRef.current = autoSig; return }
    if (lastCatalogSigRef.current === autoSig) return
    lastCatalogSigRef.current = autoSig
    loadCatalog()
  }, [autoSig])

  var autoInfo = null
  if (auto) {
    var autoCounts = '已应用 ' + (auto.appliedItems || 0) + ' 条（' + (auto.appliedFiles || 0) + ' 个文件） · 已缓存 ' + (auto.translatedSegments || 0) + ' 个片段'
    if (auto.failedSegments > 0) autoCounts += ' · 失败 ' + auto.failedSegments
    autoInfo = h('div', { className: 'dsfct-auto-info' },
      h('div', null, '自动检测并翻译：' + (autoOn ? '已开启' : '已关闭') + ' · ' + autoCounts),
      autoState.message ? h('div', { className: 'dsfct-auto-msg', 'data-tone': autoPhase === 'error' ? 'err' : '' }, autoState.message) : null,
      (!autoOn && auto.cached && !autoActive) ? h('div', { className: 'dsfct-auto-msg' }, '译文缓存已保留；重新开启后可直接复用，无需再次联网翻译。') : null)
  }

  // 第三方插件说明统一由自动检测并翻译接管：不再渲染“第三方插件说明中文化”总开关，也不再列出旧的硬编码第三方开关。
  var autoCard = h('div', { className: 'dsfct-card dsfct-switch-card' },
    h('div', { className: 'dsfct-switch-main' },
      h('div', { className: 'dsfct-switch-name' }, '自动检测并翻译'),
      h('div', { className: 'dsfct-switch-desc' }, '统一接管所有第三方插件说明：开启后检测当前已安装第三方插件的说明文本（包括旧版内置精翻覆盖的 dsh-pet、billion-context、dsh-win-pwsh7 等），自动翻译为中文并应用；旧的分插件硬编码开关已全部移除。关闭时还原由自动翻译修改的文件，并保留译文缓存。'),
      autoInfo),
    h('div', { className: 'dsfct-switch-side' },
      h('div', { className: 'dsfct-switch-control' },
        h('div', { className: 'dsfct-switch-state' }, busy === 'auto' ? '执行中…' : autoPending ? ('待应用：' + (autoDraft ? '开启' : '关闭')) : autoStatusText),
        h('button', {
          type: 'button', role: 'switch', className: 'dsfct-toggle',
          'aria-checked': autoDisplayOn,
          'aria-label': '自动检测并翻译',
          'data-on': autoDisplayOn ? 'true' : 'false',
          disabled: statusLoading || Boolean(busy) || !desktop || !auto || autoActive,
          title: '统一管理所有第三方插件说明的自动检测、翻译与应用；先暂存，点“应用并重启”后生效；关闭时会还原自动译文（保留译文缓存）。',
          onClick: handleAutoDraftToggle,
        }, h('span', { className: 'dsfct-knob' })))))

  var officialCard = h(SwitchCard, {
    groupId: 'official',
    title: '官方提示词中文化',
    desc: readOnlyNpm
      ? '官方初始系统提示词、动态上下文注入、工具信息与技能说明（DSH 0.4.1-alpha.1 测试版读取官方 npm 包树，仅只读校验）。不含选装的子智能体工具与连接器，它们在旁边有独立的“全部开启”开关。'
      : '官方初始系统提示词、动态上下文注入、工具信息与技能说明（app.asar 内的官方包）。不含选装的子智能体工具与连接器，它们在旁边有独立的“全部开启”开关。',
    view: officialView, statusLoading: statusLoading, busy: busy, desktop: desktop, onToggle: handleToggle,
  })
  var optionalCard = optionalView && optionalView.total > 0 ? h(SwitchCard, {
    groupId: OPTIONAL_OFFICIAL_CATEGORY,
    title: '子智能体工具与连接器',
    ariaLabel: '子智能体工具与连接器 · 全部开启',
    desc: '选装的官方插件：子智能体工具，以及 Linear、Notion、腾讯文档、飞书等连接器。仅在对应插件已安装时生效；不计入旁边“官方提示词中文化”的计数，这里用独立的“全部开启”开关统一管理。',
    view: optionalView, statusLoading: statusLoading, busy: busy, desktop: desktop, onToggle: handleToggle,
  }) : null

  // 测试版布局：把官方提示词、子智能体工具与连接器、自动检测并翻译、说明四个区块放进同一行。
  var infoCard = readOnlyNpm
    ? h('div', { className: 'dsfct-card dsfct-info' },
      '当前是 DSH 0.4.1-alpha.1 的 npm 运行时测试版：官方提示词按冻结数据代逐项只读校验，不能在此运行时内改写官方 npm 包或 app.asar；官方提示词开关与需要退出重启的自动翻译暂不可用。提示词注入（默认全部关闭，按需热设置）、上下文洞察、语言统计与设置仍可使用。需要完整提示词中文化与第三方自动翻译应用时，请使用 0.4.1-alpha.1 桌面安装程序或正式版桌面插件。')
    : h('div', { className: 'dsfct-card dsfct-info' },
      '先修改任意多个开关，再点“应用并重启”一次提交；点“取消”会撤销所有未应用的修改。应用时 DSH 退出，助手在退出后统一校验并替换（替换前自动备份到 ~/.dsh/dsh-cot-cn-constraint/backups），完成后自动重启一次。官方主开关只覆盖核心提示词，选装的“子智能体工具与连接器”使用自己的“全部开启”开关；下方内容清单里每个官方提示词也都有自己的开关。第三方插件说明不再提供旧的分插件硬编码开关，统一由“自动检测并翻译”接管：开启后自动检测并翻译当前已安装第三方插件的说明，关闭时还原自动译文并保留缓存。重启后请新建会话以加载新的系统提示词。')
  var topGrid = h('div', { className: 'dsfct-topgrid', 'data-dsfct-topgrid': 'true' },
    officialCard, optionalCard, autoCard, infoCard)

  var pendingChanges = buildDraftChanges(status, draft)
  var autoChangePending = autoDraft !== null && autoDraft !== autoOn
  var pendingTotal = pendingChanges.length + (autoChangePending ? 1 : 0)
  var draftBar = pendingTotal > 0 ? h('div', { className: 'dsfct-draftbar', role: 'region', 'aria-label': '未应用的开关修改' },
    h('div', { className: 'dsfct-draftbar-text' },
      h('strong', null, '有 ' + pendingTotal + ' 项修改尚未应用'),
      h('div', { className: 'dsfct-draftbar-sub' }, '可继续调整多个开关；确认后一次应用并重启，或取消恢复为当前生效状态。')),
    h('div', { className: 'dsfct-draftbar-actions' },
      h('button', { type: 'button', className: 'dsfct-btn', disabled: Boolean(busy) || statusLoading, onClick: cancelDraft }, '取消'),
      h('button', { type: 'button', className: 'dsfct-btn dsfct-btn-primary', disabled: Boolean(busy) || statusLoading, onClick: applyDraft }, busy ? '正在应用…' : '应用并重启'))) : null

  var logBlock = null
  if (logOpen) {
    var result = logData ? logData.result : null
    var resultLine = '还没有执行记录。'
    if (result) {
      resultLine = '最近执行：' + (result.at || '') + ' · ' + (result.group || '') + ' → ' + (result.target || '') +
        (result.operation && result.operation !== 'set' ? ' · ' + result.operation : '') +
        ' · 退出码 ' + result.exitCode + ' · ' + (result.relaunched ? '已重新启动 DSH' : '未重新启动 DSH') +
        (result.relaunchError ? '（重启失败：' + result.relaunchError + '）' : '')
    }
    logBlock = h('div', null,
      logError ? h('div', { className: 'dsfct-error' }, '读取日志失败：' + logError) : null,
      h('div', { className: 'dsfct-muted' }, resultLine),
      result && result.output ? h('pre', { className: 'dsfct-log-pre' }, result.output) : null,
      h('div', { className: 'dsfct-muted', style: { marginTop: '10px' } },
        'PowerShell / apply.mjs 日志（' + (logData && logData.stateDir ? logData.stateDir : '') + '）：'),
      h('pre', { className: 'dsfct-log-pre' }, (logData && logData.log) || '（暂无日志）'))
  }

  var overlay = null
  var overlayInfo = exiting
  if (!overlayInfo && (autoPhase === 'applying' || autoPhase === 'restoring')) {
    overlayInfo = { kind: 'auto', operation: autoPhase }
  }
  if (overlayInfo) {
    var overlayTitle = '正在退出 DSH 并执行文件校验与替换…'
    var overlaySub = 'PowerShell 会在 DSH 退出后校验并' + (overlayInfo.target === 'source' ? '还原' : '替换') + '文件，完成后自动重新启动 DSH。'
    if (overlayInfo.kind === 'single') {
      overlayTitle = '正在退出 DSH 并切换该提示词…'
      overlaySub = '将把「' + overlayInfo.label + '」' + (overlayInfo.target === 'source' ? '还原为原版' : '中文化') + '；替换前自动备份，完成后自动重新启动 DSH。'
    } else if (overlayInfo.kind === 'batch') {
      overlayTitle = '正在退出 DSH 并应用 ' + overlayInfo.count + ' 项修改…'
      var autoNote = ''
      if (overlayInfo.auto === true) autoNote = '；同时开启自动检测并翻译（重启后自动翻译将接管所有第三方插件说明，翻译并应用完成后可能需要再次重启）'
      else if (overlayInfo.auto === false) autoNote = '；同时关闭自动检测并翻译，并还原由自动翻译修改的第三方插件文件'
      overlaySub = '助手会将所有已确认的开关修改一次应用' + autoNote + '；替换前自动备份，完成后自动重新启动 DSH。'
    } else if (overlayInfo.kind === 'auto') {
      if (overlayInfo.operation === 'restoring') {
        overlayTitle = '正在退出 DSH 并还原自动译文…'
        overlaySub = '助手会还原由自动翻译修改的第三方插件文件，完成后自动重新启动 DSH。'
      } else {
        overlayTitle = '自动译文已准备好，正在退出 DSH 并应用…'
        overlaySub = '助手会将自动译文写入对应的第三方插件文件（写入前备份原文），完成后自动重新启动 DSH。'
      }
    }
    overlay = h('div', { className: 'dsfct-overlay' },
      h('div', { className: 'dsfct-overlay-box' },
        h('div', { className: 'dsfct-overlay-title' }, overlayTitle),
        h('div', { className: 'dsfct-overlay-sub' }, overlaySub)))
    if (createPortal && typeof document !== 'undefined') overlay = createPortal(overlay, document.body)
  }

  var modal = null
  if (confirmData) {
    var cd = confirmData
    var verb = cd.target === 'zh' ? '中文化' : '还原为原版'
    var skipList = cd.skippedFiles || []
    modal = h('div', { className: 'dsfct-overlay', role: 'dialog', 'aria-modal': 'true', 'aria-label': '跳过不一致文件确认' },
      h('div', { className: 'dsfct-modal-box' },
        h('div', { className: 'dsfct-modal-title' }, cd.target === 'zh' ? '部分提示词与内置中文版不一致' : '部分提示词已被修改或缺失'),
        h('div', { className: 'dsfct-modal-text' },
          '检测到 ' + cd.skipCount + ' 个文件与内置数据不一致（已变化 ' + (cd.skippedChanged || 0) + '，缺失 ' + (cd.skippedMissing || 0) + '）。是否跳过这些文件，将其余 ' + cd.applyCount + ' 个文件' + verb + '？'),
        h('div', { className: 'dsfct-modal-list' },
          skipList.slice(0, 100).map(function (f) {
            var fb = stateBadge(f.state)
            return h('div', { key: f.location + ':' + f.path },
              h('span', { className: 'dsfct-badge', 'data-tone': fb.tone }, fb.label),
              h('span', null, f.label || f.path))
          }),
          skipList.length > 100 ? h('div', null, '…… 另有 ' + (skipList.length - 100) + ' 项') : null),
        h('div', { className: 'dsfct-modal-note' },
          '被跳过的文件会原样保留，不会写入；其余文件应用后，全局开关会处于“部分开启”状态。之后可更新插件数据，或在下方内容清单中用每个提示词自己的开关逐项处理。'),
        h('div', { className: 'dsfct-modal-actions' },
          h('button', {
            type: 'button', className: 'dsfct-btn', disabled: Boolean(busy),
            onClick: function () { setConfirmData(null); setNotice('已取消：没有修改任何文件。') },
          }, '取消'),
          h('button', {
            type: 'button', className: 'dsfct-btn dsfct-btn-primary', disabled: Boolean(busy),
            onClick: confirmApply,
          }, '跳过这些文件并继续' + verb))))
    if (createPortal && typeof document !== 'undefined') modal = createPortal(modal, document.body)
  }

  var isInsights = activeTab === 'insights'
  var isInjection = activeTab === 'injection'
  var workTabs = h('div', { className: 'dsfct-worktabs', role: 'tablist', 'aria-label': '思维链管理' },
    h('button', {
      type: 'button', role: 'tab', id: 'dsfct-worktab-prompts', 'aria-selected': activeTab === 'prompts', 'aria-controls': 'dsfct-workpanel-prompts',
      tabIndex: activeTab === 'prompts' ? 0 : -1, className: 'dsfct-worktab', 'data-active': activeTab === 'prompts' ? 'true' : 'false',
      onClick: function () { setActiveTab('prompts') },
    },
      h('span', { className: 'dsfct-worktab-icon' }, h(PanelIcon, { size: 16 })),
      '提示词管理'),
    h('button', {
      type: 'button', role: 'tab', id: 'dsfct-worktab-injection', 'aria-selected': isInjection, 'aria-controls': 'dsfct-workpanel-injection',
      tabIndex: isInjection ? 0 : -1, className: 'dsfct-worktab', 'data-active': isInjection ? 'true' : 'false',
      onClick: function () { setActiveTab('injection') },
    },
      h('span', { className: 'dsfct-worktab-icon' }, h(InjectionIcon, { size: 16 })),
      '提示词注入'),
    h('button', {
      type: 'button', role: 'tab', id: 'dsfct-worktab-insights', 'aria-selected': isInsights, 'aria-controls': 'dsfct-workpanel-insights',
      tabIndex: isInsights ? 0 : -1, className: 'dsfct-worktab', 'data-active': isInsights ? 'true' : 'false',
      onClick: function () { setActiveTab('insights') },
    },
      h('span', { className: 'dsfct-worktab-icon' }, h(InsightsIcon, { size: 16 })),
      '上下文洞察'))

  var promptPane = h('div', {
    className: 'dsfct-promptpane', role: 'tabpanel', id: 'dsfct-workpanel-prompts', 'aria-labelledby': 'dsfct-worktab-prompts',
  },
    statusError ? h('div', { className: 'dsfct-error' }, '读取状态失败：' + statusError) : null,
    !statusLoading && status && !desktop ? h('div', { className: 'dsfct-error' },
      readOnlyNpm
        ? '当前以 DSH 0.4.1-alpha.1 的 npm 运行时启动（测试版只读模式）：官方提示词仅只读识别，官方提示词开关与需要重启的自动翻译暂不可用；提示词注入、上下文洞察、语言统计等仍可使用。完整中文化与自动翻译应用请使用正式版桌面安装包。'
        : '当前不是 DeepSeek Harness 桌面版（或无法识别主进程），开关已被禁用；仍可浏览内容清单。') : null,
    error ? h('div', { className: 'dsfct-error' }, error) : null,
    notice ? h('div', { className: 'dsfct-notice' }, notice) : null,
    topGrid,
    draftBar,
    catalogError ? h('div', { className: 'dsfct-error' }, '读取内容清单失败：' + catalogError) : null,
    catalog ? h(Browser, { catalog: catalog, status: status, onToggleFile: handleToggleFile, statusLoading: statusLoading, busy: busy, desktop: desktop, draft: draft }) : h('div', { className: 'dsfct-card dsfct-muted' }, '正在加载内容清单…'),
    h('div', { className: 'dsfct-card' },
      h('button', {
        type: 'button', className: 'dsfct-btn',
        onClick: function () { var next = !logOpen; setLogOpen(next); if (next) refreshLog() },
      }, logOpen ? '收起最近执行日志' : '查看最近执行日志'),
      logBlock))

  var insightPane = h('div', {
    className: 'dsfct-insightpane', role: 'tabpanel', id: 'dsfct-workpanel-insights', 'aria-labelledby': 'dsfct-worktab-insights',
  }, ContextInsights
    ? h(ContextInsights, slotProps || {})
    : h('div', { className: 'dsfct-insight-missing' }, '上下文洞察暂时不可用，请重新加载插件。'))

  var injectionPane = h('div', {
    className: 'dsfct-injectionpane', role: 'tabpanel', id: 'dsfct-workpanel-injection', 'aria-labelledby': 'dsfct-worktab-injection',
  }, PromptInjection
    ? h(PromptInjection)
    : h('div', { className: 'dsfct-injection-missing' }, '提示词注入设置暂时不可用，请重新加载插件。'))

  return h('div', { className: 'dsfct-page', 'data-dsfct-tab': activeTab },
    h('div', { className: 'dsfct-shell' },
      h('div', { className: 'dsfct-head' },
        h('div', { className: 'dsfct-brand' },
          h('div', { className: 'dsfct-brand-icon' }, h(PanelIcon, { size: 20 })),
          h('div', null,
            h('div', { className: 'dsfct-title' }, '思维链管理'),
            h('div', { className: 'dsfct-sub' }, '统一管理提示词中文化、第三方说明翻译、提示词注入与上下文洞察'))),
        h('div', { className: 'dsfct-head-actions' },
          activeTab === 'prompts' ? h('button', { type: 'button', className: 'dsfct-btn', disabled: statusLoading, onClick: function () { refreshStatus(); refreshLog(); loadCatalog() } },
            statusLoading ? '刷新中…' : '刷新状态') : null)),
      workTabs,
      isInsights ? insightPane : isInjection ? injectionPane : promptPane),
    overlay,
    modal)
}

function apply(ctx) {
  ensureStyle()
  ctx.slots.inject('sidebar.panellist', function () {
    return ctx.slots.register({
      name: 'sidebar.panellist',
      id: PANEL_ID,
      order: 25,
      label: function () { return '思维链管理' },
    }, SidebarIcon)
  })
  ctx.slots.inject('main', function () {
    return ctx.slots.register({ name: 'main', key: PANEL_ID }, PromptManagerPage)
  })
}

  apply(ctx as any)
}
