import React, { useState } from 'react'
import { Link } from 'react-router-dom'
import { api, nativeCall } from './nativeApi'
import styles from './watch.scss'

const names = { cpu: 'CPU 使用率', ram: '内存使用率', missing: '节点指标缺失' }
export function normalizeAlerts(m, data) {
  if (m.mode === 'native') {
    if (!data.policy || !Array.isArray(data.points))
      throw new Error('暂无采集记录')
    return {
      warning: !data.policy.enabled
        ? '规则未启用'
        : !data.points.length ||
          Date.now() / 1000 - data.points[data.points.length - 1].t > 150
        ? '采集已中断'
        : '',
      items: (data.events || []).map(a => ({
        m,
        title: names[a.kind],
        state: a.end
          ? a.closed
            ? '已关闭'
            : '已恢复'
          : a.acknowledged
          ? '已确认'
          : '告警中',
        time: a.start * 1000,
        level: a.kind === 'missing' ? 'critical' : 'warning',
        detail: a.acknowledged ? `确认人 ${a.acknowledged}` : '原生集群规则',
        a,
        manage: data.manage,
        revision: data.revision,
      })),
    }
  }
  if (!Array.isArray(data.data?.alerts)) throw new Error('Prometheus 响应异常')
  return {
    items: data.data.alerts.map(a => ({
      m,
      title: a.labels?.alertname || '未命名规则',
      state: a.state === 'pending' ? '等待触发' : '告警中',
      time: Date.parse(a.activeAt),
      level: a.labels?.severity || 'unknown',
      detail: [a.labels?.namespace, a.labels?.instance, a.annotations?.summary]
        .filter(Boolean)
        .join(' · '),
    })),
  }
}
export async function readAlerts(m) {
  const native = m.mode === 'native'
  try {
    const path = native
      ? `${api}/${m.uid}/trend`
      : `api/clusters/${encodeURIComponent(
          m.name
        )}/v1/namespaces/kubesphere-monitoring-system/services/prometheus-k8s:9090/proxy/api/v1/alerts`
    return normalizeAlerts(m, await nativeCall('get', path))
  } catch (e) {
    return {
      items: [],
      warning:
        e.status === 403
          ? '无告警读取权限'
          : native
          ? '历史接口不可用'
          : 'Prometheus 不可用',
    }
  }
}
export default function Center({ rows, refresh }) {
  const [scope, choose] = useState('')
  const [keyword, search] = useState('')
  const [mode, show] = useState('active')
  const [level, rank] = useState('')
  const [busy, lock] = useState(false)
  const [msg, status] = useState('')
  const [limit, more] = useState(10)
  const sources = rows.filter(r => !scope || scope === r.m.memberKey)
  const all = sources
    .flatMap(r => r.alerts.items)
    .sort((a, b) => b.time - a.time)
  const active = all.filter(x => !x.a?.end)
  const filtered = (mode === 'active' ? active : all).filter(
    x =>
      (!level || level === x.level) &&
      [x.title, x.detail, x.m.name, x.state]
        .join(' ')
        .toLowerCase()
        .includes(keyword.trim().toLowerCase())
  )
  const warnings = sources.filter(r => r.alerts.warning)
  async function ack(x) {
    lock(true)
    try {
      await nativeCall('put', `${api}/${x.m.uid}/alerts`, {
        ack: x.a.kind,
        start: x.a.start,
        revision: x.revision,
      })
      status(`${x.m.name} · 已确认 ${x.title}`)
      refresh()
    } catch (e) {
      status('确认失败，请刷新后检查权限和告警状态')
    } finally {
      lock(false)
    }
  }
  return (
    <div className={styles.center}>
      <header>
        <strong>告警列表</strong>
        <b>活跃 {active.length}</b>
        <select
          aria-label="告警来源集群"
          value={scope}
          onChange={e => choose(e.target.value)}
        >
          <option value="">全部集群</option>
          {rows.map(r => (
            <option value={r.m.memberKey} key={r.m.memberKey}>
              {r.m.name}
            </option>
          ))}
        </select>
        <select
          aria-label="告警状态"
          value={mode}
          onChange={e => show(e.target.value)}
        >
          <option value="active">活跃告警</option>
          <option value="all">含原生历史</option>
        </select>
        <select
          aria-label="告警级别"
          value={level}
          onChange={e => rank(e.target.value)}
        >
          <option value="">全部级别</option>
          {Array.from(
            new Set(
              rows.flatMap(r => r.alerts.items.map(a => a.level)).concat(level)
            )
          )
            .filter(Boolean)
            .map(v => (
              <option key={v}>{v}</option>
            ))}
        </select>
        <input
          type="text"
          aria-label="查找告警"
          placeholder="搜索规则、实例或状态"
          value={keyword}
          onChange={e => search(e.target.value)}
        />
      </header>
      <div className={styles.sources}>
        {sources.map(({ m, alerts }) => (
          <div key={m.memberKey}>
            <strong>{m.name}</strong>
            <p>
              {alerts.warning ||
                `活跃 ${alerts.items.filter(i => !i.a?.end).length} 条`}
            </p>
            <Link
              to={
                m.mode === 'native'
                  ? `/cluster-checks?member=${encodeURIComponent(m.memberKey)}`
                  : `/clusters/${m.name}/alert-rules`
              }
            >
              告警规则 →
            </Link>
          </div>
        ))}
      </div>
      {warnings.map(r => (
        <p key={r.m.memberKey} style={{ color: '#ffc687' }}>
          {r.m.name} · {r.alerts.warning}
        </p>
      ))}
      {msg && <p role="status">{msg}</p>}
      {filtered.slice(0, limit).map((x, i) => (
        <div className={styles.line} key={x.m.memberKey + i}>
          <span style={{ color: x.a?.end ? '#adc4d8' : '#ffc687' }}>
            {x.state} · {x.level}
          </span>
          <Link to={x.m.entry}>{x.m.name} ↗</Link>
          <div>
            <b>{x.title}</b>
            <p>{x.detail}</p>
          </div>
          <span>{new Date(x.time).toLocaleString()}</span>
          {x.a ? (
            x.manage &&
            !x.a.end &&
            !x.a.acknowledged && (
              <button disabled={busy} onClick={() => ack(x)}>
                确认事件
              </button>
            )
          ) : (
            <Link to={`/clusters/${x.m.name}/alerts`}>查看告警</Link>
          )}
        </div>
      ))}
      {filtered.length > limit && (
        <button onClick={() => more(limit + 10)}>显示更多</button>
      )}
      {!filtered.length && (
        <p>{rows.length ? '已读取的来源中暂无匹配告警' : '正在读取告警…'}</p>
      )}
      <footer>
        原生成员展示本平台告警 · 主集群和增强成员读取 Prometheus
        当前告警及等待中的规则
      </footer>
    </div>
  )
}
