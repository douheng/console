import React, { useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import { collect, abnormal } from './FleetPanel'
import HealthRadar, { axesFor } from '../../../operations/HealthRadar'
import { list, usageTotals } from './fleet'
import Diagnosis from './Diagnosis'
import styles from './health.scss'

export function score(rows, missing) {
  const groups = [
    ['nodes', '节点', 40],
    ['deployments', '部署', 20],
    ['statefulsets', '有状态副本集', 10],
    ['daemonsets', '守护进程集', 10],
    ['pods', '容器组', 20],
  ]
  const issues = rows.filter(x => abnormal(x.k, x.row))
  const cards = groups.map(([k, title, weight]) => {
    const total = rows.filter(x => x.k === k).length
    const bad = issues.filter(x => x.k === k).length
    return {
      k,
      title,
      total,
      bad,
      loss: bad ? Math.ceil((weight * bad) / total) : 0,
    }
  })
  return {
    cards,
    issues,
    value:
      missing || !cards[0].total
        ? null
        : 100 - cards.reduce((s, x) => s + x.loss, 0),
  }
}
export function nativeAxes(data, samples, missing) {
  const nodes = data.filter(x => x.k === 'nodes').map(x => x.row)
  const active = data.filter(
    x => x.k === 'pods' && !['Succeeded', 'Failed'].includes(x.row.status)
  )
  const workloads = data.filter(x =>
    ['deployments', 'daemonsets', 'statefulsets'].includes(x.k)
  )
  const total = usageTotals(nodes, samples)
  const valid = !missing && total.count > 0 && total.count === nodes.length
  const ratio = (rows, ready) =>
    !missing && rows.length ? rows.filter(ready).length / rows.length : null
  return [
    ['节点就绪', ratio(nodes, n => n.status === 'True')],
    ['Pod 就绪', ratio(active, x => x.row.podReady)],
    ['工作负载就绪', ratio(workloads, x => x.row.status === 'Ready')],
    ['CPU 余量', valid ? Math.max(0, 1 - total.cpu / total.cores) : null],
    ['内存余量', valid ? Math.max(0, 1 - total.ram / total.memory) : null],
  ].map(([label, rate], i) => ({
    label,
    rate,
    alert: rate !== null && (i < 3 ? rate < 1 : rate <= 0.2),
  }))
}
export default function Health({ member: m, health, monitor, onRefresh }) {
  const [tick, reload] = useState(0)
  const [result, set] = useState()
  const [detail, open] = useState()
  const [tab, choose] = useState('')
  const [q, search] = useState('')
  useEffect(() => {
    let live = true
    set(null)
    open(null)
    async function load() {
      const [inventory, metrics] = await Promise.all([
        collect(
          m,
          ['nodes', 'deployments', 'statefulsets', 'daemonsets', 'pods'],
          () => live
        ),
        m.mode !== 'native'
          ? { rows: [] }
          : list(m, 'metrics').catch(() => ({ rows: [] })),
      ])
      const samples = metrics.rows.filter(
        x => Math.abs(Date.parse(x.timestamp) - Date.now()) < 120000
      )
      if (live)
        set({
          samples,
          ...inventory,
        })
    }
    load()
    return () => {
      live = false
    }
  }, [m.memberKey, tick])
  if (!result)
    return <div className={styles.health}>正在检查节点和工作负载…</div>
  const { data, errors } = result
  const { cards, issues, value } = score(data, errors.length)
  const filtered = (tab ? data.filter(x => x.k === tab) : issues).filter(x =>
    [x.row.namespace, x.row.name].join('/').includes(q)
  )
  return (
    <section className={styles.health}>
      <div className={styles.summaryGrid}>
        <div>
          <header>
            <strong>
              集群健康 · {value == null ? '数据不全' : `${value} 分`}
            </strong>
            <Link
              to={`/cluster-checks?member=${encodeURIComponent(m.memberKey)}`}
            >
              资源趋势与变更记录 →
            </Link>
            <button
              onClick={() => {
                reload(tick + 1)
                onRefresh?.()
              }}
            >
              重新检查
            </button>
          </header>
          <div className={styles.cards}>
            {cards.map(x => (
              <button
                key={x.k}
                aria-pressed={tab === x.k}
                onClick={() => {
                  choose(x.k)
                  open(null)
                  search('')
                }}
              >
                {x.title}
                <b>
                  {x.total - x.bad} / {x.total}
                </b>
                {x.bad
                  ? `异常 ${x.bad} · 扣 ${x.loss} 分`
                  : x.total
                  ? '全部就绪'
                  : '暂无资源'}
              </button>
            ))}
          </div>
          <details>
            <summary>
              健康评分依据{errors.length ? ' · 部分数据不可读' : ''}
            </summary>
            节点 40 分、部署 20 分、有状态副本集与守护进程集各 10 分、容器组 20
            分。按异常占比向上取整扣分，成功结束的容器组视为正常。缺少节点或查询失败时不评分。
            {errors.map(e => (
              <p key={e}>{e}</p>
            ))}
          </details>
          <header>
            <button
              aria-pressed={!tab}
              onClick={() => {
                choose('')
                search('')
                open(null)
              }}
            >
              需要关注 · {issues.length}
            </button>
            <input
              aria-label="筛选健康资源"
              placeholder="搜索项目或资源名称"
              value={q}
              onChange={e => search(e.target.value)}
            />
            <span>{filtered.length} 项</span>
          </header>
        </div>
        <HealthRadar
          cluster={m.mode === 'native' ? null : m.name}
          axes={
            m.mode === 'native'
              ? nativeAxes(data, result.samples, errors.length)
              : axesFor(health, monitor)
          }
        />
      </div>
      {detail && (
        <Diagnosis
          key={detail.row.uid}
          item={detail}
          close={() => open(null)}
        />
      )}
      <div className={styles.rows}>
        {filtered.map(x => (
          <button key={x.row.uid} onClick={() => open(x)}>
            <span>
              {x.row.namespace && `${x.row.namespace}/`}
              {x.row.name}
            </span>
            <span>
              {x.k === 'nodes'
                ? x.row.status === 'True'
                  ? '就绪'
                  : '未就绪'
                : x.row.reason || x.row.status}
              查看诊断 →
            </span>
          </button>
        ))}
      </div>
    </section>
  )
}
