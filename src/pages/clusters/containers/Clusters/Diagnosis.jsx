import React, { useEffect, useState } from 'react'
import { Button } from '@kube-design/components'
import { Link } from 'react-router-dom'
import PodEvidence from './PodEvidence'
import NodeReview from './NodeReview'
import Sessions from './Sessions'
import Rollout from './Rollout'
import Topology, { owned, matches } from './Topology'
import ResourceFacts from './ResourceFacts'
import { list, kinds, target, workload } from './fleet'
import styles from './fleet.scss'

const tips = {
  Error: '查看退出码、应用日志和启动命令。退出码本身不能确定根因。',
  Evicted: '检查节点内存、磁盘和临时存储压力。',
  CreateContainerConfigError: '核对配置字典、密钥及其键名是否存在。',
  ErrImageNeverPull: '检查节点是否已缓存镜像及拉取策略。',
  ImagePullBackOff: '检查镜像名称、标签、仓库连通性和拉取凭据。',
  ErrImagePull: '检查镜像地址、仓库认证及网络。',
  CrashLoopBackOff: '查看上一次退出的日志、命令和退出码。',
  OOMKilled: '检查内存峰值、容器限制和节点压力。',
  FailedMount: '检查卷声明、配置字典和密钥引用。',
  FailedScheduling: '核对剩余资源、节点标签、亲和性与污点。',
  Pending: '检查调度事件、卷绑定与可分配资源。',
  Unhealthy: '核对探针端口、协议和超时设置。',
  NodeNotReady: '检查节点心跳、网络及 kubelet。',
  Failed: '检查退出码和失败事件。',
  Progressing: '核对更新策略、就绪副本与关联容器组。',
  ContainerCreating: '检查镜像下载进度与存储挂载事件。',
}
export function advice(k, row) {
  const cause =
    row.reason ||
    (k === 'nodes' && row.status !== 'True' ? 'NodeNotReady' : row.status)
  if (k === 'persistentvolumeclaims' && cause === 'Pending')
    return '检查存储类、供应器和卷绑定模式。'
  if (Object.prototype.hasOwnProperty.call(tips, cause)) return tips[cause]
  if (k === 'pods' && !row.podReady && row.status !== 'Succeeded')
    return '查看容器组事件、日志和就绪检查。'
  return '当前状态未命中诊断规则。'
}
export function related(k, r, items) {
  return items.filter(x => {
    if (x.namespace !== r.namespace) return false
    if (k === 'nodes') return x.node === r.name
    if (k === 'deployments')
      return (
        x.owner?.startsWith(`ReplicaSet/${r.name}-`) &&
        /^[a-z0-9]+$/.test(x.owner.slice(r.name.length + 12))
      )
    return (
      x.owner === (k === 'daemonsets' ? 'DaemonSet/' : 'StatefulSet/') + r.name
    )
  })
}
export default function Diagnosis({ item, close }) {
  const { m, k, row: original } = item
  const [state, set] = useState(null)
  const r = state?.row || original
  const status =
    k === 'nodes' ? (r.status === 'True' ? '就绪' : '未就绪') : r.status
  const [tick, retry] = useState(0)
  useEffect(() => {
    let active = true
    set(null)
    async function load() {
      const errors = []
      const fetch = async kind => {
        try {
          return (await list(m, kind, r.namespace, () => active)).rows
        } catch (e) {
          errors.push(`${kinds[kind] || '副本集'} · ${e.message}`)
          return []
        }
      }
      const row = (await fetch(k)).find(x => x.uid === original.uid)
      if (!row) errors.push('未能重新确认对象，以下基本信息来自上次列表快照。')
      const events =
        r.namespace && k !== 'events'
          ? (await fetch('events')).filter(e => e.involvedUID === r.uid)
          : []
      const graph =
        row && (workload(k) || ['pods', 'services', 'ingresses'].includes(k))
      let pods = []
      let services = []
      let ingresses = []
      let guess = false
      if (graph && active) {
        const [all, svc, ing] = await Promise.all([
          k === 'pods' ? [row] : fetch('pods'),
          k === 'services' ? [row] : fetch('services'),
          k === 'ingresses' ? [row] : fetch('ingresses'),
        ])
        services =
          k === 'ingresses'
            ? svc.filter(s => row.services?.includes(s.name))
            : svc
        ingresses = ing
        if (workload(k)) {
          const before = errors.length
          const sets = k === 'deployments' ? await fetch('replicasets') : []
          guess = errors.length > before
          pods = guess ? related(k, row, all) : owned(k, row, all, sets)
        } else
          pods =
            k === 'pods'
              ? all
              : all.filter(p => services.some(s => matches(s, p)))
      }
      if (active)
        set({ errors, events, pods, row, services, ingresses, graph, guess })
    }
    load()
    return () => {
      active = false
    }
  }, [item, tick])
  return (
    <section className={styles.detail}>
      <div className={styles.tools}>
        <strong>
          {kinds[k]} · {r.name}
        </strong>
        <Button onClick={() => retry(tick + 1)}>重新诊断</Button>
        <Button onClick={close}>关闭详情</Button>
      </div>
      <p>
        {m.name} / {r.namespace || '集群级'} · {status} · {r.created}
      </p>
      <p>UID　{r.uid}</p>
      {k === 'nodes' && state?.row && (
        <NodeReview key={original.uid + tick} m={m} row={r} />
      )}
      {workload(k) && (
        <p>
          就绪副本　{r.ready} / {r.replicas}
        </p>
      )}
      {workload(k) && state?.row && (
        <Rollout kind={k} key={original.uid + tick} m={m} row={r} />
      )}
      {k === 'pods' && state?.row && (
        <PodEvidence advice={advice} row={r} events={state.events} />
      )}
      {k === 'pods' && (
        <p>
          所属控制器　{r.owner || '—'}　→　容器组　{r.name}　→　节点　
          {r.node || '未调度'}　重启 {r.restarts || 0} 次
        </p>
      )}
      {['claims', 'configMaps', 'services'].map(
        (key, i) =>
          r[key]?.length > 0 && (
            <p key={key}>
              {['持久卷声明', '配置字典', '后端服务'][i]}　{r[key].join('、')}
            </p>
          )
      )}
      {k === 'pods' && state?.row && (
        <Sessions key={original.uid} row={r} m={m} />
      )}
      {k !== 'events' && (
        <ResourceFacts
          key={item.m.memberKey + original.uid}
          item={item}
          tick={tick}
        />
      )}
      {state?.graph && (
        <Topology item={item} state={state} key={original.uid} />
      )}
      <strong>诊断建议</strong>
      <p>
        {r.reason || status} · {advice(k, r)}
      </p>
      {!state ? (
        '正在读取关联资源…'
      ) : (
        <>
          {state.errors.map(e => (
            <p role="alert" key={e}>
              {e}
            </p>
          ))}
          {workload(k) && (
            <>
              <strong>
                {state.guess
                  ? '候选容器组（按同项目副本集名称推测）'
                  : '关联容器组（按控制器 UID）'}{' '}
                · {state.pods.length}
              </strong>
              {state.pods.map(p => (
                <p key={p.uid}>
                  <Link
                    to={
                      m.mode === 'native'
                        ? `${target(
                            m,
                            'pods',
                            p.namespace
                          )}&object=${encodeURIComponent(p.name)}`
                        : `/clusters/${m.name}/projects/${p.namespace}/pods/${p.name}`
                    }
                  >
                    {p.name}
                  </Link>{' '}
                  → {p.node || '未调度'} · {p.reason || p.status}{' '}
                  {advice('pods', p)}
                </p>
              ))}
            </>
          )}
          {r.namespace && k !== 'events' && (
            <>
              <strong>对象事件（按 UID 匹配）</strong>
              {!state.events.length && !state.errors.length && (
                <p>当前未查到关联事件</p>
              )}
              {state.events.slice(0, 15).map(e => (
                <p key={e.uid}>
                  {e.last || e.created} · {e.reason} × {e.count || 1}{' '}
                  {e.status === 'Warning' ? advice('events', e) : ''}
                </p>
              ))}
            </>
          )}
        </>
      )}
    </section>
  )
}
