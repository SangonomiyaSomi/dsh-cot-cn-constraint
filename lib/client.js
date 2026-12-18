/**
 * dsh-cot-cn-constraint — Client 半部分。
 *
 * 在左侧栏“代码评审”下方注册“提示词管理”入口（sidebar.panellist, order=25），
 * 主区域注册同名面板，提供：
 *   - 两个开关：官方提示词 / 第三方插件说明 中文化
 *   - 切换后 DSH 退出，由 PowerShell（lib/apply.ps1）校验并替换文件，完成后重启 DSH
 *   - 全部内容清单：中英对照、完整原文、完整译文
 *   - 最近执行日志
 *
 * 浏览器端以 `window.__ModuleLoader__.load` 形式打包，只依赖 react / react-dom。
 */
window.__ModuleLoader__.load({
  id: 'dsh-cot-cn-constraint',
  factory: function (require) {
    var React = require('react')
    var h = React.createElement
    var createPortal = null
    try { createPortal = require('react-dom').createPortal } catch (e) { createPortal = null }

    var PANEL_ID = 'dsh-cot-cn-constraint'
    var API = '/api/dsh-cot-cn-constraint'
    var STYLE_ID = 'dsh-cot-cn-constraint-style'
    var MAX_FULL_CHARS = 300000

    var CSS = [
      '.dsfct-page{height:100%;overflow:auto;box-sizing:border-box;padding:20px 24px 44px;color:var(--dsw-alias-label-primary);background:var(--dsw-alias-bg-base)}',
      '.dsfct-shell{max-width:1180px;margin:0 auto;display:flex;flex-direction:column;gap:14px}',
      '.dsfct-head{display:flex;align-items:flex-start;gap:12px}',
      '.dsfct-brand{display:flex;align-items:center;gap:10px;flex:1;min-width:0}',
      '.dsfct-brand-icon{display:inline-flex;align-items:center;justify-content:center;width:36px;height:36px;border-radius:10px;background:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.06));flex:none}',
      '.dsfct-title{font-size:20px;font-weight:650;line-height:1.25}',
      '.dsfct-sub{font-size:12.5px;color:var(--dsw-alias-label-secondary);margin-top:2px;line-height:1.45}',
      '.dsfct-head-actions{display:flex;align-items:center;gap:8px;flex:none}',
      '.dsfct-card{border:1px solid var(--dsw-alias-border-l1);border-radius:12px;background:var(--dsw-alias-bg-layer-1);padding:14px 16px}',
      '.dsfct-switches{display:grid;grid-template-columns:repeat(auto-fit,minmax(340px,1fr));gap:12px}',
      '.dsfct-switch-card{display:flex;gap:14px;align-items:flex-start;justify-content:space-between}',
      '.dsfct-switch-main{min-width:0;flex:1}',
      '.dsfct-switch-name{font-size:14.5px;font-weight:600;line-height:1.35}',
      '.dsfct-switch-desc{font-size:12.5px;color:var(--dsw-alias-label-secondary);line-height:1.5;margin-top:3px}',
      '.dsfct-switch-meta{margin-top:8px;font-size:12px;color:var(--dsw-alias-label-tertiary);line-height:1.55}',
      '.dsfct-switch-side{display:flex;flex-direction:column;align-items:flex-end;gap:6px;flex:none}',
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
      '.dsfct-btn{height:32px;padding:0 14px;border-radius:8px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.05));color:var(--dsw-alias-label-primary);font-family:inherit;font-size:13px;cursor:pointer;white-space:nowrap}',
      '.dsfct-btn:hover{background:var(--dsw-alias-interactive-bg-active,rgba(0,0,0,.1))}',
      '.dsfct-btn:disabled{opacity:.5;cursor:default}',
      '.dsfct-browser{display:grid;grid-template-columns:minmax(240px,300px) minmax(0,1fr);gap:14px;align-items:start}',
      '@media (max-width:860px){.dsfct-browser{grid-template-columns:1fr}}',
      '.dsfct-pane{border:1px solid var(--dsw-alias-border-l1);border-radius:12px;background:var(--dsw-alias-bg-layer-1);overflow:hidden;min-width:0}',
      '.dsfct-tree{max-height:calc(100vh - 360px);min-height:240px;overflow:auto;padding:8px}',
      '.dsfct-cat{font-size:11.5px;font-weight:600;letter-spacing:.03em;color:var(--dsw-alias-label-tertiary);padding:10px 8px 4px}',
      '.dsfct-file{display:block;width:100%;text-align:left;border:none;background:transparent;border-radius:8px;padding:7px 9px;cursor:pointer;color:var(--dsw-alias-label-primary);font-family:inherit}',
      '.dsfct-file:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.05))}',
      '.dsfct-file[data-active="true"]{background:var(--dsw-alias-interactive-bg-active,rgba(0,0,0,.09))}',
      '.dsfct-file-label{font-size:12.5px;line-height:1.4;word-break:break-word}',
      '.dsfct-file-sub{font-size:11px;color:var(--dsw-alias-label-tertiary);margin-top:2px;word-break:break-all;line-height:1.35}',
      '.dsfct-detail{padding:14px 16px;min-height:300px}',
      '.dsfct-detail-head{display:flex;gap:10px;align-items:flex-start;justify-content:space-between}',
      '.dsfct-detail-title{font-size:14px;font-weight:600;line-height:1.45;word-break:break-word}',
      '.dsfct-detail-path{font-size:11.5px;color:var(--dsw-alias-label-tertiary);word-break:break-all;margin:4px 0 10px;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace}',
      '.dsfct-detail-meta{font-size:11.5px;color:var(--dsw-alias-label-tertiary);line-height:1.55;margin-bottom:10px}',
      '.dsfct-tabs{display:flex;gap:6px;margin-bottom:12px;flex-wrap:wrap}',
      '.dsfct-tab{height:28px;padding:0 12px;border-radius:999px;border:1px solid var(--dsw-alias-border-l1);background:transparent;color:var(--dsw-alias-label-secondary);font-family:inherit;font-size:12.5px;cursor:pointer}',
      '.dsfct-tab[data-active="true"]{background:var(--dsw-alias-label-primary);color:var(--dsw-alias-bg-layer-1);border-color:transparent}',
      '.dsfct-seg{margin-bottom:12px;border:1px solid var(--dsw-alias-border-l1);border-radius:10px;overflow:hidden}',
      '.dsfct-seg-label{font-size:11.5px;font-weight:600;padding:6px 10px;background:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.04));color:var(--dsw-alias-label-secondary);border-bottom:1px solid var(--dsw-alias-border-l1)}',
      '.dsfct-seg-cols{display:grid;grid-template-columns:1fr 1fr}',
      '@media (max-width:980px){.dsfct-seg-cols{grid-template-columns:1fr}}',
      '.dsfct-seg-col{min-width:0}',
      '.dsfct-seg-col + .dsfct-seg-col{border-left:1px solid var(--dsw-alias-border-l1)}',
      '@media (max-width:980px){.dsfct-seg-col + .dsfct-seg-col{border-left:none;border-top:1px solid var(--dsw-alias-border-l1)}}',
      '.dsfct-seg-head{font-size:11px;font-weight:600;padding:5px 10px;color:var(--dsw-alias-label-tertiary);background:var(--dsw-alias-bg-layer-2,rgba(0,0,0,.025))}',
      '.dsfct-pre{margin:0;padding:10px 12px;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:12px;line-height:1.55;white-space:pre-wrap;word-break:break-word;overflow-wrap:anywhere;max-height:520px;overflow:auto;color:var(--dsw-alias-label-primary)}',
      '.dsfct-muted{font-size:12.5px;color:var(--dsw-alias-label-tertiary);line-height:1.55}',
      '.dsfct-log-pre{margin:6px 0 0;padding:10px 12px;border-radius:8px;background:var(--dsw-alias-bg-layer-2,rgba(0,0,0,.035));font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:11.5px;line-height:1.5;white-space:pre-wrap;word-break:break-word;max-height:260px;overflow:auto}',
      '.dsfct-overlay{position:fixed;inset:0;z-index:2147483200;display:flex;align-items:center;justify-content:center;background:rgba(10,10,14,.38);backdrop-filter:blur(2px);-webkit-backdrop-filter:blur(2px)}',
      '.dsfct-overlay-box{max-width:min(460px,calc(100vw - 40px));padding:22px 26px;border-radius:14px;background:var(--dsw-alias-bg-layer-1,#fff);color:var(--dsw-alias-label-primary,#1b1b20);box-shadow:0 20px 60px rgba(0,0,0,.32);font-size:14px;line-height:1.65;text-align:center}',
      '.dsfct-overlay-title{font-weight:600;font-size:15px;margin-bottom:6px}',
      '.dsfct-overlay-sub{font-size:12.5px;color:var(--dsw-alias-label-secondary);line-height:1.6}',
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

    function groupState(status, groupId) {
      var groups = status && status.groups ? status.groups : null
      var g = groups ? groups[groupId] : null
      if (!g) return null
      var c = g.counts || {}
      var zh = c.zh || 0
      var source = c.source || 0
      var previous = c.previous || 0
      var changed = c.changed || 0
      var missing = c.missing || 0
      var total = zh + source + previous + changed + missing
      var on = total > 0 && zh === total
      var mixed = zh > 0 && zh < total
      return {
        total: total,
        counts: c,
        on: on,
        mixed: mixed,
        problem: changed > 0 || missing > 0,
        target: on ? 'source' : 'zh',
        files: g.files || [],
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
      if (!statusLoading && view) {
        var c = view.counts
        var zh = c.zh || 0
        var source = c.source || 0
        var previous = c.previous || 0
        var changed = c.changed || 0
        var missing = c.missing || 0
        if (view.on) stateText = '已开启'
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

      var disabled = statusLoading || Boolean(busy) || !view || view.problem || !desktop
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
            problems.length > 12 ? h('div', null, '…… 另有 ' + (problems.length - 12) + ' 项') : null) : null),
        h('div', { className: 'dsfct-switch-side' },
          h('div', { className: 'dsfct-switch-state' }, busy === props.groupId ? '执行中…' : stateText),
          h('button', {
            type: 'button',
            role: 'switch',
            className: 'dsfct-toggle',
            'aria-checked': Boolean(view && view.on),
            'aria-label': props.title,
            'data-on': view && view.on ? 'true' : 'false',
            'data-mixed': view && view.mixed && !view.on ? 'true' : 'false',
            disabled: disabled,
            onClick: function () { if (view) onToggle(props.groupId, view.target) },
          }, h('span', { className: 'dsfct-knob' }))))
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
      return h('div', null,
        truncated ? h('div', { className: 'dsfct-muted', style: { marginBottom: '8px' } },
          '文件较大（' + formatBytes(text.length) + '），此处显示前 ' + MAX_FULL_CHARS.toLocaleString() + ' 个字符；中英对照页签包含全部实际改动。') : null,
        h('pre', { className: 'dsfct-pre' }, shown))
    }

    function Browser(props) {
      var catalog = props.catalog
      var status = props.status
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
          detailBody)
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
                  var b = st ? stateBadge(st.state) : null
                  return h('button', {
                    type: 'button', key: key, className: 'dsfct-file',
                    'data-active': active ? 'true' : 'false',
                    onClick: function () { setSelectedKey(key); setTab('segments') },
                  },
                    h('div', { className: 'dsfct-file-label' }, file.label || file.path),
                    h('div', { className: 'dsfct-file-sub' },
                      (b ? b.label + ' · ' : '') + file.location + ' · 片段 ' + (file.segments ? file.segments.length : 0)))
                }))
            }))),
        detail)
    }

    function PromptManagerPage() {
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

      function refreshStatus() {
        setStatusLoading(true)
        setStatusError('')
        api('/status').then(function (data) {
          if (!aliveRef.current) return
          setStatus(data)
          setStatusLoading(false)
        }, function (err) {
          if (!aliveRef.current) return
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

      function handleToggle(group, target) {
        if (busy || statusLoading) return
        if (!status || !status.desktop) {
          setError('仅支持 DeepSeek Harness 桌面版（当前环境无法自动退出 DSH）。')
          return
        }
        setBusy(group)
        setError('')
        setNotice('')
        api('/apply', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ group: group, target: target }),
        }).then(function (data) {
          if (!aliveRef.current) return
          if (data.already) {
            setBusy('')
            setNotice(data.message || '无需更改。')
            refreshStatus()
            return
          }
          setBusy('')
          setExiting({ group: group, target: target })
          var t1 = window.setTimeout(function () { if (aliveRef.current) refreshStatus() }, 4000)
          var t2 = window.setTimeout(function () {
            if (!aliveRef.current) return
            setExiting(null)
            setError('等待 DSH 退出超时。请展开“最近执行日志”查看 PowerShell 的结果，或手动重启 DSH。')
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

      var officialView = groupState(status, 'official')
      var thirdView = groupState(status, 'third-party')
      var desktop = Boolean(status && status.desktop)

      var switches = h('div', { className: 'dsfct-switches' },
        h(SwitchCard, {
          groupId: 'official',
          title: '官方提示词中文化',
          desc: '官方初始系统提示词、动态上下文注入、工具信息与技能说明（app.asar 内的官方包）。',
          view: officialView, statusLoading: statusLoading, busy: busy, desktop: desktop, onToggle: handleToggle,
        }),
        h(SwitchCard, {
          groupId: 'third-party',
          title: '第三方插件说明中文化',
          desc: '第三方插件注入到模型上下文中的说明文本（例如 dsh-chinese-thinking、dsh-win-pwsh7、billion-context 等）。',
          view: thirdView, statusLoading: statusLoading, busy: busy, desktop: desktop, onToggle: handleToggle,
        }))

      var logBlock = null
      if (logOpen) {
        var result = logData ? logData.result : null
        var resultLine = '还没有执行记录。'
        if (result) {
          resultLine = '最近执行：' + (result.at || '') + ' · ' + (result.group || '') + ' → ' + (result.target || '') +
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
      if (exiting) {
        overlay = h('div', { className: 'dsfct-overlay' },
          h('div', { className: 'dsfct-overlay-box' },
            h('div', { className: 'dsfct-overlay-title' }, '正在退出 DSH 并执行文件校验与替换…'),
            h('div', { className: 'dsfct-overlay-sub' },
              'PowerShell 会在 DSH 退出后校验并' + (exiting.target === 'source' ? '还原' : '替换') + '文件，完成后自动重新启动 DSH。')))
        if (createPortal && typeof document !== 'undefined') overlay = createPortal(overlay, document.body)
      }

      return h('div', { className: 'dsfct-page' },
        h('div', { className: 'dsfct-shell' },
          h('div', { className: 'dsfct-head' },
            h('div', { className: 'dsfct-brand' },
              h('div', { className: 'dsfct-brand-icon' }, h(PanelIcon, { size: 20 })),
              h('div', null,
                h('div', { className: 'dsfct-title' }, '提示词管理'),
                h('div', { className: 'dsfct-sub' }, '管理 DeepSeek Harness 官方提示词与第三方插件说明的中文化 / 还原'))),
            h('div', { className: 'dsfct-head-actions' },
              h('button', { type: 'button', className: 'dsfct-btn', disabled: statusLoading, onClick: function () { refreshStatus(); refreshLog() } },
                statusLoading ? '刷新中…' : '刷新状态'))),
          statusError ? h('div', { className: 'dsfct-error' }, '读取状态失败：' + statusError) : null,
          !statusLoading && status && !desktop ? h('div', { className: 'dsfct-error' },
            '当前不是 DeepSeek Harness 桌面版（或无法识别主进程），开关已被禁用；仍可浏览内容清单。') : null,
          error ? h('div', { className: 'dsfct-error' }, error) : null,
          notice ? h('div', { className: 'dsfct-notice' }, notice) : null,
          switches,
          h('div', { className: 'dsfct-card dsfct-info' },
            '切换开关后，DSH 会退出；PowerShell 在 DSH 退出后执行校验与替换（替换前自动备份到 ~/.dsh/dsh-cot-cn-constraint/backups），完成后自动重启 DSH。重启后请新建会话以加载新的系统提示词。'),
          catalogError ? h('div', { className: 'dsfct-error' }, '读取内容清单失败：' + catalogError) : null,
          catalog ? h(Browser, { catalog: catalog, status: status }) : h('div', { className: 'dsfct-card dsfct-muted' }, '正在加载内容清单…'),
          h('div', { className: 'dsfct-card' },
            h('button', {
              type: 'button', className: 'dsfct-btn',
              onClick: function () { var next = !logOpen; setLogOpen(next); if (next) refreshLog() },
            }, logOpen ? '收起最近执行日志' : '查看最近执行日志'),
            logBlock)),
        overlay)
    }

    function apply(ctx) {
      ensureStyle()
      ctx.slots.inject('sidebar.panellist', function () {
        return ctx.slots.register({
          name: 'sidebar.panellist',
          id: PANEL_ID,
          order: 25,
          label: function () { return '提示词管理' },
        }, SidebarIcon)
      })
      ctx.slots.inject('main', function () {
        return ctx.slots.register({ name: 'main', key: PANEL_ID }, PromptManagerPage)
      })
    }

    return { inject: ['slots'], apply: apply }
  },
})
