import React, { useState, useEffect, useRef } from 'react'
import { Button } from '@kube-design/components'
import { Link } from 'react-router-dom'
import { api, nativeCall, nativePath } from './nativeApi'
import { list, usageTotals } from './fleet'
import { fetchDeployment, updateDeployment } from './Rollout'
import Trend from './Trend'
import styles from './fleet.scss'

function formatCPU(v) {
  const match = /^([0-9.]+)(n|u|m)?$/.exec(v)
  if (!match) return v
  const factor = { n: 1e-6, u: 0.001, m: 1 }[match[2]] || 1000
  return `${Math.round(Number(match[1]) * factor)} m`
}
function formatMemory(v) {
  return v.endsWith('Ki') ? `${Math.round(parseFloat(v) / 1024)} MiB` : v
}
export async function prepare(
  m,
  ns,
  rows,
  kind = 'deployments',
  op = '重启',
  args = {}
) {
  if (
    !m ||
    !ns ||
    ns.startsWith('kube-') ||
    ns === 'douheng-system' ||
    !rows.length ||
    rows.length > 10
  )
    throw new Error('请在同一非系统项目选择 1 至 10 个工作负载')
  const batch = []
  for (const row of rows) {
    if (row.namespace !== ns) throw new Error('项目不匹配')
    const q = new URLSearchParams({
      resource: kind,
      namespace: ns,
      name: row.name,
    })
    const base = `${api}/${m.uid}`
    const manifest =
      m.mode !== 'native'
        ? await fetchDeployment(m, row, kind)
        : await nativeCall('get', `${base}/manifest?${q}`)
    if (
      manifest.metadata.uid !== row.uid ||
      manifest.metadata.resourceVersion !== row.resourceVersion
    )
      throw new Error(`${row.name} 已变化，请刷新`)
    if (op === '调整副本') {
      if (kind === 'daemonsets' || !/^\d{1,5}$/.test(args.replicas))
        throw new Error('请输入有效副本数')
      manifest.spec.replicas = Number(args.replicas)
    } else if (op === '更新镜像' || op === '资源配置') {
      const container = manifest.spec.template.spec.containers.find(
        x => x.name === args.container
      )
      if (!container) throw new Error(`${row.name} 未找到指定容器`)
      if (op === '更新镜像') {
        if (!args.image?.trim() || /\s/.test(args.image))
          throw new Error('请填写镜像地址')
        container.image = args.image
      } else {
        if (!args.cpu && !args.memory) throw new Error('至少填写一项资源值')
        const resources = container.resources || (container.resources = {})
        const key = args.limits ? 'limits' : 'requests'
        resources[key] = {
          ...resources[key],
          ...(args.cpu ? { cpu: args.cpu } : {}),
          ...(args.memory ? { memory: args.memory } : {}),
        }
      }
    } else {
      const meta =
        manifest.spec.template.metadata ||
        (manifest.spec.template.metadata = {})
      meta.annotations = {
        ...meta.annotations,
        'kubectl.kubernetes.io/restartedAt': new Date().toISOString(),
      }
    }
    if (m.mode !== 'native') {
      delete manifest.metadata.managedFields
      delete manifest.status
      await updateDeployment(m, manifest, false, kind)
      batch.push({ manifest, name: row.name })
    } else {
      const payload = {
        manifest,
        verb: 'update',
        uid: row.uid,
        resourceVersion: row.resourceVersion,
      }
      const url = `${base}/changes?${q}`
      const result = await nativeCall('post', url, payload)
      if (result.applied !== false) throw new Error('预检结果异常')
      batch.push({ url, payload, name: row.name })
    }
  }
  return batch
}
export function Batch({ m, ns, rows, refresh, kind = 'deployments' }) {
  const [op, choose] = useState('重启')
  const [args, fill] = useState({})
  function field(key, title) {
    return (
      <input
        aria-label={title}
        placeholder={title}
        value={args[key] || ''}
        onChange={e => fill({ ...args, [key]: e.target.value })}
      />
    )
  }
  const [chosen, pick] = useState([])
  const [preview, review] = useState(null)
  const [confirm, type] = useState('')
  const [status, show] = useState('')
  const [busy, wait] = useState(false)
  const live = useRef(true)
  useEffect(
    () => () => {
      live.current = false
    },
    []
  )
  const expected = `${m.name}/${ns}`
  async function run() {
    if (busy) return
    wait(true)
    const done = []
    try {
      if (!preview) {
        show('正在核对权限并逐项预检…')
        review(
          await prepare(
            m,
            ns,
            rows.filter(r => chosen.includes(r.uid)),
            kind,
            op,
            args
          )
        )
        show('预检通过。将逐项提交，失败时停止，已提交项目不会自动回滚。')
      } else if (confirm === expected) {
        for (const task of preview) {
          if (!live.current) return
          if (task.manifest)
            await updateDeployment(m, task.manifest, true, kind)
          else {
            const result = await nativeCall('post', task.url, {
              ...task.payload,
              confirm: task.name,
            })
            if (!result.applied) throw new Error(`${task.name} 未确认执行`)
          }
          done.push(task.name)
        }
        if (live.current)
          refresh(`已提交${op} · ${expected} · ${done.join('、')}`)
      }
    } catch (e) {
      show(
        `操作中止 · ${e.message} · 已确认提交 ${done.length} 项。请刷新核对实际状态。`
      )
      review(null)
      type('')
    } finally {
      wait(false)
    }
  }
  return (
    <div className={styles.detail}>
      <strong>批量操作 · {expected}</strong>
      <p>
        仅限此项目当前筛选结果，最多 10
        项。操作前将检查每个资源的身份、版本和权限。
      </p>
      <fieldset disabled={busy || !!preview} className={styles.tools}>
        <select
          aria-label="批量操作"
          value={op}
          onChange={e => {
            choose(e.target.value)
            fill({})
            show('')
          }}
        >
          <option>重启</option>
          {kind !== 'daemonsets' && <option>调整副本</option>}
          <option>更新镜像</option>
          <option>资源配置</option>
        </select>
        {op === '调整副本' && field('replicas', '目标副本数')}
        {['资源配置', '更新镜像'].includes(op) &&
          field('container', '容器名称')}
        {op === '更新镜像' && field('image', '新镜像')}
        {op === '资源配置' && (
          <>
            <select
              aria-label="资源类型设置"
              onChange={e =>
                fill({ ...args, limits: e.target.value === 'limits' })
              }
            >
              <option value="requests">资源请求</option>
              <option value="limits">资源上限</option>
            </select>
            {field('cpu', 'CPU 如 200m')}
            {field('memory', '内存如 256Mi')}
            <span>留空保持原值</span>
          </>
        )}
      </fieldset>
      <div className={styles.tools}>
        {rows.map(r => (
          <label key={r.uid}>
            <input
              type="checkbox"
              disabled={busy || !!preview}
              checked={chosen.includes(r.uid)}
              onChange={e =>
                pick(
                  e.target.checked
                    ? [...chosen, r.uid]
                    : chosen.filter(id => id !== r.uid)
                )
              }
            />
            {r.name}
          </label>
        ))}
      </div>
      <p>{status}</p>
      {preview && (
        <>
          <p>确认目标 · {preview.map(t => t.name).join('、')}</p>
          <input
            aria-label="确认集群和项目"
            placeholder={expected}
            value={confirm}
            onChange={e => type(e.target.value)}
          />
          <Button
            disabled={busy}
            onClick={() => {
              review(null)
              show('')
              type('')
            }}
          >
            取消预检
          </Button>
        </>
      )}
      <Button
        disabled={
          busy ||
          !chosen.length ||
          chosen.length > 10 ||
          (!!preview && confirm !== expected)
        }
        onClick={run}
      >
        {preview ? `确认批量${op}` : '批量预检'}
      </Button>
    </div>
  )
}
export default function Governance({ member: m }) {
  const [tick, reload] = useState(0)
  const [records, history] = useState()
  const native = m.mode === 'native'
  useEffect(() => {
    let live = true
    history(null)
    const route = native
      ? `${api}/${m.uid}/audit`
      : `kapis/clusters/${m.name}/tenant.kubesphere.io/v1alpha2/auditing/events`
    nativeCall(
      'get',
      route,
      native ? {} : { operation: 'query', from: 0, size: 20 }
    )
      .then(r => {
        if (live)
          history(native ? r.items : r.query?.records || '审计数据格式不可用')
      })
      .catch(e => {
        if (live)
          history(
            e.status === 403
              ? '无权读取审计记录'
              : '审计接口不可用，请检查审计组件和权限'
          )
      })
    return () => {
      live = false
    }
  }, [tick, m.memberKey, m.uid])
  return (
    <div className={styles.box}>
      <div className={styles.tools}>
        <strong>运行与变更 · {m.name}</strong>
        <Link
          to={
            native
              ? nativePath(m.uid, 'permissions')
              : `/clusters/${m.name}/roles`
          }
        >
          {native ? '接入权限' : '集群角色'}
        </Link>
        <Button onClick={() => reload(tick + 1)}>刷新运行记录</Button>
      </div>
      {!native && (
        <div className={styles.tools}>
          <Link to={`/clusters/${m.name}/monitor-cluster`}>历史监控</Link>
          <Link to={`/clusters/${m.name}/alert-rules`}>告警规则</Link>
          <Link to={`/clusters/${m.name}/alerts`}>告警消息</Link>
        </div>
      )}
      {native && <Trend key={m.uid} member={m} />}
      <NodeMonitoring key={m.memberKey || m.uid} member={m} />
      <h5>
        {native
          ? '原生成员变更记录 · 最近 100 条资源写入与扩缩容请求'
          : '平台审计 · 最近 20 条'}
      </h5>
      <div className={styles.scroll}>
        {!records
          ? '读取中…'
          : typeof records === 'string'
          ? records
          : records.length
          ? records.map((v, i) => (
              <p key={i}>
                {v.Time || v.stageTimestamp || v.timestamp} ·{' '}
                {v.Actor || v.user?.username} · {v.Verb || v.verb} ·{' '}
                {v.Namespace || v.objectRef?.namespace} /{' '}
                {v.Resource || v.objectRef?.resource} /{' '}
                {v.Name || v.objectRef?.name} · HTTP{' '}
                {v.Status || v.responseStatus?.code}
              </p>
            ))
          : '暂无可显示的记录'}
      </div>
    </div>
  )
}

function NodeMonitoring({ member }) {
  const [tick, reload] = useState(0)
  const [auto, toggle] = useState(false)
  const [result, set] = useState({})
  useEffect(() => {
    let live = true
    let timer
    async function refresh() {
      try {
        const [metrics, nodes] = await Promise.all([
          list(member, 'metrics'),
          list(member, 'nodes', null, () => live).catch(() => ({ rows: [] })),
        ])
        if (live) set({ samples: metrics.rows, nodes: nodes.rows })
      } catch (e) {
        if (live)
          set({
            error:
              e.status === 403
                ? '无权读取节点指标，请检查平台角色与接入凭据。'
                : e.status === 404
                ? '未发现 Metrics API，请检查 Metrics Server。'
                : '节点指标读取失败，请检查 metrics.k8s.io 接口与权限。',
          })
      }
      if (live && auto) timer = setTimeout(refresh, 30000)
    }
    refresh()
    return () => {
      live = false
      clearTimeout(timer)
    }
  }, [auto, tick])
  const { samples, nodes, error } = result
  return (
    <section className={styles.monitor}>
      <div className={styles.tools}>
        <strong>节点实时用量</strong>
        <label>
          <input
            type="checkbox"
            checked={auto}
            onChange={e => toggle(e.target.checked)}
          />{' '}
          每 30 秒刷新
        </label>
        <Button onClick={() => reload(tick + 1)}>刷新指标</Button>
      </div>
      {error ||
        (!samples
          ? '读取中…'
          : !samples.length
          ? '暂未收到指标样本，请等待下一轮采集。'
          : null)}
      <div className={styles.grid}>
        {samples?.map(x => {
          const name = x.name || x.metadata?.name
          const node = nodes.find(n => n.name === name)
          const t = usageTotals(node ? [node] : [], [x])
          const stamp = Date.parse(x.timestamp)
          return (
            <div key={name}>
              <strong>{name}</strong>
              {[
                [
                  'CPU',
                  x.usage?.cpu ? formatCPU(x.usage.cpu) : `${x.cpuMilli} m`,
                  t.cpu / t.cores,
                ],
                [
                  '内存',
                  x.usage?.memory
                    ? formatMemory(x.usage.memory)
                    : `${x.memoryMi} MiB`,
                  t.ram / t.memory,
                ],
              ].map(([label, v, r]) => (
                <div key={label}>
                  <p>
                    {label} {v} {t.count > 0 && ` · ${(r * 100).toFixed(1)}%`}
                  </p>
                  {t.count > 0 && (
                    <progress
                      aria-label={`${name} ${label}`}
                      max={1}
                      value={r}
                    />
                  )}
                </div>
              ))}
              <small>
                {Number.isFinite(stamp)
                  ? new Date(stamp).toLocaleString()
                  : '采样时间未知'}{' '}
                {Date.now() - stamp > 120000 && ' · 样本已过期'}
              </small>
            </div>
          )
        })}
      </div>
    </section>
  )
}
