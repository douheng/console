import React, { useState } from 'react'
import { saveAs } from 'file-saver'
import { Link } from 'react-router-dom'
import { devicePath } from './InsightPanels'
import { placement } from './placement'
import styles from './index.scss'

export default function ResourceMap({
  nodes,
  kind,
  base,
  idleCards = [],
  windowLabel,
  historyReady,
  cluster,
}) {
  const [size, setSize] = useState(4)
  const [pool, setPool] = useState('')
  const [review, setReview] = useState(false)
  const pools = [...new Set(nodes.map(n => n.pool).filter(Boolean))].sort()
  const selected = pools.includes(pool) ? pool : ''
  const idle = new Set(idleCards.map(c => c.id))
  const rows = nodes
    .filter(n => !selected || n.pool === selected)
    .map(n => {
      const row = placement(n, size)
      const quiet = row.cards.filter(c => idle.has(c.id)).length
      const actions = []
      if (n.resources.some(r => r.partitioned))
        actions.push('共享或分区资源，请核对份额')
      if (row.excess) actions.push('核对进程与分配')
      if (quiet) actions.push('复核 ' + quiet + ' 张已分配零活动卡')
      if (row.profile?.whole && !row.profile.complete)
        actions.push('核对设备采集')
      if (row.capped) actions.push('核对单 Pod 上限')
      if (row.fragments) actions.push('余卡可安排较小任务')
      return { ...row, quiet, actions }
    })
  const flagged = rows.filter(r => r.excess > 0)
  const visible = review ? flagged : rows
  const known = visible.filter(r => r.free != null)
  const sum = key => known.reduce((total, row) => total + row[key], 0)
  function download() {
    const report = {
      cluster,
      kind,
      pool: selected,
      cardsPerPod: size,
      reviewOnly: review,
      exportedAt: new Date().toISOString(),
      historyWindow: windowLabel,
      nodes: visible.map(
        ({
          node,
          free,
          fits,
          fragments,
          capped,
          excess,
          quiet,
          actions,
          profile,
        }) => ({
          name: node.name,
          pool: node.pool,
          model: node.models,
          arch: node.arch,
          resource: profile?.resource,
          minMemoryBytes: profile?.minMemory,
          eligible: free,
          fits: free == null ? null : fits,
          fragments: free == null ? null : fragments,
          capped: free == null ? null : capped,
          excess,
          confirmedIdleCards: historyReady || quiet ? quiet : null,
          actions,
        })
      ),
    }
    saveAs(
      new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' }),
      kind + '-资源优化.json'
    )
  }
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
        <button disabled={!visible.length} onClick={download}>
          导出优化报告
        </button>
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
        · 未计入 {visible.length - known.length} 个节点
      </p>
      <small>
        按池内可调度整卡估算，未核对项目配额、卷和型号。格内为实时利用率，横线表示缺样，点击查看设备归属。
      </small>
      <div className={styles.mapRows}>
        {visible.map(
          ({ node, cards, free, excess, fits, actions, profile }) => (
            <div key={node.name}>
              <div>
                <b>{node.name}</b>
                <small>
                  {node.poolLabel} · {node.models || '型号未知'}
                  {profile?.minMemory &&
                    ' · 最小单卡 ' +
                      (profile.minMemory / 2 ** 30).toFixed(1) +
                      ' GiB'}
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
                {actions.length > 0 && <small>{actions.join(' · ')}</small>}
                {excess > 0 && (
                  <small className={styles.note}>
                    活跃卡比分配多 {excess} 张，待核查
                  </small>
                )}
              </div>
            </div>
          )
        )}
        {!visible.length && '当前筛选下没有待核查节点'}
      </div>
      <small>
        零活动卡按近 {windowLabel}{' '}
        的完整采样和当前分配核对。进程数或利用率大于零、显存占用达到 1 GiB
        任一满足即标记活跃。仅在整卡数量匹配时提示差异，采样时差也可能导致差异。请核对进程和分配记录，不自动回收。
      </small>
    </section>
  )
}
