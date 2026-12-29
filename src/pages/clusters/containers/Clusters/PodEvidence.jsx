import React from 'react'

import styles from './health.scss'

export function signals(row, events) {
  const out = []
  for (const s of row.states || []) {
    const reason = s.waiting || s.terminated
    if (reason && reason !== 'Completed')
      out.push({ name: s.name, reason, code: s.code })
    if (s.previous && s.previous !== 'Completed')
      out.push({
        name: `${s.name} 上次退出`,
        reason: s.previous,
        code: s.lastCode,
      })
  }
  for (const e of events
    .filter(event => event.status === 'Warning')
    .sort((a, b) => Date.parse(b.last) - Date.parse(a.last))
    .slice(0, 5))
    out.push({ name: `告警事件 × ${e.count || 1}`, reason: e.reason })
  if (row.reason && !out.some(i => i.reason === row.reason))
    out.push({ name: 'Pod 状态', reason: row.reason })
  return out
}
export default function PodEvidence({ row, events, advice }) {
  const issues = signals(row, events)
  return (
    <div className={styles.release}>
      <strong>
        容器诊断 ·{' '}
        {row.podReady
          ? '当前就绪'
          : row.status === 'Succeeded'
          ? '执行结束'
          : '尚未就绪'}
      </strong>
      {row.states?.map(s => (
        <p key={s.name}>
          {s.name} ·{' '}
          {s.waiting || s.terminated || (s.ready ? '就绪' : '未就绪')} · 重启{' '}
          {s.restarts} 次
        </p>
      ))}
      {issues.map((x, i) => (
        <div key={i}>
          <b>
            {x.name} · {x.reason} {x.code != null && `退出码 ${x.code}`}
          </b>
          <p>{advice('pods', x)}</p>
        </div>
      ))}
      {!issues.length && <p>当前状态与可见事件中未发现明确的异常原因。</p>}
    </div>
  )
}
