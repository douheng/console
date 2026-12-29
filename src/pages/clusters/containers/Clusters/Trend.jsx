import React, { useEffect, useState } from 'react'
import { Button } from '@kube-design/components'
import { api, nativeCall } from './nativeApi'
import Alerts from './Alerts'
import styles from './fleet.scss'

const clock = t => new Date(t * 1000).toLocaleString()
export function series(points, key, start, span) {
  let last = 0
  return points
    .map(p => {
      if (!p.nodes) {
        last = 0
        return ''
      }
      const op = last && p.t - last <= 100 ? 'L' : 'M'
      last = p.t
      return `${op + (((p.t - start) * 1000) / span).toFixed(1)} ${(
        100 - Math.min(100, p[key] / 100)
      ).toFixed(2)}h0.1`
    })
    .join(' ')
}
export default function Trend({ member, compact = false }) {
  const [span, range] = useState(3600)
  const [data, set] = useState()
  const [error, fail] = useState('')
  const [tick, reload] = useState(0)
  const [at, focus] = useState()
  useEffect(() => {
    let live = true
    let timer
    async function get() {
      try {
        const r = await nativeCall('get', `${api}/${member.uid}/trend`)
        if (live) {
          set(r)
          fail('')
        }
      } catch (e) {
        if (live) fail(e.message)
      }
      if (live) timer = setTimeout(get, 60000)
    }
    get()
    return () => {
      live = false
      clearTimeout(timer)
    }
  }, [tick, member.uid])
  const end = Math.floor(Date.now() / 1000)
  const start = end - span
  const points = (data?.points || []).filter(p => p.t >= start)
  const valid = points.filter(p => p.nodes)
  const chosen = points.find(p => p.t === at) || points[points.length - 1]
  return (
    <section className={styles.history}>
      <div className={styles.tools}>
        <strong>
          {compact ? '资源使用趋势' : `历史监控 · ${member.name}`}
        </strong>
        <select
          aria-label="历史范围"
          value={span}
          onChange={e => range(Number(e.target.value))}
        >
          {[1, 6, 24].map(n => (
            <option key={n} value={n * 3600}>
              近 {n} 小时
            </option>
          ))}
        </select>
        <Button onClick={() => reload(tick + 1)}>刷新趋势</Button>
        <span>
          每分钟采集 · 有效 {valid.length} / {points.length}
        </span>
      </div>
      {error ? (
        <p role="alert">{error}</p>
      ) : !data ? (
        '正在读取历史用量…'
      ) : (
        <>
          {valid.length > 0 ? (
            <>
              <div className={styles.tools}>
                {[
                  ['cpu', 'CPU', '#008968'],
                  ['ram', '内存', '#346dcb'],
                ].map(([key, label, color]) => (
                  <strong key={key} style={{ color }}>
                    {label} 峰值{' '}
                    {(Math.max(...valid.map(p => p[key])) / 100).toFixed(2)}%
                  </strong>
                ))}
              </div>
              <svg
                viewBox="0 0 1000 100"
                preserveAspectRatio="none"
                width="100%"
                height="145"
                aria-label="集群用量趋势"
              >
                {[0, 25, 50, 75, 100].map(y => (
                  <path key={y} d={`M0 ${y}H1000`} stroke="#dbe5ee" />
                ))}
                {['cpu', 'ram'].map((key, i) => (
                  <path
                    key={key}
                    stroke={i ? '#346dcb' : '#008968'}
                    strokeWidth={2.5}
                    strokeLinecap="round"
                    vectorEffect="non-scaling-stroke"
                    fill="none"
                    d={series(points, key, start, span)}
                  />
                ))}
              </svg>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span>{clock(start)}</span>
                <span>{clock(end)}</span>
              </div>
            </>
          ) : (
            <p>暂无有效样本，请检查 Metrics API 或等待首轮采集。</p>
          )}
          {chosen && (
            <>
              <input
                aria-label="查看历史采样"
                type="range"
                style={{ width: '100%' }}
                min={0}
                max={points.length - 1}
                value={points.indexOf(chosen)}
                onChange={e => focus(points[e.target.value].t)}
              />
              <p>
                {clock(chosen.t)} ·{' '}
                {chosen.nodes
                  ? `CPU ${chosen.cpu / 100}% · 内存 ${chosen.ram /
                      100}% · 节点 ${chosen.nodes}/${chosen.total}`
                  : '采集失败'}
              </p>
            </>
          )}
        </>
      )}
      {!compact && data?.policy && !error && (
        <Alerts
          key={member.uid}
          data={data}
          member={member}
          refresh={() => reload(t => t + 1)}
        />
      )}
    </section>
  )
}
