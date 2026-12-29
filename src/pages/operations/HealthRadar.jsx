import React from 'react'
import { Link } from 'react-router-dom'
import { historyPoints, resources } from './capacity'
import { path } from './model'
import styles from './index.scss'

export function axesFor(health, monitor) {
  const axes = [
    ['nodes', '节点就绪', 'diagnostics?scope=all'],
    ['pods', 'Pod 就绪', 'pods?scope=active'],
    ['components', '系统组件就绪', 'components'],
  ].map(([key, label, page]) => {
    const pair = health?.[key]
    const rate = pair?.total > 0 ? pair.ready / pair.total : null
    return {
      label,
      page,
      rate,
      alert: rate !== null && rate < 1,
      detail: rate === null ? '暂无数据' : `${pair.ready} / ${pair.total}`,
    }
  })
  resources.forEach(([, name, used, total]) => {
    const points = historyPoints(monitor?.cluster, used, total)
    const last = points[points.length - 1]
    axes.push({
      label: name === 'CPU' ? 'CPU 余量' : `${name}余量`,
      page: 'resources',
      rate: last ? Math.max(0, 1 - last.rate / 100) : null,
      alert: last?.rate >= 80,
      detail: last
        ? `截至 ${new Date(last.time * 1000).toLocaleTimeString('zh-CN', {
            hour12: false,
          })}`
        : '暂无数据',
    })
  })
  return axes
}

const percent = r => (r === null ? '—' : `${Number((100 * r).toFixed(1))}%`)
export default function HealthRadar({ axes, cluster }) {
  const point = (i, r) => [
    210 + Math.sin((i * 2 * Math.PI) / axes.length) * r,
    132 - Math.cos((i * 2 * Math.PI) / axes.length) * r,
  ]
  const complete = axes.every(a => a.rate !== null)
  const shape = radius =>
    axes.map((a, i) => point(i, radius ?? 88 * a.rate).join(',')).join(' ')
  return (
    <div className={styles.compactRadar}>
      <svg role="img" aria-label="集群健康雷达图" viewBox="0 0 420 268">
        {[88, 66, 44, 22].map(r => (
          <polygon
            key={r}
            points={shape(r)}
            fill={r === 88 ? '#f3f8fb' : 'none'}
            stroke="#d6e3ec"
          />
        ))}
        {axes.map((a, i) => (
          <line
            key={a.label}
            x1="210"
            y1="132"
            x2={point(i, 88)[0]}
            y2={point(i, 88)[1]}
            stroke="#d6e3ec"
          />
        ))}
        {complete && (
          <polygon
            points={shape()}
            fill="#00a878"
            fillOpacity=".18"
            stroke="#009974"
            strokeWidth="2"
          />
        )}
        {axes.map((a, i) => {
          const [x, y] = point(i, 104)
          const [cx, cy] = point(i, 88 * a.rate)
          const color =
            a.rate === null ? '#748499' : a.alert ? '#bd5700' : '#007c61'
          const label = (
            <text
              x={x}
              y={y - 5}
              textAnchor={
                Math.abs(x - 210) < 1 ? 'middle' : x > 210 ? 'start' : 'end'
              }
              fontSize="14"
              fill="#344861"
            >
              {a.label}
              <tspan x={x} dy="18" fontWeight="bold" fontSize="16" fill={color}>
                {percent(a.rate)}
              </tspan>
            </text>
          )
          return (
            <g key={a.label}>
              <title>
                {a.label} · {a.detail || percent(a.rate)}
              </title>
              {a.rate !== null && (
                <circle
                  cx={cx}
                  cy={cy}
                  r="4.5"
                  fill={color}
                  stroke="white"
                  strokeWidth="1.5"
                />
              )}
              {cluster ? (
                <Link to={path(cluster, a.page)}>{label}</Link>
              ) : (
                label
              )}
            </g>
          )
        })}
      </svg>
      <small>
        {complete
          ? '越靠外圈，就绪率或资源余量越高'
          : '缺失指标显示为 —，仅标出有效采样点'}
      </small>
    </div>
  )
}
