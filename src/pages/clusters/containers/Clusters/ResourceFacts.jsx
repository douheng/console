import React, { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { api, nativeCall } from './nativeApi'
import { endpoint, resourcePath } from './fleet'
import styles from './fleet.scss'

const describe = o =>
  Object.entries(o || {})
    .map(([key, value]) => `${key}=${value}`)
    .join(' · ')
export function summarize(obj) {
  const { spec: s = {}, metadata: a, kind } = obj
  const pod = s.template?.spec || (kind === 'Pod' ? s : {})
  const facts = {
    标签: describe(a.labels),
    更新策略: s.strategy?.type || s.updateStrategy?.type,
    选择器: describe(s.selector?.matchLabels || s.selector),
    调度节点: pod.nodeName,
    服务账号: pod.serviceAccountName,
    终止宽限期:
      pod.terminationGracePeriodSeconds != null
        ? `${pod.terminationGracePeriodSeconds} 秒`
        : null,
    服务类型: s.type,
    集群地址: s.clusterIP,
    端口映射: s.ports
      ?.map(p => `${p.port}/${p.protocol} → ${p.targetPort}`)
      .join('、'),
    存储类: s.storageClassName,
    申请容量: s.resources?.requests?.storage,
    访问模式: s.accessModes?.join('、'),
    供应器: obj.provisioner,
    回收策略: obj.reclaimPolicy,
    绑定模式: obj.volumeBindingMode,
    入口类: s.ingressClassName,
    路由: s.rules
      ?.flatMap(
        r =>
          r.http?.paths?.map(
            p =>
              `${(r.host || '*') + (p.path || '/')} → ${p.backend?.service
                ?.name || '自定义后端'}`
          ) || []
      )
      .join('、'),
    禁止调度: kind === 'Node' ? (s.unschedulable ? '是' : '否') : null,
    污点: s.taints?.map(t => `${t.key}:${t.effect}`).join('、'),
    存储卷: pod.volumes
      ?.map(
        v =>
          `${v.name} · ${v.persistentVolumeClaim?.claimName ||
            v.configMap?.name ||
            Object.keys(v).find(k => k !== 'name')}`
      )
      .join('、'),
  }
  const containers = [
    ...(pod.initContainers || []),
    ...(pod.containers || []),
  ].map(c => ({
    name: c.name,
    image: c.image,
    init: pod.initContainers?.includes(c),
    requests: describe(c.resources?.requests),
    limits: describe(c.resources?.limits),
    probes: ['startupProbe', 'livenessProbe', 'readinessProbe']
      .map((key, i) => (c[key] ? ['启动', '存活', '就绪'][i] : null))
      .filter(Boolean)
      .join('、'),
    mounts: c.volumeMounts
      ?.map(m => `${m.name} → ${m.mountPath}${m.readOnly ? '（只读）' : ''}`)
      .join('、'),
  }))
  return { facts: Object.entries(facts).filter(([, v]) => !!v), containers }
}
export default function ResourceFacts({ item: { m, k, row }, tick }) {
  const [state, set] = useState(null)
  useEffect(() => {
    let active = true
    set(null)
    const params = {
      resource: k,
      name: row.name,
      ...(row.namespace ? { namespace: row.namespace } : {}),
    }
    const native = m.mode === 'native'
    const url = native
      ? `${api}/${m.uid}/manifest`
      : `${endpoint(m, k, row.namespace)}/${encodeURIComponent(row.name)}`
    nativeCall('get', url, native ? params : {})
      .then(obj => {
        if (!active) return
        if (obj.metadata?.uid !== row.uid)
          throw new Error('对象已替换，请刷新列表')
        set(summarize(obj))
      })
      .catch(e => {
        if (active) set({ error: e.message })
      })
    return () => {
      active = false
    }
  }, [m.memberKey, k, row.uid, tick])
  return (
    <div>
      <div className={styles.tools}>
        <strong>资源配置</strong>
        <Link to={resourcePath(m, k, row)}>进入资源管理 →</Link>
      </div>
      {!state ? (
        '正在读取配置…'
      ) : state.error ? (
        <p role="alert">仅显示列表摘要 · {state.error}</p>
      ) : (
        <>
          <div className={styles.grid}>
            {state.facts.map(([key, v]) => (
              <div key={key}>
                <strong>{key}</strong>
                <p>{v}</p>
              </div>
            ))}
          </div>
          {state.containers.map(c => (
            <div className={styles.container} key={c.name}>
              <strong>
                {c.init ? '初始化容器' : '容器'} · {c.name}
              </strong>
              <p>镜像　{c.image}</p>
              <p>
                请求　{c.requests || '未设置'}　限制　{c.limits || '未设置'}
              </p>
              <p>
                健康检查　{c.probes || '未设置'}　挂载　{c.mounts || '无'}
              </p>
            </div>
          ))}
        </>
      )}
    </div>
  )
}
