import React, { useState } from 'react'
import { Link } from 'react-router-dom'
import { devicePath } from './InsightPanels'
import { placement } from './placement'
import styles from './index.scss'

export default function ResourceMap({ nodes, kind, base }) {
  const [size, setSize] = useState(4)
  const [pool, setPool] = useState('')
  const [review, setReview] = useState(false)
  const pools = [...new Set(nodes.map(n => n.pool).filter(Boolean))].sort()
  const selected = pools.includes(pool) ? pool : ''
  const rows = nodes
    .filter(n => !selected || n.pool === selected)
    .map(n => placement(n, size))
  const known = rows.filter(r => r.free != null)
  const sum = key => known.reduce((total, row) => total + row[key], 0)
  const flagged = rows.filter(r => r.excess > 0)
  const visible = review ? flagged : rows
  return (
    <section className={styles.resourceMap}>
      <h2>{kind} 设备热力图与资源碎片</h2>
      <div className={styles.mapControls}>
        <select
          aria-label="热力图资源池"
          value={selected}
          onChange={e => setPool(e.target.value)}
        >
          <option value="">全部资源池</option>
          {pools.map(p => (
            <option key={p} value={p}>
              {p}
            </option>
          ))}
        </select>
        <select
          aria-label="单 Pod 申请卡数"
          value={size}
          onChange={e => setSize(Number(e.target.value))}
        >
          {[1, 2, 4, 8, 16].map(n => (
            <option key={n} value={n}>
              单 Pod · {n} 卡
            </option>
          ))}
        </select>
        <label>
          <input
            type="checkbox"
            checked={review}
            onChange={e => setReview(e.target.checked)}
          />{' '}
          仅看占用待核查（{flagged.length}）
        </label>
      </div>
      <p>
        {known.length ? (
          <>
            可容纳该规格的节点 <b>{known.filter(r => r.fits).length}</b> ·
            按节点分组后零散 <b>{sum('fragments')} 卡</b> · 单 Pod 上限受限{' '}
            <b>{sum('capped')} 卡</b>
          </>
        ) : (
          '暂无可估算的整卡容量'
        )}{' '}
        · 未计入 {rows.length - known.length} 个节点
      </p>
      <small>
        按池内可调度整卡估算，未核对项目配额、卷和型号。格内为实时利用率，横线表示缺样，点击查看设备归属。
      </small>
      <div className={styles.mapRows}>
        {visible.map(({ node, cards, free, excess, fits }) => (
          <div key={node.name}>
            <div>
              <b>{node.name}</b>
              <small>
                {node.poolLabel} · {node.models || '型号未知'}
              </small>
            </div>
            <div className={styles.mapCells}>
              {cards.map(c => (
                <Link
                  key={c.id}
                  to={devicePath(base, c)}
                  data-level={c.level}
                  title={node.name + ' / ' + c.name + ' · ' + c.label}
                >
                  {c.name} <b>{c.label}</b>
                </Link>
              ))}
              {!cards.length && '暂无整卡样本'}
            </div>
            <div>
              {free == null
                ? '容量未知'
                : '可用 ' + free + ' 卡 · ' + (fits ? '可放置' : '不满足')}
              {excess > 0 && (
                <small className={styles.note}>
                  活跃卡比分配多 {excess} 张，待核查
                </small>
              )}
            </div>
          </div>
        ))}
        {!visible.length && '当前筛选下没有待核查节点'}
      </div>
      <small>
        进程数或利用率大于零、显存占用达到 1 GiB
        任一满足即标记活跃。仅在整卡数量匹配时提示差异，采样时差也可能导致差异。请核对进程和分配记录，不自动回收。
      </small>
    </section>
  )
}
