import React, { useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import Drain from './Drain'
import { collect } from './FleetPanel'
import { resourcePath, list, target, capacity } from './fleet'
import styles from './health.scss'

export function selects(selector, labels = {}) {
  if (!selector) return false
  const l = labels || {}
  return (
    Object.entries(selector.matchLabels || {}).every(([k, v]) => l[k] === v) &&
    (selector.matchExpressions || []).every(x => {
      const has = Object.prototype.hasOwnProperty.call(l, x.key)
      if (x.operator === 'Exists') return has
      if (x.operator === 'DoesNotExist') return !has
      if (x.operator === 'In') return has && x.values.includes(l[x.key])
      return x.operator === 'NotIn' && (!has || !x.values.includes(l[x.key]))
    })
  )
}
export function impact(pods, budgets) {
  const counts = new Map()
  const rows = pods.map(p => {
    const skip =
      p.owner?.startsWith('DaemonSet/') || p.owner?.startsWith('Node/')
    const matches = skip
      ? []
      : budgets.filter(
          b => p.namespace === b.namespace && selects(b.selector, p.labels)
        )
    for (const b of matches) counts.set(b, (counts.get(b) || 0) + 1)
    return { p, skip, matches }
  })
  return rows.map(({ p, skip, matches }) => ({
    p,
    skip,
    risks: [
      !skip && !p.owner && '无控制器',
      p.hasLocal && '本地卷',
      p.claims?.length && '关联 PVC',
      matches.length > 1 && '多个 PDB',
      ...matches.map(b =>
        b.observed && b.allowed >= counts.get(b)
          ? '受 PDB 保护'
          : 'PDB 余量不足或未知'
      ),
    ].filter(Boolean),
  }))
}
export default function NodeReview({ m, row }) {
  const [report, set] = useState()
  const [tick, refresh] = useState(0)
  useEffect(() => {
    let live = true
    set(null)
    async function run() {
      const [inventory, metrics] = await Promise.all([
        collect(m, ['nodes', 'pods', 'poddisruptionbudgets'], () => live),
        list(m, 'metrics').catch(() => ({ rows: [] })),
      ])
      if (!live) return
      const rows = k => inventory.data.filter(x => x.k === k).map(x => x.row)
      const current = rows('nodes').find(n => n.uid === row.uid)
      if (!current) {
        set({ error: true })
        return
      }
      const pods = rows('pods').filter(
        p =>
          p.node === current.name && !['Succeeded', 'Failed'].includes(p.status)
      )
      const items = impact(pods, rows('poddisruptionbudgets'))
      const other = rows('nodes').filter(
        n => n.uid !== row.uid && !n.unschedulable && n.status === 'True'
      ).length
      set({
        current,
        items,
        other,
        errors: inventory.errors,
        usage: capacity(
          [current],
          metrics.rows.filter(
            x => Math.abs(Date.parse(x.timestamp) - Date.now()) < 120000
          )
        ),
      })
    }
    run()
    return () => {
      live = false
    }
  }, [tick])
  if (!report || report.error)
    return <p>{report ? '无法复核节点身份' : '正在汇总节点维护影响…'}</p>
  const { current: n, items, errors, other, usage } = report
  return (
    <div className={styles.release}>
      <strong>节点维护影响分析</strong>
      <p>
        {n.os} · {n.kernel} · {n.runtime} · kubelet {n.version} · 压力条件{' '}
        {n.pressure?.join('、') || '未报告'}
      </p>
      <p>
        {n.unschedulable ? '已暂停调度' : '允许调度'} · {usage} · Pod 上限{' '}
        {n.podLimit} · 污点{' '}
        {n.taints?.map(x => `${x.key}:${x.effect}`).join('、') || '无'}
      </p>
      <p>
        当前活跃 {items.length} · 跳过守护或静态容器组{' '}
        {items.filter(x => x.skip).length} · 其他就绪且未暂停调度节点 {other}
      </p>
      {!other && <b>没有其他可用节点，请勿直接排空。</b>}
      {errors.length > 0 && (
        <details open>
          <summary>预检信息不完整，请先核实权限</summary>
          {errors.join('、')}
        </details>
      )}
      <p>
        只读预估，不执行驱逐。容量、亲和性、本地存储和副本中断预算仍需维护前复核。
      </p>
      <header>
        <button onClick={() => refresh(tick + 1)}>重新分析</button>
        {m.mode === 'native' ? (
          <Link to={target(m, 'nodes')}>进入节点维护 →</Link>
        ) : (
          <Link
            to={`/operations/${m.name}/nodes?node=${encodeURIComponent(
              n.name
            )}`}
          >
            进入节点维护 →
          </Link>
        )}
      </header>
      {m.mode === 'native' && (
        <Drain
          m={m}
          node={n}
          items={items}
          blocked={
            !other ||
            errors.length > 0 ||
            items.some(x => !x.skip && x.risks.some(r => r !== '受 PDB 保护'))
          }
        />
      )}
      <details>
        <summary>受影响的容器组与风险</summary>
        {items.map(({ p, skip, risks }) => (
          <p key={p.uid}>
            <Link to={resourcePath(m, 'pods', p)}>
              {p.namespace}/{p.name}
            </Link>{' '}
            · {skip ? '跳过' : '需评估'} {risks.join('、')}
          </p>
        ))}
      </details>
    </div>
  )
}
