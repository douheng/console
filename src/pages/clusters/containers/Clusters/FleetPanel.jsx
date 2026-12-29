import React, { useState, useEffect } from 'react'
import { Button } from '@kube-design/components'
import { Link } from 'react-router-dom'
import { Batch } from './Governance'
import Diagnosis from './Diagnosis'
import { kinds, list, scoped, resourcePath, capacity, workload } from './fleet'
import styles from './fleet.scss'

export function abnormal(k, r) {
  if (k === 'nodes') return r.status !== 'True'
  if (k === 'pods')
    return r.status !== 'Succeeded' && (!r.podReady || !!r.reason)
  if (workload(k)) return r.status !== 'Ready'
  return ['Failed', 'Warning', 'Lost', 'Pending'].includes(r.status)
}
export async function collect(m, keys, live) {
  const data = []
  const errors = []
  let projects
  if (m.mode === 'native' && keys.some(scoped)) {
    try {
      projects = (await list(m, 'namespaces', null, live)).rows
    } catch (e) {
      errors.push(`${m.name} · 项目列表 · ${e.message}`)
      projects = []
    }
  }
  const jobs = keys.flatMap(k =>
    scoped(k) && projects ? projects.map(r => [k, r.name]) : [[k, null]]
  )
  async function worker() {
    while (live() && jobs.length) {
      const [k, ns] = jobs.shift()
      try {
        const rows =
          k === 'namespaces' && projects
            ? projects
            : (await list(m, k, ns, live)).rows
        for (const row of rows) data.push({ m, k, row })
      } catch (e) {
        errors.push(
          [m.name, ns, kinds[k], e.message].filter(Boolean).join(' · ')
        )
      }
    }
  }
  await Promise.all([worker(), worker()])
  return { data, errors }
}
const summary = ['nodes', 'deployments', 'statefulsets', 'daemonsets', 'pods']
export default function Fleet({ members }) {
  const [notice, notify] = useState('')
  const [detail, open] = useState(null)
  const [selected, pick] = useState('')
  const [query, search] = useState('')
  const [kind, select] = useState('')
  const [project, scope] = useState('')
  const [issue, filter] = useState(false)
  const [tick, refresh] = useState(0)
  const [limit, more] = useState(15)
  const [result, set] = useState(null)
  const [expanded, expand] = useState(true)
  const [auto, schedule] = useState(false)
  const mode = expanded ? 'full' : 'summary'
  useEffect(() => {
    let active = true
    let timer
    const live = () => active
    const queue = members.filter(m => !selected || m.memberKey === selected)
    const data = []
    const errors = []
    const loads = []
    async function next() {
      while (active && queue.length) {
        const member = queue.shift()
        const batch = await collect(
          member,
          expanded ? Object.keys(kinds) : summary,
          live
        )
        if (!active) return
        const sample = await list(member, 'metrics', null, live).catch(() => ({
          rows: [],
        }))
        const nodes = batch.data.filter(x => x.k === 'nodes').map(x => x.row)
        loads.push(`${member.name} · ${capacity(nodes, sample.rows)}`)
        for (const item of batch.data) data.push(item)
        errors.push(...batch.errors)
      }
    }
    open(null)
    set(null)
    Promise.all([next(), next()]).then(() => {
      if (!active) return
      data.sort(
        (a, b) =>
          a.m.name.localeCompare(b.m.name) ||
          String(a.row.name).localeCompare(b.row.name)
      )
      set({ data, errors, loads })
      if (auto) timer = setTimeout(() => refresh(t => t + 1), 30000)
    })
    return () => {
      active = false
      clearTimeout(timer)
    }
  }, [members, selected, mode, tick, auto])
  const rows = result?.data || []
  const visible = rows.filter(
    ({ m, k, row }) =>
      (!kind || k === kind) &&
      (!issue || abnormal(k, row)) &&
      (!project || project === row.namespace) &&
      [m.name, row.name, row.namespace, row.reason, kinds[k]].some(x =>
        x?.toLowerCase().includes(query.trim().toLowerCase())
      )
  )
  const change = k => {
    select(k)
    filter(false)
    more(15)
    scope('')
    open(null)
    if (!summary.includes(k)) expand(true)
  }
  const problems = rows.filter(x => abnormal(x.k, x.row))
  return (
    <div className={styles.box}>
      <div className={styles.tools}>
        <strong>全局资源</strong>
        <select
          aria-label="资源集群"
          value={selected}
          onChange={e => {
            pick(e.target.value)
            scope('')
          }}
        >
          <option value="">全部集群</option>
          {members.map(m => (
            <option key={m.memberKey} value={m.memberKey}>
              {m.name}
            </option>
          ))}
        </select>
        <Button onClick={() => refresh(tick + 1)}>刷新资源</Button>
        <label>
          <input
            type="checkbox"
            checked={auto}
            onChange={() => schedule(!auto)}
          />{' '}
          每 30 秒刷新
        </label>
      </div>
      {result?.errors.length > 0 && (
        <details>
          <summary>统计不完整 · {result.errors.length} 项读取失败</summary>
          {result.errors.map((e, i) => (
            <p key={i}>{e}</p>
          ))}
        </details>
      )}
      {result && (
        <details open>
          <summary>集群用量 · 按有指标的节点可分配资源计算</summary>
          <div className={styles.grid}>
            {result.loads.map(line => (
              <div key={line}>{line}</div>
            ))}
          </div>
        </details>
      )}
      <div className={styles.summary}>
        {summary.concat('issues').map(k => (
          <button
            key={k}
            onClick={() => {
              change(k === 'issues' ? '' : k)
              filter(k === 'issues')
              search('')
            }}
          >
            {kinds[k] || '需关注'}
            <strong>
              {!result
                ? '…'
                : k === 'issues'
                ? problems.length
                : rows.filter(x => x.k === k).length}
            </strong>
          </button>
        ))}
      </div>
      <div className={styles.tools}>
        <select
          aria-label="资源类型"
          value={kind}
          onChange={e => change(e.target.value)}
        >
          <option value="">全部资源</option>
          {Object.keys(kinds).map(k => (
            <option key={k} value={k}>
              {kinds[k]}
            </option>
          ))}
        </select>
        <select
          aria-label="资源项目"
          value={project}
          onChange={e => {
            open(null)
            scope(e.target.value)
          }}
        >
          <option value="">全部项目</option>
          {Array.from(new Set(rows.map(x => x.row.namespace).filter(Boolean)))
            .sort()
            .map(x => (
              <option key={x}>{x}</option>
            ))}
        </select>
        <input
          aria-label="全局搜索"
          placeholder="名称、集群、项目或原因"
          value={query}
          onChange={e => {
            open(null)
            search(e.target.value)
          }}
        />
        <label>
          <input
            type="checkbox"
            checked={issue}
            onChange={() => filter(!issue)}
          />{' '}
          仅需关注
        </label>
      </div>
      {notice && <p role="status">{notice}</p>}
      {!auto &&
        workload(kind) &&
        project &&
        !project.startsWith('kube-') &&
        project !== 'douheng-system' &&
        visible.some(
          v =>
            v.m.mode !== 'native' || (v.row.grants?.get && v.row.grants?.update)
        ) &&
        members
          .filter(m => m.memberKey === selected)
          .map(m => (
            <Batch
              kind={kind}
              key={JSON.stringify([
                kind,
                selected,
                project,
                query,
                issue,
                tick,
              ])}
              m={m}
              ns={project}
              rows={visible
                .map(v => v.row)
                .filter(
                  r =>
                    m.mode !== 'native' || (r.grants?.get && r.grants?.update)
                )}
              refresh={msg => {
                notify(msg)
                refresh(t => t + 1)
              }}
            />
          ))}
      {workload(kind) && (
        <p>批量操作需选择集群及具体非系统项目，并关闭自动刷新。</p>
      )}
      {!result ? (
        <p>正在按集群权限读取资源…</p>
      ) : (
        <>
          <p>
            当前授权范围内匹配 {visible.length} 条 · 选择全部资源可跨类型搜索
          </p>
          {detail && <Diagnosis item={detail} close={() => open(null)} />}
          <div className={styles.scroll}>
            <table>
              <thead>
                <tr>
                  {['资源名称', '集群', '项目', '类型', '状态', '操作'].map(
                    t => (
                      <th key={t}>{t}</th>
                    )
                  )}
                </tr>
              </thead>
              <tbody>
                {visible.slice(0, limit).map(({ m, k, row }) => (
                  <tr key={m.memberKey + k + row.uid}>
                    <td>
                      <button
                        className={styles.name}
                        onClick={() => open({ m, k, row })}
                      >
                        {row.name}
                      </button>
                    </td>
                    <td>{m.name}</td>
                    <td>{row.namespace || '—'}</td>
                    <td>{kinds[k]}</td>
                    <td className={abnormal(k, row) ? styles.warn : ''}>
                      {row.reason ||
                        (k === 'nodes'
                          ? row.status === 'True'
                            ? '就绪'
                            : '未就绪'
                          : row.status) ||
                        '—'}
                    </td>
                    <td>
                      {m.mode === 'native' || k !== 'events' ? (
                        <Link to={resourcePath(m, k, row)}>管理</Link>
                      ) : (
                        '—'
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {visible.length > limit && (
            <Button onClick={() => more(limit + 30)}>加载更多</Button>
          )}
        </>
      )}
    </div>
  )
}
