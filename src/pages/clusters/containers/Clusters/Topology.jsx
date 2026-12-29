import React, { useState } from 'react'
import { Link } from 'react-router-dom'
import { Button } from '@kube-design/components'
import { resourcePath, kinds, workload } from './fleet'
import styles from './fleet.scss'

export function matches(service, pod) {
  const selector = Object.entries(service.selector || {})
  return (
    service.namespace === pod.namespace &&
    selector.length > 0 &&
    selector.every(([k, v]) => pod.labels?.[k] === v)
  )
}
export function owned(k, row, items, sets) {
  const ids = new Set(
    sets
      .filter(x => x.ownerUID === row.uid && x.namespace === row.namespace)
      .map(x => x.uid)
  )
  return items.filter(
    p =>
      p.namespace === row.namespace &&
      p.ownerUID &&
      (k === 'deployments' ? ids.has(p.ownerUID) : p.ownerUID === row.uid)
  )
}
export default function Topology({ item, state }) {
  const { m, k, row } = item
  const [limit, extend] = useState(8)
  const [only, filter] = useState(false)
  const pods = state.pods.filter(
    p => !only || (!p.podReady && p.status !== 'Succeeded')
  )
  const box = (kind, r) =>
    r ? (
      <Link
        key={kind + r.name}
        className={styles.vertex}
        to={resourcePath(m, kind, r)}
        title={r.name}
      >
        <small>
          {kinds[kind]} {r.status}
        </small>
        <strong>{r.name}</strong>
      </Link>
    ) : (
      <span>—</span>
    )
  return (
    <div className={styles.diagram}>
      <div className={styles.tools}>
        <strong>资源拓扑</strong>
        <span>
          {state.guess
            ? '虚线为名称推测，缺少副本集读取权限'
            : workload(k)
            ? '按控制器 UID 核对'
            : '按资源引用与标签选择器匹配'}
        </span>
        <label>
          <input
            type="checkbox"
            checked={only}
            onChange={e => filter(e.target.checked)}
          />{' '}
          仅异常容器组
        </label>
      </div>
      {!pods.length && <p>当前范围没有匹配的容器组</p>}
      {pods.slice(0, limit).map(p => {
        const services = state.services.filter(s => matches(s, p))
        const ingresses = state.ingresses.filter(
          i =>
            i.namespace === p.namespace &&
            services.some(s => i.services?.includes(s.name))
        )
        return (
          <div className={styles.lane} key={p.uid}>
            <div>
              {ingresses.length ? (
                ingresses.map(i => box('ingresses', i))
              ) : (
                <small>未匹配入口</small>
              )}
            </div>
            <div>
              {services.length ? (
                services.map(s => box('services', s))
              ) : (
                <small>未匹配服务</small>
              )}
            </div>
            {workload(k) && <div>{box(k, row)}</div>}
            <div className={state.guess ? styles.guess : ''}>
              {box('pods', p)}
            </div>
            <div>
              {p.node ? box('nodes', { name: p.node }) : '未调度'}
              {p.claims?.map(name =>
                box('persistentvolumeclaims', { name, namespace: p.namespace })
              )}
            </div>
          </div>
        )
      })}
      {pods.length > limit && (
        <Button onClick={() => extend(limit + 8)}>展开更多路径</Button>
      )}
    </div>
  )
}
