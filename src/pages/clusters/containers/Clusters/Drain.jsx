import React, { useRef, useEffect, useState } from 'react'
import { api, nativeCall } from './nativeApi'

export default function Drain({ m, node, items, blocked }) {
  const [plan, set] = useState()
  const [text, type] = useState('')
  const [busy, lock] = useState(false)
  const [msg, show] = useState('')
  const live = useRef(true)
  const stop = useRef(false)
  useEffect(
    () => () => {
      live.current = false
    },
    []
  )
  const expected = `${m.name}/${node.name}`
  async function run() {
    lock(true)
    stop.current = false
    const url = `${api}/${m.uid}/drain?resource=nodes&name=${encodeURIComponent(
      node.name
    )}`
    const call = extra => nativeCall('post', url, { uid: node.uid, ...extra })
    try {
      if (!plan) {
        show('正在核对节点身份、项目权限与容器组…')
        const res = await call({})
        const ids = items
          .filter(x => !x.skip)
          .map(x => x.p.uid)
          .sort()
        if (JSON.stringify(ids) !== JSON.stringify(res.remaining))
          throw new Error('容器组已变化，请重新分析')
        if (blocked) throw new Error('存在未解决的迁移风险，请重新分析')
        set(res)
        show(
          `预检通过。暂停调度后逐个驱逐 ${ids.length} 个容器组，可能中断业务。请先确认容量和亲和性。`
        )
        return
      }
      if (text !== expected) return
      const end = Date.now() + 300000
      let remaining = plan.remaining
      let waiting
      while (live.current && !stop.current && Date.now() < end) {
        if (waiting) {
          const check = await call({})
          if (check.remaining.includes(waiting)) {
            await new Promise(resolve => setTimeout(resolve, 2200))
          } else waiting = null
        } else {
          show(`排空中，待处理 ${remaining.length} 个容器组`)
          const result = await call({ confirm: node.name, remaining })
          if (result.done) {
            show('排空完成，节点仍暂停调度。请重新分析并在维护后恢复调度。')
            return
          }
          if (!Array.isArray(result.remaining))
            throw new Error('未确认排空结果')
          waiting = result.evicted
          remaining = result.remaining
        }
      }
      throw new Error(stop.current ? '已停止后续驱逐' : '超过 5 分钟，已停止')
    } catch (e) {
      show(e.message + (plan ? '。请检查节点调度状态及已驱逐的容器组。' : ''))
    } finally {
      if (plan) {
        set(null)
        type('')
      }
      lock(false)
    }
  }
  return (
    <div>
      <p>
        排空遵循中断预算，不强制删除。离开页面或停止后不再发起下一步，已经提交的操作不会撤销。
      </p>
      {plan && (
        <input
          aria-label="确认排空目标"
          disabled={busy}
          placeholder={expected}
          value={text}
          onChange={e => type(e.target.value)}
        />
      )}
      <button disabled={busy || (!!plan && text !== expected)} onClick={run}>
        {plan ? '确认排空' : '排空预检'}
      </button>
      {plan && (
        <button
          onClick={() => {
            if (busy) stop.current = true
            else {
              set(null)
              type('')
              show('')
            }
          }}
        >
          {busy ? '停止后续驱逐' : '取消'}
        </button>
      )}
      <p role="status">{msg}</p>
    </div>
  )
}
