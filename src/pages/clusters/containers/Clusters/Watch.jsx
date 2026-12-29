import React, { useEffect, useState, useRef } from 'react'
import { Link } from 'react-router-dom'
import { list, usageTotals } from './fleet'
import Center, { readAlerts } from './Center'
import styles from './watch.scss'

export async function snapshot(m) {
  const [alerts, nodes, metrics] = await Promise.all([
    readAlerts(m),
    list(m, 'nodes')
      .then(x => x.rows)
      .catch(() => null),
    list(m, 'metrics')
      .then(x => x.rows)
      .catch(() => []),
  ])
  const fresh = metrics.filter(
    x => Math.abs(Date.now() - Date.parse(x.timestamp)) < 120000
  )
  const totals = usageTotals(nodes || [], fresh)
  const ready = nodes?.filter(n => n.status === 'True').length
  return {
    m,
    nodes,
    ready,
    alerts,
    totals,
    fresh,
    risk:
      alerts.items.some(x => !x.a?.end) ||
      !nodes?.length ||
      ready !== nodes.length ||
      totals.count !== nodes.length ||
      totals.cpu / totals.cores >= 0.8 ||
      totals.ram / totals.memory >= 0.85,
  }
}
function Meter({ label, value }) {
  return (
    <div>
      <span>{label}</span>
      <b>
        {Number.isFinite(value) ? `${(value * 100).toFixed(1)}%` : '无有效样本'}
      </b>
      <div className={styles.rail}>
        <div
          style={{
            width: `${
              Number.isFinite(value) ? Math.min(value * 100, 100) : 0
            }%`,
            background: label === 'CPU' ? '#4edac2' : '#73adff',
          }}
        />
      </div>
    </div>
  )
}
export default function Watch({ members, alertsOnly }) {
  const [rows, set] = useState([])
  const [tick, refresh] = useState(0)
  const [time, stamp] = useState('')
  const [only, filter] = useState(false)
  const [auto, toggle] = useState(true)
  const [big, expand] = useState(false)
  const [busy, lock] = useState(false)
  const root = useRef()
  const key = members.map(m => m.memberKey).join(',')
  useEffect(() => {
    let live = true
    let timer
    async function run() {
      lock(true)
      const queue = members.slice()
      const result = []
      async function worker() {
        while (live && queue.length) {
          const m = queue.shift()
          result.push(
            alertsOnly ? { m, alerts: await readAlerts(m) } : await snapshot(m)
          )
        }
      }
      await Promise.all([worker(), worker(), worker()])
      if (live) {
        set(members.map(m => result.find(r => r.m === m)))
        stamp(new Date().toLocaleTimeString())
        lock(false)
        if (auto) timer = setTimeout(run, 30000)
      }
    }
    run()
    return () => {
      live = false
      clearTimeout(timer)
    }
  }, [key, tick, auto])
  useEffect(() => {
    function change() {
      expand(document.fullscreenElement === root.current)
    }
    document.addEventListener('fullscreenchange', change)
    return () => document.removeEventListener('fullscreenchange', change)
  }, [])
  const visible = rows.filter(r =>
    members.some(m => m.memberKey === r.m.memberKey)
  )
  const total = visible.reduce((n, r) => n + (r.nodes?.length || 0), 0)
  return (
    <section className={styles.watch} ref={root}>
      <header>
        <strong>{alertsOnly ? '告警中心' : '多集群监控大屏'}</strong>
        <span>{busy ? '更新中…' : `${time} 更新`}</span>
        <label>
          <input
            type="checkbox"
            checked={auto}
            onChange={() => toggle(!auto)}
          />{' '}
          30 秒刷新
        </label>
        <button disabled={busy} onClick={() => refresh(tick + 1)}>
          立即刷新
        </button>
        <button
          onClick={() =>
            big ? document.exitFullscreen() : root.current.requestFullscreen()
          }
        >
          {big ? '退出全屏' : '全屏展示'}
        </button>
      </header>
      {alertsOnly ? (
        <Center rows={visible} refresh={() => refresh(n => n + 1)} />
      ) : (
        <>
          <header>
            <b>集群 {members.length}</b>
            <b>
              就绪节点 {visible.reduce((n, r) => n + (r.ready || 0), 0)} /{' '}
              {total}
            </b>
            <b>
              有效指标 {visible.reduce((n, r) => n + r.totals.count, 0)} /{' '}
              {total}
            </b>
            <button aria-pressed={only} onClick={() => filter(!only)}>
              {only ? '查看全部' : '只看需关注'} ·{' '}
              {visible.filter(r => r.risk).length}
            </button>
          </header>
          <div className={styles.wall}>
            {visible
              .filter(r => !only || r.risk)
              .map(({ m, nodes, ready, totals: t, fresh, risk }) => (
                <article key={m.memberKey}>
                  <h4>
                    <Link to={m.entry}>{m.name} ↗</Link>
                    <small style={{ color: risk ? '#ffc687' : '#4edac2' }}>
                      {risk ? '需关注' : '正常'}
                    </small>
                  </h4>
                  <p>
                    {m.isHost
                      ? '主集群'
                      : m.mode === 'native'
                      ? '原生成员'
                      : '增强成员'}{' '}
                    ·{' '}
                    {nodes
                      ? `节点就绪 ${ready}/${nodes.length} · 采样 ${t.count}/${nodes.length}`
                      : '节点不可读'}
                  </p>
                  <Meter label="CPU" value={t.cpu / t.cores} />
                  <Meter label="内存" value={t.ram / t.memory} />
                  <details className={styles.nodeDetail}>
                    <summary>节点用量 · {nodes?.length || 0}</summary>
                    {nodes?.map(n => {
                      const v = usageTotals([n], fresh)
                      return (
                        <div key={n.name}>
                          <strong>{n.name}</strong>
                          <p>
                            {n.status === 'True' ? '就绪' : '未就绪'} ·{' '}
                            {v.count
                              ? `CPU ${((100 * v.cpu) / v.cores).toFixed(
                                  1
                                )}% · 内存 ${((100 * v.ram) / v.memory).toFixed(
                                  1
                                )}%`
                              : '无有效样本'}
                          </p>
                        </div>
                      )
                    })}
                  </details>
                  <Link
                    to={`/cluster-checks?member=${encodeURIComponent(
                      m.memberKey
                    )}`}
                  >
                    集群能力与历史监控 →
                  </Link>
                </article>
              ))}
          </div>
          {only && !busy && !visible.some(r => r.risk) && (
            <p>暂无需要关注的集群</p>
          )}
          <footer>
            按有样本节点的可分配资源计算 · CPU ≥ 80%、内存 ≥
            85%、活跃告警、节点未就绪或指标缺失时标记需关注
          </footer>
          <Link to="/alert-center">前往告警中心 →</Link>
        </>
      )}
    </section>
  )
}
