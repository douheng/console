import React, { useState } from 'react'

export default function Archive({ m, row, container, view, active }) {
  const [items, list] = useState([])
  const [msg, show] = useState('')
  const [busy, lock] = useState(false)
  async function run(action, id) {
    lock(true)
    show('')
    const data = {
      cluster: m.mode === 'native' ? m.uid : m.name,
      mode: m.mode === 'native' ? 'native' : 'enhanced',
      name: row.name,
      namespace: row.namespace,
      uid: row.uid,
      container,
    }
    async function send(op) {
      const response = await fetch('/log-archive', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Log-Archive': '1' },
        body: JSON.stringify({ ...data, action: op, id }),
      })
      if (!response.ok)
        throw new Error(
          {
            403: '无日志访问权限',
            404: '容器或归档已移除',
            409: '容器组已变化',
            422: '无可归档日志',
            429: '归档数量已达上限',
            503: '未配置日志归档卷',
          }[response.status] || '日志归档失败，请检查存储与权限'
        )
      return response.json()
    }
    try {
      if (action === 'read') {
        view((await send(action)).text)
        show(
          `正在查看归档 · ${new Date(
            items.find(x => x.id === id).time
          ).toLocaleString()}`
        )
      } else {
        if (action === 'capture') await send(action)
        const res = await send('list')
        list(res.items)
        show(
          `${(action === 'capture' ? '归档成功 · ' : '') +
            res.items.length} 份快照`
        )
      }
    } catch (e) {
      show(e.message)
      list([])
      view(null)
    } finally {
      lock(false)
    }
  }
  return (
    <details>
      <summary>历史归档</summary>
      <p>
        手动保存当前容器最近 1000 行原始日志（最多 256
        KiB），与筛选条件无关。保留 30 天，每容器最多 60 份，仅当前 Pod
        日志可读时可查。请勿归档敏感信息。
      </p>
      <header>
        <button disabled={busy || active} onClick={() => run('capture')}>
          保存日志快照
        </button>
        <button disabled={busy} onClick={() => run('list')}>
          查询归档
        </button>
        {items.length > 0 && (
          <select
            disabled={busy}
            aria-label="历史快照"
            value=""
            onChange={e => run('read', e.target.value)}
          >
            <option disabled value="">
              选择快照
            </option>
            {items.map(i => (
              <option key={i.id} value={i.id}>
                {new Date(i.time).toLocaleString()}
              </option>
            ))}
          </select>
        )}
        {active && (
          <button
            onClick={() => {
              view(null)
              show('')
            }}
          >
            返回实时日志
          </button>
        )}
        <span role="status">{msg}</span>
      </header>
    </details>
  )
}
