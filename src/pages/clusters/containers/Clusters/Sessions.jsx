import React, { useEffect, useState, useRef } from 'react'
import { getClusterUrl, getWebSocketProtocol } from 'utils'
import TerminalStore from 'stores/terminal'
import Archive from './Archive'
import { nativeCall, api } from './nativeApi'
import { endpoint } from './fleet'
import styles from './health.scss'

const Terminal = React.lazy(() => import('components/Terminal/terminal'))

async function verify(m, r) {
  const path = `${endpoint(m, 'pods', r.namespace)}/${r.name}`
  const pod = await nativeCall('get', path)
  if (pod.metadata?.uid !== r.uid) throw new Error('容器组已替换，请重新选择')
  return path
}
export function lines(text, filter, errors) {
  const term = filter.toLowerCase()
  return text
    .split('\n')
    .filter(
      x =>
        (!errors || /error|fatal|panic|exception|failed/i.test(x)) &&
        x.toLowerCase().includes(term)
    )
}
function Tail({ m, row: r, container }) {
  const [auto, toggle] = useState(false)
  const [previous, prior] = useState(false)
  const [data, set] = useState('')
  const [filter, search] = useState('')
  const [errors, only] = useState(false)
  const [tick, reload] = useState(0)
  const [error, fail] = useState('')
  const [archive, view] = useState(null)
  const [count, limit] = useState(300)
  const log = useRef()
  useEffect(() => {
    if (archive !== null) return undefined
    const controller = new AbortController()
    let live = true
    let timer
    async function read() {
      try {
        if (auto) {
          const native = m.mode === 'native'
          const url = native
            ? `/${api}/${m.uid}/logs?${new URLSearchParams({
                namespace: r.namespace,
                name: r.name,
                uid: r.uid,
                container,
                lines: count,
                follow: true,
              })}`
            : `/${await verify(m, r)}/log?${new URLSearchParams({
                container,
                follow: true,
                tailLines: count,
                timestamps: true,
              })}`
          const response = await fetch(url, {
            signal: controller.signal,
            redirect: 'error',
          })
          if (!response.ok)
            throw Object.assign(new Error('stream'), {
              status: response.status,
            })
          const reader = response.body.getReader()
          const decoder = new TextDecoder()
          let buffer = ''
          let part = await reader.read()
          while (live && !part.done) {
            buffer = (buffer + decoder.decode(part.value, { stream: true }))
              .slice(-262144)
              .split('\n')
              .slice(-count - 1)
              .join('\n')
            fail('')
            set(buffer)
            part = await reader.read()
          }
          if (live) timer = setTimeout(read, 1200)
          return
        }
        let text
        if (m.mode === 'native') {
          const q = {
            name: r.name,
            uid: r.uid,
            namespace: r.namespace,
            container,
            previous,
            lines: count,
          }
          text = (await nativeCall('get', `${api}/${m.uid}/logs`, q)).text
        } else {
          const path = await verify(m, r)
          text = await nativeCall('get', `${path}/log`, {
            container,
            previous,
            tailLines: count,
            limitBytes: 262144,
            timestamps: true,
          })
        }
        if (live) {
          set(typeof text === 'string' ? text : JSON.stringify(text || ''))
          fail('')
        }
      } catch (e) {
        if (live) {
          set('')
          fail(
            e.status === 403
              ? '缺少读取容器日志权限'
              : '日志不可用，请核对运行记录和权限'
          )
        }
      }
      if (live && auto && !previous) timer = setTimeout(read, 4000)
    }
    read()
    return () => {
      live = false
      controller.abort()
      clearTimeout(timer)
    }
  }, [tick, auto, previous, archive, count])
  useEffect(() => {
    if (auto && log.current) log.current.scrollTop = log.current.scrollHeight
  }, [auto, data])
  const content = lines(archive ?? data, filter, errors).join('\n')
  function download() {
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([content], { type: 'text/plain' }))
    a.download = `${r.name}-${container}.log`
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 3000)
  }
  return (
    <>
      <header>
        <select
          aria-label="日志行数"
          disabled={archive !== null}
          value={count}
          onChange={e => limit(Number(e.target.value))}
        >
          {[100, 300, 500, 1000].map(n => (
            <option key={n} value={n}>
              最近 {n} 行
            </option>
          ))}
        </select>
        <input
          aria-label="日志关键词"
          value={filter}
          placeholder="筛选日志"
          onChange={e => search(e.target.value)}
        />
        <label>
          <input
            type="checkbox"
            checked={errors}
            onChange={() => only(!errors)}
          />
          仅错误
        </label>
        <label>
          <input
            type="checkbox"
            checked={previous}
            disabled={archive !== null}
            onChange={() => {
              prior(!previous)
              set('')
              toggle(false)
            }}
          />
          上次运行
        </label>
        <button disabled={archive !== null} onClick={() => reload(tick + 1)}>
          刷新日志
        </button>
        <button
          disabled={previous || archive !== null}
          onClick={() => toggle(!auto)}
        >
          {auto ? '暂停跟随' : '跟随日志'}
        </button>
        <button disabled={!content} onClick={download}>
          下载筛选结果
        </button>
      </header>
      <Archive
        m={m}
        row={r}
        container={container}
        active={archive !== null}
        view={value => {
          toggle(false)
          prior(false)
          view(value)
          set('')
          fail('')
        }}
      />
      <p>
        {archive !== null
          ? '历史快照'
          : auto
          ? '实时日志流 · 断开后自动重连'
          : `最近 ${count} 行 · 最多 256 KiB`}
      </p>
      <pre ref={log} className={styles.output}>
        {error || content || '暂无匹配日志'}
      </pre>
    </>
  )
}
export default function Sessions({ m, row: r }) {
  const [container, pick] = useState(r.containerNames?.[0])
  const [tabs, change] = useState([])
  const [active, select] = useState('')
  const [busy, lock] = useState(false)
  const [failure, show] = useState('')
  const panel = useRef()
  const [started, begin] = useState(false)
  if (!container) return null
  if (!started)
    return <button onClick={() => begin(true)}>查看日志与终端</button>
  async function connect() {
    lock(true)
    show('')
    try {
      const q = {
        namespace: r.namespace,
        name: r.name,
        uid: r.uid,
        container,
        shell: 'sh',
      }
      let path
      if (m.mode === 'native')
        path = `/${api}/${m.uid}/terminal?${new URLSearchParams(q)}`
      else {
        await verify(m, r)
        const store = new TerminalStore({ ...q, cluster: m.name, pod: r.name })
        path = getClusterUrl(`/${await store.kubeWebsocketUrl()}`)
      }
      const id = String(Date.now())
      // Async connections must reveal the panel before xterm measures it.
      select(id)
      change(prev => [
        ...prev,
        {
          container,
          id,
          url: `${getWebSocketProtocol(window.location.protocol)}://${
            window.location.host
          }${path}`,
        },
      ])
    } catch (e) {
      show('无法建立终端，请核对权限和容器状态')
    } finally {
      lock(false)
    }
  }
  return (
    <div ref={panel} className={styles.console}>
      <header>
        <strong>日志与终端</strong>
        <select
          aria-label="会话容器"
          disabled={busy}
          value={container}
          onChange={e => {
            pick(e.target.value)
            select('')
          }}
        >
          {r.containerNames.map(c => (
            <option key={c}>{c}</option>
          ))}
        </select>
        <button onClick={() => select('')}>容器日志</button>
        {r.status === 'Running' &&
          !r.namespace.startsWith('kube-') &&
          r.namespace !== 'douheng-system' && (
            <button disabled={busy || tabs.length >= 4} onClick={connect}>
              新建终端
            </button>
          )}
        <button
          onClick={() =>
            document.fullscreenElement
              ? document.exitFullscreen()
              : panel.current.requestFullscreen()
          }
        >
          切换全屏
        </button>
      </header>
      <p>终端会直接操作容器。离开诊断或刷新页面将关闭会话。{failure}</p>
      <header>
        {tabs.map((t, i) => (
          <button
            key={t.id}
            aria-pressed={active === t.id}
            disabled={busy}
            onClick={() => {
              pick(t.container)
              select(t.id)
            }}
          >
            {t.container} #{i + 1}
          </button>
        ))}
      </header>
      {!active && <Tail key={container} m={m} row={r} container={container} />}
      {tabs.map(t => (
        <div
          key={t.id}
          style={
            active === t.id
              ? {}
              : {
                  position: 'absolute',
                  visibility: 'hidden',
                  top: 0,
                  left: 12,
                  right: 12,
                  pointerEvents: 'none',
                }
          }
        >
          <button
            onClick={() => {
              change(prev => prev.filter(x => x !== t))
              select('')
            }}
          >
            关闭会话
          </button>
          <div style={{ height: 310, background: '#181d28' }}>
            <React.Suspense fallback="连接中…">
              <Terminal
                singleSession
                websocketUrl={t.url}
                initText="连接终端"
                onDisconnect={() =>
                  show(`${t.container} 会话结束，请关闭后重新连接`)
                }
              />
            </React.Suspense>
          </div>
        </div>
      ))}
    </div>
  )
}
